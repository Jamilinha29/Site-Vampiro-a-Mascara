import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../middlewares/optionalUser.js'
import { syncSecretsIfStale, withTableSecrets } from '../services/campaignExtras.js'
import {
  canManageMesa,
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
  listPublishedForShop,
  listPublishedSessionsForPlayers,
  listSceneThreatsForSession,
  listSessionActions,
  recordSessionAction,
  refreshEntitiesFromDatabase,
  requireSessionParticipant,
  sessionAccess,
  sessionLiveAccess,
  syncSessionsIfStale,
} from '../services/chronicleStore.js'
import { errorPayload } from '../services/errors.js'
import { readableImageUrl, withReadableImages } from '../services/mediaStorage.js'
import { recordOperation } from '../services/operationLog.js'
import { getProfile, syncProfilesIfStale } from '../services/profileStore.js'
import { listRolls, rollForSession, syncRollsIfStale } from '../services/sessionRolls.js'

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
    const category = z.enum(['gear', 'consumables', 'services']).parse(req.query.category ?? 'gear')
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
  reason: 'not_found' | 'forbidden' | 'presence_required' | 'before_schedule' | 'not_open',
  requestId?: string,
) {
  if (reason === 'not_found') {
    res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId }))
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

contentRouter.get('/sessions/:sessionId/live-state', async (req, res, next) => {
  try {
    await Promise.all([syncProfilesIfStale().catch(() => undefined), syncRollsIfStale().catch(() => undefined)])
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
    const myEffects = (myChar?.effects ?? []).filter((eff) => eff.visibility !== 'private')
    res.json({
      serverNow: new Date().toISOString(),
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
    const row = await rollForSession({
      email: req.user!.email,
      role: req.user!.role,
      sessionId: req.params.sessionId,
      characterName: body.characterName ?? req.user!.displayName,
      formula: body.formula,
      secret: body.secret,
    })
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
