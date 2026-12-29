import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../middlewares/requireUser.js'
import { syncSecretsIfStale, withTableSecrets } from '../services/campaignBackupsAndSecrets.js'
import {
  canManageMesa,
  claimD5Right,
  ensureHandoutForScheduledSession,
  completePlayerCombatTurn,
  getPlayerSessionActCanon,
  getPlayerSessionActSummary,
  getScheduledSession,
  getSessionBagForPlayer,
  getSessionLiveBrief,
  getEntity,
  listHandouts,
  listPublishedDownloads,
  listPublishedForArchive,
  listPublishedForBestiary,
  listPublishedForNpcs,
  listPublishedForShop,
  listPublishedSessionsForPlayers,
  listSceneThreatsForSession,
  listSessionActions,
  recordSessionAction,
  redactPhasedCombatForPlayer,
  refreshEntitiesFromDatabase,
  requireSessionParticipant,
  resolvePlayerDamageRoll,
  sessionAccess,
  sessionLiveAccess,
  setMesaTurnEconomy,
  submitPlayerAttackRoll,
  syncSessionsIfStale,
} from '../services/sessionsAndCatalogStore.js'
import { errorPayload, ValidationError } from '../services/errors.js'
import { readableImageUrl, withReadableImages } from '../services/mediaStorage.js'
import { recordOperation } from '../services/operationLog.js'
import {
  ensureProfileCharactersMigrated,
  getProfile,
  removePersistentConditionValidated,
  syncProfilesIfStale,
} from '../services/profileStore.js'
import { listRolls, rollForSession, syncRollsIfStale } from '../services/sessionRolls.js'
import { publishSessionEvent, subscribeSessionEvents } from '../services/sessionRealtime.js'
import { transferTreasuryOrPlayer } from '../services/partyTreasury.js'
import { isConditionHidden } from '../services/rpgRulesEngine.js'

export const contentRouter = Router()
contentRouter.use(requireUser)
contentRouter.use((req, _res, next) => {
  const isWrite = req.method !== 'GET' && req.method !== 'HEAD'
  void syncSessionsIfStale({ fresh: isWrite })
    .then(() => next())
    .catch((err) => {
      if (isWrite) next(err)
      else next()
    })
})

const optionalSession = z.object({ sessionId: z.string().min(1).optional() })

contentRouter.get('/archive', async (req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncSecretsIfStale()])
    const category = z.enum(['chronicles', 'relics', 'rituals']).parse(req.query.category ?? 'chronicles')
    const { sessionId } = optionalSession.parse(req.query)
    if (sessionId) requireSessionParticipant(sessionId, req.user!)
    const rows = withTableSecrets(
      listPublishedForArchive(category, req.user?.email, sessionId, req.user?.role),
      req.user?.email,
    )
    res.json(await withReadableImages(rows))
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/shop', async (req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncSecretsIfStale()])
    const category = z.enum(['gear', 'consumables', 'food', 'materials', 'services']).parse(req.query.category ?? 'gear')
    const { sessionId } = optionalSession.parse(req.query)
    if (sessionId) requireSessionParticipant(sessionId, req.user!)
    const rows = withTableSecrets(
      listPublishedForShop(category, req.user?.email, sessionId, req.user?.role),
      req.user?.email,
    )
    res.json(await withReadableImages(rows))
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/bestiary', async (req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncSecretsIfStale()])
    const tier = z.enum(['known', 'classified', 'rumors']).parse(req.query.tier ?? 'known')
    const { sessionId } = optionalSession.parse(req.query)
    if (sessionId) requireSessionParticipant(sessionId, req.user!)
    const rows = withTableSecrets(
      listPublishedForBestiary(tier, req.user?.email, sessionId, req.user?.role),
      req.user?.email,
    )
    res.json(await withReadableImages(rows))
  } catch (e) {
    next(e)
  }
})

/** Etapa 3.2: Lista pública de NPCs filtrada pela Névoa de Informação (sem campos bloqueados). */
contentRouter.get('/npcs', async (req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncSecretsIfStale()])
    const { sessionId } = optionalSession.parse(req.query)
    if (sessionId) requireSessionParticipant(sessionId, req.user!)
    const rows = withTableSecrets(
      listPublishedForNpcs(req.user?.email, sessionId, req.user?.role),
      req.user?.email,
    )
    res.json(await withReadableImages(rows))
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/downloads', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const category = z.enum(['rules', 'sheets', 'handouts']).parse(req.query.category ?? 'rules')
    const { sessionId } = optionalSession.parse(req.query)
    if (sessionId) requireSessionParticipant(sessionId, req.user!)
    const pack = listPublishedDownloads(category, req.user?.email, sessionId, req.user?.role)
    const handouts = pack.handouts.filter((handout) => {
      if (!handout.scheduledSessionId) return true
      return sessionAccess(handout.scheduledSessionId, req.user!).ok
    })
    res.json({ ...pack, handouts, files: await withReadableImages(pack.files) })
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/downloads/:entityId/link', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const entity = getEntity(req.params.entityId)
    if (!entity || entity.kind !== 'download' || entity.visibility !== 'published' || !entity.downloadCategory) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Arquivo não publicado.', { requestId: req.requestId }))
      return
    }
    const { sessionId } = optionalSession.parse(req.query)
    if (sessionId) requireSessionParticipant(sessionId, req.user!)
    const pack = listPublishedDownloads(entity.downloadCategory, req.user?.email, sessionId, req.user?.role)
    if (!pack.files.some((file) => file.id === entity.id)) {
      res.status(403).json(errorPayload('FORBIDDEN', 'Este arquivo não está liberado para você.', { requestId: req.requestId }))
      return
    }
    if (!entity.fileUrl) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Este material ainda não tem arquivo.', { requestId: req.requestId }))
      return
    }
    const url = await readableImageUrl(entity.fileUrl, entity.fileName || true)
    if (!url) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Não foi possível renovar o link deste arquivo.', { requestId: req.requestId }))
      return
    }
    recordOperation({
      email: req.user!.email,
      actorEmail: req.user!.email,
      kind: 'action',
      summary: `Download autorizado: ${entity.fileName ?? entity.name}`,
      entityId: entity.id,
      sessionId,
    })
    res.json({ url, fileName: entity.fileName ?? entity.name })
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/session-handouts', (req, res) => {
  const rows = listHandouts(false).filter((handout) => {
    if (handout.status !== 'closed') return false
    if (!handout.scheduledSessionId) return true
    return sessionAccess(handout.scheduledSessionId, req.user!).ok
  })
  res.json(rows)
})

contentRouter.get('/scheduled-sessions', (req, res) => {
  res.json(listPublishedSessionsForPlayers(req.user?.email, { includeClosed: true }))
})

function denySession(
  res: import('express').Response,
  reason:
    | 'not_found'
    | 'forbidden'
    | 'presence_required'
    | 'before_schedule'
    | 'not_open'
    | 'presencial_no_virtual_table'
    | 'modality_required',
  requestId?: string,
) {
  if (reason === 'not_found') {
    res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId }))
    return
  }
  if (reason === 'presencial_no_virtual_table') {
    res.status(409).json(
      errorPayload(
        'PRESENCIAL_NO_VIRTUAL_TABLE',
        'Sessões presenciais não possuem mesa virtual ao vivo. Acompanhe pelo registro presencial.',
        { requestId },
      ),
    )
    return
  }
  if (reason === 'modality_required') {
    res.status(409).json(
      errorPayload(
        'MODALITY_REQUIRED',
        'A narradora precisa definir se esta sessão é Online ou Presencial antes de abrir a sala virtual.',
        { requestId },
      ),
    )
    return
  }
  if (reason === 'presence_required') {
    res
      .status(403)
      .json(errorPayload('FORBIDDEN', 'Confirme sua participação na mesa antes de acessar ao vivo.', { requestId }))
    return
  }
  if (reason === 'before_schedule') {
    res.status(409).json(errorPayload('CONFLICT', 'Esta mesa só abre ao vivo no horário marcado.', { requestId }))
    return
  }
  if (reason === 'not_open') {
    res.status(409).json(errorPayload('CONFLICT', 'Esta mesa ainda não está aberta ao vivo.', { requestId }))
    return
  }
  res.status(403).json(errorPayload('FORBIDDEN', 'Você não está nesta mesa.', { requestId }))
}

contentRouter.get('/sessions/:sessionId/events', (req, res) => {
  const isManager = canManageMesa(req.params.sessionId, req.user!).ok
  const access = sessionLiveAccess(req.params.sessionId, req.user!)
  if (!access.ok && (access.reason === 'presencial_no_virtual_table' || access.reason === 'modality_required')) {
    denySession(res, access.reason, req.requestId)
    return
  }
  if (!isManager && !access.ok) {
    denySession(res, access.reason, req.requestId)
    return
  }
  const unsubscribe = subscribeSessionEvents(req.params.sessionId, res)
  req.on('close', unsubscribe)
})

contentRouter.get('/sessions/:sessionId/live-state', async (req, res, next) => {
  try {
    await Promise.all([syncProfilesIfStale().catch(() => undefined), syncRollsIfStale().catch(() => undefined)])
    await ensureProfileCharactersMigrated(req.user!.email).catch(() => undefined)
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const sid = req.params.sessionId
    const mySeat = (access.session.seats ?? []).find(
      (s) => !s.leftAt && s.email.trim().toLowerCase() === req.user!.email.trim().toLowerCase(),
    )
    const myChar = mySeat
      ? getProfile(req.user!.email)?.characters.find((c) => c.id === mySeat.characterId)
      : undefined
    const myEffects = (myChar?.effects ?? []).filter((eff) => !isConditionHidden(eff.visibility))
    const partyConditions = (access.session.seats ?? [])
      .filter((s) => !s.leftAt)
      .map((s) => {
        const ch = getProfile(s.email)?.characters.find((c) => c.id === s.characterId)
        return {
          characterId: s.characterId,
          characterName: s.characterName,
          displayName: s.displayName,
          mode: s.mode ?? 'player',
          hp: ch?.hp ?? null,
          isMe: s.email.trim().toLowerCase() === req.user!.email.trim().toLowerCase(),
          effects: (ch?.effects ?? []).filter((eff) => !isConditionHidden(eff.visibility)),
        }
      })
    res.json({
      serverNow: new Date().toISOString(),
      mySeatMode: mySeat?.mode ?? 'player',
      myCharacterDead: Boolean(myChar && myChar.hp.current <= 0),
      sessionTiming: {
        startedAt: access.session.startedAt ?? null,
        lastOpenedAt: access.session.lastOpenedAt ?? null,
        activeDurationMs: access.session.activeDurationMs ?? 0,
        status: access.session.status,
      },
      threats: listSceneThreatsForSession(sid) ?? [],
      liveBrief: getSessionLiveBrief(sid),
      myBag: getSessionBagForPlayer(sid, req.user!.email) ?? { rewards: [] },
      myEffects,
      partyConditions,
      actions: listSessionActions(sid, 60),
      rolls: listRolls(sid, req.user!) ?? [],
    })
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/sessions/:sessionId/scene-threats', (req, res) => {
  const access = sessionLiveAccess(req.params.sessionId, req.user!)
  if (!access.ok) {
    denySession(res, access.reason, req.requestId)
    return
  }
  const threats = listSceneThreatsForSession(req.params.sessionId)
  if (threats === null) {
    res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada'))
    return
  }
  res.json(threats)
})

contentRouter.get('/sessions/:sessionId/live-brief', (req, res) => {
  const access = sessionLiveAccess(req.params.sessionId, req.user!)
  if (!access.ok) {
    denySession(res, access.reason, req.requestId)
    return
  }
  const brief = getSessionLiveBrief(req.params.sessionId)
  if (!brief) {
    res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada'))
    return
  }
  res.json(brief)
})

contentRouter.get('/sessions/:sessionId/my-bag', (req, res) => {
  const access = sessionLiveAccess(req.params.sessionId, req.user!)
  if (!access.ok) {
    denySession(res, access.reason, req.requestId)
    return
  }
  const bag = getSessionBagForPlayer(req.params.sessionId, req.user!.email)
  if (!bag) {
    res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada'))
    return
  }
  res.json(bag)
})

contentRouter.get('/sessions/:sessionId/act-summary', (req, res) => {
  const access = sessionAccess(req.params.sessionId, req.user!)
  if (!access.ok) {
    denySession(res, access.reason, req.requestId)
    return
  }
  const row = getPlayerSessionActSummary(req.params.sessionId)
  if (!row) {
    res.status(404).json(errorPayload('NOT_FOUND', 'Resumo ainda não publicado para este ato.'))
    return
  }
  res.json(row)
})

contentRouter.patch('/sessions/:sessionId/turn-economy', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z
      .object({
        actorLabel: z.string().trim().min(1).max(160),
        acao: z.boolean().optional(),
        reacao: z.boolean().optional(),
        movimento: z.boolean().optional(),
      })
      .parse(req.body)
    const isManager = canManageMesa(req.params.sessionId, req.user!).ok
    const updated = await setMesaTurnEconomy(req.params.sessionId, req.user!, {
      ...body,
      selfOnly: !isManager,
    })
    publishSessionEvent(req.params.sessionId, 'economy_update', { actorKey: updated.actorKey })
    res.json({ actorKey: updated.actorKey, slot: updated.slot, turnEconomy: updated.handout.turnEconomy ?? {} })
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/sessions/:sessionId/d5', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const handout = await ensureHandoutForScheduledSession(req.params.sessionId)
    const email = req.user!.email.trim().toLowerCase()
    const rights = (handout?.d5Rights ?? []).filter((row) => row.email.trim().toLowerCase() === email)
    res.json({ rights })
  } catch (e) {
    next(e)
  }
})

contentRouter.post('/sessions/:sessionId/d5/:rightId', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z.object({ face: z.number().int().min(1).max(5) }).parse(req.body)
    res.json(await claimD5Right(req.params.sessionId, req.user!, req.params.rightId, body.face))
  } catch (e) {
    next(e)
  }
})

contentRouter.post('/sessions/:sessionId/treasury/transfer', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z
      .object({
        direction: z.enum(['treasury_to_player', 'player_to_treasury', 'player_to_player']),
        fromCharacterId: z.string().max(160).optional(),
        toCharacterId: z.string().max(160).optional(),
        coin: z.enum(['gold', 'silver', 'copper', 'bloodCoins', 'sealedContracts']).optional(),
        amount: z.number().int().min(1).max(1_000_000).optional(),
        itemId: z.string().max(160).optional(),
        note: z.string().max(240).optional(),
      })
      .parse(req.body)
    const result = await transferTreasuryOrPlayer(req.params.sessionId, req.user!, body)
    publishSessionEvent(req.params.sessionId, 'treasury_update')
    res.json(result)
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/sessions/:sessionId/rolls', async (req, res, next) => {
  try {
    await syncRollsIfStale().catch(() => undefined)
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    res.json(listRolls(req.params.sessionId, req.user!) ?? [])
  } catch (e) {
    next(e)
  }
})

contentRouter.post('/sessions/:sessionId/rolls', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z
      .object({
        formula: z.string().min(2).max(20),
        characterName: z.string().max(120).optional(),
        secret: z.boolean().optional(),
      })
      .parse(req.body)
    const isManager = canManageMesa(req.params.sessionId, req.user!).ok
    const activeSeat = (access.session.seats ?? []).find(
      (s) => !s.leftAt && s.email.trim().toLowerCase() === req.user!.email.trim().toLowerCase(),
    )
    if (!isManager && activeSeat?.mode === 'spectator') {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Participantes em modo Espectador não podem rolar dados na mesa.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const row = await rollForSession({
      email: req.user!.email,
      role: req.user!.role,
      sessionId: req.params.sessionId,
      characterName: body.characterName ?? req.user!.displayName,
      formula: body.formula,
      secret: body.secret,
    })
    publishSessionEvent(req.params.sessionId, 'roll_update', { rollId: row.id })
    res.status(201).json(row)
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/sessions/:sessionId/actions', (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const limit = z.coerce.number().int().min(1).max(200).optional().parse(req.query.limit)
    res.json(listSessionActions(req.params.sessionId, limit ?? 60))
  } catch (e) {
    next(e)
  }
})

contentRouter.post('/sessions/:sessionId/actions', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z
      .object({
        characterId: z.string().max(160).optional(),
        characterName: z.string().max(120).optional(),
        kind: z.enum(['declaration', 'skill', 'damage', 'potion', 'turn_end', 'round_end', 'system']),
        summary: z.string().trim().min(1).max(240),
        detail: z.string().trim().max(1000).optional(),
      })
      .parse(req.body ?? {})
    const isManager = canManageMesa(req.params.sessionId, req.user!).ok
    if (!isManager && (body.kind === 'system' || body.kind === 'round_end')) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Apenas o narrador da mesa pode registrar eventos de sistema ou encerramento de rodada.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const sess = getScheduledSession(req.params.sessionId)
    const seat = (sess?.seats ?? []).find(
      (s) => !s.leftAt && s.email.trim().toLowerCase() === req.user!.email.trim().toLowerCase(),
    )
    if (!isManager && seat?.mode === 'spectator') {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Participantes em modo Espectador não podem registrar ações na mesa.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const safeCharacterName = isManager
      ? (body.characterName ?? req.user!.displayName)
      : (seat?.characterName ?? req.user!.displayName)
    const safeCharacterId = isManager ? body.characterId : (seat?.characterId ?? undefined)
    const created = await recordSessionAction({
      sessionId: req.params.sessionId,
      actorEmail: req.user!.email,
      characterName: safeCharacterName,
      characterId: safeCharacterId,
      kind: body.kind,
      summary: body.summary,
      detail: body.detail,
    })
    res.status(201).json(created)
  } catch (e) {
    next(e)
  }
})

/** Etapa 4: Jogador rola acerto no Combate por Rounds em Fases (entra em Aguardando Reação). */
contentRouter.post('/sessions/:sessionId/combat/attack-roll', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z
      .object({
        targetThreatId: z.string().min(1).max(160),
        weaponId: z.string().max(160).optional(),
        skillId: z.string().max(160).optional(),
        weaponName: z.string().max(120).optional(),
        weaponType: z.string().max(80).nullable().optional(),
        hitRoll: z.number().int().min(1).max(100).optional(),
        hitAttribute: z.string().max(40).optional(),
        hitBonus: z.number().int().min(-20).max(50).optional(),
      })
      .parse(req.body ?? {})
    const result = await submitPlayerAttackRoll(req.params.sessionId, req.user!, body)
    const redactedCombat = redactPhasedCombatForPlayer(result.phasedCombat)
    res.status(201).json({
      phasedCombat: redactedCombat,
      pendingAttack: redactedCombat?.pendingAttack ?? null,
    })
  } catch (e) {
    next(e)
  }
})

/** Etapa 4: Jogador rola/aplica dano após reação resolvida pelo Narrador. */
contentRouter.post('/sessions/:sessionId/combat/roll-damage', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z
      .object({
        rawDamage: z.number().int().min(0).max(10_000).optional(),
        weaponId: z.string().max(160).optional(),
        skillId: z.string().max(160).optional(),
        skillName: z.string().max(120).optional(),
      })
      .parse(req.body ?? {})
    const result = await resolvePlayerDamageRoll(req.params.sessionId, req.user!, body)
    const redactedCombat = redactPhasedCombatForPlayer(result.phasedCombat)
    res.json({
      phasedCombat: redactedCombat,
      pendingAttack: redactedCombat?.pendingAttack ?? null,
      finalDamage: result.finalDamage,
    })
  } catch (e) {
    next(e)
  }
})

/** Etapa 4: Jogador conclui sua vez na Fase dos Jogadores (avança fila ou inicia próximo Round). */
contentRouter.post('/sessions/:sessionId/combat/end-player-turn', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const result = await completePlayerCombatTurn(req.params.sessionId, req.user!)
    res.json({
      phasedCombat: redactPhasedCombatForPlayer(result.phasedCombat),
      roundCompleted: result.roundCompleted,
      tickEvents: result.tickEvents,
    })
  } catch (e) {
    next(e)
  }
})

/** Etapa 5.2: Tratar Aliado / Remover Condição Persistente na mesa (via habilidade de aliado ou consumível). */
contentRouter.post('/sessions/:sessionId/treat-ally', async (req, res, next) => {
  try {
    const access = sessionLiveAccess(req.params.sessionId, req.user!)
    if (!access.ok) {
      denySession(res, access.reason, req.requestId)
      return
    }
    const body = z
      .object({
        targetCharacterId: z.string().min(1).max(160),
        conditionId: z.string().min(1).max(160).optional(),
        conditionKey: z.string().min(1).max(160).optional(),
        method: z.enum(['ally_skill', 'consumable']),
        skillId: z.string().min(1).max(160).optional(),
        itemId: z.string().min(1).max(160).optional(),
      })
      .parse(req.body ?? {})

    const seats = (access.session.seats ?? []).filter((s) => !s.leftAt)
    const mySeat = seats.find(
      (s) => s.email.trim().toLowerCase() === req.user!.email.trim().toLowerCase(),
    )
    const targetSeat = seats.find((s) => s.characterId === body.targetCharacterId)
    if (!mySeat) {
      throw new ValidationError('Você precisa estar sentado à mesa com um personagem ativo.')
    }
    if (!targetSeat) {
      throw new ValidationError('Personagem alvo não está sentado nesta mesa.')
    }

    const result = await removePersistentConditionValidated({
      targetEmail: targetSeat.email,
      targetCharacterId: targetSeat.characterId,
      conditionIds: body.conditionId ? [body.conditionId] : undefined,
      conditionKey: body.conditionKey,
      method: body.method,
      actorEmail: mySeat.email,
      actorCharacterId: mySeat.characterId,
      skillId: body.skillId,
      itemId: body.itemId,
      sessionId: req.params.sessionId,
    })

    await recordSessionAction({
      sessionId: req.params.sessionId,
      actorEmail: req.user!.email,
      characterName: mySeat.characterName,
      characterId: mySeat.characterId,
      kind: body.method === 'consumable' ? 'potion' : 'skill',
      summary: `${mySeat.characterName} removeu ${result.removed.map((r) => r.name).join(', ')} de ${targetSeat.characterName} (${
        result.usedSkillName || result.consumedItemName || body.method
      })`,
    }).catch(() => undefined)
    publishSessionEvent(req.params.sessionId, 'condition_update', {
      targetCharacterId: targetSeat.characterId,
    })
    publishSessionEvent(req.params.sessionId, 'vitals_update', {
      characterId: mySeat.characterId,
    })

    res.json({
      targetCharacterId: targetSeat.characterId,
      removed: result.removed,
      removedBy: result.removedBy,
      usedSkillName: result.usedSkillName ?? null,
      consumedItemName: result.consumedItemName ?? null,
    })
  } catch (e) {
    next(e)
  }
})

contentRouter.get('/sessions/:sessionId/act-canon', (req, res) => {
  const access = sessionAccess(req.params.sessionId, req.user!)
  if (!access.ok) {
    denySession(res, access.reason)
    return
  }
  const row = getPlayerSessionActCanon(req.params.sessionId)
  if (!row) {
    res.status(404).json(errorPayload('NOT_FOUND', 'Crônica canônica ainda não publicada para este ato.'))
    return
  }
  res.json(row)
})
