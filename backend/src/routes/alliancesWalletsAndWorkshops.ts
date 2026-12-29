import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../middlewares/requireUser.js'
import { requireAdmin, requireNarrator } from '../middlewares/requireNarrator.js'
import {
  ensureHandoutForScheduledSession,
  entityMatchesCatalogScope,
  evaluatePlayerLiveAccess,
  getEntity,
  getScheduledSession,
  hasConfirmedSessionPresence,
  hasUnlockedSession,
  isScheduledTimeReached,
  listEntities,
  listScheduledSessionsForManager,
  pushSessionUndoEntry,
  refreshEntitiesFromDatabase,
  requireSessionManager,
  requireSessionParticipant,
  requireSeatedOpenSessionForAction,
  resolveCatalogScopeForViewer,
  sharesAnyManagedSession,
  syncSessionsIfStale,
  updateHandout,
} from '../services/sessionsAndCatalogStore.js'
import {
  COIN_LABEL,
  acceptFriend,
  addNpcBid,
  areFriends,
  closeAuction,
  createAchievement,
  creditCoins,
  deleteAchievement,
  entityPriceParts,
  friendEmails,
  getAuction,
  grantAchievement,
  listAchievements,
  listAuctions,
  listFriendCards,
  listOutgoingFor,
  listPendingFor,
  listShopLevels,
  muralFor,
  narratorFriendDirectory,
  placeBid,
  releaseAuction,
  removeFriend,
  requestFriend,
  searchPlayers,
  setShopLevel,
  shopLevelOf,
  syncCourtIfStale,
  withdrawBid,
  type Coin,
} from '../services/alliancesWalletsAndAuctionsStore.js'
import { errorPayload } from '../services/errors.js'
import { runIdempotent } from '../services/idempotencyStore.js'
import { checkSharedRateLimit } from '../services/rateLimitStore.js'
import {
  MAX_CHARACTER_LEVEL,
  findProfileByPublicId,
  getProfile as loadProfile,
  listCharacters,
  publicPlayerId,
  syncProfilesIfStale,
} from '../services/profileStore.js'
import {
  applyCraftDiscountToPriceParts,
  findExactCraftSpecialization,
  hasExactBlacksmithCraft,
  matchCharacterCraftForShopItem,
  normalizeCraftExactKey,
  resolveCharacterWorkshopShortcuts,
} from '../services/rpgRulesEngine.js'
import {
  getWorkshopConfig,
  listEnabledWorkshopNpcs,
  listWorkshopRecipesForPlayer,
  syncWorkshopRecipesIfStale,
} from '../services/workshopRecipes.js'
import {
  cancelWorkshopOrder,
  createWorkshopOrder,
  evaluateRecipeAvailabilityForCharacter,
  listWorkshopOrdersForCharacter,
  withdrawWorkshopOrder,
} from '../services/workshopOrders.js'

export const courtRouter = Router()
courtRouter.use(requireUser)
courtRouter.use((req, _res, next) => {
  const isWrite = req.method !== 'GET' && req.method !== 'HEAD'
  void Promise.all([
    syncCourtIfStale({ fresh: isWrite }),
    syncSessionsIfStale({ fresh: isWrite }),
    syncProfilesIfStale({ fresh: isWrite }),
  ])
    .then(() => next())
    .catch((err) => {
      if (isWrite) next(err)
      else next()
    })
})

const coinSchema = z.enum(['gold', 'silver', 'copper'])

function playerLevel(email: string, characterId?: string) {
  const characters = listCharacters(email)
  const character =
    (characterId ? characters.find((c) => c.id === characterId) : null) ??
    characters.find((c) => c.isPrimary) ??
    characters[0]
  return character?.level ?? 1
}

courtRouter.get('/achievements', (req, res) => {
  res.json(muralFor(req.user!.email))
})

courtRouter.get('/friends', (req, res) => {
  res.json({
    friends: listFriendCards(req.user!.email),
    incoming: listPendingFor(req.user!.email),
    outgoing: listOutgoingFor(req.user!.email),
  })
})

courtRouter.get('/players', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : ''
  if (q.trim().length < 2) {
    res.json([])
    return
  }
  res.json(searchPlayers(q, req.user!.email))
})

courtRouter.get('/users/:userId', (req, res) => {
  const target = findProfileByPublicId(req.params.userId)
  if (!target) {
    res.status(404).json(errorPayload('NOT_FOUND', 'Perfil público não encontrado.', { requestId: req.requestId }))
    return
  }
  const vis = target.preferences?.visibility ?? 'court'
  const isMe = target.email.trim().toLowerCase() === req.user!.email.trim().toLowerCase()
  const isFriend = areFriends(req.user!.email, target.email)
  if (vis === 'private' && !isMe && req.user!.role !== 'admin') {
    res.status(403).json(errorPayload('FORBIDDEN', 'Este jogador reservou seu perfil de forma privada.', { requestId: req.requestId }))
    return
  }
  const primary = target.characters.find((c) => c.isPrimary) ?? target.characters[0] ?? null
  res.json({
    publicId: publicPlayerId(target.email),
    displayName: target.displayName,
    handle: target.handle,
    memberSince: target.memberSince,
    avatarUrl: target.avatarUrl,
    bannerUrl: target.bannerUrl,
    badges: target.badges ?? [],
    courtTitle: target.preferences?.courtTitle ?? null,
    bio: vis === 'open' || isFriend || isMe ? target.preferences?.bio ?? null : null,
    isFriend,
    primaryCharacter: primary
      ? {
          name: primary.name,
          species: primary.species,
          clan: primary.clan ?? null,
          level: primary.level,
          craftName: primary.identity?.craftName ?? null,
          portraitUrl: primary.portraitUrl ?? null,
        }
      : null,
  })
})

const friendTargetSchema = z
  .object({
    email: z.string().email().optional(),
    playerId: z.string().min(2).max(160).optional(),
  })
  .refine((v) => Boolean(v.email || v.playerId), { message: 'Informe o identificador do jogador.' })

courtRouter.post('/friends', async (req, res, next) => {
  try {
    const body = friendTargetSchema.parse(req.body)
    const target = body.playerId ?? body.email!
    const result = await requestFriend(req.user!.email, target)
    if (!result.ok) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', result.error, { requestId: req.requestId }))
      return
    }
    res.status(201).json(result.link)
  } catch (e) {
    next(e)
  }
})

courtRouter.post('/friends/:linkId/accept', async (req, res, next) => {
  try {
    const result = await acceptFriend(req.user!.email, req.params.linkId)
    if (!result.ok) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', result.error, { requestId: req.requestId }))
      return
    }
    res.json(result.link)
  } catch (e) {
    next(e)
  }
})

courtRouter.delete('/friends/:id', async (req, res, next) => {
  try {
    const removed = await removeFriend(req.user!.email, req.params.id)
    if (!removed) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Amizade não encontrada', { requestId: req.requestId }))
      return
    }
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

courtRouter.get('/session-board', async (req, res, next) => {
  try {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim().toLowerCase()
    const me = req.user!.email
    if (q) {
      const rate = await checkSharedRateLimit(`session-board:${me.toLowerCase()}`, 5 * 60_000, 40)
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSec))
        res.status(429).json(
          errorPayload('RATE_LIMITED', 'Muitas buscas em sequência. Aguarde alguns instantes.', {
            requestId: req.requestId,
          }),
        )
        return
      }
    }
    const friends = new Set(friendEmails(me).map((e) => e.toLowerCase()))
    const rows = listScheduledSessionsForManager({ email: me, role: 'admin' }).filter((s) => s.status !== 'closed')
    const card = (s: (typeof rows)[number], options?: { redactSeated?: boolean }) => {
      const narrator = s.narratorEmail ? loadProfile(s.narratorEmail) : null
      const seated = (s.seats ?? []).filter((seat) => !seat.leftAt)
      const myActiveSeat = seated.find((seat) => seat.email.toLowerCase() === me.toLowerCase()) ?? null
      const hasConfirmedPresence = hasConfirmedSessionPresence(s, me)
      const hasUnlockedCode = hasUnlockedSession(s, me)
      const scheduledTimeReached = isScheduledTimeReached(s)
      const canEnterLive = evaluatePlayerLiveAccess(s, me).allowed
      return {
        id: s.id,
        title: s.chronicleName ?? s.title,
        scheduledAt: s.scheduledAt,
        status: s.status,
        listing: s.listing ?? 'private',
        modalidade: s.modalidade ?? 'online',
        needsModalityChoice: Boolean(s.needsModalityChoice || (s.status !== 'closed' && !s.modalidade)),
        narratorName: narrator?.displayName ?? 'Narrador',
        seatedNames: options?.redactSeated ? [] : seated.map((seat) => seat.displayName),
        hasConfirmedPresence,
        hasUnlockedCode,
        scheduledTimeReached,
        canEnterLive,
        mySeat: myActiveSeat
          ? {
              characterId: myActiveSeat.characterId,
              characterName: myActiveSeat.characterName,
              joinedAt: myActiveSeat.joinedAt,
            }
          : null,
      }
    }
    const matches = (
      s: (typeof rows)[number],
      dto: ReturnType<typeof card>,
      allowSocialMatch = true,
    ) => {
      if (!q) return true
      if (s.accessCode && s.accessCode.trim().toLowerCase() === q) return true
      const fields = allowSocialMatch
        ? [s.title, s.chronicleName ?? '', s.tableMeta?.campaignName ?? '', dto.title, dto.narratorName, ...dto.seatedNames]
        : [s.title, s.chronicleName ?? '', s.tableMeta?.campaignName ?? '', dto.title]
      const blob = fields.join(' ').toLowerCase()
      return blob.includes(q)
    }
    const isAssociatedPrivate = (s: (typeof rows)[number]) => {
      const meLower = me.toLowerCase()
      if (req.user!.role === 'admin') return true
      if (s.narratorEmail && s.narratorEmail.toLowerCase() === meLower) return true
      if ((s.coNarratorEmails ?? []).some((e) => e.toLowerCase() === meLower)) return true
      if (hasConfirmedSessionPresence(s, me) || hasUnlockedSession(s, me)) return true
      if ((s.seats ?? []).some((seat) => !seat.leftAt && seat.email.toLowerCase() === meLower)) return true
      if (s.narratorEmail && friends.has(s.narratorEmail.toLowerCase())) return true
      if ((s.seats ?? []).some((seat) => !seat.leftAt && friends.has(seat.email.toLowerCase()))) return true
      return false
    }
    const publicTables = rows
      .filter((s) => (s.listing ?? 'private') === 'public')
      .map((s) => ({ raw: s, dto: card(s) }))
      .filter(({ raw, dto }) => matches(raw, dto, true))
      .map(({ dto }) => dto)
    const friendTables = rows
      .filter((s) => (s.listing ?? 'private') !== 'public')
      .flatMap((s) => {
        const associated = isAssociatedPrivate(s)
        const exactCode = Boolean(q && s.accessCode && s.accessCode.trim().toLowerCase() === q)
        if (!associated && !exactCode && q.length < 4) return []
        const dto = card(s, { redactSeated: !associated })
        if (!matches(s, dto, associated)) return []
        return [dto]
      })
    res.json({ publicTables, friendTables })
  } catch (e) {
    next(e)
  }
})

courtRouter.get('/sessions/:sessionId/ferreiro', async (req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncWorkshopRecipesIfStale().catch(() => undefined)])
    const session = requireSessionParticipant(req.params.sessionId, req.user!)
    const characterId = typeof req.query.characterId === 'string' ? req.query.characterId : undefined
    const seat = (session.seats ?? []).find(
      (s) => !s.leftAt && s.email.toLowerCase() === req.user!.email.toLowerCase(),
    )
    const effectiveCharId = seat?.characterId ?? characterId
    const chars = listCharacters(req.user!.email)
    const activeChar =
      (effectiveCharId ? chars.find((c) => c.id === effectiveCharId) : null) ??
      chars.find((c) => c.isPrimary) ??
      chars[0] ??
      null
    const level = playerLevel(req.user!.email, effectiveCharId)
    const contexts =
      session.status === 'open' ? resolveCatalogScopeForViewer(req.user!.email, req.params.sessionId) : []
    const goods = listEntities({ visibility: 'published' }).filter(
      (e) =>
        (e.kind === 'equipment' || e.kind === 'consumable') &&
        (e.shopCategory === 'gear' ||
          e.shopCategory === 'consumables' ||
          e.shopCategory === 'food' ||
          e.shopCategory === 'materials' ||
          e.shopCategory === 'services') &&
        entityMatchesCatalogScope(e, contexts),
    )
    const blacksmithSpec = findExactCraftSpecialization(activeChar?.identity, 'ferreiro')
    const blacksmithRecipes = listWorkshopRecipesForPlayer({
      email: req.user!.email,
      sessionId: req.params.sessionId,
      craftKey: 'ferreiro',
      includePendingReview: true,
    }).map((recipe) => ({
      ...recipe,
      availability: evaluateRecipeAvailabilityForCharacter({
        recipe,
        inventory: activeChar?.inventory ?? [],
      }),
    }))
    const orders = activeChar
      ? await listWorkshopOrdersForCharacter({
          email: req.user!.email,
          characterId: activeChar.id,
          sessionId: req.params.sessionId,
        })
      : []

    res.json({
      level,
      canAccessOwnForge: hasExactBlacksmithCraft(activeChar?.identity),
      blacksmithSpec,
      workshopShortcuts: resolveCharacterWorkshopShortcuts(activeChar?.identity),
      blacksmithNpcs: listEnabledWorkshopNpcs({ craftKey: 'ferreiro' }),
      workshopConfig: getWorkshopConfig(),
      recipes: blacksmithRecipes,
      orders,
      commerce: goods.map((item) => {
        const discountMatch = matchCharacterCraftForShopItem(activeChar, item)
        const rawParts = entityPriceParts(item)
        const discountedParts = discountMatch
          ? applyCraftDiscountToPriceParts(rawParts, discountMatch.discountPercent)
          : rawParts
        return {
          id: item.id,
          name: item.name,
          description: item.description,
          shopCategory: item.shopCategory,
          rarity: item.rarity ?? 'comum',
          originalRarityLabel: item.extraMetadata?.originalRarity ?? null,
          priceGold: item.priceGold ?? 0,
          priceSilver: item.priceSilver ?? 0,
          priceCopper: item.priceCopper ?? 0,
          discountPercent: discountMatch?.discountPercent ?? 0,
          discountCraftName: discountMatch?.matchedCraftName ?? null,
          discountSourceNpcName: discountMatch?.sourceNpcName ?? null,
          discountSourceMissionTitle: discountMatch?.sourceMissionTitle ?? null,
          discountBasePercent: discountMatch?.basePercent ?? 0,
          discountAffinityLevel: discountMatch?.affinityLevel ?? 0,
          discountAffinityBonus: discountMatch?.affinityBonus ?? 0,
          discountMasteryLevel: discountMatch?.masteryLevel ?? 0,
          discountMasteryBonus: discountMatch?.masteryBonus ?? 0,
          discountedPriceGold: discountedParts.find((p) => p.coin === 'gold')?.amount ?? 0,
          discountedPriceSilver: discountedParts.find((p) => p.coin === 'silver')?.amount ?? 0,
          discountedPriceCopper: discountedParts.find((p) => p.coin === 'copper')?.amount ?? 0,
          requiredLevel: shopLevelOf(item),
        }
      }),
      auctions: await listAuctions(req.params.sessionId),
    })
  } catch (e) {
    next(e)
  }
})

courtRouter.get('/sessions/:sessionId/workshops', async (req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncWorkshopRecipesIfStale().catch(() => undefined)])
    const session = requireSessionParticipant(req.params.sessionId, req.user!)
    const craftKeyRaw = typeof req.query.craftKey === 'string' ? req.query.craftKey : ''
    const craftKey = normalizeCraftExactKey(craftKeyRaw)
    const characterId = typeof req.query.characterId === 'string' ? req.query.characterId : undefined
    const seat = (session.seats ?? []).find(
      (s) => !s.leftAt && s.email.toLowerCase() === req.user!.email.toLowerCase(),
    )
    const effectiveCharId = seat?.characterId ?? characterId
    const chars = listCharacters(req.user!.email)
    const activeChar =
      (effectiveCharId ? chars.find((c) => c.id === effectiveCharId) : null) ??
      chars.find((c) => c.isPrimary) ??
      chars[0] ??
      null
    const shortcuts = resolveCharacterWorkshopShortcuts(activeChar?.identity)
    const activeSpec = craftKey ? findExactCraftSpecialization(activeChar?.identity, craftKey) : null
    const recipes = listWorkshopRecipesForPlayer({
      email: req.user!.email,
      sessionId: req.params.sessionId,
      craftKey: craftKey || undefined,
      includePendingReview: true,
    }).map((recipe) => ({
      ...recipe,
      availability: evaluateRecipeAvailabilityForCharacter({
        recipe,
        inventory: activeChar?.inventory ?? [],
      }),
    }))
    const orders = activeChar
      ? await listWorkshopOrdersForCharacter({
          email: req.user!.email,
          characterId: activeChar.id,
          sessionId: req.params.sessionId,
        })
      : []

    res.json({
      craftKey: craftKey || null,
      hasOwnWorkshopAccess: Boolean(activeSpec),
      activeSpec,
      shortcuts,
      npcs: listEnabledWorkshopNpcs({ craftKey: craftKey || undefined }),
      workshopConfig: getWorkshopConfig(),
      recipes,
      orders,
    })
  } catch (e) {
    next(e)
  }
})

courtRouter.post('/sessions/:sessionId/workshop-orders', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const body = z
      .object({
        characterId: z.string().min(1).max(160),
        recipeId: z.string().min(1).max(160),
        artisanType: z.enum(['npc', 'self']),
        artisanNpcId: z.string().min(1).max(160).optional(),
        craftKey: z.string().max(120).optional(),
        selectedAlternatives: z.record(z.string(), z.string()).optional(),
        operationId: z.string().trim().min(4).max(160).optional(),
      })
      .parse(req.body ?? {})

    const chars = listCharacters(req.user!.email)
    const activeChar = chars.find((c) => c.id === body.characterId)
    const seated = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: body.characterId,
      sessionId: req.params.sessionId,
      requireAlive: true,
      characterHpCurrent: activeChar?.hp.current,
    })

    const result = await createWorkshopOrder({
      email: req.user!.email,
      characterId: body.characterId,
      sessionId: seated.id,
      recipeId: body.recipeId,
      artisanType: body.artisanType,
      artisanNpcId: body.artisanNpcId,
      craftKey: body.craftKey,
      selectedAlternatives: body.selectedAlternatives,
      operationId: body.operationId,
    })
    res.status(result.replayed ? 200 : 201).json(result)
  } catch (e) {
    next(e)
  }
})

courtRouter.post('/sessions/:sessionId/workshop-orders/:orderId/cancel', async (req, res, next) => {
  try {
    const body = z
      .object({
        characterId: z.string().min(1).max(160),
        reason: z.string().max(240).optional(),
      })
      .parse(req.body ?? {})
    requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: body.characterId,
      sessionId: req.params.sessionId,
    })
    const result = await cancelWorkshopOrder({
      orderId: req.params.orderId,
      email: req.user!.email,
      characterId: body.characterId,
      reason: body.reason,
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

courtRouter.post('/sessions/:sessionId/workshop-orders/:orderId/withdraw', async (req, res, next) => {
  try {
    const body = z
      .object({
        characterId: z.string().min(1).max(160),
      })
      .parse(req.body ?? {})
    const chars = listCharacters(req.user!.email)
    const activeChar = chars.find((c) => c.id === body.characterId)
    const seated = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: body.characterId,
      sessionId: req.params.sessionId,
      requireAlive: true,
      characterHpCurrent: activeChar?.hp.current,
    })
    const result = await withdrawWorkshopOrder({
      orderId: req.params.orderId,
      email: req.user!.email,
      characterId: body.characterId,
      sessionId: seated.id,
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

courtRouter.post('/auctions/:auctionId/bid', async (req, res, next) => {
  try {
    const body = z
      .object({
        amount: z.number().int().min(1).max(100000),
        coin: coinSchema,
        characterId: z.string().optional(),
      })
      .parse(req.body)
    const existing = getAuction(req.params.auctionId)
    if (!existing) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Leilão não encontrado.', { requestId: req.requestId }))
      return
    }
    const existingSession = getScheduledSession(existing.sessionId)
    const seat = (existingSession?.seats ?? []).find(
      (s) => !s.leftAt && s.email.toLowerCase() === req.user!.email.toLowerCase(),
    )
    const effectiveCharacterId = seat?.characterId ?? body.characterId
    if (!effectiveCharacterId) {
      res.status(403).json(
        errorPayload(
          'FORBIDDEN',
          'Lances em leilão exigem sessão online aberta com seu personagem sentado e ativo.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    const seatedSession = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: effectiveCharacterId,
      sessionId: existing.sessionId,
    })
    const handout = await ensureHandoutForScheduledSession(seatedSession.id)
    if (handout?.restMode) {
      res.status(409).json(
        errorPayload('CONFLICT', 'Mesa em modo descanso — lances suspensos até a retomada.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const result = await placeBid({
      auctionId: req.params.auctionId,
      email: req.user!.email,
      displayName: req.user!.displayName,
      amount: body.amount,
      coin: body.coin,
      level: playerLevel(req.user!.email, effectiveCharacterId),
      characterId: effectiveCharacterId,
    })
    if (!result.ok) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', result.error, { requestId: req.requestId }))
      return
    }
    res.json(result.auction)
  } catch (e) {
    next(e)
  }
})

courtRouter.post('/auctions/:auctionId/withdraw', async (req, res, next) => {
  try {
    const existing = getAuction(req.params.auctionId)
    if (!existing) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Leilão não encontrado.', { requestId: req.requestId }))
      return
    }
    const auctionSession = requireSessionParticipant(existing.sessionId, req.user!)
    if (auctionSession.modalidade === 'presencial') {
      res.status(403).json(
        errorPayload(
          'PRESENCIAL_NO_COMMERCE',
          'Sessões presenciais não possuem leilões ao vivo.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    const result = await withdrawBid(req.params.auctionId, req.user!.email)
    if (!result.ok) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', result.error, { requestId: req.requestId }))
      return
    }
    res.json(result.auction)
  } catch (e) {
    next(e)
  }
})

const admin = Router()
admin.use(requireNarrator)

admin.get('/achievements', (_req, res) => {
  res.json(listAchievements())
})

admin.post('/achievements', requireAdmin, async (req, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().min(2).max(80),
        description: z.string().max(400).default(''),
        howToEarn: z.string().min(4).max(400),
      })
      .parse(req.body)
    res.status(201).json(await createAchievement(body))
  } catch (e) {
    next(e)
  }
})

admin.delete('/achievements/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!(await deleteAchievement(String(req.params.id)))) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Conquista não encontrada', { requestId: req.requestId }))
      return
    }
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

admin.post('/achievements/:id/grant', async (req, res, next) => {
  try {
    const body = z
      .object({
        email: z.string().email().optional(),
        playerId: z.string().min(2).max(160).optional(),
      })
      .refine((v) => Boolean(v.email || v.playerId), { message: 'Informe o jogador.' })
      .parse(req.body)
    const targetProfile = findProfileByPublicId(body.playerId ?? body.email!)
    if (!targetProfile) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Jogador não encontrado', { requestId: req.requestId }))
      return
    }
    if (req.user!.role !== 'admin' && !areFriends(req.user!.email, targetProfile.email)) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Só é possível marcar conquista de um jogador amigo', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const result = await grantAchievement(targetProfile.email, req.params.id, req.user!.email)
    if (!result.ok) {
      res.status(404).json(errorPayload('NOT_FOUND', result.error, { requestId: req.requestId }))
      return
    }
    res.json({
      achievementId: result.unlock.achievementId,
      playerId: publicPlayerId(result.unlock.email),
      unlockedAt: result.unlock.unlockedAt,
    })
  } catch (e) {
    next(e)
  }
})

function narratorDirectoryFor(user: { email: string; role: string }) {
  return narratorFriendDirectory(user.email, {
    isAdmin: user.role === 'admin',
    canSeeEmail: (email) => sharesAnyManagedSession(user.email, email),
  })
}

admin.get('/players', (req, res) => {
  res.json(narratorDirectoryFor(req.user!))
})

admin.post('/friends', async (req, res, next) => {
  try {
    const body = friendTargetSchema.parse(req.body)
    const result = await requestFriend(req.user!.email, body.playerId ?? body.email!)
    if (!result.ok) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', result.error, { requestId: req.requestId }))
      return
    }
    res.status(201).json(narratorDirectoryFor(req.user!))
  } catch (e) {
    next(e)
  }
})

admin.delete('/friends/:id', async (req, res, next) => {
  try {
    const removed = await removeFriend(req.user!.email, req.params.id)
    if (!removed) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Amizade não encontrada', { requestId: req.requestId }))
      return
    }
    res.json(narratorDirectoryFor(req.user!))
  } catch (e) {
    next(e)
  }
})

admin.post('/grant-coins', async (req, res, next) => {
  try {
    const body = z
      .object({
        sessionId: z.string().min(1),
        participantDisplayName: z.string().min(1),
        characterId: z.string().min(1).optional(),
        playerId: z.string().min(1).optional(),
        coin: coinSchema,
        amount: z.number().int().min(1).max(100000),
        operationId: z.string().trim().min(4).max(160).optional(),
      })
      .parse(req.body)
    const session = requireSessionManager(body.sessionId, req.user!)
    if (session.modalidade === 'presencial') {
      res.status(409).json(
        errorPayload(
          'PRESENCIAL_NO_VIRTUAL_TABLE',
          'Sessões presenciais não possuem mesa virtual ao vivo. Registre moedas pelo resultado pós-sessão presencial.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    if (session.needsModalityChoice || (session.status !== 'closed' && !session.modalidade)) {
      res.status(409).json(
        errorPayload(
          'MODALITY_REQUIRED',
          'Defina se esta sessão é Online ou Presencial antes de conceder moedas ao vivo.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    if (session.status === 'closed') {
      res.status(409).json(
        errorPayload('CONFLICT', 'Não é possível conceder moedas em mesa encerrada.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const activeSeats = (session.seats ?? []).filter((s) => !s.leftAt)
    let seat = body.characterId
      ? (activeSeats.find((s) => s.characterId === body.characterId) ?? null)
      : null
    if (!seat && body.playerId) {
      seat = activeSeats.find((s) => publicPlayerId(s.email) === body.playerId) ?? null
    }
    if (!seat) {
      const byName = activeSeats.filter(
        (s) => s.displayName.trim().toLowerCase() === body.participantDisplayName.trim().toLowerCase(),
      )
      if (byName.length > 1) {
        res.status(409).json(
          errorPayload('CONFLICT', 'Há mais de um participante com esse nome na mesa. Informe o identificador do personagem.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      seat = byName[0] ?? null
    }
    if (!seat) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Jogador sem assento na mesa.', { requestId: req.requestId }))
      return
    }

    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: body.operationId,
      kind: 'grant-coins',
      requestPayload: {
        sessionId: body.sessionId,
        participantDisplayName: body.participantDisplayName.trim().toLowerCase(),
        coin: body.coin,
        amount: body.amount,
      },
      execute: async () => {
        const wallet = await creditCoins(
          seat.email,
          body.coin as Coin,
          body.amount,
          `Mesa · ${session.chronicleName ?? session.title}`,
          { actorEmail: req.user!.email, sessionId: body.sessionId, characterId: seat.characterId },
        )
        await pushSessionUndoEntry(body.sessionId, {
          actorEmail: req.user!.email,
          label: `+${body.amount} ${COIN_LABEL[body.coin as Coin]} para ${seat.characterName}`,
          kind: 'coin_grant',
          payload: {
            email: seat.email,
            characterId: seat.characterId,
            coin: body.coin,
            amount: body.amount,
          },
        })
        const handout = await ensureHandoutForScheduledSession(body.sessionId)
        if (handout) {
          const label = `+${body.amount} ${COIN_LABEL[body.coin as Coin]}`
          const participants = handout.participants.map((p) => {
            if (p.displayName.trim().toLowerCase() !== body.participantDisplayName.trim().toLowerCase()) return p
            return { ...p, rewards: [...p.rewards, { type: 'currency' as const, label }] }
          })
          const has = participants.some(
            (p) => p.displayName.trim().toLowerCase() === body.participantDisplayName.trim().toLowerCase(),
          )
          await updateHandout(handout.id, {
            participants: has
              ? participants
              : [
                ...participants,
                {
                  displayName: seat.displayName,
                  characterName: seat.characterName,
                  rewards: [{ type: 'currency' as const, label }],
                },
              ],
          })
        }
        return { status: 200, body: { wallet, displayName: seat.displayName } }
      },
    })

    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

admin.get('/shop-levels', (_req, res) => {
  res.json(listShopLevels())
})

admin.put('/shop-levels/:entityId', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const body = z.object({ requiredLevel: z.number().int().min(1).max(MAX_CHARACTER_LEVEL) }).parse(req.body)
    const entity = getEntity(req.params.entityId)
    if (!entity) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Item não encontrado', { requestId: req.requestId }))
      return
    }
    const viewerEmail = req.user!.email.trim().toLowerCase()
    const canEdit =
      req.user!.role === 'admin' ||
      (entity.narratorScope
        ? entity.narratorScope.trim().toLowerCase() === viewerEmail
        : Boolean(entity.ownerEmail && entity.ownerEmail.trim().toLowerCase() === viewerEmail))
    if (!canEdit) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Sem permissão para alterar o nível mínimo deste item.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const level = await setShopLevel(req.params.entityId, body.requiredLevel)
    res.json({ entityId: req.params.entityId, requiredLevel: level })
  } catch (e) {
    next(e)
  }
})

admin.post('/sessions/:sessionId/auctions', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        entityId: z.string().min(1),
        requiredLevel: z.number().int().min(1).max(MAX_CHARACTER_LEVEL).default(1),
        minutes: z.number().int().min(1).max(180),
        npcName: z.string().max(80).optional(),
        npcAmount: z.number().int().min(1).max(100000).optional(),
        npcCoin: coinSchema.optional(),
      })
      .parse(req.body)
    const auctionSession = getScheduledSession(req.params.sessionId)
    if (!auctionSession) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Sessão não encontrada', { requestId: req.requestId }))
      return
    }
    if (auctionSession.modalidade === 'presencial') {
      res.status(403).json(
        errorPayload(
          'PRESENCIAL_NO_COMMERCE',
          'Sessões presenciais não possuem leilões ao vivo na mesa virtual.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    if (auctionSession.needsModalityChoice || (auctionSession.status !== 'closed' && !auctionSession.modalidade)) {
      res.status(409).json(
        errorPayload(
          'MODALITY_REQUIRED',
          'Defina se esta sessão é Online ou Presencial antes de abrir leilões.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    if (auctionSession.status === 'closed') {
      res.status(409).json(
        errorPayload('CONFLICT', 'Não é possível abrir leilão em mesa encerrada.', { requestId: req.requestId }),
      )
      return
    }
    const auctionEntity = getEntity(body.entityId)
    if (!auctionEntity) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Item não encontrado', { requestId: req.requestId }))
      return
    }
    if (auctionEntity.kind !== 'equipment' && auctionEntity.kind !== 'consumable') {
      res.status(400).json(
        errorPayload('VALIDATION_ERROR', 'Somente equipamentos ou consumíveis podem ir a leilão.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const viewerEmail = req.user!.email.trim().toLowerCase()
    const canAuctionEntity =
      req.user!.role === 'admin' ||
      !auctionEntity.narratorScope ||
      auctionEntity.narratorScope.trim().toLowerCase() === viewerEmail
    if (!canAuctionEntity) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Sem permissão para leiloar um item exclusivo de outro narrador.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const result = await releaseAuction({
      sessionId: req.params.sessionId,
      entityId: body.entityId,
      requiredLevel: body.requiredLevel,
      minutes: body.minutes,
      createdBy: req.user!.email,
      npcName: body.npcName,
      npcAmount: body.npcAmount,
      npcCoin: body.npcCoin,
    })
    if (!result.ok) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', result.error, { requestId: req.requestId }))
      return
    }
    res.status(201).json(result.auction)
  } catch (e) {
    next(e)
  }
})

admin.post('/auctions/:auctionId/npc-bid', async (req, res, next) => {
  try {
    const existing = getAuction(req.params.auctionId)
    if (!existing) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Leilão não encontrado', { requestId: req.requestId }))
      return
    }
    requireSessionManager(existing.sessionId, req.user!)
    const body = z
      .object({
        displayName: z.string().min(1).max(80),
        amount: z.number().int().min(1).max(100000),
        coin: coinSchema,
      })
      .parse(req.body)
    const result = await addNpcBid(req.params.auctionId, body.displayName, body.amount, body.coin)
    if (!result.ok) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', result.error, { requestId: req.requestId }))
      return
    }
    res.json(result.auction)
  } catch (e) {
    next(e)
  }
})

admin.post('/auctions/:auctionId/close', async (req, res, next) => {
  try {
    const existing = getAuction(req.params.auctionId)
    if (!existing) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Leilão não encontrado', { requestId: req.requestId }))
      return
    }
    requireSessionManager(existing.sessionId, req.user!)
    const result = await closeAuction(req.params.auctionId)
    if (!result.ok) {
      res.status(404).json(errorPayload('NOT_FOUND', result.error, { requestId: req.requestId }))
      return
    }
    res.json(result.auction)
  } catch (e) {
    next(e)
  }
})

admin.get('/sessions/:sessionId/auctions', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    res.json(await listAuctions(req.params.sessionId))
  } catch (e) {
    next(e)
  }
})

courtRouter.use('/admin', admin)
