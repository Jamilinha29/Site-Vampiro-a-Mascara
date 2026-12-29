import { randomInt, randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../../middlewares/requireUser.js'
import { requireAdmin, requireNarrator } from '../../middlewares/requireNarrator.js'
import {
  addBoardCard,
  addSecret,
  campaignSnapshot,
  collectStorageManifest,
  createVisualRestorePoint,
  deleteVisualRestorePoint,
  drillBackup,
  forgetSecretsForSession,
  listBackupMetadata,
  listBoard,
  listSecrets,
  listVisualRestorePoints,
  proposeRules,
  removeBoardCard,
  removeSecret,
  restoreBackup,
  restoreVisualRestorePoint,
  syncBackupMetaIfStale,
  syncBoardIfStale,
  syncRulesIfStale,
  syncSecretsIfStale,
  syncVisualRestorePointsIfStale,
  validateStorageManifest,
} from '../../services/campaignBackupsAndSecrets.js'
import {
  activateSceneThreatPhase2,
  addGroupJournalEntry,
  addSceneNpc,
  addSceneThreat,
  adminMesaActivityStats,
  advanceMesaTurnOrRound,
  applyMesaSceneCondition,
  applySceneThreatDelta,
  adjustThreatReactionsInCombat,
  closeMesaEncounter,
  closeScheduledSession,
  completeNpcMission,
  createEntity,
  createHandout,
  createRetroactivePresencialSession,
  createScheduledSession,
  deleteEntity,
  deleteScheduledSession,
  endThreatPhaseInCombat,
  ensureHandoutForScheduledSession,
  executeThreatAttackInCombat,
  findActiveTableForCharacter,
  getEntity,
  getHandout,
  hydrateEntitiesFromDatabase,
  isSessionManager,
  joinSessionAsCoNarrator,
  listEntities,
  listHandouts,
  listLiveMesasForNarrator,
  listScheduledSessionsForManager,
  setSessionEffectiveParticipants,
  listSessionActions,
  listSessionUndoStack,
  offerNpcMission,
  openScheduledSession,
  openSeats,
  patchMesaAmbience,
  patchMesaHandoutNarrative,
  patchMesaHandoutWhisper,
  publishEntity,
  publishTheaterScene,
  pushSessionUndoEntry,
  recordSessionAction,
  refreshEntitiesFromDatabase,
  removeMesaSceneCondition,
  removeSceneNpc,
  removeSceneThreat,
  requireSessionManager,
  rescheduleSameTable,
  resolveEnemyReactionInCombat,
  revealEntityFieldInSession,
  rollEnemyCombatInitiative,
  rotateSessionAccessCode,
  sessionActivityLineSeries,
  setCombatTurnOrderMode,
  setMesaRestMode,
  setMesaTurnEconomy,
  sharesAnyManagedSession,
  startPhasedCombat,
  stopPhasedCombat,
  syncSessionsIfStale,
  toNarratorSessionDTO,
  undoLastMesaAction,
  updateEntity,
  updateHandout,
  updateSceneNpcRole,
  updateScheduledSession,
} from '../../services/sessionsAndCatalogStore.js'
import { COIN_LABEL, areFriends, creditCoins, debitCoins, getCourtWallet, syncCourtIfStale } from '../../services/alliancesWalletsAndAuctionsStore.js'
import { adjustPartyTreasury, transferTreasuryOrPlayer } from '../../services/partyTreasury.js'
import { AppError, ConflictError, errorPayload, ValidationError } from '../../services/errors.js'
import { createTargetedNotice } from '../../services/notificationStore.js'
import { runIdempotent } from '../../services/idempotencyStore.js'
import {
  CATALOG_BUCKET,
  PRIVATE_BUCKET,
  catalogImageFolder,
  catalogImageIsPrivate,
  deleteStoredMedia,
  downloadStorageFolder,
  isSafePublicMediaUrl,
  storeCatalogDownloadFile,
  storeCatalogImage,
  withReadableImages,
} from '../../services/mediaStorage.js'
import {
  createMaterialFromRecipeReview,
  getWorkshopConfig,
  listAllWorkshopRecipesForAdmin,
  saveWorkshopRecipe,
  syncWorkshopRecipesIfStale,
  updateWorkshopConfig,
} from '../../services/workshopRecipes.js'
import {
  interveneWorkshopOrderByNarrator,
  listWorkshopOrdersForSessionAdmin,
  syncWorkshopOrdersIfStale,
} from '../../services/workshopOrders.js'
import { syncShopIfStale } from '../../services/shopStore.js'
import {
  listHunterStudyQueueForAdmin,
  reviewHunterStudyByNarrator,
  saveHunterOrderPreyConfig,
  saveHunterStudyDefinition,
  syncHunterStudiesIfStale,
} from '../../services/hunterStudies.js'
import {
  CRAFT_DISCOUNT_BASE_PERCENT,
  CRAFT_DISCOUNT_ELIGIBLE_FAMILIES,
  CRAFT_DISCOUNT_MAX_AFFINITY,
  CRAFT_DISCOUNT_MAX_PERCENT,
  HUNTER_FALLBACK_ATTRIBUTE_KEYS,
  HUNTER_STUDY_SOURCE_TYPES,
  OFFICIAL_APTITUDE_KEYS,
  OFFICIAL_ATTRIBUTE_KEYS,
  normalizeCraftCompetenceKey,
  type HunterFallbackAttributeKey,
  type HunterStudySourceType,
  type OfficialAttributeKey,
} from '../../services/rpgRulesEngine.js'
import {
  LORE_CHARS_PER_LINE,
  LORE_SUMMARY_CHARS_PER_LINE,
  MAX_LORE_CHARS,
  MAX_LORE_LINES,
  MAX_LORE_SUMMARY_CHARS,
  MAX_LORE_SUMMARY_LINES,
  countVisualLines,
} from '../../services/loreLimits.js'
import { listOperationsForSession, recordOperation, syncOperationsIfStale } from '../../services/operationLog.js'
import { checkSharedRateLimit, resetSharedRateLimit } from '../../services/rateLimitStore.js'
import {
  MAX_CHARACTER_LEVEL,
  adjustCharacterNarratorStats,
  adminPlayerCharactersByUser,
  appendCharacterHistoryEvent,
  applyCharacterRest,
  applyCharacterXp,
  applyMasterDirectSheetUpdate,
  ensureProfileCharactersMigrated,
  findCharacterOwnerBySeat,
  getCharacter,
  getProfile,
  grantClanWeaponToCharacter,
  listCharacterRevisions,
  listProfiles,
  listRegisteredPlayers,
  migrateAllLegacyCharacters,
  publicPlayerId,
  removePersistentConditionValidated,
  restoreCharacterRevision,
  restoreNpcCareSnapshot,
  settleChurchFavor,
  reviewCharacter,
  syncProfilesIfStale,
  trainCharacterSpecialtyWithMentor,
} from '../../services/profileStore.js'
import {
  applyComplementaryEntityImport,
  type CatalogImportMode,
  type EntityImportCandidate,
} from '../../services/catalogSync.js'
import {
  confirmPresencialResults,
  getOrInitPresencialRecord,
  rectifyPresencialResult,
  returnPresencialForAdjustment,
  saveNarratorPresencialDraft,
} from '../../services/presencialResults.js'
import { listEffectiveReference, listReference } from '../../services/compendiumCatalogStore.js'
import { listSessionCareNpcs, performNpcCare, quoteNpcCare, type CareType } from '../../services/npcCare.js'
import { findActiveRepresentativeWeaponLink, readRules } from '../../services/campaignRulesConfig.js'
import { xpRequiredToAdvance } from '../../services/progressionRules.js'
import { forgetRollsForSession } from '../../services/sessionRolls.js'
import { publishGlobalShopEvent, publishSessionEvent } from '../../services/sessionRealtime.js'
import {
  canAdvanceSpecialtyLevel,
  compareInitiativeEntries,
  computeInitiativeSpec,
  craftIncomeTierForFamily,
  foldLookup,
  isCaitiffLineageCondition,
  isVampireSpecies,
  resolvePrimaryCraftFamily,
  scaleCraftIncomeBySpecialtyLevel,
  type CombatTurnOrderMode,
  type InitiativeRuleMode,
  type SubclassDiceOverride,
} from '../../services/rpgRulesEngine.js'

export const adminChronicleRouter = Router()
adminChronicleRouter.use(requireUser, requireNarrator)
adminChronicleRouter.use((req, _res, next) => {
  const isWrite = req.method !== 'GET' && req.method !== 'HEAD'
  void Promise.all([syncSessionsIfStale({ fresh: isWrite }), syncProfilesIfStale({ fresh: isWrite })])
    .then(() => next())
    .catch((err) => {
      if (isWrite) next(err)
      else next()
    })
})

function assertOnlineVirtualSession(session: {
  modalidade?: 'online' | 'presencial'
  needsModalityChoice?: boolean
  status?: string
}) {
  if (session.modalidade === 'presencial') {
    throw new AppError(
      409,
      'PRESENCIAL_NO_VIRTUAL_TABLE',
      'Sessões presenciais não possuem mesa virtual ao vivo. Use o registro pós-sessão presencial.',
    )
  }
  if (session.needsModalityChoice || (session.status !== 'closed' && !session.modalidade)) {
    throw new AppError(
      409,
      'MODALITY_REQUIRED',
      'Defina se esta sessão é Online ou Presencial antes de usar os controles da mesa virtual.',
    )
  }
}

function resolveEffectiveParticipantEmail(
  user: { email: string; role: string },
  input: {
    participantEmail?: string
    participantId?: string
    characterId: string
  },
): string {
  if (input.participantEmail?.trim()) return input.participantEmail.trim().toLowerCase()
  let resolved: string | undefined
  if (input.participantId?.trim()) {
    const candidate = resolvePlayerEmailParam(input.participantId)
    if (candidate && candidate.includes('@')) resolved = candidate.trim().toLowerCase()
  }
  if (!resolved) {
    const owner = findCharacterOwnerBySeat(input.characterId)
    if (owner?.email) resolved = owner.email.trim().toLowerCase()
  }
  if (!resolved) {
    throw new ValidationError(
      `Não foi possível identificar o jogador responsável pelo personagem "${input.characterId}". Informe o e-mail ou identificador válido do participante.`,
    )
  }
  if (!canInspectPlayer(user, resolved)) {
    throw new AppError(403, 'FORBIDDEN', 'Sem permissão para vincular este jogador sem informar o e-mail.')
  }
  return resolved
}

function canManageEntity(entity: { narratorScope?: string | null }, user: { email: string; role: string }) {
  if (user.role === 'admin') return true
  if (!entity.narratorScope) return true
  return entity.narratorScope.trim().toLowerCase() === user.email.trim().toLowerCase()
}

function canEditEntity(
  entity: { narratorScope?: string | null; ownerEmail?: string | null },
  user: { email: string; role: string },
) {
  if (user.role === 'admin') return true
  if (entity.narratorScope) {
    return entity.narratorScope.trim().toLowerCase() === user.email.trim().toLowerCase()
  }
  if (entity.ownerEmail) {
    return entity.ownerEmail.trim().toLowerCase() === user.email.trim().toLowerCase()
  }
  return false
}

function resolveNarratorScopeForWrite(
  user: { email: string; role: string },
  kind: string,
  requested: string | null | undefined,
  downloadCategory?: string,
): string | null {
  const normalized = requested?.trim().toLowerCase() || null
  if (user.role === 'admin') return normalized
  if (normalized && normalized !== user.email.trim().toLowerCase()) {
    throw new ValidationError('Sem permissão para vincular este item a outro mestre.')
  }
  if (requested === null) return null
  const isGlobalCompendiumDownload =
    kind === 'download' && (downloadCategory === 'sheets' || downloadCategory === 'rules')
  if (requested === undefined && kind !== 'equipment' && kind !== 'consumable' && !isGlobalCompendiumDownload) {
    return user.email.trim().toLowerCase()
  }
  return normalized
}

function validateNonDownloadFileUrl(url?: string) {
  if (!url) return url
  if (!isSafePublicMediaUrl(url)) {
    throw new ValidationError('URL de arquivo inválida.')
  }
  return url
}

function canInspectPlayer(narrator: { email: string; role: string }, playerEmail: string) {
  if (narrator.role === 'admin') return true
  return (
    sharesAnyManagedSession(narrator.email, playerEmail) ||
    areFriends(narrator.email, playerEmail)
  )
}

const attributeModSchema = z.object({
  attr: z.string().min(1).max(40),
  value: z.number().int().min(-20).max(20),
})

const entitySchema = z.object({
  kind: z.enum(['npc', 'monster', 'equipment', 'consumable', 'archive', 'download']),
  name: z.string().min(1).max(200),
  description: z.string().max(5000).default(''),
  archiveCategory: z.enum(['chronicles', 'relics', 'rituals']).optional(),
  shopCategory: z.enum(['gear', 'consumables', 'food', 'materials', 'services']).optional(),
  downloadCategory: z.enum(['rules', 'sheets', 'handouts']).optional(),
  clan: z.string().trim().max(80).optional(),
  sheetType: z.string().trim().max(80).optional(),
  craftKey: z.string().trim().max(120).optional(),
  craftName: z.string().trim().max(120).optional(),
  bestiaryTier: z.enum(['known', 'classified', 'rumors']).optional(),
  classification: z.enum(['grimoire', 'amulet', 'relic', 'monster']).optional(),
  creatureType: z.string().max(120).optional(),
  threatLevel: z.enum(['inofensivo', 'comum', 'perigoso', 'letal', 'cataclismico']).optional(),
  rarity: z.enum(['comum', 'incomum', 'raro', 'ancestral', 'proibido']).optional(),
  weightKg: z.number().min(0).optional(),
  imageUrl: z.string().max(1_500_000).nullable().optional(),
  hpMax: z.number().int().min(0).optional(),
  manaMax: z.number().int().min(0).optional(),
  defense: z.number().int().min(0).optional(),
  abilities: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  weapons: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  lifeStatus: z.enum(['alive', 'dead']).optional(),
  location: z.string().max(200).optional(),
  attributeMods: z.array(attributeModSchema).max(3).optional(),
  relicAmuletType: z.string().max(120).optional(),
  magicType: z.string().max(120).optional(),
  cooldownText: z.string().max(120).optional(),
  equipmentType: z.string().max(120).optional(),
  serviceType: z.string().max(120).optional(),
  consumableKind: z.enum(['daily', 'food']).optional(),
  healHp: z.number().int().min(0).max(500).optional(),
  healMana: z.number().int().min(0).max(500).optional(),
  healBlood: z.number().int().min(0).max(50).optional(),
  bonusAttribute: z.string().max(60).optional(),
  bonusValue: z.number().int().min(-10).max(10).optional(),
  restrictionText: z.string().max(500).optional(),
  handsText: z.string().max(80).optional(),
  sizeText: z.string().max(80).optional(),
  storageText: z.string().max(120).optional(),
  evolutionText: z.string().max(500).optional(),
  materialsText: z.string().max(1000).optional(),
  suggestedClass: z.string().max(200).optional(),
  roleText: z.string().max(300).optional(),
  regionText: z.string().max(300).optional(),
  habitatText: z.string().max(500).optional(),
  originText: z.string().max(1000).optional(),
  extraMetadata: z.record(z.string(), z.string().max(2000)).optional(),
  stockTotal: z.number().int().min(0).optional(),
  statsText: z.string().max(3000).optional(),
  priceGold: z.number().int().min(0).optional(),
  priceSilver: z.number().int().min(0).optional(),
  priceCopper: z.number().int().min(0).optional(),
  fileName: z.string().max(255).optional(),
  fileUrl: z.string().max(3_000_000).optional(),
  creatureSize: z.string().max(80).optional(),
  creatureSpeed: z.string().max(80).optional(),
  creatureSenses: z.string().max(200).optional(),
  defenseNote: z.string().max(500).optional(),
  primaryAttackName: z.string().max(120).optional(),
  primaryAttackDesc: z.string().max(2000).optional(),
  secondaryAttackName: z.string().max(120).optional(),
  secondaryAttackDesc: z.string().max(2000).optional(),
  sceneTrigger: z.string().max(2000).optional(),
  narratorNotes: z.string().max(5000).optional(),
  phasesCount: z.number().int().min(1).max(2).optional(),
  phase2Name: z.string().max(160).optional(),
  phase2TriggerText: z.string().max(500).optional(),
  phase2Abilities: z.array(z.string().max(300)).max(20).optional(),
  phase2Resistances: z.string().max(500).optional(),
  phase2HpBonus: z.number().int().min(0).max(5000).optional(),
  lootTable: z.array(z.string().max(200)).max(30).optional(),
  baseXp: z.number().int().min(0).max(10_000).optional(),
  signs: z.string().max(2000).optional(),
  weaknesses: z.string().max(2000).optional(),
  resistances: z.string().max(2000).optional(),
  isCraftMentor: z.boolean().optional(),
  mentorSpecialties: z.array(z.string().max(120)).max(12).optional(),
  secretNote: z.string().max(4000).optional(),
  hiddenAffiliation: z.string().max(300).optional(),
  creatureStats: z
    .object({
      for: z.number().int().min(1).max(10),
      des: z.number().int().min(1).max(10),
      vig: z.number().int().min(1).max(10),
      int: z.number().int().min(1).max(10),
      sab: z.number().int().min(1).max(10),
      car: z.number().int().min(1).max(10),
    })
    .optional(),
  passiveTraits: z.array(z.string().max(200)).max(12).optional(),
  chronicleScope: z.string().max(160).nullable().optional(),
  narratorScope: z.string().email().nullable().optional(),
})

const FORBIDDEN_IMPORT_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function mapImportRow(row: unknown, fieldMap?: Record<string, string>) {
  if (!row || typeof row !== 'object' || !fieldMap) return row
  const source = row as Record<string, unknown>
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const [key, value] of Object.entries(source)) {
    if (!FORBIDDEN_IMPORT_KEYS.has(key)) out[key] = value
  }
  for (const [from, to] of Object.entries(fieldMap)) {
    if (FORBIDDEN_IMPORT_KEYS.has(from) || FORBIDDEN_IMPORT_KEYS.has(to)) continue
    if (Object.prototype.hasOwnProperty.call(source, from)) out[to] = source[from]
  }
  return out
}

adminChronicleRouter.get('/entities', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const kind = req.query.kind as string | undefined
    const parsed = z
      .enum(['npc', 'monster', 'equipment', 'consumable', 'archive', 'download'])
      .optional()
      .safeParse(kind)
    const rows = listEntities(parsed.success ? { kind: parsed.data } : undefined).filter((row) =>
      canManageEntity(row, req.user!),
    )
    res.json(await withReadableImages(rows))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/entities', async (req, res, next) => {
  try {
    const body = entitySchema.parse(req.body)
    const id = randomUUID()
    const imageUrl = body.imageUrl
      ? await storeCatalogImage(
          catalogImageFolder(body),
          id,
          body.imageUrl,
          catalogImageIsPrivate(body) ? 'private' : 'public',
        )
      : undefined
    const fileUrl =
      body.kind === 'download' && body.fileUrl
        ? await storeCatalogDownloadFile(id, body.fileUrl, undefined, downloadStorageFolder(body))
        : validateNonDownloadFileUrl(body.fileUrl)
    const narratorScope = resolveNarratorScopeForWrite(
      req.user!,
      body.kind,
      body.narratorScope,
      body.downloadCategory,
    )
    const created = await createEntity({
      ...body,
      id,
      imageUrl,
      fileUrl,
      narratorScope,
      ownerEmail: req.user!.email.toLowerCase(),
      visibility: 'draft',
    })
    res.status(201).json((await withReadableImages([created]))[0])
  } catch (e) {
    next(e)
  }
})

/** Importação em lote (planilha) — Modo Complementar por padrão e sempre rascunho até publicar. */
adminChronicleRouter.post('/entities/import', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const envelope = z
      .union([
        z.array(z.unknown()).max(2000),
        z.object({
          rows: z.array(z.unknown()).max(2000),
          fieldMap: z.record(z.string(), z.string()).optional(),
          mode: z.enum(['complement', 'update', 'sync', 'skip']).optional(),
        }),
      ])
      .parse(req.body)
    const raw = Array.isArray(envelope) ? envelope : envelope.rows
    const fieldMap = Array.isArray(envelope) ? undefined : envelope.fieldMap
    const modeRaw =
      (Array.isArray(envelope) ? undefined : envelope.mode) ??
      (typeof req.query.mode === 'string' ? req.query.mode : undefined)
    const mode: CatalogImportMode =
      modeRaw === 'sync'
        ? 'sync'
        : modeRaw === 'update'
          ? 'update'
          : modeRaw === 'skip'
            ? 'skip'
            : 'complement'

    const rows: z.infer<typeof entitySchema>[] = []
    const rejected: Array<{ line: number; name?: string; message: string }> = []
    for (let index = 0; index < raw.length; index += 1) {
      const mapped = mapImportRow(raw[index], fieldMap)
      const parsed = entitySchema.safeParse(mapped)
      if (!parsed.success) {
        const name =
          raw[index] && typeof raw[index] === 'object' && 'name' in (raw[index] as object)
            ? String((raw[index] as { name?: unknown }).name ?? '')
            : undefined
        rejected.push({
          line: index + 1,
          name: name || undefined,
          message: parsed.error.issues[0]?.message ?? 'Linha inválida',
        })
        continue
      }
      if (parsed.data.imageUrl && !parsed.data.imageUrl.startsWith('data:image/') && !isSafePublicMediaUrl(parsed.data.imageUrl)) {
        rejected.push({
          line: index + 1,
          name: parsed.data.name,
          message: 'URL ou imagem inválida.',
        })
        continue
      }
      if (parsed.data.fileUrl && parsed.data.kind !== 'download') {
        validateNonDownloadFileUrl(parsed.data.fileUrl)
      }
      rows.push(parsed.data)
    }

    const candidates: EntityImportCandidate[] = rows.map((row) => ({
      ...row,
      imageUrl: row.imageUrl ?? undefined,
      narratorScope: resolveNarratorScopeForWrite(
        req.user!,
        row.kind,
        row.narratorScope,
        row.downloadCategory,
      ),
      visibility: 'draft',
    }))

    if (req.query.preview === '1') {
      const previewSummary = await applyComplementaryEntityImport(candidates, {
        mode,
        ownerEmail: req.user!.email,
        canManage: (item) => canManageEntity(item, req.user!),
        previewOnly: true,
      })
      res.json({
        preview: true,
        mode: previewSummary.mode,
        create: previewSummary.create,
        completed: previewSummary.completed,
        kept: previewSummary.kept,
        duplicate: previewSummary.duplicate,
        removed: previewSummary.removed,
        rejected: rejected.length,
        rejections: rejected,
        total: raw.length,
      })
      return
    }
    if (rejected.length) {
      res.status(400).json({
        ...errorPayload('VALIDATION_ERROR', 'Há linhas inválidas na importação. Use ?preview=1 antes de confirmar.', {
          requestId: req.requestId,
        }),
        rejected,
      })
      return
    }

    const applied = await applyComplementaryEntityImport(candidates, {
      mode,
      ownerEmail: req.user!.email,
      canManage: (item) => canManageEntity(item, req.user!),
      previewOnly: false,
      resolveCreate: async (candidate, id) => {
        const imageUrl = candidate.imageUrl
          ? await storeCatalogImage(
              catalogImageFolder(candidate),
              id,
              candidate.imageUrl,
              catalogImageIsPrivate(candidate) ? 'private' : 'public',
              undefined,
            )
          : undefined
        const fileUrl =
          candidate.kind === 'download' && candidate.fileUrl
            ? await storeCatalogDownloadFile(id, candidate.fileUrl, undefined, downloadStorageFolder(candidate))
            : validateNonDownloadFileUrl(candidate.fileUrl)
        return {
          ...candidate,
          imageUrl,
          fileUrl,
          visibility: 'draft',
        }
      },
    })
    res.status(201).json({
      imported: applied.create,
      completed: applied.completed,
      kept: applied.kept,
      skipped: applied.kept,
      removed: applied.removed,
      items: applied.items,
    })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/entities/sync-from-database', requireAdmin, async (_req, res, next) => {
  try {
    await hydrateEntitiesFromDatabase()
    res.json({ ok: true })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/entities/:id', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const body = entitySchema.partial().parse(req.body)
    const current = getEntity(req.params.id)
    if (!current) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Registro não encontrado', { requestId: req.requestId }))
      return
    }
    if (!canEditEntity(current, req.user!)) {
      res.status(403).json(errorPayload('FORBIDDEN', 'Sem permissão para alterar este item.', { requestId: req.requestId }))
      return
    }
    const { imageUrl: rawImageUrl, ...restBody } = body
    const patch: Partial<Omit<typeof current, 'id' | 'createdAt'>> = { ...restBody }
    if (body.narratorScope !== undefined) {
      patch.narratorScope = resolveNarratorScopeForWrite(
        req.user!,
        current.kind,
        body.narratorScope,
        body.downloadCategory ?? current.downloadCategory,
      )
    }
    if (rawImageUrl !== undefined) {
      if (rawImageUrl === null || rawImageUrl === '') {
        patch.imageUrl = undefined
      } else {
        const nextKind = { ...current, ...restBody }
        patch.imageUrl = await storeCatalogImage(
          catalogImageFolder(nextKind),
          current.id,
          rawImageUrl,
          catalogImageIsPrivate(nextKind) ? 'private' : 'public',
          current.imageUrl,
        )
      }
    }
    if (body.fileUrl !== undefined) {
      const nextKind = { ...current, ...restBody }
      if (nextKind.kind === 'download') {
        patch.fileUrl = await storeCatalogDownloadFile(
          current.id,
          body.fileUrl,
          current.fileUrl,
          downloadStorageFolder(nextKind),
        )
      } else {
        patch.fileUrl = validateNonDownloadFileUrl(body.fileUrl)
      }
    }
    const updated = await updateEntity(req.params.id, patch)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Registro não encontrado', { requestId: req.requestId }))
      return
    }
    if (rawImageUrl !== undefined && current.imageUrl && current.imageUrl !== updated.imageUrl) {
      void deleteStoredMedia(current.imageUrl, { allowedBuckets: [CATALOG_BUCKET, PRIVATE_BUCKET] })
    }
    if (body.fileUrl !== undefined && current.fileUrl && current.fileUrl !== updated.fileUrl) {
      void deleteStoredMedia(current.fileUrl, { allowedBuckets: [CATALOG_BUCKET, PRIVATE_BUCKET] })
    }
    res.json((await withReadableImages([updated]))[0])
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/entities/:id/publish', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const current = getEntity(req.params.id)
    if (!current) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Registro não encontrado', { requestId: req.requestId }))
      return
    }
    if (!canEditEntity(current, req.user!)) {
      res.status(403).json(errorPayload('FORBIDDEN', 'Sem permissão para publicar este item.', { requestId: req.requestId }))
      return
    }
    const updated = await publishEntity(req.params.id)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Registro não encontrado', { requestId: req.requestId }))
      return
    }
    if (updated.kind === 'equipment' || updated.kind === 'consumable') {
      publishGlobalShopEvent({ entityId: updated.id })
    }
    res.json((await withReadableImages([updated]))[0])
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/entities/:id', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const current = getEntity(req.params.id)
    if (!current) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Registro não encontrado', { requestId: req.requestId }))
      return
    }
    if (!canEditEntity(current, req.user!)) {
      res.status(403).json(errorPayload('FORBIDDEN', 'Sem permissão para excluir este item.', { requestId: req.requestId }))
      return
    }
    await deleteEntity(req.params.id)
    void deleteStoredMedia(current.imageUrl, { allowedBuckets: [CATALOG_BUCKET, PRIVATE_BUCKET] })
    void deleteStoredMedia(current.fileUrl, { allowedBuckets: [CATALOG_BUCKET, PRIVATE_BUCKET] })
    res.status(204).send()
  } catch (e) {
    next(e)
  }
})

const handoutSchema = z.object({
  title: z.string().min(1).max(200),
  narrativeSummary: z.string().max(20_000).default(''),
  npcIds: z.array(z.string()).default([]),
  monstersSlain: z
    .array(
      z.object({
        entityId: z.string(),
        name: z.string(),
        statsText: z.string().optional(),
      }),
    )
    .default([]),
  participants: z
    .array(
      z.object({
        displayName: z.string(),
        characterName: z.string(),
        rewards: z.array(
          z.object({
            type: z.enum(['equipment', 'consumable', 'currency', 'xp']),
            label: z.string(),
            entityId: z.string().optional(),
            gold: z.number().int().min(0).optional(),
            silver: z.number().int().min(0).optional(),
            xp: z.number().int().min(1).max(250).optional(),
          }),
        ),
      }),
    )
    .default([]),
  missions: z
    .array(
      z.object({
        title: z.string(),
        priority: z.enum(['baixa', 'media', 'alta']),
      }),
    )
    .default([]),
})

adminChronicleRouter.get('/handouts', (req, res) => {
  const rows = listHandouts(true).filter((h) => {
    if (req.user!.role === 'admin') return true
    if (!h.scheduledSessionId) return Boolean(h.narratorEmail) && h.narratorEmail!.toLowerCase() === req.user!.email.toLowerCase()
    return isSessionManager(h.scheduledSessionId, req.user!)
  })
  res.json(rows)
})

adminChronicleRouter.post('/handouts', async (req, res, next) => {
  try {
    const body = handoutSchema.parse(req.body)
    res.status(201).json(await createHandout({ ...body, narratorEmail: req.user!.email }))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/handouts/:id', async (req, res, next) => {
  try {
    const existing = getHandout(req.params.id)
    if (!existing) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Handout não encontrado', { requestId: req.requestId }))
      return
    }
    if (existing.scheduledSessionId) {
      requireSessionManager(existing.scheduledSessionId, req.user!)
    } else if (
      req.user!.role !== 'admin' &&
      (!existing.narratorEmail || existing.narratorEmail.toLowerCase() !== req.user!.email.toLowerCase())
    ) {
      res.status(403).json(errorPayload('FORBIDDEN', 'Sem permissão neste handout.', { requestId: req.requestId }))
      return
    }
    const patch = handoutSchema
      .partial()
      .extend({
        status: z.enum(['pending_close', 'closed']).optional(),
        publishedToPlayers: z.boolean().optional(),
        restMode: z.boolean().optional(),
        narratorWhisper: z.string().max(4000).optional(),
        chronicleAmbience: z
          .object({
            environment: z.string(),
            climate: z.string(),
            moon: z.string(),
            atmosphere: z.string(),
          })
          .optional(),
      })
      .parse(req.body)
    const updated = await updateHandout(req.params.id, patch)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Handout não encontrado', { requestId: req.requestId }))
      return
    }
    res.json(updated)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/handouts/:id', (req, res, next) => {
  try {
    const row = getHandout(req.params.id)
    if (!row) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Handout não encontrado', { requestId: req.requestId }))
      return
    }
    if (row.scheduledSessionId) {
      requireSessionManager(row.scheduledSessionId, req.user!)
    } else if (
      req.user!.role !== 'admin' &&
      (!row.narratorEmail || row.narratorEmail.toLowerCase() !== req.user!.email.toLowerCase())
    ) {
      res.status(403).json(errorPayload('FORBIDDEN', 'Sem permissão neste handout.', { requestId: req.requestId }))
      return
    }
    res.json(row)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/scheduled-sessions', (req, res) => {
  res.json(listScheduledSessionsForManager(req.user!).map(toNarratorSessionDTO))
})

adminChronicleRouter.get('/live-mesas', (req, res) => {
  res.json(listLiveMesasForNarrator(req.user!))
})

adminChronicleRouter.post('/scheduled-sessions/:sessionId/join-co-narrator', async (req, res, next) => {
  try {
    const key = `co-narrator:${req.user!.email.toLowerCase()}`
    const rate = await checkSharedRateLimit(key, 15 * 60_000, 10)
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = z.object({ accessCode: z.string().max(32).optional().default('') }).parse(req.body ?? {})
    const result = await joinSessionAsCoNarrator(req.params.sessionId, req.user!, body.accessCode)
    if (!result.ok) {
      const status =
        result.reason === 'bad_code' || result.reason === 'co_narrator_disabled'
          ? 403
          : result.reason === 'closed'
            ? 409
            : 404
      const message =
        result.reason === 'bad_code'
          ? 'Código da mesa inválido.'
          : result.reason === 'co_narrator_disabled'
            ? 'O narrador principal não liberou entrada de narrador secundário nesta mesa.'
            : result.reason === 'closed'
              ? 'Esta mesa já foi encerrada.'
              : 'Mesa não encontrada.'
      res.status(status).json(
        errorPayload(
          status === 403 ? 'FORBIDDEN' : status === 409 ? 'CONFLICT' : 'NOT_FOUND',
          message,
          { requestId: req.requestId },
        ),
      )
      return
    }
    await resetSharedRateLimit(key)
    res.json(toNarratorSessionDTO(result.session))
  } catch (e) {
    next(e)
  }
})

const sessionTableMetaSchema = z.object({
  rpgTitle: z.string().max(200).optional().default(''),
  campaignName: z.string().max(120).optional().default(''),
  sessionLabel: z.string().max(120).optional().default(''),
  arcTitle: z.string().max(200).optional().default(''),
  missionTitle: z.string().max(200).optional().default(''),
  playerGroup: z.string().max(120).optional().default(''),
  targetDuration: z.string().max(80).optional().default(''),
  recommendedLevels: z.string().max(120).optional().default(''),
  sessionOrdinal: z.number().optional(),
})

const scheduledSchema = z.object({
  title: z.string().min(1).max(200),
  scheduledAt: z
    .string()
    .trim()
    .min(1)
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Data/hora da sessão inválida.'),
  timeZone: z.string().trim().min(1).max(80).optional(),
  chronicleName: z.string().min(1).max(120).optional(),
  tableMeta: sessionTableMetaSchema.optional(),
  listing: z.enum(['public', 'private']).optional(),
  modalidade: z.enum(['online', 'presencial']).optional().default('online'),
  allowCoNarrator: z.boolean().optional(),
  operationId: z.string().trim().min(4).max(160).optional(),
  validateFutureAndConflict: z.boolean().optional(),
})

const patchScheduledSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  scheduledAt: z
    .string()
    .trim()
    .min(1)
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Data/hora da sessão inválida.')
    .optional(),
  timeZone: z.string().trim().min(1).max(80).optional(),
  chronicleName: z.string().min(1).max(120).optional(),
  tableMeta: sessionTableMetaSchema.optional(),
  listing: z.enum(['public', 'private']).optional(),
  modalidade: z.enum(['online', 'presencial']).optional(),
  allowCoNarrator: z.boolean().optional(),
})

adminChronicleRouter.post('/scheduled-sessions', async (req, res, next) => {
  try {
    const body = scheduledSchema.parse(req.body)
    const tableMeta = body.tableMeta
      ? {
          rpgTitle: body.tableMeta.rpgTitle,
          campaignName: body.tableMeta.campaignName,
          sessionLabel: body.tableMeta.sessionLabel,
          arcTitle: body.tableMeta.arcTitle,
          missionTitle: body.tableMeta.missionTitle,
          playerGroup: body.tableMeta.playerGroup,
          targetDuration: body.tableMeta.targetDuration,
          recommendedLevels: body.tableMeta.recommendedLevels,
          sessionOrdinal: body.tableMeta.sessionOrdinal,
        }
      : undefined
    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: body.operationId,
      kind: 'schedule-session',
      requestPayload: {
        title: body.title,
        scheduledAt: body.scheduledAt,
        timeZone: body.timeZone ?? null,
        chronicleName: body.chronicleName ?? null,
        listing: body.listing ?? 'private',
        modalidade: body.modalidade,
      },
      execute: async () => {
        const created = await createScheduledSession({
          title: body.title,
          scheduledAt: body.scheduledAt,
          timeZone: body.timeZone,
          chronicleName: body.chronicleName,
          tableMeta,
          narratorEmail: req.user!.email,
          listing: body.listing,
          modalidade: body.modalidade,
          allowCoNarrator: body.allowCoNarrator,
          validateFutureAndConflict: body.validateFutureAndConflict,
        })
        return { status: 201, body: toNarratorSessionDTO(created) }
      },
    })
    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/scheduled-sessions/:sessionId', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = patchScheduledSchema.parse(req.body)
    const tableMeta = body.tableMeta
      ? {
          rpgTitle: body.tableMeta.rpgTitle,
          campaignName: body.tableMeta.campaignName,
          sessionLabel: body.tableMeta.sessionLabel,
          arcTitle: body.tableMeta.arcTitle,
          missionTitle: body.tableMeta.missionTitle,
          playerGroup: body.tableMeta.playerGroup,
          targetDuration: body.tableMeta.targetDuration,
          recommendedLevels: body.tableMeta.recommendedLevels,
          sessionOrdinal: body.tableMeta.sessionOrdinal,
        }
      : undefined
    const nextRow = await updateScheduledSession(req.params.sessionId, {
      ...body,
      tableMeta,
    })
    res.json(nextRow ? toNarratorSessionDTO(nextRow) : null)
  } catch (e) {
    next(e)
  }
})

/** R39: "Registrar sessão realizada" — encontro presencial passado sem agendamento prévio (não abre sala virtual). */
adminChronicleRouter.post('/scheduled-sessions/retroactive-presencial', async (req, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().trim().min(1).max(200),
        chronicleName: z.string().trim().min(1).max(120),
        occurredAt: z.string().trim().min(1),
        listing: z.enum(['public', 'private']).optional(),
        tableMeta: sessionTableMetaSchema.optional(),
        effectiveParticipants: z
          .array(
            z.object({
              participantEmail: z.string().email().optional(),
              participantId: z.string().max(120).optional(),
              displayName: z.string().trim().min(1).max(120),
              characterId: z.string().trim().min(1).max(160),
              characterName: z.string().trim().min(1).max(160),
              role: z.enum(['player', 'spectator']).optional(),
              attended: z.boolean().optional(),
            }),
          )
          .min(1)
          .max(40),
      })
      .parse(req.body ?? {})

    const resolvedEffectiveParticipants = body.effectiveParticipants.map((p) => ({
      ...p,
      participantEmail: resolveEffectiveParticipantEmail(req.user!, p),
    }))

    const created = await createRetroactivePresencialSession({
      title: body.title,
      chronicleName: body.chronicleName,
      occurredAt: body.occurredAt,
      narratorEmail: req.user!.email,
      listing: body.listing,
      tableMeta: body.tableMeta,
      effectiveParticipants: resolvedEffectiveParticipants,
    })
    res.status(201).json(toNarratorSessionDTO(created))
  } catch (e) {
    next(e)
  }
})

/** R38: Define participantes efetivos da sessão (suporta presencial sem login do jogador). */
adminChronicleRouter.put('/scheduled-sessions/:sessionId/effective-participants', async (req, res, next) => {
  try {
    const body = z
      .object({
        participants: z
          .array(
            z.object({
              participantEmail: z.string().email().optional(),
              participantId: z.string().max(120).optional(),
              displayName: z.string().trim().min(1).max(120),
              characterId: z.string().trim().min(1).max(160),
              characterName: z.string().trim().min(1).max(160),
              role: z.enum(['player', 'spectator']).optional(),
              attended: z.boolean().optional(),
              joinedAt: z.string().optional(),
              leftAt: z.string().nullable().optional(),
            }),
          )
          .max(60),
      })
      .parse(req.body ?? {})
    const resolvedParticipants = body.participants.map((p) => ({
      ...p,
      participantEmail: resolveEffectiveParticipantEmail(req.user!, p),
    }))
    const updated = await setSessionEffectiveParticipants(req.params.sessionId, req.user!, resolvedParticipants)
    res.json(toNarratorSessionDTO(updated))
  } catch (e) {
    next(e)
  }
})

const presencialEntrySchema = z.object({
  characterId: z.string().trim().min(1).max(160),
  resources: z
    .object({
      hpFinal: z.number().int().min(0).max(9999).nullable().optional(),
      hpDelta: z.number().int().min(-9999).max(9999).nullable().optional(),
      bloodFinal: z.number().int().min(0).max(999).nullable().optional(),
      bloodDelta: z.number().int().min(-999).max(999).nullable().optional(),
      willFinal: z.number().int().min(0).max(999).nullable().optional(),
      willDelta: z.number().int().min(-999).max(999).nullable().optional(),
      manaFinal: z.number().int().min(0).max(999).nullable().optional(),
      manaDelta: z.number().int().min(-999).max(999).nullable().optional(),
      dreamEssenceFinal: z.number().int().min(0).max(999).nullable().optional(),
      dreamEssenceDelta: z.number().int().min(-999).max(999).nullable().optional(),
      note: z.string().max(400).optional(),
    })
    .optional(),
  conditions: z
    .array(
      z.object({
        action: z.enum(['add', 'remove']),
        name: z.string().trim().min(1).max(120),
        effectText: z.string().max(400).optional(),
        remainingTurns: z.number().int().min(0).max(999).nullable().optional(),
      }),
    )
    .max(30)
    .optional(),
  missions: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        status: z.enum(['progress', 'completed', 'failed']),
        note: z.string().max(400).optional(),
      }),
    )
    .max(20)
    .optional(),
  xpGain: z.number().int().min(0).max(100_000).optional(),
  xpOrigin: z.string().max(240).optional(),
  currencyAdjustments: z
    .array(
      z.object({
        kind: z.enum(['reward', 'narrative_loss']),
        coin: z.enum(['gold', 'silver', 'copper']),
        amount: z.number().int().min(1).max(100_000),
        reason: z.string().trim().min(2).max(240),
      }),
    )
    .max(20)
    .optional(),
  inventoryChanges: z
    .array(
      z.object({
        id: z.string().max(120).optional(),
        action: z.enum(['espolio', 'recompensa', 'consumo', 'perda', 'desgaste', 'equipamento']),
        itemId: z.string().max(160).nullable().optional(),
        entityId: z.string().max(160).nullable().optional(),
        itemName: z.string().trim().min(1).max(180),
        quantity: z.number().int().min(1).max(999).default(1),
        origin: z.string().trim().min(1).max(240),
        justification: z.string().max(240).optional(),
        alreadyReflectedInFinalResources: z.boolean().optional(),
        durabilityDelta: z.number().int().min(-100).max(100).optional(),
        equipState: z.boolean().optional(),
        pendingCatalogReview: z.boolean().optional(),
        resolvedCategory: z
          .enum(['weapon', 'armor', 'elixir', 'food', 'ritual', 'material', 'trinket', 'other'])
          .optional(),
        resolvedRarity: z.enum(['comum', 'incomum', 'raro', 'ancestral', 'proibido']).optional(),
        resolvedWeightKg: z.number().min(0).max(500).optional(),
        resolvedDefenseBonus: z.number().int().min(-10).max(30).optional(),
        resolvedDescription: z.string().max(600).optional(),
      }),
    )
    .max(40)
    .optional(),
  notes: z.string().max(1000).optional(),
})

/** R39/R41/R42: Consultar registro pós-sessão presencial (Antes | Ocorrência | Depois + recibos). */
adminChronicleRouter.get('/sessions/:sessionId/presencial-record', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const data = await getOrInitPresencialRecord(req.params.sessionId)
    res.json(data)
  } catch (e) {
    next(e)
  }
})

/** R39/R41/R42: Salvar rascunho de resultados presenciais (não altera ficha oficial). */
adminChronicleRouter.put('/sessions/:sessionId/presencial-record', async (req, res, next) => {
  try {
    const body = z.object({ entries: z.array(presencialEntrySchema).min(1).max(40) }).parse(req.body ?? {})
    const data = await saveNarratorPresencialDraft({
      sessionId: req.params.sessionId,
      user: req.user!,
      entries: body.entries,
    })
    res.json(data)
  } catch (e) {
    next(e)
  }
})

/** R39: Devolver proposta presencial ao jogador para ajuste. */
adminChronicleRouter.post('/sessions/:sessionId/presencial-record/return', async (req, res, next) => {
  try {
    const body = z
      .object({
        reason: z.string().trim().min(2).max(400),
        characterId: z.string().trim().min(1).max(160).optional(),
      })
      .parse(req.body ?? {})
    const record = await returnPresencialForAdjustment({
      sessionId: req.params.sessionId,
      user: req.user!,
      reason: body.reason,
      characterId: body.characterId,
    })
    res.json({ record })
  } catch (e) {
    next(e)
  }
})

/** R44: Confirmar resultados presenciais com verificação de conflito de versão e recibo idempotente. */
adminChronicleRouter.post('/sessions/:sessionId/presencial-record/confirm', async (req, res, next) => {
  try {
    const body = z
      .object({
        recordVersion: z.number().int().min(1).optional(),
        acknowledgeConflicts: z.boolean().optional(),
        reason: z.string().max(400).optional(),
      })
      .parse(req.body ?? {})
    const result = await confirmPresencialResults({
      sessionId: req.params.sessionId,
      user: req.user!,
      recordVersion: body.recordVersion,
      acknowledgeConflicts: body.acknowledgeConflicts,
      reason: body.reason,
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

/** R44: Retificação pós-confirmação vinculada ao recibo original (justificativa obrigatória + somente o delta). */
adminChronicleRouter.post('/sessions/:sessionId/presencial-record/rectify', async (req, res, next) => {
  try {
    const body = z
      .object({
        originalReceiptId: z.string().trim().min(1).max(160),
        justification: z.string().trim().min(4).max(500),
        delta: z.object({
          hpDelta: z.number().int().min(-9999).max(9999).optional(),
          xpDelta: z.number().int().min(0).max(100_000).optional(),
          currencyAdjustments: presencialEntrySchema.shape.currencyAdjustments,
          inventoryChanges: presencialEntrySchema.shape.inventoryChanges,
        }),
      })
      .parse(req.body ?? {})
    const result = await rectifyPresencialResult({
      sessionId: req.params.sessionId,
      user: req.user!,
      originalReceiptId: body.originalReceiptId,
      justification: body.justification,
      delta: body.delta,
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/scheduled-sessions/:sessionId/rotate-code', async (req, res, next) => {
  try {
    const updated = await rotateSessionAccessCode(req.params.sessionId, req.user!)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.json({ accessCode: updated.accessCode, session: toNarratorSessionDTO(updated) })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/scheduled-sessions/:sessionId', async (req, res, next) => {
  try {
    const result = await deleteScheduledSession(req.params.sessionId, req.user!)
    if (!result.ok) {
      if (result.reason === 'open') {
        res.status(409).json(
          errorPayload('CONFLICT', 'Encerre a mesa ao vivo antes de excluí-la.', { requestId: req.requestId }),
        )
        return
      }
      res.status(result.reason === 'forbidden' ? 403 : 404).json(
        errorPayload(
          result.reason === 'forbidden' ? 'FORBIDDEN' : 'NOT_FOUND',
          result.reason === 'forbidden' ? 'Sem permissão nesta mesa' : 'Mesa não encontrada',
          { requestId: req.requestId },
        ),
      )
      return
    }
    await Promise.all([
      forgetSecretsForSession(req.params.sessionId),
      forgetRollsForSession(req.params.sessionId),
    ])
    res.status(204).end()
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/scheduled-sessions/:sessionId/reschedule', async (req, res, next) => {
  try {
    const result = await rescheduleSameTable(req.params.sessionId, req.user!)
    if (!result.ok) {
      const message =
        result.reason === 'forbidden'
          ? 'Sem permissão nesta mesa'
          : result.reason === 'not_closed'
            ? 'Só uma mesa encerrada pode ser remarcada.'
            : 'Mesa não encontrada'
      const status = result.reason === 'forbidden' ? 403 : result.reason === 'not_closed' ? 409 : 404
      const code = status === 403 ? 'FORBIDDEN' : status === 409 ? 'CONFLICT' : 'NOT_FOUND'
      res.status(status).json(errorPayload(code, message, { requestId: req.requestId }))
      return
    }
    res.status(201).json(toNarratorSessionDTO(result.session))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/scheduled-sessions/:sessionId/open', async (req, res, next) => {
  try {
    const result = await openScheduledSession(req.params.sessionId, req.user!)
    if (!result.ok) {
      if (result.reason === 'presencial_no_virtual_table') {
        res.status(409).json(
          errorPayload(
            'PRESENCIAL_NO_VIRTUAL_TABLE',
            'Sessões presenciais não abrem sala virtual ao vivo. Use o registro pós-sessão presencial.',
            { requestId: req.requestId },
          ),
        )
        return
      }
      if (result.reason === 'modality_required') {
        res.status(409).json(
          errorPayload(
            'MODALITY_REQUIRED',
            'Defina se esta sessão é Online ou Presencial antes de abrir a sala virtual.',
            { requestId: req.requestId },
          ),
        )
        return
      }
      const message =
        result.reason === 'forbidden'
          ? 'Sem permissão nesta mesa'
          : result.reason === 'closed'
            ? 'Mesa encerrada. Remarque uma nova sessão nesta mesa.'
            : 'Mesa não encontrada'
      const status = result.reason === 'forbidden' ? 403 : result.reason === 'closed' ? 409 : 404
      const code = status === 403 ? 'FORBIDDEN' : status === 409 ? 'CONFLICT' : 'NOT_FOUND'
      res.status(status).json(errorPayload(code, message, { requestId: req.requestId }))
      return
    }
    res.json(toNarratorSessionDTO(result.session))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/scheduled-sessions/:sessionId/close', async (req, res, next) => {
  try {
    const result = await closeScheduledSession(req.params.sessionId, req.user!)
    if (!result.ok) {
      res.status(result.reason === 'forbidden' ? 403 : 404).json(
        errorPayload(
          result.reason === 'forbidden' ? 'FORBIDDEN' : 'NOT_FOUND',
          result.reason === 'forbidden' ? 'Sem permissão nesta mesa' : 'Mesa não encontrada',
          { requestId: req.requestId },
        ),
      )
      return
    }
    res.json(toNarratorSessionDTO(result.session))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/scheduled-sessions/:sessionId/handout', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const row = await ensureHandoutForScheduledSession(req.params.sessionId)
    if (!row) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.json(row)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/scheduled-sessions/:sessionId/handout/narrative', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const { narrativeSummary } = z.object({ narrativeSummary: z.string().max(20_000) }).parse(req.body)
    const updated = await patchMesaHandoutNarrative(req.params.sessionId, narrativeSummary)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Handout da mesa não encontrado', { requestId: req.requestId }))
      return
    }
    res.json(updated)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/scheduled-sessions/:sessionId/handout/whisper', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const { narratorWhisper } = z.object({ narratorWhisper: z.string().max(4000) }).parse(req.body)
    const updated = await patchMesaHandoutWhisper(req.params.sessionId, narratorWhisper)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Handout da mesa não encontrado', { requestId: req.requestId }))
      return
    }
    res.json(updated)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/scheduled-sessions/:sessionId/actions', (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const limit = z.coerce.number().int().min(1).max(200).optional().parse(req.query.limit)
    res.json(listSessionActions(req.params.sessionId, limit ?? 80))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/scheduled-sessions/:sessionId/scene-threats', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    requireSessionManager(req.params.sessionId, req.user!)
    const { entityId } = z.object({ entityId: z.string().min(1) }).parse(req.body)
    const result = await addSceneThreat(req.params.sessionId, entityId, req.user!)
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        res.status(403).json(
          errorPayload('FORBIDDEN', 'Somente o mestre que abriu esta mesa pode adicionar ameaças.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      if (result.reason === 'bad_entity') {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', 'Selecione um monstro válido do bestiário.', { requestId: req.requestId }),
        )
        return
      }
      res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.status(201).json(result.handout)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/scheduled-sessions/:sessionId/scene-threats/:threatId', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        hpDelta: z.number().int().optional(),
        manaDelta: z.number().int().optional(),
      })
      .parse(req.body)
    const result = await applySceneThreatDelta(req.params.sessionId, req.params.threatId, req.user!, body)
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        res.status(403).json(
          errorPayload('FORBIDDEN', 'Somente o mestre que abriu esta mesa pode alterar ameaças.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      res.status(404).json(errorPayload('NOT_FOUND', 'Ameaça ou mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.json(result.handout)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/scheduled-sessions/:sessionId/scene-threats/:threatId', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const result = await removeSceneThreat(req.params.sessionId, req.params.threatId, req.user!)
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        res.status(403).json(
          errorPayload('FORBIDDEN', 'Somente o mestre que abriu esta mesa pode remover ameaças.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      res.status(404).json(errorPayload('NOT_FOUND', 'Ameaça ou mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.json(result.handout)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/scheduled-sessions/:sessionId/scene-npcs', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        entityId: z.string().min(1),
        narrativeRole: z.enum(['social', 'quest_giver', 'combatant']).optional(),
        attitude: z.enum(['amigavel', 'indiferente', 'hostil']).optional(),
        combatAlignment: z.enum(['ally', 'neutral', 'enemy']).optional(),
        services: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
      })
      .parse(req.body)
    const result = await addSceneNpc(req.params.sessionId, body.entityId, req.user!, {
      narrativeRole: body.narrativeRole,
      attitude: body.attitude,
      combatAlignment: body.combatAlignment,
      services: body.services,
    })
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        res.status(403).json(
          errorPayload('FORBIDDEN', 'Somente o mestre que abriu esta mesa pode adicionar NPCs.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      if (result.reason === 'bad_entity') {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', 'Selecione um NPC válido do acervo.', { requestId: req.requestId }),
        )
        return
      }
      res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.status(201).json(result.handout)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/scheduled-sessions/:sessionId/scene-npcs/:npcId', async (req, res, next) => {
  try {
    const body = z
      .object({
        narrativeRole: z.enum(['social', 'quest_giver', 'combatant']).optional(),
        attitude: z.enum(['amigavel', 'indiferente', 'hostil']).optional(),
        combatAlignment: z.enum(['ally', 'neutral', 'enemy']).nullable().optional(),
        services: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
        privateNotes: z.string().max(4000).optional(),
      })
      .parse(req.body ?? {})
    const result = await updateSceneNpcRole(req.params.sessionId, req.params.npcId, req.user!, body)
    res.json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/npc-missions', async (req, res, next) => {
  try {
    const body = z
      .object({
        npcId: z.string().trim().max(160).optional(),
        npcName: z.string().trim().max(120).optional(),
        title: z.string().trim().min(2).max(180),
        objective: z.string().trim().max(400).optional(),
        description: z.string().trim().min(2).max(2000),
        difficulty: z.string().trim().max(80).optional(),
        deadlineText: z.string().trim().max(120).optional(),
        rewardSummary: z.string().trim().max(400).optional(),
        rewardXp: z.number().int().min(0).max(5000).optional(),
        rewardBronze: z.number().int().min(0).max(100_000).optional(),
        rewardSilver: z.number().int().min(0).max(10_000).optional(),
        rewardGold: z.number().int().min(0).max(1_000).optional(),
        rewardDiscountFamily: z.enum(CRAFT_DISCOUNT_ELIGIBLE_FAMILIES).optional(),
        rewardDiscountBasePercent: z
          .number()
          .int()
          .min(CRAFT_DISCOUNT_BASE_PERCENT)
          .max(CRAFT_DISCOUNT_MAX_PERCENT)
          .optional(),
        rewardDiscountAffinity: z.number().int().min(0).max(CRAFT_DISCOUNT_MAX_AFFINITY).optional(),
        targetCharacterIds: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
      })
      .parse(req.body ?? {})
    const result = await offerNpcMission(req.params.sessionId, req.user!, body)
    res.status(201).json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/npc-missions/:missionId/complete', async (req, res, next) => {
  try {
    const body = z
      .object({
        characterIds: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
      })
      .optional()
      .parse(req.body && Object.keys(req.body as object).length ? req.body : undefined)
    const result = await completeNpcMission(req.params.sessionId, req.user!, req.params.missionId, body)
    res.json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/theater', async (req, res, next) => {
  try {
    const body = z
      .object({
        draftText: z.string().max(20_000).optional(),
        privateNotes: z.string().max(20_000).optional(),
        publish: z.boolean().optional(),
      })
      .parse(req.body ?? {})
    const result = await publishTheaterScene(req.params.sessionId, req.user!, body)
    res.json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/character-stats', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        characterId: z.string().trim().min(1).max(160),
        changes: z.record(z.string(), z.number().int().min(0).max(10)),
        reason: z.string().trim().min(3).max(400),
      })
      .parse(req.body ?? {})
    const seat = openSeats(req.params.sessionId).find((s) => s.characterId === body.characterId)
    if (!seat) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não está sentado nesta mesa.', { requestId: req.requestId }))
      return
    }
    const result = await adjustCharacterNarratorStats({
      email: seat.email,
      characterId: seat.characterId,
      updates: body.changes,
      reason: body.reason,
      actorEmail: req.user!.email,
      sessionId: req.params.sessionId,
    })
    await recordSessionAction({
      sessionId: req.params.sessionId,
      actorEmail: req.user!.email,
      characterId: seat.characterId,
      characterName: seat.characterName,
      kind: 'system',
      summary: result.summary,
      detail: body.reason,
    }).catch(() => undefined)
    publishSessionEvent(req.params.sessionId, 'vitals_update', { characterId: seat.characterId })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/scheduled-sessions/:sessionId/scene-npcs/:npcId', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const result = await removeSceneNpc(req.params.sessionId, req.params.npcId, req.user!)
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        res.status(403).json(
          errorPayload('FORBIDDEN', 'Somente o mestre que abriu esta mesa pode remover NPCs.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      res.status(404).json(errorPayload('NOT_FOUND', 'NPC ou mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.json(result.handout)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/scheduled-sessions/:sessionId/handout/ambience', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        environment: z.string().max(120).optional(),
        climate: z.string().max(120).optional(),
        moon: z.string().max(120).optional(),
        atmosphere: z.string().max(120).optional(),
      })
      .parse(req.body)
    const result = await patchMesaAmbience(req.params.sessionId, body, req.user!)
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        res.status(403).json(
          errorPayload('FORBIDDEN', 'Somente o mestre que abriu esta mesa pode alterar a governança.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.json(result.handout)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/scheduled-sessions/:sessionId/handout/rest-mode', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const { restMode } = z.object({ restMode: z.boolean() }).parse(req.body)
    const result = await setMesaRestMode(req.params.sessionId, restMode, req.user!)
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        res.status(403).json(
          errorPayload('FORBIDDEN', 'Somente o mestre que abriu esta mesa pode alterar o descanso.', {
            requestId: req.requestId,
          }),
        )
        return
      }
      res.status(404).json(errorPayload('NOT_FOUND', 'Mesa não encontrada', { requestId: req.requestId }))
      return
    }
    res.json(result.handout)
  } catch (e) {
    next(e)
  }
})

/** Concede XP real ao personagem do assento na mesa (+ registro no handout) de forma idempotente. */
adminChronicleRouter.post('/award-xp', async (req, res, next) => {
  try {
    const body = z
      .object({
        sessionId: z.string().min(1),
        participantDisplayName: z.string().min(1),
        characterId: z.string().min(1).optional(),
        playerId: z.string().min(1).optional(),
        amount: z.number().int().min(1).max(250),
        operationId: z.string().trim().min(4).max(160).optional(),
      })
      .parse(req.body)

    const session = requireSessionManager(body.sessionId, req.user!)
    assertOnlineVirtualSession(session)
    if (session.status === 'closed') {
      res.status(409).json(
        errorPayload('CONFLICT', 'Não é possível conceder XP em mesa encerrada.', { requestId: req.requestId }),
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
      res.status(404).json(
        errorPayload('NOT_FOUND', 'Participante sem assento na mesa. O jogador precisa entrar com personagem.', {
          requestId: req.requestId,
        }),
      )
      return
    }

    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: body.operationId,
      kind: 'award-xp',
      requestPayload: {
        sessionId: body.sessionId,
        participantDisplayName: body.participantDisplayName.trim().toLowerCase(),
        amount: body.amount,
      },
      execute: async () => {
        const beforeChar = getProfile(seat.email)?.characters.find((c) => c.id === seat.characterId)
        const xpSnapshot = beforeChar
          ? {
              level: beforeChar.level,
              xp: { ...beforeChar.xp },
              hp: { ...beforeChar.hp },
              ...(beforeChar.mana ? { mana: { ...beforeChar.mana } } : {}),
            }
          : null
        const updated = await applyCharacterXp(seat.email, seat.characterId, body.amount, {
          actorEmail: req.user!.email,
          sessionId: body.sessionId,
        })
        if (!updated) {
          return {
            status: 404,
            body: errorPayload('NOT_FOUND', 'Personagem do participante não encontrado', {
              requestId: req.requestId,
            }),
          }
        }
        if (xpSnapshot) {
          await pushSessionUndoEntry(body.sessionId, {
            actorEmail: req.user!.email,
            label: `+${body.amount} XP para ${seat.characterName}`,
            kind: 'xp_grant',
            payload: {
              email: seat.email,
              characterId: seat.characterId,
              snapshot: xpSnapshot,
            },
          })
        }
        publishSessionEvent(body.sessionId, 'vitals_update', { characterId: seat.characterId })

        const handout = await ensureHandoutForScheduledSession(body.sessionId)
        if (handout) {
          const participants = handout.participants.map((p) => {
            if (p.displayName.trim().toLowerCase() !== body.participantDisplayName.trim().toLowerCase()) {
              return p
            }
            return {
              ...p,
              rewards: [
                ...p.rewards,
                { type: 'xp' as const, label: `+${body.amount} XP`, xp: body.amount },
              ],
            }
          })
          const hasParticipant = participants.some(
            (p) => p.displayName.trim().toLowerCase() === body.participantDisplayName.trim().toLowerCase(),
          )
          const nextParticipants = hasParticipant
            ? participants
            : [
                ...participants,
                {
                  displayName: seat.displayName,
                  characterName: seat.characterName,
                  rewards: [{ type: 'xp' as const, label: `+${body.amount} XP`, xp: body.amount }],
                },
              ]
          await updateHandout(handout.id, { participants: nextParticipants })
        }

        return { status: 200, body: updated as unknown as Record<string, unknown> }
      },
    })

    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

function resolvePlayerEmailParam(param: string): string {
  const raw = param.trim()
  const byPublicId = listProfiles().find((p) => publicPlayerId(p.email) === raw)
  return byPublicId ? byPublicId.email : raw
}

adminChronicleRouter.get('/character-reviews', (req, res) => {
  const isAdmin = req.user!.role === 'admin'
  const rows = listProfiles()
    .filter((profile) => canInspectPlayer(req.user!, profile.email))
    .flatMap((profile) =>
      profile.characters
        .filter((character) => character.approval || character.needsRuleReview || character.deceased)
        .map((character) => {
          const activeTable = findActiveTableForCharacter(profile.email, character.id)
          const isActiveInTable = Boolean(activeTable && activeTable.status === 'open')
          return {
            ...(isAdmin ? { email: profile.email } : {}),
            playerId: publicPlayerId(profile.email),
            displayName: profile.displayName,
            characterId: character.id,
            name: character.name,
            species: character.species,
            portraitUrl: character.portraitUrl ?? null,
            level: character.level,
            clan: character.clan ?? null,
            characterClass: character.characterClass ?? null,
            subclass: character.subclass ?? null,
            secondarySubclass: character.secondarySubclass ?? null,
            xp: character.xp ?? { current: 0, toNext: 25, total: 0 },
            hp: character.hp,
            vitals: character.vitals ?? null,
            mana: character.mana ?? null,
            blood: character.blood ?? null,
            will: character.will ?? null,
            dreamEssence: character.dreamEssence ?? null,
            balanceStats: character.balanceStats ?? {},
            specialties: character.identity?.specialties ?? {},
            createdSkills: character.createdSkills ?? [],
            inventory: character.inventory ?? [],
            craftSpecializations: character.identity?.craftSpecializations ?? [],
            craftName: character.identity?.craftName ?? null,
            effects: character.effects ?? [],
            identity: character.identity ?? null,
            unlockedSpeciesTraitTiers: character.unlockedSpeciesTraitTiers ?? [],
            churchFavors: character.churchFavors ?? [],
            wallet: getCourtWallet(profile.email, character.id),
            isActiveInTable,
            activeTableTitle: isActiveInTable ? activeTable!.title : null,
            activeTableSessionId: isActiveInTable ? activeTable!.sessionId : null,
            needsRuleReview: Boolean(character.needsRuleReview),
            ruleReviewNote: character.ruleReviewNote ?? null,
            sheetRevision: character.sheetRevision ?? 0,
            approval: character.approval,
            reviewNote: character.reviewNote ?? null,
            pendingUpdateRequest: character.pendingUpdateRequest ?? null,
            deceased: Boolean(character.deceased),
            deathSessionId: character.deathSessionId ?? null,
            deathDate: character.deathDate ?? null,
            successorCharacterName: character.successorCharacterName ?? null,
            inheritanceSummary: character.inheritanceSummary ?? null,
          }
        }),
    )
  rows.sort((a, b) => {
    const rank = (status: string | undefined) => (status === 'submitted' ? 0 : status === 'changes' ? 1 : 2)
    return rank(a.approval) - rank(b.approval) || a.displayName.localeCompare(b.displayName)
  })
  res.json(rows)
})

const masterDirectSheetUpdateSchema = z.object({
  operationId: z.string().trim().min(4).max(160).optional(),
  expectedRevision: z.number().int().min(0).optional(),
  xpGain: z.number().int().min(1).max(100_000).optional(),
  level: z.number().int().min(0).max(20).optional(),
  subclass: z.string().trim().max(120).nullable().optional(),
  secondarySubclass: z.string().trim().max(120).nullable().optional(),
  attributes: z
    .partialRecord(
      z.enum(OFFICIAL_ATTRIBUTE_KEYS as [OfficialAttributeKey, ...OfficialAttributeKey[]]),
      z.number().int().min(0).max(6),
    )
    .optional(),
  aptitudes: z.record(z.string().trim().min(1).max(80), z.number().int().min(0).max(5)).optional(),
  specialties: z.record(z.string().trim().min(1).max(80), z.array(z.string().trim().max(120)).max(20)).optional(),
  virtues: z
    .partialRecord(
      z.enum(['consciencia', 'autocontrole', 'coragem', 'nobreza', 'esperteza']),
      z.number().int().min(0).max(5),
    )
    .optional(),
  humanity: z.number().int().min(0).max(10).optional(),
  backgrounds: z
    .partialRecord(
      z.enum(['recursos', 'refugio', 'dominio', 'aliados', 'contatos', 'influencia', 'reputacao', 'mentor', 'criados']),
      z.number().int().min(0).max(5),
    )
    .optional(),
  craftEvolutions: z
    .array(
      z.object({
        craftKey: z.string().trim().min(1).max(120).optional(),
        craftName: z.string().trim().max(160).optional(),
        targetLevel: z.number().int().min(0).max(5).optional(),
        knowledgeDelta: z.number().int().min(0).max(100).optional(),
        unlockRecipeKey: z.string().trim().max(160).optional(),
        unlockRecipeName: z.string().trim().max(160).optional(),
        mentorName: z.string().trim().max(120).optional(),
      }),
    )
    .max(10)
    .optional(),
  skillAdditions: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        die: z.string().trim().min(1).max(40).default('1d6'),
        attribute: z.string().trim().min(1).max(80).default('Destreza'),
        attributeMod: z.number().int().min(-10).max(10).default(0),
        howItWorks: z.string().max(2000).default(''),
        description: z.string().max(2000).optional(),
        resourceName: z.string().trim().max(80).nullable().optional(),
        maxCharges: z.number().int().min(0).max(20).optional(),
        currentCharges: z.number().int().min(0).max(20).optional(),
        manaCost: z.number().int().min(0).max(100).optional(),
        bloodCost: z.number().int().min(0).max(10).optional(),
        origin: z.enum(['player', 'item', 'gm']).optional(),
      }),
    )
    .max(20)
    .optional(),
  skillUpdates: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(160),
        name: z.string().trim().min(1).max(120).optional(),
        die: z.string().trim().min(1).max(40).optional(),
        attribute: z.string().trim().min(1).max(80).optional(),
        attributeMod: z.number().int().min(-10).max(10).optional(),
        howItWorks: z.string().max(2000).optional(),
        description: z.string().max(2000).optional(),
        resourceName: z.string().trim().max(80).nullable().optional(),
        maxCharges: z.number().int().min(0).max(20).optional(),
        currentCharges: z.number().int().min(0).max(20).optional(),
      }),
    )
    .max(30)
    .optional(),
  skillRemovals: z.array(z.string().trim().min(1).max(160)).max(30).optional(),
  inventoryAdditions: z
    .array(
      z.object({
        entityId: z.string().trim().max(160).optional(),
        name: z.string().trim().min(1).max(180),
        description: z.string().max(1000).optional(),
        category: z.enum(['weapon', 'armor', 'elixir', 'food', 'ritual', 'material', 'trinket', 'other']).optional(),
        rarity: z.enum(['comum', 'incomum', 'raro', 'ancestral', 'proibido']).optional(),
        weightKg: z.number().min(0).max(500).optional(),
        quantity: z.number().int().min(1).max(999).optional(),
        statsLabel: z.string().max(240).optional(),
        equipped: z.boolean().optional(),
        durabilityCurrent: z.number().int().min(0).max(500).optional(),
        durabilityMax: z.number().int().min(1).max(500).optional(),
      }),
    )
    .max(30)
    .optional(),
  inventoryUpdates: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(160),
        equipped: z.boolean().optional(),
        quantity: z.number().int().min(1).max(999).optional(),
        durabilityCurrent: z.number().int().min(0).max(500).optional(),
        durabilityMax: z.number().int().min(1).max(500).optional(),
        status: z.enum(['ok', 'broken', 'cooldown', 'drop']).optional(),
      }),
    )
    .max(30)
    .optional(),
  inventoryRemovals: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(160),
        quantity: z.number().int().min(1).max(999).optional(),
      }),
    )
    .max(30)
    .optional(),
  currencyAdjustments: z
    .array(
      z.object({
        coin: z.enum(['gold', 'silver', 'copper']),
        action: z.enum(['credit', 'debit']),
        amount: z.number().int().min(1).max(1_000_000),
        reason: z.string().trim().max(240).optional(),
      }),
    )
    .max(20)
    .optional(),
  vitals: z
    .object({
      hpCurrent: z.number().int().min(0).max(9999).optional(),
      hpMax: z.number().int().min(1).max(9999).optional(),
      caValue: z.number().int().min(0).max(99).optional(),
      manaCurrent: z.number().int().min(0).max(9999).optional(),
      manaMax: z.number().int().min(0).max(9999).optional(),
      bloodCurrent: z.number().int().min(0).max(999).optional(),
      bloodMax: z.number().int().min(0).max(999).optional(),
      willCurrent: z.number().int().min(0).max(999).optional(),
      willMax: z.number().int().min(0).max(999).optional(),
      dreamEssenceCurrent: z.number().int().min(0).max(999).optional(),
      dreamEssenceMax: z.number().int().min(0).max(999).optional(),
    })
    .optional(),
  conditions: z
    .array(
      z.object({
        action: z.enum(['add', 'remove']),
        name: z.string().trim().min(1).max(120),
        conditionId: z.string().trim().max(160).optional(),
        effectText: z.string().max(500).optional(),
        remainingTurns: z.number().int().min(1).max(999).nullable().optional(),
      }),
    )
    .max(20)
    .optional(),
  identityUpdates: z
    .object({
      faith: z.string().max(160).nullable().optional(),
      socialRank: z.string().max(120).nullable().optional(),
      house: z.string().max(160).nullable().optional(),
      sire: z.string().max(160).nullable().optional(),
      residence: z.string().max(160).nullable().optional(),
      ambition: z.string().max(240).nullable().optional(),
      secretWeakness: z.string().max(240).nullable().optional(),
      sireRelation: z.string().max(240).nullable().optional(),
      loreSummary: z
        .string()
        .max(
          MAX_LORE_SUMMARY_CHARS,
          `O resumo da história pode ter no máximo ${MAX_LORE_SUMMARY_CHARS} caracteres.`,
        )
        .refine(
          (v) => countVisualLines(v, LORE_SUMMARY_CHARS_PER_LINE) <= MAX_LORE_SUMMARY_LINES,
          `O resumo da história deve ter no máximo ${MAX_LORE_SUMMARY_LINES} linhas.`,
        )
        .nullable()
        .optional(),
      lore: z
        .string()
        .max(
          MAX_LORE_CHARS,
          `A lore completa pode ter no máximo ${MAX_LORE_CHARS} caracteres (1 folha A4).`,
        )
        .refine(
          (v) => countVisualLines(v, LORE_CHARS_PER_LINE) <= MAX_LORE_LINES,
          `A lore completa deve ter no máximo ${MAX_LORE_LINES} linhas (1 folha A4).`,
        )
        .nullable()
        .optional(),
      backgroundsNote: z.string().max(2000).nullable().optional(),
    })
    .optional(),
  unlockedSpeciesTraitTiers: z.array(z.number().int().min(1).max(4)).max(4).optional(),
  favorAdditions: z
    .array(
      z.object({
        churchName: z.string().trim().min(1).max(160),
        objective: z.string().trim().min(1).max(400),
        difficulty: z.string().trim().max(80).optional(),
        levelBand: z.string().trim().max(60).optional(),
      }),
    )
    .max(15)
    .optional(),
  favorUpdates: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(160),
        status: z.enum(['open', 'settled']),
      }),
    )
    .max(20)
    .optional(),
  favorRemovals: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  craftDiscountGrants: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(160).optional(),
        family: z.enum(CRAFT_DISCOUNT_ELIGIBLE_FAMILIES),
        npcId: z.string().trim().max(160).nullable().optional(),
        npcName: z.string().trim().min(1).max(120),
        missionTitle: z.string().trim().max(180).optional(),
        basePercent: z
          .number()
          .int()
          .min(CRAFT_DISCOUNT_BASE_PERCENT)
          .max(CRAFT_DISCOUNT_MAX_PERCENT)
          .optional(),
        npcAffinity: z.number().int().min(0).max(CRAFT_DISCOUNT_MAX_AFFINITY).optional(),
      }),
    )
    .max(16)
    .optional(),
  craftDiscountGrantRemovals: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  note: z.string().trim().max(500).optional(),
})

/** Bloco 5: Atualização oficial direta da ficha pelo mestre sem exigir sessionId (mesa presencial). */
adminChronicleRouter.post('/characters/:email/:characterId/apply-sheet-update', async (req, res, next) => {
  try {
    const targetEmail = resolvePlayerEmailParam(req.params.email)
    if (!canInspectPlayer(req.user!, targetEmail)) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Você só pode atualizar personagens de jogadores da sua mesa ou corte.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = masterDirectSheetUpdateSchema.parse(req.body ?? {})
    if (body.xpGain !== undefined && body.xpGain > 0 && body.level !== undefined) {
      throw new ValidationError(
        'Informe xpGain ou ajuste direto de nível em uma mesma atualização, não ambos simultaneamente.',
      )
    }
    if (body.aptitudes && Object.keys(body.aptitudes).length > 0) {
      const allowedAptitudes = new Set<string>(OFFICIAL_APTITUDE_KEYS as readonly string[])
      for (const ref of listEffectiveReference('aptitude', { includeProposed: true })) {
        if (ref.itemKey) allowedAptitudes.add(ref.itemKey)
      }
      for (const ref of listEffectiveReference('ability', { includeProposed: true })) {
        if (ref.itemKey) allowedAptitudes.add(ref.itemKey)
      }
      for (const rawKey of Object.keys(body.aptitudes)) {
        const normalized = normalizeCraftCompetenceKey(rawKey)
        if (!allowedAptitudes.has(rawKey) && !allowedAptitudes.has(normalized)) {
          throw new ValidationError(`Aptidão inválida: ${rawKey}.`)
        }
      }
    }
    const headerOpId = req.header('idempotency-key')?.trim()
    const resolvedOpId = body.operationId?.trim() || (headerOpId && headerOpId.length >= 4 ? headerOpId : undefined)
    const { operationId: _ignoredOpId, ...canonicalPayload } = body

    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: resolvedOpId,
      kind: 'master_sheet_update',
      requestPayload: {
        email: targetEmail.trim().toLowerCase(),
        characterId: req.params.characterId,
        ...canonicalPayload,
      },
      execute: async () => {
        await syncCourtIfStale({ fresh: true }).catch(() => undefined)
        const initialChar = getCharacter(targetEmail, req.params.characterId)
        if (!initialChar) {
          return {
            status: 404,
            body: errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }),
          }
        }
        if (initialChar.deceased) {
          throw new ConflictError('Personagem falecido está em modo de leitura e não pode ser alterado.')
        }
        const activeTable = findActiveTableForCharacter(targetEmail, req.params.characterId)
        if (activeTable && activeTable.status === 'open') {
          throw new ConflictError(
            `Este personagem está sentado em uma sessão ao vivo aberta (${activeTable.title}). Use os comandos ao vivo da mesa para atualizar a ficha durante a sessão online.`,
            { sessionId: activeTable.sessionId },
          )
        }
        if (
          body.expectedRevision != null &&
          (initialChar.sheetRevision ?? 0) !== body.expectedRevision
        ) {
          throw new ConflictError('A ficha foi modificada por outra operação. Recarregue e tente novamente.', {
            revision: initialChar.sheetRevision ?? 0,
          })
        }

        // Pré-valida débitos de moeda antes de mutar qualquer campo
        const adjustments = body.currencyAdjustments ?? []
        if (adjustments.length > 0) {
          const curWallet = getCourtWallet(targetEmail, req.params.characterId)
          const unitVal = { gold: 50_000, silver: 100, copper: 1 } as const
          let simulatedBronze =
            curWallet.gold * unitVal.gold + curWallet.silver * unitVal.silver + curWallet.copper * unitVal.copper
          for (const adj of adjustments) {
            const delta = Math.floor(adj.amount) * unitVal[adj.coin]
            if (adj.action === 'credit') {
              simulatedBronze += delta
            } else {
              simulatedBronze -= delta
              if (simulatedBronze < 0) {
                throw new ValidationError(
                  `Saldo insuficiente para debitar ${adj.amount} ${COIN_LABEL[adj.coin]} da carteira do personagem.`,
                )
              }
            }
          }
        }

        // Pré-valida evoluções de ofício contra o nível projetado pós-XP/nível (evita mutação parcial)
        const levelCap = readRules().maxLevel || MAX_CHARACTER_LEVEL
        let projectedLevel = initialChar.level
        if (body.xpGain && body.xpGain > 0 && projectedLevel < levelCap) {
          let rem = Math.max(0, Math.floor(initialChar.xp?.current ?? 0)) + Math.floor(body.xpGain)
          let need = xpRequiredToAdvance(projectedLevel, levelCap)
          while (projectedLevel < levelCap && need > 0 && rem >= need) {
            rem -= need
            projectedLevel += 1
            need = projectedLevel >= levelCap ? 0 : xpRequiredToAdvance(projectedLevel, levelCap)
          }
        }
        if (body.level !== undefined) {
          projectedLevel = Math.max(0, Math.min(levelCap, Math.trunc(body.level)))
        }
        if (body.craftEvolutions && body.craftEvolutions.length > 0) {
          const initialSpecs = initialChar.identity?.craftSpecializations ?? []
          const hasAnySpec =
            initialSpecs.length > 0 || Boolean(initialChar.identity?.craftKey || initialChar.identity?.craftName)
          if (!hasAnySpec) {
            throw new ValidationError('O personagem não possui nenhuma Especialização de Ofício cadastrada.')
          }
          for (const evo of body.craftEvolutions) {
            if (evo.targetLevel === undefined) continue
            const matched = evo.craftKey
              ? initialSpecs.find(
                  (s) => s.craftKey === evo.craftKey || foldLookup(s.craftName) === foldLookup(evo.craftKey),
                )
              : evo.craftName
                ? initialSpecs.find((s) => foldLookup(s.craftName) === foldLookup(evo.craftName))
                : initialSpecs[0]
            let simLv = Math.max(0, Math.min(5, Math.floor(matched?.specialtyLevel ?? 0)))
            while (simLv < evo.targetLevel) {
              const check = canAdvanceSpecialtyLevel({
                currentSpecialtyLevel: simLv,
                characterLevel: projectedLevel,
              })
              if (!check.allowed) {
                throw new ValidationError(check.reason || 'Requisitos de nível do personagem não atendidos.')
              }
              simLv = check.nextLevel
            }
          }
        }

        const extraSummaryLines: string[] = []

        // 1. XP (aplica regra linear +25 XP por nível com subida automática de níveis e recompensas)
        if (body.xpGain && body.xpGain > 0) {
          const prevLv = initialChar.level
          const afterXp = await applyCharacterXp(targetEmail, req.params.characterId, body.xpGain, {
            actorEmail: req.user!.email,
            operationId: resolvedOpId ? `${resolvedOpId}:xp` : undefined,
          })
          if (afterXp) {
            extraSummaryLines.push(
              afterXp.level > prevLv
                ? `+${body.xpGain} XP (Nível ${prevLv} → ${afterXp.level})`
                : `+${body.xpGain} XP`,
            )
          }
        }

        // 2. Evoluções de Ofício (reaproveita trainCharacterSpecialtyWithMentor sem exigir sessionId)
        if (body.craftEvolutions && body.craftEvolutions.length > 0) {
          for (const evo of body.craftEvolutions) {
            const currentChar = getCharacter(targetEmail, req.params.characterId)
            const specs = currentChar?.identity?.craftSpecializations ?? []
            const matchedSpec = evo.craftKey
              ? specs.find(
                  (s) => s.craftKey === evo.craftKey || foldLookup(s.craftName) === foldLookup(evo.craftKey),
                )
              : evo.craftName
                ? specs.find((s) => foldLookup(s.craftName) === foldLookup(evo.craftName))
                : specs[0]
            const mentorName = evo.mentorName?.trim() || 'Mestre (Presencial)'
            const craftKeyArg = matchedSpec?.craftKey ?? evo.craftKey
            let curLevel = Math.max(0, Math.min(5, Math.floor(matchedSpec?.specialtyLevel ?? 0)))

            if (evo.targetLevel !== undefined && evo.targetLevel > curLevel) {
              while (curLevel < evo.targetLevel) {
                const resTrain = await trainCharacterSpecialtyWithMentor({
                  email: targetEmail,
                  characterId: req.params.characterId,
                  craftKey: craftKeyArg,
                  mentorName,
                  action: 'level_up',
                  knowledgeDelta: 1,
                  actorEmail: req.user!.email,
                  characterLevelOverride: body.level !== undefined ? projectedLevel : undefined,
                })
                curLevel = resTrain.specialization.specialtyLevel ?? curLevel + 1
                extraSummaryLines.push(resTrain.summary)
              }
            }
            if (evo.knowledgeDelta && evo.knowledgeDelta > 0) {
              const resKnow = await trainCharacterSpecialtyWithMentor({
                email: targetEmail,
                characterId: req.params.characterId,
                craftKey: craftKeyArg,
                mentorName,
                action: 'knowledge',
                knowledgeDelta: evo.knowledgeDelta,
                actorEmail: req.user!.email,
              })
              extraSummaryLines.push(resKnow.summary)
            }
            if (evo.unlockRecipeKey?.trim() || evo.unlockRecipeName?.trim()) {
              const resRec = await trainCharacterSpecialtyWithMentor({
                email: targetEmail,
                characterId: req.params.characterId,
                craftKey: craftKeyArg,
                mentorName,
                action: 'unlock_recipe',
                recipeKey: evo.unlockRecipeKey?.trim() || evo.unlockRecipeName?.trim(),
                recipeName: evo.unlockRecipeName?.trim() || evo.unlockRecipeKey?.trim(),
                actorEmail: req.user!.email,
              })
              extraSummaryLines.push(resRec.summary)
            }
          }
        }

        // 3. Moedas (creditCoins / debitCoins gravando ExtratoCarteira sem exigir sessionId)
        for (const [idxAdj, adj] of adjustments.entries()) {
          const reasonLabel = adj.reason?.trim()
            ? `${adj.reason.trim()} (Atualização presencial)`
            : `Atualização presencial pelo mestre (${adj.action === 'credit' ? '+' : '−'}${adj.amount} ${COIN_LABEL[adj.coin]})`
          if (adj.action === 'credit') {
            await creditCoins(targetEmail, adj.coin, adj.amount, reasonLabel, {
              actorEmail: req.user!.email,
              characterId: req.params.characterId,
              operationId: resolvedOpId ? `${resolvedOpId}:coin:${idxAdj}` : undefined,
            })
            extraSummaryLines.push(`+${adj.amount} ${COIN_LABEL[adj.coin]}`)
          } else {
            const deb = await debitCoins(targetEmail, adj.coin, adj.amount, reasonLabel, {
              actorEmail: req.user!.email,
              characterId: req.params.characterId,
              operationId: resolvedOpId ? `${resolvedOpId}:coin:${idxAdj}` : undefined,
            })
            if (!deb.ok) {
              throw new ValidationError(deb.error || 'Saldo insuficiente para debitar moedas.')
            }
            extraSummaryLines.push(`−${adj.amount} ${COIN_LABEL[adj.coin]}`)
          }
        }

        // 4. Resolver itens de catálogo nas adições de inventário
        let resolvedAdditions: Parameters<typeof applyMasterDirectSheetUpdate>[0]['inventoryAdditions']
        if (body.inventoryAdditions && body.inventoryAdditions.length > 0) {
          await refreshEntitiesFromDatabase().catch(() => undefined)
          resolvedAdditions = body.inventoryAdditions.map((add) => {
            const entity = add.entityId ? getEntity(add.entityId) : null
            const entityCategory: 'weapon' | 'armor' | 'elixir' | 'food' | 'ritual' | 'material' | 'trinket' | 'other' =
              entity?.kind === 'consumable'
                ? entity.consumableKind === 'food'
                  ? 'food'
                  : 'elixir'
                : entity?.shopCategory === 'materials'
                  ? 'material'
                  : entity?.equipmentType && /armadura|escudo|elmo|bota/i.test(entity.equipmentType)
                    ? 'armor'
                    : entity?.kind === 'equipment'
                      ? 'weapon'
                      : 'other'
            return {
              sourceEntityId: entity?.id ?? add.entityId,
              name: add.name.trim() || entity?.name || 'Item',
              description: add.description ?? entity?.description ?? undefined,
              category: add.category ?? entityCategory,
              rarity: add.rarity ?? entity?.rarity ?? 'comum',
              weightKg: add.weightKg ?? entity?.weightKg ?? 0.5,
              quantity: add.quantity ?? 1,
              statsLabel: add.statsLabel ?? entity?.statsText ?? entity?.handsText ?? undefined,
              equipped: add.equipped,
              durabilityCurrent: add.durabilityCurrent,
              durabilityMax: add.durabilityMax,
            }
          })
        }

        // 5. Aplicar ajustes diretos parciais + snapshot em RevisoesPersonagem + AuditoriaOperacoes + aprovação
        const updatedResult = await applyMasterDirectSheetUpdate({
          email: targetEmail,
          characterId: req.params.characterId,
          actorEmail: req.user!.email,
          operationId: resolvedOpId,
          level: body.level,
          subclass: body.subclass,
          secondarySubclass: body.secondarySubclass,
          attributes: body.attributes,
          aptitudes: body.aptitudes,
          specialties: body.specialties,
          virtues: body.virtues,
          humanity: body.humanity,
          backgrounds: body.backgrounds,
          skillAdditions: body.skillAdditions,
          skillUpdates: body.skillUpdates,
          skillRemovals: body.skillRemovals,
          inventoryAdditions: resolvedAdditions,
          inventoryUpdates: body.inventoryUpdates,
          inventoryRemovals: body.inventoryRemovals,
          vitals: body.vitals,
          conditions: body.conditions,
          identityUpdates: body.identityUpdates,
          unlockedSpeciesTraitTiers: body.unlockedSpeciesTraitTiers,
          favorAdditions: body.favorAdditions,
          favorUpdates: body.favorUpdates,
          favorRemovals: body.favorRemovals,
          craftDiscountGrants: body.craftDiscountGrants,
          craftDiscountGrantRemovals: body.craftDiscountGrantRemovals,
          extraSummaryLines,
          note: body.note,
        })

        // 6. Notificar jogador
        const notifSummary =
          updatedResult.summary.length > 0
            ? updatedResult.summary.join(' · ')
            : body.note?.trim() || 'Sua ficha foi revisada e atualizada.'
        await createTargetedNotice({
          recipientEmail: targetEmail,
          senderEmail: req.user!.email,
          senderName: req.user!.displayName,
          title: `Ficha atualizada: ${updatedResult.character.name}`,
          message: notifSummary.slice(0, 420),
          href: `/user/characters/${updatedResult.character.id}?view=ficha`,
        }).catch(() => undefined)

        return {
          status: 200,
          body: {
            character: updatedResult.character,
            summary: updatedResult.summary,
            wallet: getCourtWallet(targetEmail, req.params.characterId),
          } as unknown as Record<string, unknown>,
        }
      },
    })

    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/characters/:email/:characterId/review', async (req, res, next) => {
  try {
    const targetEmail = resolvePlayerEmailParam(req.params.email)
    if (!canInspectPlayer(req.user!, targetEmail)) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Você só pode revisar personagens de jogadores da sua mesa ou corte.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = z
      .object({ status: z.enum(['approved', 'changes']), note: z.string().max(500).optional() })
      .parse(req.body)
    const updated = await reviewCharacter(
      targetEmail,
      req.params.characterId,
      body.status,
      body.note ?? '',
      req.user!.email,
    )
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    res.json(updated)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/characters/:email/:characterId/revisions', (req, res) => {
  const targetEmail = resolvePlayerEmailParam(req.params.email)
  if (!canInspectPlayer(req.user!, targetEmail)) {
    res.status(403).json(
      errorPayload('FORBIDDEN', 'Sem permissão para consultar revisões deste personagem.', {
        requestId: req.requestId,
      }),
    )
    return
  }
  res.json(listCharacterRevisions(targetEmail, req.params.characterId))
})

adminChronicleRouter.post('/characters/:email/:characterId/restore-revision', requireAdmin, async (req, res, next) => {
  try {
    const targetEmail = resolvePlayerEmailParam(String(req.params.email))
    const body = z
      .object({
        revisionId: z.string().min(1),
        dryRun: z.boolean().optional(),
        confirm: z.literal('restaurar-revisao').optional(),
      })
      .parse(req.body)
    const out = await restoreCharacterRevision({
      email: targetEmail,
      characterId: String(req.params.characterId),
      revisionId: body.revisionId,
      actorEmail: req.user!.email,
      dryRun: body.dryRun ?? body.confirm !== 'restaurar-revisao',
      confirm: body.confirm,
    })
    res.json(out)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/backup', requireAdmin, async (req, res, next) => {
  try {
    await Promise.all([
      syncCourtIfStale(),
      syncRulesIfStale(),
      syncBoardIfStale(),
      syncBackupMetaIfStale(),
      syncShopIfStale(),
      syncWorkshopOrdersIfStale(),
      refreshEntitiesFromDatabase(),
    ])
    res.json(campaignSnapshot(req.user!))
    void recordOperation({
      email: req.user!.email,
      actorEmail: req.user!.email,
      kind: 'backup',
      summary: 'Exportou cópia completa da campanha (GET /backup)',
    })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/backup/metadata', requireAdmin, async (_req, res, next) => {
  try {
    await syncBackupMetaIfStale()
    res.json(listBackupMetadata())
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/backup/drill', requireAdmin, (req, res, next) => {
  try {
    res.json(drillBackup(req.body ?? {}))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/backup/validate-storage', requireAdmin, async (req, res, next) => {
  try {
    await Promise.all([syncProfilesIfStale(), syncSessionsIfStale(), refreshEntitiesFromDatabase()])
    const body = z
      .object({ paths: z.array(z.string()).max(2000).optional() })
      .parse(req.body ?? {})
    const paths = body.paths?.length ? body.paths : collectStorageManifest()
    res.json(validateStorageManifest(paths))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/backup/restore', requireAdmin, async (req, res, next) => {
  try {
    const body = z
      .object({
        confirm: z.literal('restaurar-copia'),
        backup: z.record(z.string(), z.unknown()),
      })
      .parse(req.body)
    res.json(await restoreBackup(body.backup as Parameters<typeof restoreBackup>[0], req.user!.email))
  } catch (e) {
    next(e)
  }
})

/** Etapa 4.4: Pontos de Restauração Visuais da Campanha (100% servidor, zero JSON no cliente). */
adminChronicleRouter.get('/restore-points', requireAdmin, async (_req, res, next) => {
  try {
    await syncVisualRestorePointsIfStale()
    res.json(listVisualRestorePoints())
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/restore-points', requireAdmin, async (req, res, next) => {
  try {
    await Promise.all([
      syncProfilesIfStale(),
      syncSessionsIfStale(),
      syncCourtIfStale(),
      syncRulesIfStale(),
      syncBoardIfStale(),
    ])
    const body = z.object({ name: z.string().trim().min(2).max(140) }).parse(req.body)
    res.status(201).json(await createVisualRestorePoint(body.name, req.user!.email))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/restore-points/:id/restore', requireAdmin, async (req, res, next) => {
  try {
    res.json(await restoreVisualRestorePoint(String(req.params.id), req.user!.email))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/restore-points/:id', requireAdmin, async (req, res, next) => {
  try {
    const ok = await deleteVisualRestorePoint(String(req.params.id))
    if (!ok) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Ponto de restauração não encontrado.', { requestId: req.requestId }))
      return
    }
    res.json({ ok: true })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/board', requireAdmin, async (_req, res, next) => {
  try {
    await syncBoardIfStale()
    res.json(listBoard())
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/board', requireAdmin, async (req, res, next) => {
  try {
    const body = z
      .object({
        kind: z.enum(['mystery', 'mission', 'place', 'pending', 'npc']),
        title: z.string().min(1).max(160),
        status: z.enum(['confirmed', 'proposed', 'pending']),
        detail: z.string().max(2000).optional(),
        owner: z.string().max(120).optional(),
        priority: z.enum(['baixa', 'media', 'alta']).optional(),
      })
      .parse(req.body)
    res.status(201).json(
      await addBoardCard({
        kind: body.kind,
        title: body.title,
        status: body.status,
        detail: body.detail ?? '',
        owner: body.owner ?? '',
        priority: body.priority ?? 'media',
      }),
    )
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/board/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!(await removeBoardCard(String(req.params.id)))) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Cartão não encontrado', { requestId: req.requestId }))
      return
    }
    res.json({ ok: true })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/rules', async (req, res, next) => {
  try {
    await syncRulesIfStale({ fresh: true })
    res.json(campaignSnapshot(req.user!).rules)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/rules', requireAdmin, async (req, res, next) => {
  try {
    const clanWeaponLinkSchema = z.object({
      clanKey: z.string().trim().min(1).max(120),
      clanName: z.string().trim().min(1).max(120),
      weaponEntityId: z.string().trim().min(1).max(160),
      weaponName: z.string().trim().min(1).max(180),
      active: z.boolean(),
      handsText: z.string().trim().max(80).optional(),
      note: z.string().trim().max(300).optional(),
      originType: z.enum(['vampire_clan', 'mortal_order', 'playable_faction']).optional(),
      weaponRarity: z.enum(['comum', 'incomum', 'raro', 'ancestral', 'proibido']).optional(),
      builtIn: z.boolean().optional(),
    })
    const body = z
      .object({
        expectedVersion: z.number().int().min(1).optional(),
        maxLevel: z.number().int().min(1).max(MAX_CHARACTER_LEVEL),
        subclassLevel: z.number().int().min(1).max(MAX_CHARACTER_LEVEL),
        secondarySubclassLevel: z.number().int().min(1).max(MAX_CHARACTER_LEVEL).optional(),
        startingXp: z.number().int().min(0).max(10_000).optional(),
        shopBudgetCopper: z.number().int().min(0).max(1_000_000).optional(),
        era: z.enum(['medieval', 'fantasia_medieval', 'moderna', 'todas']).optional(),
        allowEpochDependent: z.boolean().optional(),
        allowLevelZero: z.boolean().optional(),
        initiativeRule: z.enum(['uniform', 'by_class']).optional(),
        combatTurnOrderMode: z.enum(['alternate_1_1', 'alternate_2_1', 'initiative_overall']).optional(),
        defaultTimeZone: z.string().trim().min(1).max(80).optional(),
        clanWeaponLinks: z.array(clanWeaponLinkSchema).max(40).optional(),
        enabledOptionalGroups: z.array(z.string().max(60)).max(40).optional(),
        decision: z.enum(['keep-existing', 'mark-review']),
      })
      .parse(req.body)
    res.json(
      await proposeRules(
        {
          expectedVersion: body.expectedVersion,
          maxLevel: body.maxLevel,
          subclassLevel: body.subclassLevel,
          secondarySubclassLevel: body.secondarySubclassLevel,
          startingXp: body.startingXp ?? 0,
          shopBudgetCopper: body.shopBudgetCopper ?? 0,
          era: body.era,
          allowEpochDependent: body.allowEpochDependent,
          allowLevelZero: body.allowLevelZero,
          initiativeRule: body.initiativeRule,
          combatTurnOrderMode: body.combatTurnOrderMode,
          defaultTimeZone: body.defaultTimeZone,
          clanWeaponLinks: body.clanWeaponLinks,
          enabledOptionalGroups: body.enabledOptionalGroups,
        },
        body.decision,
      ),
    )
  } catch (e) {
    next(e)
  }
})

/** Seção 13.8: Prévia e concessão controlada de armas representativas para fichas legadas. */
adminChronicleRouter.get('/clan-weapons/legacy-preview', requireAdmin, async (_req, res, next) => {
  try {
    await Promise.all([syncRulesIfStale(), syncProfilesIfStale(), refreshEntitiesFromDatabase()])
    const rules = readRules()
    const activeLinks = (rules.clanWeaponLinks ?? []).filter((l) => l.active)
    const candidates: Array<{
      email: string
      ownerName: string
      characterId: string
      characterName: string
      clan: string
      weaponEntityId: string
      weaponName: string
      alreadyGranted: boolean
      hasMatchingCopyInInventory: boolean
    }> = []
    for (const profile of listProfiles()) {
      for (const ch of profile.characters) {
        if (ch.deceased) continue
        if (
          isVampireSpecies(ch.species) &&
          (foldLookup(ch.clan) === 'caitiff' || isCaitiffLineageCondition(ch.identity?.lineageCondition))
        ) continue
        const link = findActiveRepresentativeWeaponLink(
          [ch.clan, ch.identity?.hunterOrderKey, ch.identity?.hunterOrderName],
          activeLinks,
        )
        if (!link) continue
        const hasCopy = (ch.inventory ?? []).some(
          (item) =>
            item.sourceEntityId === link.weaponEntityId ||
            (link.builtIn && foldLookup(item.name) === foldLookup(link.weaponName)),
        )
        candidates.push({
          email: profile.email,
          ownerName: profile.displayName,
          characterId: ch.id,
          characterName: ch.name,
          clan: ch.identity?.hunterOrderName || ch.clan || link.clanName,
          weaponEntityId: link.weaponEntityId,
          weaponName: link.weaponName,
          alreadyGranted: Boolean(ch.clanWeaponGrantedKey),
          hasMatchingCopyInInventory: hasCopy,
        })
      }
    }
    res.json({ activeLinksCount: activeLinks.length, candidates })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/clan-weapons/legacy-grant', requireAdmin, async (req, res, next) => {
  try {
    await Promise.all([syncRulesIfStale(), syncProfilesIfStale({ fresh: true }), refreshEntitiesFromDatabase()])
    const body = z
      .object({
        characterIds: z.array(z.string().trim().min(1).max(160)).min(1).max(100),
      })
      .parse(req.body ?? {})
    const rules = readRules()
    const activeLinks = (rules.clanWeaponLinks ?? []).filter((l) => l.active)
    const idSet = new Set(body.characterIds)
    const granted: Array<{ characterId: string; characterName: string; weaponName: string }> = []
    const skipped: Array<{ characterId: string; reason: string }> = []
    for (const profile of listProfiles()) {
      for (const ch of profile.characters) {
        if (!idSet.has(ch.id)) continue
        if (ch.clanWeaponGrantedKey) {
          skipped.push({ characterId: ch.id, reason: 'Concessão de arma de clã já registrada nesta ficha.' })
          continue
        }
        if (
          ch.deceased ||
          (isVampireSpecies(ch.species) &&
            (foldLookup(ch.clan) === 'caitiff' || isCaitiffLineageCondition(ch.identity?.lineageCondition)))
        ) {
          skipped.push({ characterId: ch.id, reason: 'Ficha não elegível.' })
          continue
        }
        const link = findActiveRepresentativeWeaponLink(
          [ch.clan, ch.identity?.hunterOrderKey, ch.identity?.hunterOrderName],
          activeLinks,
        )
        if (!link) {
          skipped.push({ characterId: ch.id, reason: 'Sem vínculo ativo para o clã, ordem ou facção.' })
          continue
        }
        const entity =
          getEntity(link.weaponEntityId) ??
          (link.builtIn
            ? listEntities({ kind: 'equipment' }).find(
                (candidate) => foldLookup(candidate.name) === foldLookup(link.weaponName),
              )
            : null)
        if (!entity && !link.builtIn) {
          skipped.push({ characterId: ch.id, reason: 'Arma vinculada não encontrada no catálogo.' })
          continue
        }
        if (entity && entity.kind !== 'equipment') {
          skipped.push({ characterId: ch.id, reason: 'A referência vinculada não é um equipamento.' })
          continue
        }
        const result = await grantClanWeaponToCharacter({
          email: profile.email,
          characterId: ch.id,
          clanKey: link.clanKey,
          actorEmail: req.user!.email,
          weaponItem: {
            name: entity?.name ?? link.weaponName,
            description: entity?.description ?? `Arma representativa de ${link.clanName}.`,
            category: 'weapon',
            rarity: link.weaponRarity ?? entity?.rarity ?? 'comum',
            weightKg: entity?.weightKg ?? 1.5,
            status: 'ok',
            statsLabel: link.handsText ?? entity?.statsText ?? entity?.handsText ?? undefined,
            durability: { current: 10, max: 10 },
            ...(entity ? { sourceEntityId: entity.id } : {}),
          },
        })
        if (result.granted) {
          granted.push({ characterId: ch.id, characterName: ch.name, weaponName: link.weaponName })
        } else {
          skipped.push({ characterId: ch.id, reason: 'Concessão já registrada anteriormente.' })
        }
      }
    }
    res.json({ granted, skipped })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/secrets', async (req, res, next) => {
  try {
    await syncSecretsIfStale()
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined
    if (sessionId) {
      requireSessionManager(sessionId, req.user!)
      res.json(listSecrets(sessionId))
      return
    }
    if (req.user!.role === 'admin') {
      res.json(listSecrets())
      return
    }
    const managedIds = new Set(listScheduledSessionsForManager(req.user!).map((s) => s.id))
    res.json(listSecrets().filter((s) => managedIds.has(s.sessionId)))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/secrets', async (req, res, next) => {
  try {
    const body = z
      .object({
        sessionId: z.string().min(1),
        entityId: z.string().min(1),
        audienceEmail: z.string().email().nullable().optional(),
        text: z.string().min(1).max(2000),
      })
      .parse(req.body)
    requireSessionManager(body.sessionId, req.user!)
    res.status(201).json(
      await addSecret({
        sessionId: body.sessionId,
        entityId: body.entityId,
        audienceEmail: body.audienceEmail ?? null,
        text: body.text,
      }),
    )
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/secrets/:id', async (req, res, next) => {
  try {
    await syncSecretsIfStale()
    const existing = listSecrets().find((s) => s.id === req.params.id)
    if (!existing) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Segredo não encontrado', { requestId: req.requestId }))
      return
    }
    requireSessionManager(existing.sessionId, req.user!)
    await removeSecret(req.params.id)
    res.json({ ok: true })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/advance-turn', async (req, res, next) => {
  try {
    assertOnlineVirtualSession(requireSessionManager(req.params.sessionId, req.user!))
    const body = z
      .object({
        advanceRound: z.boolean().optional(),
        activeTurnIndex: z.number().int().min(0).optional(),
        round: z.number().int().min(1).optional(),
        initiativeOrder: z.array(z.string().min(1).max(160)).max(40).optional(),
        tickEffects: z.boolean().optional(),
        actorLabel: z.string().max(120).optional(),
        leavingActorLabel: z.string().max(120).optional(),
        enteringActorLabel: z.string().max(120).optional(),
        autoApplyTickDamage: z.boolean().optional(),
      })
      .optional()
      .parse(req.body && Object.keys(req.body as object).length ? req.body : undefined)
    res.json(await advanceMesaTurnOrRound(req.params.sessionId, req.user!, body))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/sessions/:sessionId/turn-economy', async (req, res, next) => {
  try {
    const body = z
      .object({
        actorLabel: z.string().trim().min(1).max(160),
        acao: z.boolean().optional(),
        reacao: z.boolean().optional(),
        movimento: z.boolean().optional(),
      })
      .parse(req.body)
    res.json(await setMesaTurnEconomy(req.params.sessionId, req.user!, body))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/threats/:threatId/phase-2', async (req, res, next) => {
  try {
    const body = z
      .object({
        restoreHp: z.number().int().min(0).max(5000).optional(),
        phase2Name: z.string().max(160).optional(),
        phase2Abilities: z.array(z.string().max(300)).max(20).optional(),
        phase2Resistances: z.string().max(500).optional(),
        manualReason: z.string().trim().min(4).max(300).optional(),
      })
      .optional()
      .parse(req.body && Object.keys(req.body as object).length ? req.body : undefined)
    const result = await activateSceneThreatPhase2(req.params.sessionId, req.params.threatId, req.user!, body)
    if (!result.ok) {
      res
        .status(result.reason === 'forbidden' ? 403 : 404)
        .json(
          errorPayload(
            result.reason === 'forbidden' ? 'FORBIDDEN' : 'NOT_FOUND',
            result.reason === 'forbidden' ? 'Sem permissão nesta mesa.' : 'Ameaça não encontrada em cena.',
            { requestId: req.requestId },
          ),
        )
      return
    }
    res.json({ threat: result.threat, handout: result.handout })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/close-encounter', async (req, res, next) => {
  try {
    const body = z
      .object({
        threatIds: z.array(z.string().min(1).max(160)).max(40).optional(),
        multiplierKey: z
          .enum([
            'padrao',
            'grupo_pequeno',
            'grupo_organizado',
            'horda',
            'horda_grande',
            'comandante',
            'mini_boss',
            'boss',
            'calamidade',
          ])
          .optional(),
        playerCharacterIds: z.array(z.string().min(1).max(160)).max(40).optional(),
        lootAssignments: z
          .array(
            z.object({
              label: z.string().trim().min(1).max(200),
              target: z.string().trim().min(1).max(160),
            }),
          )
          .max(60)
          .optional(),
        clearDefeatedThreats: z.boolean().optional(),
        closeWithoutXp: z.boolean().optional(),
        operationId: z.string().trim().min(4).max(160).optional(),
      })
      .optional()
      .parse(req.body && Object.keys(req.body as object).length ? req.body : undefined)

    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: body?.operationId,
      kind: 'close-encounter',
      requestPayload: { sessionId: req.params.sessionId, ...body },
      execute: async () => {
        const result = await closeMesaEncounter(req.params.sessionId, req.user!, body ?? {})
        return { status: 200, body: result }
      },
    })
    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

/** Seção 13.3: Narrador rola iniciativa APENAS dos adversários e NPCs combatentes, preservando as rolagens dos jogadores. */
adminChronicleRouter.post('/sessions/:sessionId/roll-enemies-initiative', async (req, res, next) => {
  try {
    assertOnlineVirtualSession(requireSessionManager(req.params.sessionId, req.user!))
    await syncRulesIfStale().catch(() => undefined)
    const body = z
      .object({
        mode: z.enum(['uniform', 'by_class']).optional(),
        turnOrderMode: z.enum(['alternate_1_1', 'alternate_2_1', 'initiative_overall']).optional(),
        resetRound: z.boolean().optional(),
        fixedRolls: z.record(z.string(), z.number().int().min(1).max(20)).optional(),
      })
      .optional()
      .parse(req.body && Object.keys(req.body as object).length ? req.body : undefined)
    const result = await rollEnemyCombatInitiative(req.params.sessionId, req.user!, {
      ruleMode: body?.mode,
      turnOrderMode: body?.turnOrderMode as CombatTurnOrderMode | undefined,
      resetRound: body?.resetRound,
      fixedRolls: body?.fixedRolls,
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

/** Seção 13.3: Alternar modo de ordem de turnos (1 para 1, 2 para 1, Ordem geral) sem re-rolar dados. */
adminChronicleRouter.post('/sessions/:sessionId/combat-turn-mode', async (req, res, next) => {
  try {
    const body = z
      .object({
        turnOrderMode: z.enum(['alternate_1_1', 'alternate_2_1', 'initiative_overall']),
      })
      .parse(req.body ?? {})
    const result = await setCombatTurnOrderMode(req.params.sessionId, req.user!, body.turnOrderMode)
    res.json(result)
  } catch (e) {
    next(e)
  }
})

/**
 * T12 / Seção 13.3: Rola iniciativa. Quando `scope === 'enemies'` ou quando jogadores já rolaram
 * sua própria iniciativa na rodada, preserva todas as rolagens dos jogadores e rola apenas adversários/combatentes.
 */
adminChronicleRouter.post('/sessions/:sessionId/roll-initiative', async (req, res, next) => {
  try {
    assertOnlineVirtualSession(requireSessionManager(req.params.sessionId, req.user!))
    await syncRulesIfStale().catch(() => undefined)
    const body = z
      .object({
        mode: z.enum(['uniform', 'by_class']).optional(),
        scope: z.enum(['enemies', 'all']).optional(),
        turnOrderMode: z.enum(['alternate_1_1', 'alternate_2_1', 'initiative_overall']).optional(),
        fixedRolls: z.record(z.string(), z.number().int().min(1).max(20)).optional(),
      })
      .optional()
      .parse(req.body && Object.keys(req.body as object).length ? req.body : undefined)

    const handoutCheck = await ensureHandoutForScheduledSession(req.params.sessionId)
    const playersAlreadyRolled = Boolean(
      handoutCheck?.initiativeRound?.entries.some((entry) => entry.side === 'player'),
    )
    if (body?.scope === 'enemies' || playersAlreadyRolled) {
      const result = await rollEnemyCombatInitiative(req.params.sessionId, req.user!, {
        ruleMode: body?.mode,
        turnOrderMode: body?.turnOrderMode as CombatTurnOrderMode | undefined,
        fixedRolls: body?.fixedRolls,
      })
      res.json(result)
      return
    }

    const rules = readRules()
    const mode: InitiativeRuleMode = body?.mode ?? rules.initiativeRule ?? 'by_class'
    const handout = handoutCheck
    if (!handout) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Handout da mesa não encontrado.', { requestId: req.requestId }))
      return
    }

    const subclasses = listReference('subclass')
    const findSubclassOverride = (className?: string | null, subclassName?: string | null): SubclassDiceOverride | null => {
      if (!subclassName?.trim()) return null
      const subFold = foldLookup(subclassName)
      const clsFold = foldLookup(className)
      const entry = subclasses.find((row) => {
        if (foldLookup(row.name) !== subFold) return false
        if (!clsFold) return true
        const parent = foldLookup(row.className || row.parentKey)
        return !parent || parent === clsFold
      })
      if (!entry?.metadata) return null
      return {
        hpDie: typeof entry.metadata.hpDie === 'string' ? entry.metadata.hpDie : null,
        manaDie: typeof entry.metadata.manaDie === 'string' ? entry.metadata.manaDie : null,
        caDie: typeof entry.metadata.caDie === 'string' ? entry.metadata.caDie : null,
        initiativeBase: typeof entry.metadata.initiativeBase === 'string' ? entry.metadata.initiativeBase : null,
        initiativeClass: typeof entry.metadata.initiativeClass === 'string' ? entry.metadata.initiativeClass : null,
      }
    }

    type SceneInitRow = {
      id: string
      kind: 'pc' | 'threat'
      label: string
      subtitle: string
      roll: number
      modifier: number
      total: number
      formula: string
      raciocinio: number
      destreza: number
    }

    const entries: SceneInitRow[] = []
    const seats = openSeats(req.params.sessionId)
    for (const seat of seats) {
      const profile = getProfile(seat.email)
      const character = profile?.characters.find((c) => c.id === seat.characterId)
      const subOverride = findSubclassOverride(character?.characterClass, character?.subclass)
      const spec = computeInitiativeSpec({
        mode,
        characterClass: character?.characterClass ?? null,
        subclassOverride: subOverride,
        attributes: character?.balanceStats ?? null,
      })
      const roll = randomInt(1, 21)
      entries.push({
        id: seat.characterId,
        kind: 'pc',
        label: seat.characterName,
        subtitle: seat.displayName,
        roll,
        modifier: spec.modifier,
        total: roll + spec.modifier,
        formula: spec.formula,
        raciocinio: spec.raciocinio,
        destreza: spec.destreza,
      })
    }

    for (const threat of handout.sceneThreats ?? []) {
      const entity = getEntity(threat.entityId)
      const rac = Math.max(0, Math.floor(entity?.creatureStats?.sab ?? 0))
      const des = Math.max(0, Math.floor(entity?.creatureStats?.des ?? 0))
      const spec = computeInitiativeSpec({
        mode,
        characterClass: null,
        attributes: { raciocinio: rac, destreza: des },
      })
      const roll = randomInt(1, 21)
      entries.push({
        id: threat.id,
        kind: 'threat',
        label: threat.name,
        subtitle: 'Monstro',
        roll,
        modifier: spec.modifier,
        total: roll + spec.modifier,
        formula: spec.formula,
        raciocinio: spec.raciocinio,
        destreza: spec.destreza,
      })
    }

    entries.sort(compareInitiativeEntries)
    const initiativeOrder = entries.map((e) => e.label)

    const turnRes = await advanceMesaTurnOrRound(req.params.sessionId, req.user!, {
      initiativeOrder,
      activeTurnIndex: 0,
      tickEffects: false,
      actorLabel: req.user!.displayName,
    })

    if (entries.length > 0) {
      const summaryLine = entries.map((e, idx) => `${idx + 1}º ${e.label} (${e.total})`).join(' · ')
      await recordSessionAction({
        sessionId: req.params.sessionId,
        actorEmail: req.user!.email,
        characterName: req.user!.displayName || 'Narrador',
        kind: 'system',
        summary: `Iniciativa da cena (${mode === 'uniform' ? 'Regra Única' : 'Por Classe'}): ${summaryLine}`,
      }).catch(() => undefined)
    }

    res.json({
      mode,
      entries,
      initiativeOrder,
      handout: turnRes.handout,
    })
  } catch (e) {
    next(e)
  }
})

/**
 * T12: Credita a Renda de Ofício entre sessões na carteira dos personagens sentados
 * conforme a faixa oficial do Ofício Principal (10–20 Bronze, 15–30 Bronze ou 2–4 Prata).
 */
adminChronicleRouter.post('/sessions/:sessionId/grant-craft-income', async (req, res, next) => {
  try {
    const session = requireSessionManager(req.params.sessionId, req.user!)
    assertOnlineVirtualSession(session)
    if (session.status === 'closed') {
      res.status(409).json(
        errorPayload('CONFLICT', 'Não é possível creditar renda de ofício em mesa encerrada.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = z
      .object({
        characterId: z.string().trim().min(1).max(160).optional(),
        operationId: z.string().trim().min(4).max(160).optional(),
      })
      .optional()
      .parse(req.body && Object.keys(req.body as object).length ? req.body : undefined)

    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: body?.operationId,
      kind: 'grant-craft-income',
      requestPayload: {
        sessionId: req.params.sessionId,
        characterId: body?.characterId ?? null,
      },
      execute: async () => {
        const craftCatalog = listEffectiveReference('craft')
        const familyByKey: Record<string, string | null | undefined> = {}
        for (const entry of craftCatalog) {
          if (entry.itemKey) familyByKey[entry.itemKey] = entry.groupName
          if (entry.id) familyByKey[entry.id] = entry.groupName
        }

        const seats = openSeats(req.params.sessionId).filter(
          (s) => !body?.characterId || s.characterId === body.characterId,
        )
        const credited: Array<{
          characterId: string
          characterName: string
          displayName: string
          family: string
          amount: number
          coin: 'copper' | 'silver'
          label: string
        }> = []
        const skipped: Array<{ characterId: string; characterName: string; reason: string }> = []

        const handout = await ensureHandoutForScheduledSession(req.params.sessionId)
        const handoutParticipants = handout ? [...handout.participants] : []

        for (const seat of seats) {
          const profile = getProfile(seat.email)
          const character = profile?.characters.find((c) => c.id === seat.characterId)
          if (!character) {
            skipped.push({
              characterId: seat.characterId,
              characterName: seat.characterName,
              reason: 'Personagem não encontrado.',
            })
            continue
          }
          const primaryFamily = resolvePrimaryCraftFamily(character.identity, familyByKey)
          const tier = craftIncomeTierForFamily(primaryFamily)
          if (!tier) {
            skipped.push({
              characterId: character.id,
              characterName: character.name,
              reason: 'Sem ofício principal cadastrado.',
            })
            continue
          }
          const primarySpec = character.identity?.craftSpecializations?.[0]
          const rawRoll = randomInt(tier.min, tier.max + 1)
          const amount = scaleCraftIncomeBySpecialtyLevel(rawRoll, primarySpec?.specialtyLevel)
          const coinName = COIN_LABEL[tier.coin]
          const label = `Renda de Ofício (${tier.family}): +${amount} ${coinName}`
          await creditCoins(seat.email, tier.coin, amount, label, {
            actorEmail: req.user!.email,
            sessionId: req.params.sessionId,
          })
          await appendCharacterHistoryEvent(seat.email, character.id, {
            kind: 'reward',
            title: label,
            detail: `Faixa oficial: ${tier.label}`,
            sessionId: req.params.sessionId,
          })
          credited.push({
            characterId: character.id,
            characterName: character.name,
            displayName: seat.displayName,
            family: tier.family,
            amount,
            coin: tier.coin,
            label,
          })

          const pIdx = handoutParticipants.findIndex(
            (p) => p.characterName.trim().toLowerCase() === character.name.trim().toLowerCase(),
          )
          const rewardRow = {
            type: 'currency' as const,
            label: `+${amount} ${coinName} (Renda · ${tier.family})`,
            ...(tier.coin === 'silver' ? { silver: amount } : {}),
          }
          if (pIdx >= 0) {
            handoutParticipants[pIdx] = {
              ...handoutParticipants[pIdx]!,
              rewards: [...handoutParticipants[pIdx]!.rewards, rewardRow],
            }
          }
        }

        if (handout && credited.length > 0) {
          await updateHandout(handout.id, { participants: handoutParticipants })
          await recordSessionAction({
            sessionId: req.params.sessionId,
            actorEmail: req.user!.email,
            characterName: req.user!.displayName || 'Narrador',
            kind: 'system',
            summary: `Renda de Ofício creditada: ${credited.map((c) => `${c.characterName} (+${c.amount} ${COIN_LABEL[c.coin]})`).join(' · ')}`,
          }).catch(() => undefined)
        }

        return { status: 200, body: { credited, skipped } }
      },
    })

    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

/**
 * Etapa 2.3: Acionar Descanso (Curto, Longo com consumo/alerta de suprimentos, ou Entre Atos
 * com opção integrada de creditar Renda de Ofício escalada pelo nível da especialidade).
 */
adminChronicleRouter.post('/sessions/:sessionId/rest', async (req, res, next) => {
  try {
    const session = requireSessionManager(req.params.sessionId, req.user!)
    assertOnlineVirtualSession(session)
    if (session.status === 'closed') {
      res.status(409).json(
        errorPayload('CONFLICT', 'Não é possível acionar descanso em mesa encerrada.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = z
      .object({
        mode: z.enum(['short', 'long', 'between_acts']),
        shortRestPercent: z.number().int().min(5).max(100).optional(),
        consumeSupplies: z.boolean().optional(),
        creditCraftIncome: z.boolean().optional(),
        characterIds: z.array(z.string().min(1).max(160)).max(40).optional(),
        operationId: z.string().trim().min(4).max(160).optional(),
      })
      .parse(req.body)

    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: body.operationId,
      kind: `rest:${body.mode}`,
      requestPayload: { sessionId: req.params.sessionId, ...body },
      execute: async () => {
        const chosen = new Set(body.characterIds ?? [])
        const seats = openSeats(req.params.sessionId).filter(
          (s) => chosen.size === 0 || chosen.has(s.characterId),
        )
        const craftCatalog = listEffectiveReference('craft')
        const familyByKey: Record<string, string | null | undefined> = {}
        for (const entry of craftCatalog) {
          if (entry.itemKey) familyByKey[entry.itemKey] = entry.groupName
          if (entry.id) familyByKey[entry.id] = entry.groupName
        }

        const results: Array<{
          characterId: string
          characterName: string
          displayName: string
          hpGain: number
          manaGain: number
          willGain: number
          clearedConditions: number
          consumedSupplies: string[]
          missingSupplies: string[]
          persistedConditions: string[]
          persistedRestLogs: string[]
          craftIncome?: { family: string; amount: number; coin: 'copper' | 'silver'; label: string } | null
        }> = []

        for (const seat of seats) {
          const restRes = await applyCharacterRest({
            email: seat.email,
            characterId: seat.characterId,
            mode: body.mode,
            shortRestPercent: body.shortRestPercent,
            consumeSupplies: body.consumeSupplies,
            sessionId: req.params.sessionId,
          })

          let craftIncome: { family: string; amount: number; coin: 'copper' | 'silver'; label: string } | null = null
          if (body.mode === 'between_acts' && body.creditCraftIncome) {
            const primaryFamily = resolvePrimaryCraftFamily(restRes.character.identity, familyByKey)
            const tier = craftIncomeTierForFamily(primaryFamily)
            if (tier) {
              const primarySpec = restRes.character.identity?.craftSpecializations?.[0]
              const rawRoll = randomInt(tier.min, tier.max + 1)
              const amount = scaleCraftIncomeBySpecialtyLevel(rawRoll, primarySpec?.specialtyLevel)
              const coinName = COIN_LABEL[tier.coin]
              const label = `Renda de Ofício (${tier.family}): +${amount} ${coinName}`
              await creditCoins(seat.email, tier.coin, amount, label, {
                actorEmail: req.user!.email,
                sessionId: req.params.sessionId,
              })
              await appendCharacterHistoryEvent(seat.email, restRes.character.id, {
                kind: 'reward',
                title: label,
                detail: `Entre Atos · Nível da especialidade ${primarySpec?.specialtyLevel ?? 0}`,
                sessionId: req.params.sessionId,
              })
              craftIncome = { family: tier.family, amount, coin: tier.coin, label }
            }
          }

          results.push({
            characterId: restRes.characterId,
            characterName: restRes.characterName,
            displayName: seat.displayName,
            hpGain: restRes.hpGain,
            manaGain: restRes.manaGain,
            willGain: restRes.willGain,
            clearedConditions: restRes.clearedConditions,
            consumedSupplies: restRes.consumedSupplies,
            missingSupplies: restRes.missingSupplies,
            persistedConditions: restRes.persistedConditions,
            persistedRestLogs: restRes.persistedRestLogs,
            craftIncome,
          })
        }

        const modeTitle =
          body.mode === 'short'
            ? 'Descanso Curto'
            : body.mode === 'long'
              ? 'Descanso Longo'
              : 'Descanso Entre Atos'
        const alerts = results
          .filter((r) => r.missingSupplies.length > 0)
          .map((r) => `${r.characterName} sem: ${r.missingSupplies.join(', ')}`)
        const persistedLogs = results.flatMap((r) => r.persistedRestLogs ?? [])
        await recordSessionAction({
          sessionId: req.params.sessionId,
          actorEmail: req.user!.email,
          characterName: req.user!.displayName || 'Narrador',
          kind: 'system',
          summary: `${modeTitle} acionado para ${results.length} personagem(ns)`,
          detail: [
            alerts.length > 0 ? `Alertas de suprimentos: ${alerts.join(' · ')}` : '',
            ...persistedLogs,
          ]
            .filter(Boolean)
            .join(' · '),
        }).catch(() => undefined)

        return { status: 200, body: { mode: body.mode, results, supplyAlerts: alerts, persistedLogs } }
      },
    })
    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

/** Etapa 3.1 (antecipada para integração imediata com Maestria 0–5): Treino com NPC Mentor. */
adminChronicleRouter.post('/sessions/:sessionId/mentor-training', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        characterId: z.string().trim().min(1).max(160),
        craftKey: z.string().max(120).optional(),
        mentorNpcId: z.string().max(160).nullable().optional(),
        mentorName: z.string().trim().min(1).max(120),
        action: z.enum(['knowledge', 'level_up', 'unlock_recipe']),
        knowledgeDelta: z.number().int().min(1).max(20).optional(),
        recipeKey: z.string().max(160).optional(),
        recipeName: z.string().max(160).optional(),
        costCoin: z.enum(['gold', 'silver', 'copper']).optional(),
        costAmount: z.number().int().min(0).max(10_000).optional(),
      })
      .parse(req.body)

    const seat = openSeats(req.params.sessionId).find((s) => s.characterId === body.characterId)
    let ownerEmail = seat?.email
    if (!ownerEmail) {
      const owner = listProfiles().find((p) => p.characters.some((c) => c.id === body.characterId))
      ownerEmail = owner?.email
    }
    if (!ownerEmail) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado.', { requestId: req.requestId }))
      return
    }

    if (body.costCoin && body.costAmount && body.costAmount > 0) {
      const debit = await debitCoins(
        ownerEmail,
        body.costCoin,
        Math.floor(body.costAmount),
        `Instrução com ${body.mentorName}: -${Math.floor(body.costAmount)} ${COIN_LABEL[body.costCoin]}`,
        { actorEmail: req.user!.email, sessionId: req.params.sessionId, characterId: body.characterId },
      )
      if (!debit.ok) {
        res.status(400).json(errorPayload('VALIDATION_ERROR', debit.error || 'Saldo insuficiente para o treino.', { requestId: req.requestId }))
        return
      }
    }

    const result = await trainCharacterSpecialtyWithMentor({
      email: ownerEmail,
      characterId: body.characterId,
      craftKey: body.craftKey,
      mentorNpcId: body.mentorNpcId ?? null,
      mentorName: body.mentorName,
      action: body.action,
      knowledgeDelta: body.knowledgeDelta,
      recipeKey: body.recipeKey,
      recipeName: body.recipeName,
      actorEmail: req.user!.email,
      sessionId: req.params.sessionId,
    })

    await recordSessionAction({
      sessionId: req.params.sessionId,
      actorEmail: req.user!.email,
      characterId: result.character.id,
      characterName: result.character.name,
      kind: 'system',
      summary: `Treino com Mentor (${body.mentorName}): ${result.summary}`,
    }).catch(() => undefined)

    res.json(result)
  } catch (e) {
    next(e)
  }
})

/** Etapa 3.2: Névoa de Informação — destrancar/trancar campo sensível de NPC ou Monstro e salvar no Diário do Grupo. */
adminChronicleRouter.post('/sessions/:sessionId/reveal-field', async (req, res, next) => {
  try {
    const body = z
      .object({
        entityId: z.string().trim().min(1).max(160),
        fieldKey: z.enum([
          'secretNote',
          'hiddenAffiliation',
          'narratorNotes',
          'signs',
          'weaknesses',
          'resistances',
          'phase2',
        ]),
        reveal: z.boolean(),
        customContent: z.string().max(2000).optional(),
        detailId: z.string().max(80).optional(),
      })
      .parse(req.body)
    res.json(await revealEntityFieldInSession(req.params.sessionId, req.user!, body))
  } catch (e) {
    next(e)
  }
})

/** Etapa 3.2: Adicionar entrada direta ao Diário Descoberto do Grupo (Pessoas, Criaturas, Locais ou Pistas). */
adminChronicleRouter.post('/sessions/:sessionId/journal', async (req, res, next) => {
  try {
    const body = z
      .object({
        category: z.enum(['pessoas', 'criaturas', 'locais', 'pistas']),
        title: z.string().trim().min(1).max(160),
        content: z.string().trim().min(1).max(2000),
        entityId: z.string().max(160).optional(),
      })
      .parse(req.body)
    res.status(201).json(await addGroupJournalEntry(req.params.sessionId, req.user!, body))
  } catch (e) {
    next(e)
  }
})

/** Ajustar saldos rastreados e registrar contratos de NPC no Tesouro do Grupo. */
adminChronicleRouter.post('/sessions/:sessionId/treasury/adjust', async (req, res, next) => {
  try {
    const body = z
      .object({
        currencyDeltas: z
          .object({
            gold: z.number().int().optional(),
            silver: z.number().int().optional(),
            copper: z.number().int().optional(),
            bloodCoins: z.number().int().optional(),
            sealedContracts: z.number().int().optional(),
          })
          .optional(),
        issueSealedContracts: z
          .object({
            toCharacterId: z.string().min(1).max(160),
            amount: z.number().int().min(1).max(999),
          })
          .optional(),
        createContract: z
          .object({
            characterId: z.string().min(1).max(160),
            npcName: z.string().trim().min(1).max(120),
            npcType: z.string().trim().min(1).max(120),
            contractType: z.string().trim().min(1).max(120),
            description: z.string().trim().min(1).max(1000),
          })
          .optional(),
        note: z.string().max(240).optional(),
      })
      .strict()
      .parse(req.body)
    const result = await adjustPartyTreasury(req.params.sessionId, req.user!, body)
    publishSessionEvent(req.params.sessionId, 'treasury_update')
    res.json(result)
  } catch (e) {
    next(e)
  }
})

/** Etapa 3.3: Transferência entre Tesouro do Grupo e personagens (ou diretamente entre dois jogadores). */
adminChronicleRouter.post('/sessions/:sessionId/treasury/transfer', async (req, res, next) => {
  try {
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
    res.json(await transferTreasuryOrPlayer(req.params.sessionId, req.user!, body))
    publishSessionEvent(req.params.sessionId, 'treasury_update')
  } catch (e) {
    next(e)
  }
})

/** Etapa 4.2: Pilha de Undo e Desfazer Última Ação na Mesa do Narrador. */
adminChronicleRouter.get('/sessions/:sessionId/undo-stack', (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    res.json(listSessionUndoStack(req.params.sessionId))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/undo', async (req, res, next) => {
  try {
    const result = await undoLastMesaAction(req.params.sessionId, req.user!, async (payload) => {
      await debitCoins(payload.email, payload.coin, payload.amount, payload.label, {
        actorEmail: req.user!.email,
        sessionId: req.params.sessionId,
        characterId: payload.characterId,
      })
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/sessions/:sessionId/seated-conditions', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const seats = openSeats(req.params.sessionId)
    await Promise.all(seats.map((seat) => ensureProfileCharactersMigrated(seat.email).catch(() => undefined)))
    const rows = seats.map((seat) => {
      const profile = getProfile(seat.email)
      const character = profile?.characters.find((c) => c.id === seat.characterId)
      return {
        characterId: seat.characterId,
        characterName: seat.characterName,
        displayName: seat.displayName,
        species: character?.species ?? 'Mortal',
        hp: character?.hp ?? null,
        effects: character?.effects ?? [],
      }
    })
    res.json(rows)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/conditions', async (req, res, next) => {
  try {
    const body = z
      .object({
        targetType: z.enum(['character', 'threat', 'npc']),
        targetId: z.string().min(1).max(200),
        conditionKey: z.string().min(1).max(120),
        name: z.string().max(120).optional(),
        effectText: z.string().max(1000).optional(),
        removalRule: z.string().max(500).optional(),
        visibility: z.enum(['public', 'private', 'hidden_gm']).optional(),
        tickTrigger: z.enum(['start_of_turn', 'end_of_turn', 'none']).optional(),
        rollModifier: z.number().int().min(-20).max(20).nullable().optional(),
        recurringDamage: z.number().int().min(0).max(500).nullable().optional(),
        damageType: z.string().max(80).nullable().optional(),
        remainingTurns: z.number().int().min(1).max(100).nullable().optional(),
        durationRounds: z.number().int().min(1).max(100).nullable().optional(),
        durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
      })
      .parse(req.body)
    res.status(201).json(await applyMesaSceneCondition(req.params.sessionId, req.user!, body))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.delete('/sessions/:sessionId/conditions/:effectId', async (req, res, next) => {
  try {
    const query = z
      .object({
        targetType: z.enum(['character', 'threat', 'npc']),
        targetId: z.string().min(1).max(200),
      })
      .parse(req.query)
    res.json(
      await removeMesaSceneCondition(req.params.sessionId, req.user!, {
        targetType: query.targetType,
        targetId: query.targetId,
        effectId: req.params.effectId,
      }),
    )
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/analytics/session-line', (req, res) => {
  res.json(sessionActivityLineSeries(req.user!))
})

adminChronicleRouter.get('/analytics/mesa-activity', (req, res) => {
  res.json(adminMesaActivityStats(req.user!))
})

adminChronicleRouter.get('/analytics/player-characters', (req, res) => {
  res.json(
    adminPlayerCharactersByUser(
      req.user!.role === 'admin' ? undefined : (email) => canInspectPlayer(req.user!, email),
    ),
  )
})

adminChronicleRouter.get('/sessions/:sessionId/operations', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    await syncOperationsIfStale()
    const query = z
      .object({
        limit: z.coerce.number().int().min(1).max(200).optional(),
        offset: z.coerce.number().int().min(0).max(10_000).optional(),
      })
      .parse(req.query)
    res.json(listOperationsForSession(req.params.sessionId, query))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/masters', (req, res) => {
  const byEmail = new Map<string, { email: string; displayName: string; role: 'narrator' | 'admin' }>()
  if (req.user!.role === 'admin') {
    for (const p of listProfiles()) {
      if (p.role === 'narrator' || p.role === 'admin') {
        const key = p.email.trim().toLowerCase()
        byEmail.set(key, {
          email: key,
          displayName: p.displayName || key,
          role: p.role,
        })
      }
    }
  }
  const me = req.user!
  const myKey = me.email.trim().toLowerCase()
  if ((me.role === 'narrator' || me.role === 'admin') && !byEmail.has(myKey)) {
    byEmail.set(myKey, {
      email: myKey,
      displayName: me.displayName || myKey,
      role: me.role,
    })
  }
  const rows = [...byEmail.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' }),
  )
  res.json(rows)
})

/** Etapa 4: Combate por Rounds em Fases — Iniciar, Encerrar, Ataque da Ameaça, Janela de Reações. */
adminChronicleRouter.post('/sessions/:sessionId/combat/start', async (req, res, next) => {
  try {
    assertOnlineVirtualSession(requireSessionManager(req.params.sessionId, req.user!))
    const body = z
      .object({
        initialPhase: z.enum(['threat_phase', 'players_phase']).optional(),
        customReactionOverrides: z.record(z.string(), z.number().int().min(0).max(20)).optional(),
      })
      .parse(req.body ?? {})
    const result = await startPhasedCombat(req.params.sessionId, req.user!, body)
    res.status(201).json(result)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/combat/stop', async (req, res, next) => {
  try {
    res.json(await stopPhasedCombat(req.params.sessionId, req.user!))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.patch('/sessions/:sessionId/combat/reactions', async (req, res, next) => {
  try {
    const body = z
      .object({
        threatId: z.string().min(1).max(160),
        max: z.number().int().min(0).max(20).optional(),
        current: z.number().int().min(0).max(20).optional(),
      })
      .parse(req.body ?? {})
    const phasedCombat = await adjustThreatReactionsInCombat(
      req.params.sessionId,
      req.user!,
      body.threatId,
      { max: body.max, current: body.current },
    )
    res.json({ phasedCombat })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/combat/threat-attack', async (req, res, next) => {
  try {
    const body = z
      .object({
        threatId: z.string().min(1).max(160),
        mode: z.enum(['single', 'area']),
        targetCharacterIds: z.array(z.string().min(1).max(160)).max(20).optional(),
        attackLabel: z.string().max(120).optional(),
        attackRoll: z.number().int().min(1).max(100).optional(),
        attackBonus: z.number().int().min(-20).max(50).optional(),
        damageBase: z.number().int().min(0).max(1000),
        applyDamageNow: z.boolean().optional(),
      })
      .parse(req.body ?? {})
    res.json(await executeThreatAttackInCombat(req.params.sessionId, req.user!, body))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/combat/end-threat-phase', async (req, res, next) => {
  try {
    const phasedCombat = await endThreatPhaseInCombat(req.params.sessionId, req.user!)
    res.json({ phasedCombat })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/combat/resolve-reaction', async (req, res, next) => {
  try {
    const body = z
      .object({
        decision: z.enum(['accept', 'dodge', 'defend', 'counter']),
        reactionRoll: z.number().int().min(1).max(100).optional(),
        reactionBonus: z.number().int().min(-20).max(50).optional(),
        autoSuccess: z.boolean().optional(),
        counterDamage: z.number().int().min(1).max(500).optional(),
        counterMitigation: z.enum(['negate', 'half']).optional(),
      })
      .parse(req.body ?? {})
    res.json(await resolveEnemyReactionInCombat(req.params.sessionId, req.user!, body))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/sessions/:sessionId/npc-care/options', async (req, res, next) => {
  try {
    const session = requireSessionManager(req.params.sessionId, req.user!)
    assertOnlineVirtualSession(session)
    if (session.status !== 'open') {
      res.status(409).json(errorPayload('CONFLICT', 'O atendimento exige a sessão aberta.', { requestId: req.requestId }))
      return
    }
    const characterId = typeof req.query.characterId === 'string' ? req.query.characterId : ''
    const npcId = typeof req.query.npcId === 'string' ? req.query.npcId : ''
    const careType = typeof req.query.careType === 'string' ? req.query.careType : ''
    const seats = openSeats(req.params.sessionId)
    const carers = listSessionCareNpcs()
    let quote: Record<string, unknown> | null = null
    if (characterId && npcId && (careType === 'baixa' || careType === 'media' || careType === 'completa' || careType === 'gratis')) {
      const seat = seats.find((row) => row.characterId === characterId)
      if (!seat) {
        res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado entre os sentados na mesa.'))
        return
      }
      const conditionIds = typeof req.query.conditionIds === 'string' && req.query.conditionIds
        ? req.query.conditionIds.split(',').filter(Boolean)
        : []
      const planned = quoteNpcCare({
        email: seat.email,
        characterId,
        npcId,
        careType,
        conditionIds,
      })
      quote = {
        quoteVersion: planned.quoteVersion,
        hpBefore: planned.hpBefore,
        hpAfter: planned.hpAfter,
        healBy: planned.healBy,
        level: planned.level,
        coin: planned.tariff?.coin ?? null,
        amount: planned.tariff?.amount ?? 0,
        churchName: planned.churchName,
        removed: planned.removed.map((effect) => ({ id: effect.id, name: effect.name })),
        kept: planned.kept.map((effect) => ({ id: effect.id, name: effect.name })),
        wallet: planned.wallet,
        favorDifficulty:
          careType === 'gratis'
            ? planned.npc.favorDifficulty || (planned.level <= 4 ? 'serviço local' : 'missão de risco maior')
            : null,
      }
    }
    res.json({ carers, quote })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/npc-care', async (req, res, next) => {
  try {
    const session = requireSessionManager(req.params.sessionId, req.user!)
    assertOnlineVirtualSession(session)
    if (session.status !== 'open') {
      res.status(409).json(errorPayload('CONFLICT', 'O atendimento exige a sessão aberta.', { requestId: req.requestId }))
      return
    }
    const body = z
      .object({
        characterId: z.string().min(1).max(160),
        npcId: z.string().min(1).max(160),
        careType: z.enum(['baixa', 'media', 'completa', 'gratis']),
        conditionIds: z.array(z.string().min(1).max(160)).max(20).optional().default([]),
        quoteVersion: z.string().min(8).max(80),
        operationId: z.string().min(8).max(120).optional(),
      })
      .parse(req.body ?? {})

    const seats = openSeats(req.params.sessionId)
    const seat = seats.find((row) => row.characterId === body.characterId)
    if (!seat) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado entre os sentados na mesa.'))
      return
    }

    const op = await runIdempotent({
      actorEmail: req.user!.email,
      operationId: body.operationId,
      kind: 'npc-care',
      requestPayload: body,
      execute: async (): Promise<{ status: number; body: Record<string, unknown> }> => {
        const outcome = await performNpcCare({
          email: seat.email,
          characterId: seat.characterId,
          npcId: body.npcId,
          careType: body.careType as CareType,
          conditionIds: body.conditionIds,
          quoteVersion: body.quoteVersion,
          operationId: body.operationId,
          sessionId: req.params.sessionId,
          actorEmail: req.user!.email,
        })
        if (outcome.quote.tariff && outcome.quote.tariff.amount > 0) {
          const debit = await debitCoins(
            seat.email,
            outcome.quote.tariff.coin,
            outcome.quote.tariff.amount,
            `Atendimento com ${outcome.quote.npc.name}`,
            { actorEmail: req.user!.email, sessionId: req.params.sessionId, characterId: seat.characterId, operationId: body.operationId },
          )
          if (!debit.ok) {
            await restoreNpcCareSnapshot({
              email: seat.email,
              characterId: seat.characterId,
              hp: outcome.snapshot.hp,
              effects: outcome.snapshot.effects,
              churchFavors: outcome.snapshot.churchFavors,
              history: outcome.snapshot.history,
              sheetRevision: outcome.snapshot.sheetRevision,
            })
            return { status: 409, body: { ok: false, message: 'Saldo insuficiente para a tarifa do atendimento.' } }
          }
        }
        await recordSessionAction({
          sessionId: req.params.sessionId,
          actorEmail: req.user!.email,
          characterName: outcome.quote.npc.name,
          kind: 'system',
          summary: `Atendimento por ${outcome.quote.npc.name} (${body.careType}) em ${seat.characterName}: HP ${outcome.applied.hpCurrent}/${outcome.applied.hpMax}${
            outcome.applied.removed.length ? `; removeu ${outcome.applied.removed.map((row) => row.name).join(', ')}` : ''
          }${outcome.feeLabel ? ` (${outcome.feeLabel})` : ''}`,
        }).catch(() => undefined)
        return {
          status: 200,
          body: {
            ok: true as const,
            characterId: seat.characterId,
            removed: outcome.applied.removed,
            removedBy: 'npc_care',
            feeLabel: outcome.feeLabel,
            hpCurrent: outcome.applied.hpCurrent,
            hpMax: outcome.applied.hpMax,
            favor: outcome.favor,
          },
        }
      },
    })
    if (op.status >= 400) {
      res.status(op.status).json(errorPayload('INSUFFICIENT_FUNDS', String(op.body.message ?? 'Atendimento recusado.'), { requestId: req.requestId }))
      return
    }
    publishSessionEvent(req.params.sessionId, 'condition_update', { targetCharacterId: seat.characterId })
    publishSessionEvent(req.params.sessionId, 'vitals_update', { characterId: seat.characterId })
    res.status(op.status).json(op.body)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/npc-care/favors/:favorId/settle', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z.object({ characterId: z.string().min(1).max(160) }).parse(req.body ?? {})
    const seats = openSeats(req.params.sessionId)
    const seat = seats.find((row) => row.characterId === body.characterId)
    if (!seat) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado entre os sentados na mesa.'))
      return
    }
    const favor = await settleChurchFavor({
      email: seat.email,
      characterId: seat.characterId,
      favorId: req.params.favorId,
    })
    res.json({ favor })
  } catch (e) {
    next(e)
  }
})

/** Etapa 1.2 (Migrador Automático): Migração em lote de fichas antigas (incluindo rascunhos e fichas em revisão). */
adminChronicleRouter.post('/migrate-legacy-characters', async (req, res, next) => {
  try {
    const summary = await migrateAllLegacyCharacters(req.user!.email)
    res.json(summary)
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/registered-players', (req, res) => {
  const rows = listRegisteredPlayers()
    .filter((p) => canInspectPlayer(req.user!, p.email))
    .map((p) => ({
      id: p.id,
      publicId: p.id,
      displayName: p.displayName,
      handle: p.handle,
      memberSince: p.memberSince,
      characters: p.characters,
      ...(req.user!.role === 'admin' ? { email: p.email } : {}),
    }))
  res.json(rows)
})

// ============================================================================
// FASE 4: RECEITAS DE OFICINAS, PEDIDOS DO FERREIRO E ESTUDOS DOS CAÇADORES
// ============================================================================

adminChronicleRouter.get('/workshop-recipes', async (_req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncWorkshopRecipesIfStale().catch(() => undefined)])
    const materials = listEntities({ kind: 'equipment' })
      .filter((e) => e.shopCategory === 'materials')
      .map((m) => ({
        id: m.id,
        name: m.name,
        rarity: m.rarity ?? 'comum',
        originalRarityLabel: m.extraMetadata?.originalRarity ?? null,
        craftName: m.craftName ?? null,
        visibility: m.visibility,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    const crafts = listEffectiveReference('craft', { includeProposed: true }).map((c) => ({
      id: c.id,
      itemKey: c.itemKey ?? c.name,
      name: c.name,
      groupName: c.groupName ?? '',
    }))
    res.json({
      config: getWorkshopConfig(),
      recipes: listAllWorkshopRecipesForAdmin(),
      materials,
      crafts,
    })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.put('/workshop-config', async (req, res, next) => {
  try {
    const body = z
      .object({
        rarityDurationMinutes: z.record(z.string(), z.number().int().min(0).max(10_080)).optional(),
        cancelPolicy: z.enum(['refund_before_ready', 'queue_only']).optional(),
      })
      .parse(req.body ?? {})
    const config = await updateWorkshopConfig(body)
    res.json({ config })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.put('/workshop-recipes', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const body = z
      .object({
        id: z.string().max(160).optional(),
        outputEntityId: z.string().min(1).max(160),
        craftMode: z.enum(['any', 'all']).optional(),
        requiredCrafts: z.array(z.string().min(1).max(120)).min(1).max(10),
        requiredMasteryLevel: z.number().int().min(0).max(5).optional(),
        ingredientGroups: z
          .array(
            z.object({
              id: z.string().max(120).optional(),
              label: z.string().max(120).optional(),
              mode: z.enum(['all', 'any']),
              items: z
                .array(
                  z.object({
                    materialEntityId: z.string().min(1).max(160),
                    materialName: z.string().max(160).optional().default(''),
                    quantity: z.number().int().min(1).max(999),
                  }),
                )
                .min(1)
                .max(20),
            }),
          )
          .max(20),
        reusableTools: z
          .array(
            z.object({
              name: z.string().min(1).max(120),
              entityId: z.string().max(160).nullable().optional(),
              craftKey: z.string().max(120).nullable().optional(),
            }),
          )
          .max(10)
          .optional(),
        status: z.enum(['review_required', 'approved', 'disabled']).optional(),
        npcFee: z
          .object({
            coin: z.enum(['gold', 'silver', 'copper']),
            amount: z.number().int().min(0).max(100_000),
          })
          .nullable()
          .optional(),
        durationMinutes: z.number().int().min(0).max(10_080).nullable().optional(),
        attributeKey: z
          .enum(OFFICIAL_ATTRIBUTE_KEYS as [OfficialAttributeKey, ...OfficialAttributeKey[]])
          .optional(),
        difficulty: z.number().int().min(0).max(30).optional(),
        failurePolicy: z.enum(['consume_materials', 'keep_materials']).optional(),
        allowedSources: z.array(z.enum(['npc', 'self'])).min(1).max(2).optional(),
      })
      .parse(req.body ?? {})

    const recipe = await saveWorkshopRecipe({
      ...body,
      ingredientGroups: body.ingredientGroups.map((g) => ({
        id: g.id ?? randomUUID(),
        label: g.label,
        mode: g.mode,
        items: g.items,
      })),
      actorEmail: req.user!.email,
    })
    res.json({ recipe })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/workshop-recipes/create-material', async (req, res, next) => {
  try {
    const body = z
      .object({
        name: z.string().trim().min(2).max(120),
        description: z.string().max(500).optional(),
        rarity: z.string().max(40).optional(),
        weightKg: z.number().min(0).max(100).optional(),
        craftName: z.string().max(120).optional(),
        publish: z.boolean().optional(),
      })
      .parse(req.body ?? {})
    const material = await createMaterialFromRecipeReview({
      ...body,
      ownerEmail: req.user!.email,
    })
    res.status(201).json({ material })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/sessions/:sessionId/workshop-orders', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const orders = await listWorkshopOrdersForSessionAdmin(req.params.sessionId)
    res.json({ orders })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/workshop-orders/:orderId/intervene', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        action: z.enum(['pause', 'resume', 'complete_now', 'cancel']),
        reason: z.string().trim().min(3).max(400),
      })
      .parse(req.body ?? {})
    const order = await interveneWorkshopOrderByNarrator({
      sessionId: req.params.sessionId,
      orderId: req.params.orderId,
      action: body.action,
      reason: body.reason,
      actorEmail: req.user!.email,
    })
    res.json({ order })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/hunter-studies/config', async (_req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncHunterStudiesIfStale().catch(() => undefined)])
    const queue = listHunterStudyQueueForAdmin()
    const monsters = listEntities({ kind: 'monster' })
      .map((m) => ({
        id: m.id,
        name: m.name,
        creatureType: m.creatureType ?? 'Monstro',
        visibility: m.visibility,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    const aptitudes = listEffectiveReference('aptitude', { includeProposed: true }).map((a) => ({
      key: a.itemKey ?? a.name,
      name: a.name,
    }))
    res.json({ ...queue, monsters, aptitudes })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.put('/hunter-studies/prey-map', async (req, res, next) => {
  try {
    const body = z
      .object({
        orderKey: z.string().min(1).max(120),
        orderName: z.string().min(1).max(160),
        sourcePreyText: z.string().max(500).optional(),
        allowedMonsterIds: z.array(z.string().min(1).max(160)).max(500).default([]),
        allowedCategories: z.array(z.string().min(1).max(120)).max(100).default([]),
        excludedMonsterIds: z.array(z.string().min(1).max(160)).max(200).optional(),
        clueTargets: z
          .array(
            z.object({
              key: z.string().max(120).optional().default(''),
              label: z.string().min(1).max(120),
              kind: z.enum(['condition', 'clue']),
            }),
          )
          .max(50)
          .optional(),
        approved: z.boolean(),
      })
      .parse(req.body ?? {})
    const preyConfig = await saveHunterOrderPreyConfig({
      ...body,
      actorEmail: req.user!.email,
    })
    res.json({ preyConfig })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.put('/hunter-studies/definitions', async (req, res, next) => {
  try {
    const body = z
      .object({
        id: z.string().max(160).optional(),
        orderKey: z.string().min(1).max(120),
        targetKind: z.enum(['monster', 'category', 'clue']),
        targetId: z.string().min(1).max(160),
        targetLabel: z.string().min(1).max(160),
        stages: z
          .array(
            z.object({
              milestoneId: z.string().max(120).optional(),
              title: z.string().min(1).max(160),
              acceptedSources: z
                .array(z.enum([...HUNTER_STUDY_SOURCE_TYPES] as [HunterStudySourceType, ...HunterStudySourceType[]]))
                .optional(),
              requirementText: z.string().max(400).optional(),
              pointsAmount: z.number().int().min(1).max(5).optional(),
              relatedAptitudeKey: z.string().max(120).nullable().optional(),
              fallbackAttributeKey: z
                .enum([...HUNTER_FALLBACK_ATTRIBUTE_KEYS] as [HunterFallbackAttributeKey, ...HunterFallbackAttributeKey[]])
                .optional(),
              revealFields: z.array(z.enum(['signs', 'habitat', 'description', 'resistances', 'weaknesses'])).optional(),
              allowWeaknessReveal: z.boolean().optional(),
            }),
          )
          .min(1)
          .max(10),
      })
      .parse(req.body ?? {})
    const definition = await saveHunterStudyDefinition(body)
    res.json({ definition })
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.get('/sessions/:sessionId/hunter-studies', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    await Promise.all([refreshEntitiesFromDatabase(), syncHunterStudiesIfStale().catch(() => undefined)])
    res.json(listHunterStudyQueueForAdmin(req.params.sessionId))
  } catch (e) {
    next(e)
  }
})

adminChronicleRouter.post('/sessions/:sessionId/hunter-studies/:entryId/review', async (req, res, next) => {
  try {
    requireSessionManager(req.params.sessionId, req.user!)
    const body = z
      .object({
        decision: z.enum(['approve', 'request_more', 'reject']),
        feedback: z.string().max(1000).optional(),
        pointsAmountOverride: z.number().int().min(1).max(5).optional(),
        relatedAptitudeKeyOverride: z.string().max(120).nullable().optional(),
        fallbackAttributeKeyOverride: z
          .enum([...HUNTER_FALLBACK_ATTRIBUTE_KEYS] as [HunterFallbackAttributeKey, ...HunterFallbackAttributeKey[]])
          .optional(),
        revealFieldsOverride: z
          .array(z.enum(['signs', 'habitat', 'description', 'resistances', 'weaknesses']))
          .optional(),
        allowWeaknessReveal: z.boolean().optional(),
        discoveryNote: z.string().max(1000).optional(),
      })
      .parse(req.body ?? {})
    const result = await reviewHunterStudyByNarrator({
      sessionId: req.params.sessionId,
      entryId: req.params.entryId,
      ...body,
      actorEmail: req.user!.email,
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})
