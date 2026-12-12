import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../middlewares/optionalUser.js'
import {
  deleteSavedFiltersForUser,
  readSavedFilters,
  syncFiltersIfStale,
  syncRulesIfStale,
  writeSavedFilters,
} from '../services/campaignExtras.js'
import {
  confirmSessionPresence,
  entityMatchesCatalogScope,
  getScheduledSession,
  getEntity,
  joinSessionWithCode,
  leaveSessionSeat,
  releaseCharacterFromSessions,
  listEntities,
  listPublishedSessionsForPlayers,
  purgeUserFromSessions,
  recordSessionAction,
  refreshEntitiesFromDatabase,
  replaceSessionCharacter,
  resolveCatalogScopeForViewer,
  sessionLiveAccess,
  syncSessionsIfStale,
  toParticipantSessionDTO,
} from '../services/chronicleStore.js'
import { exportCourtDataForUser, purgeUserCourtData, syncCourtIfStale } from '../services/courtStore.js'
import { dbLoadGrimoireSpells } from '../services/entityDb.js'
import { formatDateBR, formatDateTimeBR, requestTimeZone } from '../services/dateFormat.js'
import { errorPayload, ValidationError } from '../services/errors.js'
import { runIdempotent } from '../services/idempotencyStore.js'
import { PROFILE_BUCKET, deleteStoredMedia, storeProfileImage } from '../services/mediaStorage.js'
import { purgeUserNotificationReads } from '../services/notificationStore.js'
import { listOperationsFor, recordOperation, syncOperationsIfStale } from '../services/operationLog.js'
import {
  STARTING_CHARACTER_XP,
  deleteOwnedCharacter,
  deleteProfileRecord,
  ensureProfile,
  getCharacter,
  getCharacterBalanceStats,
  getProfile,
  isProfileMediaReferencedByOthers,
  linkPublishedArchiveItemToCharacter,
  patchCharacter,
  performInventoryItemAction,
  publicPlayerId,
  refreshEffects,
  submitCharacter,
  syncProfilesIfStale,
  updateProfileAccount,
  updateProfileMedia,
  updateProfilePreferences,
  upsertCharacter,
  xpRequiredToAdvance,
} from '../services/profileStore.js'
import { checkSharedRateLimit, resetSharedRateLimit } from '../services/rateLimitStore.js'
import { readRules } from '../services/rulesState.js'
import { classFromHouse, listSubclassesForClass } from '../services/subclassCatalog.js'
import { deleteSupabaseAuthUser, invalidateAuthTokenCache } from '../services/supabaseAuth.js'

export const meRouter = Router()

meRouter.use(requireUser)
meRouter.use((req, _res, next) => {
  const isWrite = req.method !== 'GET' && req.method !== 'HEAD'
  void Promise.all([syncProfilesIfStale({ fresh: isWrite }), syncSessionsIfStale({ fresh: isWrite })])
    .then(() => next())
    .catch((err) => {
      if (isWrite) next(err)
      else next()
    })
})

meRouter.get('/profile', async (req, res, next) => {
  try {
    const email = req.user!.email
    const profile = await ensureProfile(email, req.user!.displayName, req.user!.role)
    await refreshEffects(email)
    res.json({
      ...profile,
      publicId: publicPlayerId(profile.email),
    })
  } catch (e) {
    next(e)
  }
})

const mediaSchema = z.object({
  avatarUrl: z.string().url().or(z.string().startsWith('data:image/')).nullable().optional(),
  bannerUrl: z.string().url().or(z.string().startsWith('data:image/')).nullable().optional(),
})

meRouter.patch('/profile', async (req, res, next) => {
  try {
    const body = mediaSchema.parse(req.body)
    const email = req.user!.email
    const previous = getProfile(email)
    const avatarUrl = await storeProfileImage('avatar', body.avatarUrl, {
      ownerEmail: email,
      existingUrl: previous?.avatarUrl,
    })
    const bannerUrl = await storeProfileImage('banner', body.bannerUrl, {
      ownerEmail: email,
      existingUrl: previous?.bannerUrl,
    })
    const updated = await updateProfileMedia(email, { ...body, avatarUrl, bannerUrl })
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Perfil não encontrado', { requestId: req.requestId }))
      return
    }
    if (body.avatarUrl !== undefined && previous?.avatarUrl && previous.avatarUrl !== updated.avatarUrl) {
      void deleteStoredMedia(previous.avatarUrl, {
        allowedBuckets: [PROFILE_BUCKET],
        ownerEmail: email,
        allowLegacyPath: !isProfileMediaReferencedByOthers(previous.avatarUrl, email),
      })
    }
    if (body.bannerUrl !== undefined && previous?.bannerUrl && previous.bannerUrl !== updated.bannerUrl) {
      void deleteStoredMedia(previous.bannerUrl, {
        allowedBuckets: [PROFILE_BUCKET],
        ownerEmail: email,
        allowLegacyPath: !isProfileMediaReferencedByOthers(previous.bannerUrl, email),
      })
    }
    res.json({ ...updated, publicId: publicPlayerId(updated.email) })
  } catch (e) {
    next(e)
  }
})

const prefsSchema = z.object({
  fiefOrigin: z.string().max(200).nullable().optional(),
  narrativePreference: z.string().max(200).nullable().optional(),
  bio: z.string().max(500).nullable().optional(),
  visibility: z.enum(['private', 'court', 'open']).optional(),
  notifySessions: z.boolean().optional(),
  notifyChronicle: z.boolean().optional(),
  courtTitle: z.string().max(120).nullable().optional(),
  chronicleSlogan: z.string().max(200).nullable().optional(),
  archiveFocus: z.string().max(200).nullable().optional(),
  defaultRpgTitle: z.string().max(200).nullable().optional(),
})

const accountSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    handle: z.string().trim().min(3).max(32).optional(),
  })
  .refine((v) => v.displayName !== undefined || v.handle !== undefined, {
    message: 'Informe o nome de exibição ou o @usuário.',
  })

meRouter.patch('/profile/preferences', async (req, res, next) => {
  try {
    const body = prefsSchema.parse(req.body)
    const updated = await updateProfilePreferences(req.user!.email, body)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Perfil não encontrado', { requestId: req.requestId }))
      return
    }
    res.json({ ...updated, publicId: publicPlayerId(updated.email) })
  } catch (e) {
    next(e)
  }
})

meRouter.patch('/profile/account', async (req, res, next) => {
  try {
    const body = accountSchema.parse(req.body)
    const updated = await updateProfileAccount(req.user!.email, body)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Perfil não encontrado', { requestId: req.requestId }))
      return
    }
    res.json({ ...updated, publicId: publicPlayerId(updated.email) })
  } catch (e) {
    next(e)
  }
})

const poolSchema = z.object({
  current: z.number().int().min(0).max(99_999),
  max: z.number().int().min(0).max(99_999),
})

const identityPatchSchema = z.object({
  house: z.string().max(160).nullable().optional(),
  nature: z.string().max(120).nullable().optional(),
  demeanor: z.string().max(120).nullable().optional(),
  concept: z.string().max(240).nullable().optional(),
  residence: z.string().max(160).nullable().optional(),
  extraLanguage: z.string().max(80).nullable().optional(),
  sire: z.string().max(160).nullable().optional(),
  ambition: z.string().max(240).nullable().optional(),
  secretWeakness: z.string().max(240).nullable().optional(),
  sireRelation: z.string().max(240).nullable().optional(),
  craftKey: z.string().max(120).nullable().optional(),
  craftName: z.string().max(160).nullable().optional(),
  socialRank: z.string().max(120).nullable().optional(),
  specialties: z.record(z.string(), z.array(z.string().max(120)).max(12)).optional(),
  backgroundsNote: z.string().max(2000).nullable().optional(),
})

const createdSkillSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(120),
  die: z.string().min(1).max(40),
  attribute: z.string().min(1).max(80),
  attributeMod: z.number().int().min(-10).max(10),
  howItWorks: z.string().max(2000),
  manaCost: z.number().int().min(0).max(100).optional(),
  bloodCost: z.number().int().min(0).max(10).optional(),
  prerequisiteKey: z.string().max(120).optional(),
})

const ALLOWED_VITAL_DICE: Record<string, number> = {
  D4: 4,
  D6: 6,
  D8: 8,
  D10: 10,
  D12: 12,
  D20: 20,
}

function parseDieSides(die?: string | null): number | null {
  if (!die || !die.trim()) return null
  const normalized = die.trim().toUpperCase()
  const sides = ALLOWED_VITAL_DICE[normalized]
  if (!sides) {
    throw new ValidationError('Dado vital inválido. Escolha entre D4, D6, D8, D10, D12 ou D20.')
  }
  return sides
}

const createCharacterSchema = z.object({
  name: z.string().min(1).max(120),
  species: z.string().min(1).max(120),
  clan: z.string().max(120).nullable().optional(),
  faith: z.string().max(120).nullable().optional(),
  level: z.number().int().min(0).max(20).optional(),
  isPrimary: z.boolean().optional(),
  hp: poolSchema,
  blood: poolSchema.optional(),
  mana: poolSchema.optional(),
  will: poolSchema.optional(),
  dreamEssence: poolSchema.optional(),
  startingXp: z.number().int().min(0).max(100_000).optional(),
  vitals: z
    .object({
      hpDie: z.string().max(10).optional(),
      manaDie: z.string().max(10).optional(),
      caDie: z.string().max(10).optional(),
      caValue: z.number().int().min(1).max(20).optional(),
      locked: z.boolean().optional(),
    })
    .optional(),
  balanceStats: z.record(z.string(), z.number().min(0).max(10)).optional(),
  characterClass: z.string().min(1).max(80).nullable().optional(),
  identityPatch: identityPatchSchema.optional(),
  createdSkills: z.array(createdSkillSchema).max(20).optional(),
})

meRouter.post('/characters', async (req, res, next) => {
  try {
    await syncRulesIfStale()
    const rules = readRules()
    const body = createCharacterSchema.parse(req.body)

    const hpSides = parseDieSides(body.vitals?.hpDie)
    const maxAllowedHp = hpSides ?? 100
    if (body.hp.max < 1 || body.hp.max > maxAllowedHp || body.hp.current < 0 || body.hp.current > body.hp.max) {
      throw new ValidationError(
        hpSides
          ? `O HP inicial (${body.hp.max}) deve ficar entre 1 e ${hpSides} (${body.vitals?.hpDie}).`
          : `O HP inicial (${body.hp.max}) deve ficar entre 1 e ${maxAllowedHp}.`,
      )
    }
    const manaSides = parseDieSides(body.vitals?.manaDie)
    if (body.mana) {
      const maxAllowedMana = manaSides ?? 100
      if (body.mana.max < 0 || body.mana.max > maxAllowedMana || body.mana.current < 0 || body.mana.current > body.mana.max) {
        throw new ValidationError(
          manaSides
            ? `A reserva inicial (${body.mana.max}) deve ficar entre 1 e ${manaSides} (${body.vitals?.manaDie}).`
            : `A reserva inicial (${body.mana.max}) deve ficar entre 0 e ${maxAllowedMana}.`,
        )
      }
    }
    for (const [label, pool] of [
      ['Sangue', body.blood],
      ['Força de Vontade', body.will],
      ['Essência dos Sonhos', body.dreamEssence],
    ] as const) {
      if (pool && (pool.max < 0 || pool.max > 100 || pool.current < 0 || pool.current > pool.max)) {
        throw new ValidationError(`Reserva de ${label} inválida para criação inicial.`)
      }
    }
    const caSides = parseDieSides(body.vitals?.caDie)
    if (body.vitals?.caValue != null && caSides && (body.vitals.caValue < 1 || body.vitals.caValue > caSides)) {
      throw new ValidationError(`A CA rolada (${body.vitals.caValue}) deve ficar entre 1 e ${caSides} (${body.vitals?.caDie}).`)
    }
    if (body.identityPatch?.socialRank === 'Nobre' && !body.identityPatch.sire?.trim()) {
      throw new ValidationError('Personagens de condição Nobre precisam informar o Senhor Feudal ou Sire.')
    }

    const startLevel = body.level === 0 ? 0 : 1
    const startingXp = rules.startingXp ?? STARTING_CHARACTER_XP
    const created = await upsertCharacter(req.user!.email, {
      name: body.name,
      species: body.species,
      clan: body.clan ?? undefined,
      faith: body.faith,
      identityPatch: body.identityPatch,
      createdSkills: body.createdSkills,
      level: startLevel,
      isPrimary: body.isPrimary ?? true,
      hp: body.hp,
      blood: body.blood,
      mana: body.mana,
      will: body.will,
      dreamEssence: body.dreamEssence,
      xp: { current: startingXp, toNext: xpRequiredToAdvance(startLevel) },
      subclass: null,
      secondarySubclass: null,
      characterClass: body.characterClass ?? null,
      balanceStats: body.balanceStats ?? null,
      vitals: {
        hpDie: body.vitals?.hpDie ?? null,
        manaDie: body.vitals?.manaDie ?? null,
        caDie: body.vitals?.caDie ?? null,
        caValue: body.vitals?.caValue ?? null,
        locked: true,
      },
    })
    res.status(201).json(created)
  } catch (e) {
    next(e)
  }
})

meRouter.get('/characters/:characterId/balance-stats', (req, res) => {
  const result = getCharacterBalanceStats(req.user!.email, req.params.characterId)
  if (!result.found) {
    res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
    return
  }
  res.json(result)
})

const patchCharacterSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  clan: z.string().max(120).nullable().optional(),
  faith: z.string().max(120).nullable().optional(),
  portraitUrl: z.string().url().or(z.string().startsWith('data:image/')).nullable().optional(),
  isPrimary: z.boolean().optional(),
  showOnHome: z.boolean().optional(),
  hp: poolSchema.optional(),
  blood: poolSchema.optional(),
  mana: poolSchema.optional(),
  will: poolSchema.optional(),
  dreamEssence: poolSchema.optional(),
  subclass: z.string().min(1).max(120).nullable().optional(),
  secondarySubclass: z.string().min(1).max(120).nullable().optional(),
  characterClass: z.string().min(1).max(80).nullable().optional(),
  identityPatch: identityPatchSchema.optional(),
  inventory: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.string().optional(),
        category: z.enum(['weapon', 'armor', 'elixir', 'ritual', 'material', 'trinket', 'other']),
        rarity: z.enum(['comum', 'incomum', 'raro', 'ancestral', 'proibido']),
        weightKg: z.number(),
        equipped: z.boolean().optional(),
        slot: z.enum(['head', 'torso', 'hands', 'feet', 'rings', 'accessory']).nullable().optional(),
        status: z.enum(['ok', 'broken', 'cooldown', 'drop']).optional(),
        statsLabel: z.string().optional(),
        durability: z.object({ current: z.number(), max: z.number() }).optional(),
        charges: z.number().int().min(0).max(999).optional(),
        quantity: z.number().int().min(1).max(9999).optional(),
        sourceEntityId: z.string().optional(),
      }),
    )
    .optional(),
  expectedRevision: z.number().int().min(0).optional(),
  createdSkills: z.array(createdSkillSchema).optional(),
  balanceStats: z.record(z.string(), z.number().min(0).max(10)).nullable().optional(),
})

meRouter.delete('/characters/:characterId', async (req, res, next) => {
  try {
    const removed = await deleteOwnedCharacter(req.user!.email, req.params.characterId)
    if (!removed) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    await releaseCharacterFromSessions(req.user!.email, req.params.characterId)
    if (removed.portraitUrl) {
      void deleteStoredMedia(removed.portraitUrl, {
        allowedBuckets: [PROFILE_BUCKET],
        ownerEmail: req.user!.email,
        allowLegacyPath: !isProfileMediaReferencedByOthers(removed.portraitUrl, req.user!.email),
      })
    }
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

meRouter.patch('/characters/:characterId', async (req, res, next) => {
  try {
    const body = patchCharacterSchema.parse(req.body)
    const current = getCharacter(req.user!.email, req.params.characterId)
    if (!current) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    await syncRulesIfStale()
    const rules = readRules()
    if (
      body.characterClass !== undefined &&
      body.characterClass !== current.characterClass &&
      (current.approval === 'approved' || Boolean(current.subclass || current.secondarySubclass))
    ) {
      res.status(403).json(
        errorPayload(
          'FORBIDDEN',
          'A classe não pode ser alterada após aprovação da ficha ou escolha de subclasse.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    const resolvedClass = body.characterClass ?? current.characterClass ?? classFromHouse(current.identity?.house)

    if (body.subclass) {
      if (current.level < rules.subclassLevel) {
        res.status(403).json(
          errorPayload(
            'FORBIDDEN',
            `A subclasse I só pode ser escolhida a partir do nível ${rules.subclassLevel}.`,
            { requestId: req.requestId },
          ),
        )
        return
      }
      if (!resolvedClass) {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', 'Este personagem não tem classe para filtrar as subclasses.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      const options = await listSubclassesForClass(resolvedClass)
      if (!options.includes(body.subclass)) {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', `Subclasse indisponível para a classe ${resolvedClass}.`, {
            requestId: req.requestId,
          }),
        )
        return
      }
    }

    if (body.secondarySubclass) {
      if (current.level < rules.secondarySubclassLevel) {
        res.status(403).json(
          errorPayload(
            'FORBIDDEN',
            `A subclasse II só pode ser escolhida a partir do nível ${rules.secondarySubclassLevel}.`,
            { requestId: req.requestId },
          ),
        )
        return
      }
      if (!resolvedClass) {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', 'Este personagem não tem classe para filtrar as subclasses.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      const options = await listSubclassesForClass(resolvedClass)
      if (!options.includes(body.secondarySubclass)) {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', `Subclasse II indisponível para a classe ${resolvedClass}.`, {
            requestId: req.requestId,
          }),
        )
        return
      }
      const primary = body.subclass !== undefined ? body.subclass : current.subclass
      if (primary && primary === body.secondarySubclass) {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', 'A subclasse II deve ser diferente da subclasse I.', {
            requestId: req.requestId,
          }),
        )
        return
      }
    }

    let portraitUrl = body.portraitUrl
    if (body.portraitUrl !== undefined) {
      portraitUrl = await storeProfileImage('avatar', body.portraitUrl, {
        ownerEmail: req.user!.email,
        existingUrl: current.portraitUrl,
      })
    }
    const { clan: rawClan, ...patchRest } = body
    const updated = await patchCharacter(req.user!.email, req.params.characterId, {
      ...patchRest,
      ...(rawClan !== undefined ? { clan: rawClan ?? '' } : {}),
      ...(body.portraitUrl !== undefined ? { portraitUrl } : {}),
    })
    if (!updated) {
      res.status(body.showOnHome ? 409 : 404).json(
        errorPayload(
          body.showOnHome ? 'CONFLICT' : 'NOT_FOUND',
          body.showOnHome ? 'Já há 3 personagens destacados no Início' : 'Personagem não encontrado',
          { requestId: req.requestId },
        ),
      )
      return
    }
    if (body.portraitUrl !== undefined && current.portraitUrl && current.portraitUrl !== updated.portraitUrl) {
      void deleteStoredMedia(current.portraitUrl, {
        allowedBuckets: [PROFILE_BUCKET],
        ownerEmail: req.user!.email,
        allowLegacyPath: !isProfileMediaReferencedByOthers(current.portraitUrl, req.user!.email),
      })
    }
    res.json(updated)
  } catch (e) {
    next(e)
  }
})

meRouter.post('/characters/:characterId/items/:itemId/action', async (req, res, next) => {
  try {
    const body = z
      .object({
        action: z.enum(['equip', 'unequip', 'use', 'consume', 'discard']),
        slot: z.enum(['head', 'torso', 'hands', 'feet', 'rings', 'accessory']).nullable().optional(),
        sessionId: z.string().max(80).optional(),
        operationId: z.string().min(4).max(120).optional(),
      })
      .parse(req.body)

    const exec = async () => {
      const updated = await performInventoryItemAction({
        email: req.user!.email,
        characterId: req.params.characterId,
        itemId: req.params.itemId,
        action: body.action,
        slot: body.slot,
        sessionId: body.sessionId,
        operationId: body.operationId,
      })
      if (body.sessionId) {
        const sess = getScheduledSession(body.sessionId)
        const access = sessionLiveAccess(body.sessionId, req.user!)
        if (sess && sess.status === 'open' && access.ok) {
          await recordSessionAction({
            sessionId: body.sessionId,
            actorEmail: req.user!.email,
            characterId: updated.id,
            characterName: updated.name,
            kind: body.action === 'consume' || body.action === 'use' ? 'potion' : 'declaration',
            summary: `${updated.name} executou ${body.action} em item do inventário.`,
          })
        }
      }
      return updated
    }

    if (body.operationId) {
      const result = await runIdempotent({
        actorEmail: req.user!.email,
        operationId: body.operationId,
        kind: `inv:${body.action}`,
        requestPayload: { characterId: req.params.characterId, itemId: req.params.itemId, action: body.action, slot: body.slot },
        execute: async () => ({ status: 200, body: (await exec()) as unknown as Record<string, unknown> }),
      })
      res.status(result.status).json(result.body)
      return
    }
    res.json(await exec())
  } catch (e) {
    next(e)
  }
})

meRouter.post('/characters/:characterId/link-archive', async (req, res, next) => {
  try {
    const body = z
      .object({
        entityId: z.string().min(1).max(120),
        operationId: z.string().min(4).max(120).optional(),
      })
      .parse(req.body)

    const exec = async () => {
      await refreshEntitiesFromDatabase()
      let entity = getEntity(body.entityId)
      if (!entity) {
        const archiveList = listEntities({ kind: 'archive' })
        entity = archiveList.find((e) => e.id === body.entityId) ?? null
      }
      if (!entity) {
        const spells = await dbLoadGrimoireSpells()
        entity = spells.find((e) => e.id === body.entityId) ?? null
      }
      if (!entity || entity.visibility !== 'published' || entity.kind !== 'archive') {
        throw new ValidationError('Este registro do Glossário não está publicado para vínculo à ficha.')
      }
      const contexts = resolveCatalogScopeForViewer(req.user!.email, undefined, req.user!.role)
      if (req.user!.role !== 'admin' && !entityMatchesCatalogScope(entity, contexts)) {
        throw new ValidationError('Este registro do Glossário pertence a outra crônica e não está liberado para você.')
      }
      if (entity.classification !== 'relic' && entity.classification !== 'amulet' && entity.classification !== 'grimoire') {
        throw new ValidationError('Apenas relíquias, amuletos e grimórios publicados podem ser vinculados à ficha.')
      }
      const ch = getCharacter(req.user!.email, req.params.characterId)
      if (!ch) {
        throw new ValidationError('Personagem não encontrado.')
      }
      if (entity.clan && (!ch.clan || entity.clan.trim().toLowerCase() !== ch.clan.trim().toLowerCase())) {
        throw new ValidationError(`Este artefato é restrito ao clã ${entity.clan}.`)
      }
      return linkPublishedArchiveItemToCharacter({
        email: req.user!.email,
        characterId: req.params.characterId,
        entity: {
          id: entity.id,
          name: entity.name,
          description: entity.description,
          rarity: entity.rarity,
          weightKg: entity.weightKg,
          statsText: entity.statsText,
          classification: entity.classification,
        },
      })
    }

    if (body.operationId) {
      const result = await runIdempotent({
        actorEmail: req.user!.email,
        operationId: body.operationId,
        kind: 'link_archive',
        requestPayload: { characterId: req.params.characterId, entityId: body.entityId },
        execute: async () => ({ status: 201, body: (await exec()) as unknown as Record<string, unknown> }),
      })
      res.status(result.status).json(result.body)
      return
    }
    res.status(201).json(await exec())
  } catch (e) {
    next(e)
  }
})

/** Jogador não concede XP a si mesmo — somente o narrador na mesa. */
meRouter.post('/characters/:characterId/submit', async (req, res, next) => {
  try {
    const updated = await submitCharacter(req.user!.email, req.params.characterId)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    res.json(updated)
  } catch (e) {
    next(e)
  }
})

meRouter.get('/operations', async (req, res, next) => {
  try {
    await syncOperationsIfStale()
    res.json(listOperationsFor(req.user!.email, req.user!))
  } catch (e) {
    next(e)
  }
})

meRouter.get('/filters', async (req, res, next) => {
  try {
    await syncFiltersIfStale()
    res.json(readSavedFilters(req.user!.email))
  } catch (e) {
    next(e)
  }
})

meRouter.put('/filters', async (req, res, next) => {
  try {
    const body = z
      .object({
        shopCategory: z.enum(['gear', 'consumables', 'services']).optional(),
        shopQuery: z.string().max(80).optional(),
        archiveQuery: z.string().max(80).optional(),
        archiveRarity: z.string().max(40).optional(),
        savedGrimoireIds: z.array(z.string().min(1).max(120)).max(200).optional(),
      })
      .parse(req.body)
    res.json(await writeSavedFilters(req.user!.email, body))
  } catch (e) {
    next(e)
  }
})

meRouter.post('/characters/:characterId/xp', (_req, res) => {
  res.status(403).json(
    errorPayload('FORBIDDEN', 'Somente o narrador concede XP na mesa da sessão.'),
  )
})

meRouter.get('/dashboard', async (req, res, next) => {
  try {
    await Promise.all([syncProfilesIfStale(), syncSessionsIfStale()])
    const profile = await ensureProfile(req.user!.email, req.user!.displayName, req.user!.role)
    const scheduled = listPublishedSessionsForPlayers(req.user!.email)
    const now = Date.now()
    const upcoming = scheduled.filter((s) => s.status !== 'closed' && new Date(s.scheduledAt).getTime() >= now)
    const nextSession =
      scheduled.find((s) => s.canEnterLive) ??
      upcoming[0] ??
      scheduled.filter((s) => s.status !== 'closed').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0] ??
      null
    const activeChronicle = nextSession?.chronicleName ?? nextSession?.title ?? null
    const homeCharacters =
      profile.characters.length > 10
        ? profile.characters.filter((c) => c.showOnHome).slice(0, 3)
        : profile.characters
    const displayChars = homeCharacters.length > 0 ? homeCharacters : profile.characters.slice(0, 3)
    res.json({
      activeChronicle: activeChronicle
        ? {
          name: activeChronicle,
          act: nextSession
            ? `Próximo encontro · ${formatDateBR(nextSession.scheduledAt, requestTimeZone(req))}`
            : '',
        }
        : null,
      nextSession: nextSession
        ? {
          id: nextSession.id,
          title: nextSession.chronicleName ?? nextSession.title,
          scheduledAt: nextSession.scheduledAt,
          status: nextSession.status,
          hasConfirmedPresence: nextSession.hasConfirmedPresence,
          scheduledTimeReached: nextSession.scheduledTimeReached,
          canEnterLive: nextSession.canEnterLive,
        }
        : null,
      characters: displayChars.map((c) => ({
        id: c.id,
        name: c.name,
        species: c.species,
        clan: c.clan,
        level: c.level,
        subclass: c.subclass ?? null,
        secondarySubclass: c.secondarySubclass ?? null,
        needsRuleReview: Boolean(c.needsRuleReview),
        selected: c.isPrimary,
        showOnHome: c.showOnHome,
        hp: c.hp,
        blood: c.blood,
        will: c.will ?? { current: 0, max: 0 },
        xp: { current: c.xp?.current ?? 0, max: c.xp?.toNext ?? 0 },
      })),
    })
  } catch (e) {
    next(e)
  }
})

meRouter.post('/sessions/:sessionId/presence', async (req, res, next) => {
  try {
    const key = `session-presence:${req.user!.email.toLowerCase()}`
    const ipKey = `session-presence-ip:${req.ip ?? 'unknown'}`
    const [rate, ipRate] = await Promise.all([
      checkSharedRateLimit(key, 15 * 60_000, 15),
      checkSharedRateLimit(ipKey, 15 * 60_000, 60),
    ])
    if (!rate.allowed || !ipRate.allowed) {
      res.setHeader('Retry-After', String(Math.max(rate.retryAfterSec, ipRate.retryAfterSec)))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = z
      .object({ accessCode: z.string().max(32).optional() })
      .parse(req.body ?? {})
    const result = await confirmSessionPresence(
      req.params.sessionId,
      {
        email: req.user!.email,
        displayName: req.user!.displayName,
        role: req.user!.role,
      },
      body.accessCode,
    )
    if (!result.ok) {
      const status = result.reason === 'closed' ? 409 : result.reason === 'forbidden' ? 403 : 404
      const message =
        result.reason === 'closed'
          ? 'A mesa já foi encerrada.'
          : result.reason === 'forbidden'
            ? 'Código da sala inválido para confirmar participação nesta mesa privada.'
            : 'Sessão não encontrada'
      res.status(status).json(
        errorPayload(status === 409 ? 'CONFLICT' : status === 403 ? 'FORBIDDEN' : 'NOT_FOUND', message, {
          requestId: req.requestId,
        }),
      )
      return
    }
    await resetSharedRateLimit(key)
    res.json(toParticipantSessionDTO(result.session, req.user!.email))
  } catch (e) {
    next(e)
  }
})

meRouter.post('/sessions/:sessionId/join', async (req, res, next) => {
  try {
    const key = `session-join:${req.user!.email.toLowerCase()}`
    const ipKey = `session-join-ip:${req.ip ?? 'unknown'}`
    const [rate, ipRate] = await Promise.all([
      checkSharedRateLimit(key, 15 * 60_000, 10),
      checkSharedRateLimit(ipKey, 15 * 60_000, 40),
    ])
    if (!rate.allowed || !ipRate.allowed) {
      res.setHeader('Retry-After', String(Math.max(rate.retryAfterSec, ipRate.retryAfterSec)))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }

    const body = z
      .object({
        accessCode: z.string().max(32).optional().default(''),
        characterId: z.string().min(1),
      })
      .parse(req.body)
    const profile = await ensureProfile(req.user!.email, req.user!.displayName, req.user!.role)
    const character = profile.characters.find((c) => c.id === body.characterId)
    if (!character) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const result = await joinSessionWithCode(
      req.params.sessionId,
      body.accessCode,
      { email: req.user!.email, displayName: req.user!.displayName },
      { id: character.id, name: character.name },
    )
    if (!result.ok) {
      const scheduledLabel =
        result.reason === 'before_schedule' && result.scheduledAt
          ? formatDateTimeBR(result.scheduledAt, requestTimeZone(req))
          : ''
      const message =
        result.reason === 'bad_code'
          ? 'Código da mesa inválido'
          : result.reason === 'presence_required'
            ? 'Confirme sua participação na mesa antes de entrar ao vivo.'
            : result.reason === 'before_schedule'
              ? `Esta mesa só abre ao vivo no horário marcado${scheduledLabel ? ` · ${scheduledLabel}` : ''}.`
              : result.reason === 'not_open'
                ? 'A mesa ainda não foi aberta ou já foi encerrada pelo narrador'
                : 'Sessão não encontrada'
      const status =
        result.reason === 'bad_code' || result.reason === 'presence_required'
          ? 403
          : result.reason === 'not_open' || result.reason === 'before_schedule'
            ? 409
            : 404
      res.status(status).json(
        errorPayload(status === 403 ? 'FORBIDDEN' : status === 409 ? 'CONFLICT' : 'NOT_FOUND', message, {
          requestId: req.requestId,
        }),
      )
      return
    }
    await resetSharedRateLimit(key)
    res.json(toParticipantSessionDTO(result.session, req.user!.email))
  } catch (e) {
    next(e)
  }
})

meRouter.post('/sessions/:sessionId/leave', async (req, res, next) => {
  try {
    const result = await leaveSessionSeat(req.params.sessionId, req.user!)
    if (!result.ok) {
      const status = result.reason === 'forbidden' ? 403 : 404
      res.status(status).json(
        errorPayload(
          status === 403 ? 'FORBIDDEN' : 'NOT_FOUND',
          status === 403 ? 'Sem permissão nesta mesa.' : 'Sessão não encontrada',
          { requestId: req.requestId },
        ),
      )
      return
    }
    res.json(toParticipantSessionDTO(result.session, req.user!.email))
  } catch (e) {
    next(e)
  }
})

meRouter.post('/sessions/:sessionId/replace-character', async (req, res, next) => {
  try {
    const body = z.object({ characterId: z.string().min(1) }).parse(req.body)
    const profile = await ensureProfile(req.user!.email, req.user!.displayName, req.user!.role)
    const character = profile.characters.find((c) => c.id === body.characterId)
    if (!character) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const session = getScheduledSession(req.params.sessionId)
    if (!session) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Sessão não encontrada', { requestId: req.requestId }))
      return
    }
    if (session.status === 'closed') {
      res.status(409).json(
        errorPayload('CONFLICT', 'A mesa já foi encerrada.', { requestId: req.requestId }),
      )
      return
    }
    const seated = session.seats.some(
      (s) => s.email.toLowerCase() === req.user!.email.toLowerCase() && !s.leftAt,
    )
    if (!seated) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Entre na mesa com o código antes de trocar o personagem', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const updated = await replaceSessionCharacter(req.params.sessionId, req.user!.email, {
      id: character.id,
      name: character.name,
    })
    res.json(updated ? toParticipantSessionDTO(updated, req.user!.email) : null)
  } catch (e) {
    next(e)
  }
})

meRouter.get('/export', async (req, res, next) => {
  try {
    const email = req.user!.email
    await Promise.all([
      syncProfilesIfStale({ fresh: true }),
      syncCourtIfStale(),
      syncFiltersIfStale(),
      syncOperationsIfStale(),
    ])
    const profile = await ensureProfile(email, req.user!.displayName, req.user!.role)
    const court = exportCourtDataForUser(email)
    const savedFilters = readSavedFilters(email)
    const operations = listOperationsFor(email, { email, role: req.user!.role }, { limit: 200 })
    const payload = {
      schemaVersion: 'lgpd-export-v1',
      exportedAt: new Date().toISOString(),
      controller: 'As Crônicas de Beladona',
      legalNotice: 'Exportação de dados pessoais em formato estruturado (LGPD, Art. 18, II e V).',
      account: {
        userId: req.user!.userId,
        publicId: publicPlayerId(profile.email),
        email: profile.email,
        displayName: profile.displayName,
        handle: profile.handle,
        role: profile.role,
        memberSince: profile.memberSince,
        termsAcceptedAt: profile.termsAcceptedAt ?? null,
        termsVersion: profile.termsVersion ?? null,
        marketingOptIn: Boolean(profile.marketingOptIn),
      },
      profile: {
        avatarUrl: profile.avatarUrl,
        bannerUrl: profile.bannerUrl,
        badges: profile.badges,
        preferences: profile.preferences,
        accountMetrics: profile.accountMetrics,
        lineageStats: profile.lineageStats,
      },
      characters: profile.characters,
      court,
      savedFilters,
      operations,
    }
    res.setHeader('Cache-Control', 'no-store, private')
    res.setHeader('Content-Disposition', 'attachment; filename="beladona-meus-dados.json"')
    res.json(payload)
    void recordOperation({
      email,
      actorEmail: email,
      kind: 'action',
      summary: 'Exportou pacote de dados pessoais (LGPD)',
    })
  } catch (e) {
    next(e)
  }
})

meRouter.delete('/account', async (req, res, next) => {
  try {
    const body = z
      .object({
        confirm: z.literal('excluir-minha-conta'),
      })
      .parse(req.body ?? {})
    void body
    const email = req.user!.email
    const userId = req.user!.userId
    const authHeader = req.headers.authorization

    const removedProfile = await deleteProfileRecord(email)
    for (const url of removedProfile.mediaUrls) {
      await deleteStoredMedia(url, {
        allowedBuckets: [PROFILE_BUCKET],
        ownerEmail: email,
        allowLegacyPath: !isProfileMediaReferencedByOthers(url, email),
      }).catch(() => undefined)
    }
    await Promise.all([
      purgeUserCourtData(email),
      purgeUserFromSessions(email),
      deleteSavedFiltersForUser(email),
      purgeUserNotificationReads(email),
    ])
    await deleteSupabaseAuthUser(userId)
    invalidateAuthTokenCache({ token: authHeader, email })
    void recordOperation({
      email: 'anonimizado',
      actorEmail: 'titular',
      kind: 'action',
      summary: 'Conta excluída a pedido do titular (LGPD Art. 18, VI)',
    })
    res.json({ ok: true, deletedAt: new Date().toISOString() })
  } catch (e) {
    next(e)
  }
})
