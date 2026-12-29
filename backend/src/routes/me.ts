import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../middlewares/requireUser.js'
import {
  deleteSavedFiltersForUser,
  readSavedFilters,
  syncFiltersIfStale,
  syncRulesIfStale,
  writeSavedFilters,
} from '../services/campaignBackupsAndSecrets.js'
import {
  confirmSessionPresence,
  entityMatchesCatalogScope,
  findActiveTableForCharacter,
  getScheduledSession,
  getEntity,
  handleSessionDeathChoice,
  hasConfirmedSessionPresence,
  isSessionManager,
  joinSessionWithCode,
  leaveSessionSeat,
  releaseCharacterFromSessions,
  listEntities,
  listPublishedSessionsForPlayers,
  purgeUserFromSessions,
  recordSessionAction,
  refreshEntitiesFromDatabase,
  replaceSessionCharacter,
  requireSeatedOpenSessionForAction,
  resolveCatalogScopeForViewer,
  respondNpcMission,
  rollPlayerCombatInitiative,
  sessionLiveAccess,
  syncSessionsIfStale,
  toParticipantSessionDTO,
} from '../services/sessionsAndCatalogStore.js'
import { creditCoins, exportCourtDataForUser, purgeUserCourtData, syncCourtIfStale } from '../services/alliancesWalletsAndAuctionsStore.js'
import {
  consumeCreationRollToken,
  convertCreationRollForClass,
  performSingleCreationRoll,
  speciesClassUsesMana,
  validateCreationRollToken,
} from '../services/creationRollToken.js'
import {
  commitDocument,
  loadDocument,
  runExclusive,
} from '../services/campaignDocuments.js'
import { dbLoadGrimoireSpells } from '../services/catalogEntitiesDb.js'
import { formatDateBR, formatDateTimeBR, requestTimeZone } from '../services/dateFormat.js'
import { ConflictError, errorPayload, ValidationError } from '../services/errors.js'
import { renderCharacterSheetPdf } from '../services/characterSheetPdf.js'
import {
  applyInitialVirtuesToStats,
  validateAptitudeSpecialties,
  validateClassVitalRolls,
  validateCraftSpecializations,
  validateInitialAttributes,
  validatePlayableOtherSpecies,
} from '../services/characterCreationRules.js'
import {
  HUNTER_STUDY_SOURCE_TYPES,
  CURRENT_CHARACTER_SCHEMA_VERSION,
  OFFICIAL_ATTRIBUTE_KEYS,
  STARTING_CHARACTER_BRONZE,
  canAccessGrimoireTab,
  computeArmorClassFromState,
  computeCaBaseFromRoll,
  computeMaxHp,
  computeMaxMana,
  countPlayerSkills,
  dieSidesFromNotation,
  foldLookup,
  getMaxPlayerSkills,
  getOfficialClassProfile,
  initialToolForCraft,
  isCaitiffLineageCondition,
  isConditionHidden,
  isGrimoireEntryAllowedForCharacter,
  isHunterOrderCompatibleWithMortalCreation,
  isVampireSpecies,
  resolvePrimaryCraftFamily,
  resolveSpeciesTraitRaceKey,
  type HunterStudySourceType,
  type OfficialAttributeKey,
} from '../services/rpgRulesEngine.js'
import {
  getCharacterStudiesWorkspace,
  normalizeHunterOrderKey,
  recordHunterStudyEvidence,
  submitHunterStudyToNarrator,
  syncHunterStudiesIfStale,
} from '../services/hunterStudies.js'
import { listEffectiveReference } from '../services/compendiumCatalogStore.js'
import { referenceVisibleToPlayer } from '../services/playerCatalogAccess.js'
import { runIdempotent } from '../services/idempotencyStore.js'
import { PROFILE_BUCKET, deleteStoredMedia, storeProfileImage } from '../services/mediaStorage.js'
import { createTargetedNotice, purgeUserNotificationReads } from '../services/notificationStore.js'
import { listOperationsFor, listOperationsPageFor, recordOperation, syncOperationsIfStale } from '../services/operationLog.js'
import { findActiveRepresentativeWeaponLink } from '../services/campaignRulesConfig.js'
import {
  getOrInitPresencialRecord,
  submitPlayerPresencialProposal,
} from '../services/presencialResults.js'
import {
  STARTING_CHARACTER_XP,
  acknowledgeCharacterReviewNote,
  adjustCreatedSkillCharge,
  castCharacterRitual,
  collectProfileMediaUrls,
  deleteOwnedCharacter,
  deleteProfileRecord,
  ensureProfile,
  ensureProfileCharactersMigrated,
  executeCharacterCraft,
  executeSessionVitalOrSkillAction,
  getCharacter,
  getCharacterBalanceStats,
  getProfile,
  grantClanWeaponToCharacter,
  isProfileMediaReferencedByOthers,
  linkPublishedArchiveItemToCharacter,
  patchCharacter,
  performInventoryItemAction,
  performSpeciesAction,
  publicPlayerId,
  purgeProfileRevisions,
  refreshEffects,
  removePersistentConditionValidated,
  resolveCharacterMigrationChoices,
  spendCharacterPendingReward,
  submitCharacter,
  syncProfilesIfStale,
  updateProfileAccount,
  updateProfileMedia,
  updateProfilePreferences,
  updateProfileSettingsAtomic,
  upsertCharacter,
  xpRequiredToAdvance,
} from '../services/profileStore.js'
import { checkSharedRateLimit, resetSharedRateLimit } from '../services/rateLimitStore.js'
import {
  countVisualLines,
  LORE_CHARS_PER_LINE,
  LORE_SUMMARY_CHARS_PER_LINE,
  MAX_LORE_CHARS,
  MAX_LORE_LINES,
  MAX_LORE_SUMMARY_CHARS,
  MAX_LORE_SUMMARY_LINES,
} from '../services/loreLimits.js'
import { readRules } from '../services/campaignRulesConfig.js'
import { classFromHouse, evaluateSubclassesForCharacter } from '../services/subclassCatalog.js'
import { deleteSupabaseAuthUser, invalidateAuthTokenCache } from '../services/supabaseAuth.js'

export const meRouter = Router()

meRouter.use(requireUser)
meRouter.use((req, _res, next) => {
  const isWrite = req.method !== 'GET' && req.method !== 'HEAD'
  const needsSessions =
    req.path.startsWith('/sessions') ||
    req.path.startsWith('/profile') ||
    req.path.startsWith('/dashboard') ||
    req.path.startsWith('/export') ||
    req.path.startsWith('/account') ||
    req.path.includes('/items/') ||
    req.path.includes('/species-action') ||
    req.path.includes('/cast-ritual') ||
    req.path.includes('/skill-charges') ||
    req.path.includes('/session-action') ||
    req.path.includes('/craft') ||
    req.path.includes('/remove-condition') ||
    req.path.endsWith('/submit') ||
    (req.path === '/characters' && req.method === 'POST')
  const tasks: Promise<unknown>[] = [syncProfilesIfStale({ fresh: isWrite })]
  if (needsSessions) tasks.push(syncSessionsIfStale({ fresh: isWrite }))
  void Promise.all(tasks)
    .then(() => next())
    .catch((err) => {
      if (isWrite) next(err)
      else next()
    })
})

function redactCharacterForPlayer<
  T extends { id: string; effects?: Array<{ visibility?: string }> },
>(character: T, ownerEmail?: string): T & { activeTable?: ReturnType<typeof findActiveTableForCharacter>; isActiveInTable?: boolean } {
  const activeTable = ownerEmail ? findActiveTableForCharacter(ownerEmail, character.id) : null
  const base = !character?.effects?.length
    ? character
    : {
        ...character,
        effects: character.effects.filter((eff) => !isConditionHidden(eff.visibility)),
      }
  return {
    ...base,
    activeTable,
    isActiveInTable: Boolean(activeTable && activeTable.status === 'open'),
  }
}

function redactProfileForPlayer<
  T extends { email: string; characters: Array<{ id: string; effects?: Array<{ visibility?: string }> }> },
>(profile: T): T {
  return {
    ...profile,
    characters: profile.characters.map((c) => redactCharacterForPlayer(c, profile.email)),
  }
}

meRouter.get('/profile', async (req, res, next) => {
  try {
    const email = req.user!.email
    await ensureProfile(email, req.user!.displayName, req.user!.role)
    const migratedProfile = (await ensureProfileCharactersMigrated(email)) ?? getProfile(email)!
    await refreshEffects(email)
    const freshProfile = getProfile(email) ?? migratedProfile
    res.json({
      ...redactProfileForPlayer(freshProfile),
      publicId: publicPlayerId(freshProfile.email),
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

const atomicSettingsSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  handle: z.string().trim().min(3).max(32).optional(),
  fiefOrigin: z.string().max(200).nullable().optional(),
  narrativePreference: z.string().max(200).nullable().optional(),
  bio: z.string().max(500, 'A biografia pode ter no máximo 500 caracteres.').nullable().optional(),
  visibility: z.enum(['private', 'court', 'open']).optional(),
  notifySessions: z.boolean().optional(),
  notifyChronicle: z.boolean().optional(),
  courtTitle: z.string().max(120).nullable().optional(),
  chronicleSlogan: z.string().max(200).nullable().optional(),
  archiveFocus: z.string().max(200).nullable().optional(),
  defaultRpgTitle: z.string().max(200).nullable().optional(),
})

meRouter.patch('/profile/settings', async (req, res, next) => {
  try {
    const body = atomicSettingsSchema.parse(req.body ?? {})
    const { displayName, handle, ...preferences } = body
    const updated = await updateProfileSettingsAtomic(req.user!.email, {
      ...(displayName !== undefined ? { displayName } : {}),
      ...(handle !== undefined ? { handle } : {}),
      preferences,
    })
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

const craftSpecializationSchema = z.object({
  oficioOrigemId: z.string().trim().min(1).max(120),
  craftKey: z.string().trim().min(1).max(120),
  craftName: z.string().trim().min(1).max(160),
  competenceKey: z.string().trim().max(120).nullable().optional(),
  role: z.enum(['primary', 'secondary']).optional(),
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
  craftFamilies: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
  craftSpecializations: z.array(craftSpecializationSchema).max(10).optional(),
  hunterOrderKey: z.string().max(120).nullable().optional(),
  hunterOrderName: z.string().max(160).nullable().optional(),
  socialRank: z.string().max(120).nullable().optional(),
  vampireStage: z.string().max(80).nullable().optional(),
  lineageCondition: z.string().max(120).nullable().optional(),
  bloodline: z.string().max(120).nullable().optional(),
  specialties: z.record(z.string(), z.array(z.string().max(120)).max(20)).optional(),
  backgroundsNote: z.string().max(2000).nullable().optional(),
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
})

const createdSkillSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(120),
  die: z.string().min(1).max(40),
  attribute: z.string().min(1).max(80),
  attributeMod: z.number().int().min(-10).max(10),
  howItWorks: z.string().max(2000),
  description: z.string().max(2000).optional(),
  readySkillKey: z.string().max(120).nullable().optional(),
  resourceName: z.string().max(80).nullable().optional(),
  maxCharges: z.number().int().min(0).max(5).optional(),
  currentCharges: z.number().int().min(0).max(5).optional(),
  manaCost: z.number().int().min(0).max(100).optional(),
  bloodCost: z.number().int().min(0).max(10).optional(),
  prerequisiteKey: z.string().max(120).optional(),
  origin: z.enum(['player', 'item', 'gm']).optional(),
  removesConditions: z.array(z.string().max(80)).max(20).optional(),
  weaponType: z.string().max(80).nullable().optional(),
  isWeaponDamageSkill: z.boolean().optional(),
})

function parseDieSides(die?: string | null): number | null {
  if (!die || !die.trim()) return null
  const sides = dieSidesFromNotation(die)
  if (!sides) {
    throw new ValidationError('Dado vital inválido. Escolha entre D4, D6, D8, D10, D12 ou D20.')
  }
  return sides
}

const optionalNonEmptyString = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && !v.trim() ? null : v),
    z.string().min(1).max(max).nullable().optional(),
  )

const createCharacterSchema = z.object({
  name: z.string().trim().min(1).max(120),
  species: z.string().trim().min(1).max(180),
  clan: z.string().max(160).nullable().optional(),
  faith: z.string().max(240).nullable().optional(),
  level: z.number().int().min(0).max(20).optional(),
  isPrimary: z.boolean().optional(),
  hp: poolSchema,
  blood: poolSchema.optional(),
  mana: poolSchema.optional(),
  will: poolSchema.optional(),
  dreamEssence: poolSchema.optional(),
  startingXp: z.number().int().min(0).max(100_000).optional(),
  draftRollToken: z.string().max(240).optional(),
  vitals: z
    .object({
      hpDie: z.string().max(10).optional(),
      hpRoll: z.number().int().optional(),
      manaDie: z.string().max(10).optional(),
      manaRoll: z.number().int().optional(),
      caDie: z.string().max(10).optional(),
      caBaseRoll: z.number().int().optional(),
      caValue: z.number().int().min(1).max(50).optional(),
      draftRollToken: z.string().max(240).optional(),
      locked: z.boolean().optional(),
    })
    .optional(),
  balanceStats: z.record(z.string(), z.number().min(0).max(10)).optional(),
  characterClass: optionalNonEmptyString(80),
  identityPatch: identityPatchSchema.optional(),
  createdSkills: z.array(createdSkillSchema).max(20).optional(),
  replacingSessionId: z.string().trim().min(1).max(160).optional(),
  replacingCharacterId: z.string().trim().min(1).max(160).optional(),
  operationId: z.string().trim().min(4).max(120).optional(),
})

/** Etapa 2: Sorteio único e travado no servidor para HP, Mana ou CA Base durante a criação (R09). */
meRouter.post('/characters/creation-roll', async (req, res, next) => {
  try {
    const body = z
      .object({
        draftRollToken: z.string().max(240).nullable().optional(),
        vitalKind: z.enum(['hp', 'mana', 'ca']).optional(),
        target: z.enum(['hp', 'mana', 'ca']).optional(),
        characterClass: z.string().trim().min(1).max(80),
        species: z.string().trim().min(1).max(180),
        attributes: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(req.body ?? {})

    const resolvedVitalKind = body.vitalKind ?? body.target
    if (!resolvedVitalKind) {
      throw new ValidationError('Informe qual dado inicial deseja rolar.')
    }

    const rolled = await performSingleCreationRoll({
      email: req.user!.email,
      draftRollToken: body.draftRollToken,
      vitalKind: resolvedVitalKind,
      characterClass: body.characterClass,
      species: body.species,
    })
    const profile = getOfficialClassProfile(body.characterClass)
    const attrs = body.attributes ?? {}
    const vigor = Math.max(0, Math.floor(Number(attrs.vigor ?? 0) || 0))
    const manaAttrKey = profile?.manaAttribute ?? 'inteligencia'
    const manaAttr = Math.max(0, Math.floor(Number(attrs[manaAttrKey] ?? 0) || 0))
    const hpMax = rolled.rolls.hpRoll != null ? Math.trunc(rolled.rolls.hpRoll + vigor) : null
    const manaMax = rolled.usesMana && rolled.rolls.manaRoll != null ? Math.trunc(rolled.rolls.manaRoll + manaAttr) : null
    const caBase = rolled.rolls.caBaseRoll != null ? Math.max(1, Math.floor(rolled.rolls.caBaseRoll / 2)) : null
    res.json({
      ...rolled,
      hpRoll: rolled.rolls.hpRoll,
      manaRoll: rolled.rolls.manaRoll,
      caBaseRoll: rolled.rolls.caBaseRoll,
      hpDie: rolled.rolls.hpDie,
      manaDie: rolled.rolls.manaDie,
      caDie: rolled.rolls.caDie,
      hpMax,
      manaMax,
      caBase,
    })
  } catch (e) {
    next(e)
  }
})

/** R11: Conversão canônica única no servidor ao trocar de classe durante a criação. */
meRouter.post('/characters/creation-roll/convert', async (req, res, next) => {
  try {
    const body = z
      .object({
        draftRollToken: z.string().trim().min(1).max(240),
        characterClass: z.string().trim().min(1).max(80),
        species: z.string().trim().min(1).max(180),
        attributes: z.record(z.string(), z.number()).optional(),
      })
      .parse(req.body ?? {})
    const converted = await convertCreationRollForClass({
      email: req.user!.email,
      draftRollToken: body.draftRollToken,
      characterClass: body.characterClass,
      species: body.species,
      attributes: body.attributes,
    })
    res.json(converted)
  } catch (e) {
    next(e)
  }
})

meRouter.post('/characters', async (req, res, next) => {
  try {
    await syncRulesIfStale({ fresh: true }).catch(() => undefined)
    const rules = readRules()
    const body = createCharacterSchema.parse(req.body)
    const headerOpId = req.header('idempotency-key')?.trim()
    const resolvedOperationId = body.operationId?.trim() || (headerOpId && headerOpId.length >= 4 ? headerOpId : undefined)

    const executeCreation = async (): Promise<{ status: number; body: Record<string, unknown> }> => {
      validatePlayableOtherSpecies(body.species)

      // R12: respeitar allowLevelZero configurado na campanha.
      // Nível 0 só é aplicado quando explicitamente solicitado e permitido pelas regras;
      // omissão ou tentativa de forjar nível > 1 sempre normaliza para 1.
      if (body.level === 0 && !rules.allowLevelZero) {
        throw new ValidationError(
          'A criação no nível 0 está desabilitada pelas regras atuais da campanha. O nível inicial mínimo é 1.',
        )
      }
      const startLevel = body.level === 0 && rules.allowLevelZero ? 0 : 1

      const classProfile = getOfficialClassProfile(body.characterClass)
      validateClassVitalRolls({
        characterClass: body.characterClass,
        hpDie: body.vitals?.hpDie,
        hpRoll: body.vitals?.hpRoll,
        manaDie: body.vitals?.manaDie,
        manaRoll: body.vitals?.manaRoll,
        caDie: body.vitals?.caDie,
        caBaseRoll: body.vitals?.caBaseRoll,
        caValue: body.vitals?.caValue,
      })

      const usesMana = speciesClassUsesMana(body.species, body.characterClass)
      const vigorBonus = Math.max(0, Math.floor(Number(body.balanceStats?.vigor ?? 0)))
      const manaAttrKey = classProfile?.manaAttribute ?? 'inteligencia'
      const manaAttrBonus = Math.max(0, Math.floor(Number(body.balanceStats?.[manaAttrKey] ?? 0)))

      const hpSides = parseDieSides(body.vitals?.hpDie)
      const effectiveHpSides = dieSidesFromNotation(classProfile?.hpDie) ?? hpSides
      const maxAllowedHp = effectiveHpSides != null ? effectiveHpSides + vigorBonus : 100
      if (body.hp.max < 1 || body.hp.max > maxAllowedHp || body.hp.current < 0 || body.hp.current > body.hp.max) {
        throw new ValidationError(
          effectiveHpSides != null
            ? `O HP inicial — ${body.hp.max} — deve ficar entre 1 e ${maxAllowedHp} para ${classProfile?.hpDie ?? body.vitals?.hpDie}${vigorBonus ? ` somando ${vigorBonus} de Vigor` : ''}.`
            : `O HP inicial — ${body.hp.max} — deve ficar entre 1 e ${maxAllowedHp}.`,
        )
      }
      const manaSides = parseDieSides(body.vitals?.manaDie)
      const effectiveManaSides = dieSidesFromNotation(classProfile?.manaDie) ?? manaSides
      if (usesMana && body.mana) {
        const maxAllowedMana = effectiveManaSides != null ? effectiveManaSides + manaAttrBonus : 100
        if (body.mana.max < 0 || body.mana.max > maxAllowedMana || body.mana.current < 0 || body.mana.current > body.mana.max) {
          throw new ValidationError(
            effectiveManaSides != null
              ? `A reserva inicial — ${body.mana.max} — deve ficar entre 1 e ${maxAllowedMana} para ${classProfile?.manaDie ?? body.vitals?.manaDie}${manaAttrBonus ? ` somando ${manaAttrBonus}` : ''}.`
              : `A reserva inicial — ${body.mana.max} — deve ficar entre 0 e ${maxAllowedMana}.`,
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
      if (body.identityPatch?.socialRank === 'Nobre' && !body.identityPatch.sire?.trim()) {
        throw new ValidationError('Personagens de condição Nobre precisam informar o Senhor Feudal ou Sire.')
      }
      validateInitialAttributes(body.balanceStats)
      const validatedCraft = validateCraftSpecializations({
        craftFamilies: body.identityPatch?.craftFamilies,
        craftSpecializations: body.identityPatch?.craftSpecializations,
      })
      validateAptitudeSpecialties({
        specialties: body.identityPatch?.specialties,
        balanceStats: body.balanceStats,
        enforceMinDots: 1,
        species: body.species,
        clan: body.clan,
        characterClass: body.characterClass,
        religion: body.faith,
      })

      // R10: validar o token SEM consumir ainda — só consome após todas as validações e gravação confirmada.
      const hasSubmittedVitalRolls =
        body.vitals?.hpRoll != null || body.vitals?.caBaseRoll != null || body.vitals?.manaRoll != null
      let verifiedRolls = {
        hpRoll: body.vitals?.hpRoll ?? null,
        manaRoll: body.vitals?.manaRoll ?? null,
        caBaseRoll: body.vitals?.caBaseRoll ?? null,
      }
      const submittedRollToken = body.draftRollToken ?? body.vitals?.draftRollToken
      if (submittedRollToken) {
        const validatedToken = await validateCreationRollToken({
          token: submittedRollToken,
          email: req.user!.email,
          characterClass: body.characterClass,
          species: body.species,
          hpRoll: body.vitals?.hpRoll,
          manaRoll: body.vitals?.manaRoll,
          caBaseRoll: body.vitals?.caBaseRoll,
        })
        verifiedRolls = {
          hpRoll: validatedToken.hpRoll,
          manaRoll: validatedToken.manaRoll,
          caBaseRoll: validatedToken.caBaseRoll,
        }
      } else if (hasSubmittedVitalRolls) {
        throw new ValidationError(
          'As rolagens de HP, Mana e CA Base precisam ser geradas pelo sorteio único oficial da criação.',
        )
      }
      const enforcedBalanceStats = applyInitialVirtuesToStats(
        body.balanceStats,
        body.characterClass,
        body.species,
      )
      const normalizedIdentityPatch = body.identityPatch
        ? {
            ...body.identityPatch,
            ...(validatedCraft.craftFamilies !== undefined ? { craftFamilies: validatedCraft.craftFamilies } : {}),
            ...(validatedCraft.craftSpecializations !== undefined
              ? { craftSpecializations: validatedCraft.craftSpecializations }
              : {}),
          }
        : undefined

      // Fase 4 (7.1): validar e normalizar ordem de caçador sem alterar clã vampírico
      if (!isVampireSpecies(body.species) && (normalizedIdentityPatch?.hunterOrderKey || normalizedIdentityPatch?.hunterOrderName)) {
        const orders = listEffectiveReference('mortal_order', { includeProposed: false })
        const reqKey = normalizeHunterOrderKey(
          normalizedIdentityPatch.hunterOrderKey || normalizedIdentityPatch.hunterOrderName,
        )
        const matched = orders.find(
          (o) =>
            normalizeHunterOrderKey(o.itemKey) === reqKey ||
            normalizeHunterOrderKey(o.name) === reqKey,
        )
        if (matched) {
          const orderRace = typeof matched.metadata?.race === 'string' ? matched.metadata.race : ''
          const isMortalChar = foldLookup(body.species).includes('mortal') || foldLookup(body.species).includes('cacador') || foldLookup(body.species).includes('humano')
          if (isMortalChar && orderRace && !isHunterOrderCompatibleWithMortalCreation(orderRace)) {
            throw new ValidationError(`A ordem "${matched.name}" pertence à raça ${orderRace} e não está habilitada para criação mortal.`)
          }
          normalizedIdentityPatch.hunterOrderKey = normalizeHunterOrderKey(matched.itemKey || matched.name)
          normalizedIdentityPatch.hunterOrderName = matched.name
        } else if (reqKey) {
          normalizedIdentityPatch.hunterOrderKey = reqKey
          normalizedIdentityPatch.hunterOrderName = normalizedIdentityPatch.hunterOrderName || reqKey
        }
      }

      const startingXp = rules.startingXp ?? STARTING_CHARACTER_XP
      const resolvedCaBaseRoll = verifiedRolls.caBaseRoll ?? null
      const resolvedCaBase =
        resolvedCaBaseRoll != null
          ? computeCaBaseFromRoll(resolvedCaBaseRoll)
          : body.vitals?.caValue ?? null
      const resolvedHpPool =
        verifiedRolls.hpRoll != null
          ? (() => {
              const hpMax = computeMaxHp(verifiedRolls.hpRoll, body.balanceStats)
              return { current: hpMax, max: hpMax }
            })()
          : body.hp
      const resolvedManaPool = usesMana
        ? verifiedRolls.manaRoll != null
          ? (() => {
              const manaMax = computeMaxMana(verifiedRolls.manaRoll, body.characterClass, body.balanceStats)
              return { current: manaMax, max: manaMax }
            })()
          : body.mana
        : undefined

      const craftCatalog = listEffectiveReference('craft')
      const craftFamilyByKey: Record<string, string | null | undefined> = {}
      for (const entry of craftCatalog) {
        if (entry.itemKey) craftFamilyByKey[entry.itemKey] = entry.groupName
        if (entry.id) craftFamilyByKey[entry.id] = entry.groupName
      }
      const primaryCraftSpec =
        normalizedIdentityPatch?.craftSpecializations?.find((s) => s.role === 'primary') ??
        normalizedIdentityPatch?.craftSpecializations?.[0]
      const primaryCraftFamily = resolvePrimaryCraftFamily(normalizedIdentityPatch, craftFamilyByKey)
      const starterToolSpec = primaryCraftFamily
        ? initialToolForCraft({
            family: primaryCraftFamily,
            craftKey: primaryCraftSpec?.craftKey ?? normalizedIdentityPatch?.craftKey,
            craftName: primaryCraftSpec?.craftName ?? normalizedIdentityPatch?.craftName,
          })
        : null
      const starterInventory: Array<{
        id: string
        name: string
        description?: string
        category: 'weapon' | 'armor' | 'elixir' | 'food' | 'ritual' | 'material' | 'trinket' | 'other'
        rarity: 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'
        weightKg: number
        equipped: boolean
        slot?: 'head' | 'torso' | 'hands' | 'feet' | 'rings' | 'accessory' | null
        status: 'ok'
        statsLabel?: string
        durability?: { current: number; max: number }
        sourceEntityId?: string
      }> = starterToolSpec
        ? [
            {
              id: randomUUID(),
              name: starterToolSpec.name,
              description: starterToolSpec.description,
              category: starterToolSpec.category,
              rarity: starterToolSpec.rarity,
              weightKg: starterToolSpec.weightKg,
              equipped: false,
              status: 'ok' as const,
            },
          ]
        : []

      const readyCatalog = listEffectiveReference('ready_skill', { includeProposed: false })
      const normalizedCreatedSkills = (body.createdSkills ?? []).map((sk) => {
        if (sk.readySkillKey) {
          const matchedReady = readyCatalog.find(
            (r) =>
              r.itemKey === sk.readySkillKey ||
              r.id === sk.readySkillKey ||
              foldLookup(r.name) === foldLookup(sk.readySkillKey),
          )
          if (!matchedReady) {
            throw new ValidationError(`Habilidade pronta não encontrada no catálogo: ${sk.readySkillKey}.`)
          }
          const metaClasses = foldLookup(String(matchedReady.metadata?.['Classes Indicadas'] ?? matchedReady.className ?? ''))
          const metaSpecies = foldLookup(String(matchedReady.metadata?.['Espécies Indicadas'] ?? ''))
          const charCls = foldLookup(body.characterClass)
          const charSpeciesKey = resolveSpeciesTraitRaceKey(body.species)
          if (metaClasses && !metaClasses.includes('todas') && charCls && !metaClasses.includes(charCls)) {
            throw new ValidationError(`A habilidade "${matchedReady.name}" pertence a outra classe.`)
          }
          if (metaSpecies && !metaSpecies.includes('todas') && !metaSpecies.includes(charSpeciesKey)) {
            throw new ValidationError(`A habilidade "${matchedReady.name}" pertence a outra espécie.`)
          }
        }
        const maxCharges =
          typeof sk.maxCharges === 'number' && sk.maxCharges > 0
            ? Math.max(1, Math.min(5, Math.floor(sk.maxCharges)))
            : undefined
        return {
          ...sk,
          origin: 'player' as const,
          manaCost: usesMana ? Math.max(0, Math.floor(sk.manaCost ?? 0)) : undefined,
          bloodCost: isVampireSpecies(body.species) ? Math.max(0, Math.floor(sk.bloodCost ?? 0)) : undefined,
          maxCharges,
          ...(maxCharges != null ? { currentCharges: 0 } : {}),
        }
      })
      const maxInitialSkills = getMaxPlayerSkills(startLevel)
      if (countPlayerSkills(normalizedCreatedSkills) > maxInitialSkills) {
        throw new ValidationError(
          `Limite inicial de habilidades excedido para o nível ${startLevel} — máximo ${maxInitialSkills}.`,
        )
      }

      // Seção 15: validar vínculo de substituição pós-morte antes de criar (substituto não recebe 40 Bronze)
      let isValidatedPostDeathReplacement = false
      if (body.replacingSessionId || body.replacingCharacterId) {
        if (!body.replacingSessionId || !body.replacingCharacterId) {
          throw new ValidationError('Informe sessão e personagem falecido para criar substituto pós-morte.')
        }
        const targetSession = getScheduledSession(body.replacingSessionId)
        const prevChar = getCharacter(req.user!.email, body.replacingCharacterId)
        const seatedOnDead = targetSession?.seats?.some(
          (s) =>
            !s.leftAt &&
            s.email.toLowerCase() === req.user!.email.toLowerCase() &&
            s.characterId === body.replacingCharacterId,
        )
        if (
          !targetSession ||
          targetSession.status !== 'open' ||
          !seatedOnDead ||
          !prevChar ||
          (prevChar.hp.current > 0 && !prevChar.deceased)
        ) {
          throw new ValidationError(
            'Vínculo de substituição pós-morte inválido: exige mesa aberta com seu personagem caído em 0 HP.',
          )
        }
        isValidatedPostDeathReplacement = true
      }

      // R02: validar arma representativa da origem ANTES de gravar personagem ou creditar moedas!
      const isCaitiffVampire =
        isVampireSpecies(body.species) &&
        (foldLookup(body.clan) === 'caitiff' ||
          isCaitiffLineageCondition(normalizedIdentityPatch?.lineageCondition))
      const weaponLink = isCaitiffVampire
        ? null
        : findActiveRepresentativeWeaponLink(
            [
              body.clan,
              normalizedIdentityPatch?.hunterOrderKey,
              normalizedIdentityPatch?.hunterOrderName,
              ...body.species.split('·').map((part) => part.trim()),
            ],
            rules.clanWeaponLinks ?? [],
          )
      let clanWeaponGrantKey: string | undefined
      let clanWeaponHistoryEntry:
        | { id: string; at: string; kind: 'creation'; title: string; detail: string }
        | undefined
      if (weaponLink) {
        if (!weaponLink.builtIn) await refreshEntitiesFromDatabase().catch(() => undefined)
        const weaponEntity =
          getEntity(weaponLink.weaponEntityId) ??
          listEntities({ kind: 'equipment' }).find(
            (entity) => foldLookup(entity.name) === foldLookup(weaponLink.weaponName),
          )
        if (!weaponEntity && !weaponLink.builtIn) {
          throw new ValidationError('A arma representativa configurada não foi encontrada no catálogo.')
        }
        if (weaponEntity && weaponEntity.kind !== 'equipment') {
          throw new ValidationError('A referência da arma representativa não é um equipamento.')
        }
        const weaponCopy = {
          id: randomUUID(),
          name: weaponEntity?.name ?? weaponLink.weaponName,
          description: weaponEntity?.description ?? `Arma representativa de ${weaponLink.clanName}.`,
          category: 'weapon' as const,
          rarity: weaponLink.weaponRarity ?? weaponEntity?.rarity ?? ('comum' as const),
          weightKg: weaponEntity?.weightKg ?? 1.5,
          equipped: false,
          slot: null,
          status: 'ok' as const,
          statsLabel: weaponLink.handsText ?? weaponEntity?.statsText ?? weaponEntity?.handsText ?? undefined,
          durability: { current: 10, max: 10 },
          ...(weaponEntity ? { sourceEntityId: weaponEntity.id } : {}),
        }
        starterInventory.push(weaponCopy)
        clanWeaponGrantKey = `clan-weapon:${foldLookup(weaponLink.clanKey)}`
        clanWeaponHistoryEntry = {
          id: randomUUID(),
          at: new Date().toISOString(),
          kind: 'creation',
          title: `Arma representativa do clã recebida: ${weaponCopy.name}`,
          detail: `Entregue ao inventário sem equipar automaticamente (${weaponLink.clanKey}).`,
        }
      }

      // Seção 14: inicializar Força de Vontade conforme a Coragem para mortais/humanos e demais fichas sem valor prévio
      const coragemBase = Math.max(1, Math.min(10, Math.floor(Number(enforcedBalanceStats?.coragem ?? 1) || 1)))
      const resolvedWillPool =
        body.will && body.will.max > 0 ? body.will : { current: coragemBase, max: coragemBase }

      const creationStamp = new Date().toISOString()
      const creationHistory = [
        ...(clanWeaponHistoryEntry ? [clanWeaponHistoryEntry] : []),
        {
          id: randomUUID(),
          at: creationStamp,
          kind: 'creation' as const,
          title: `Inscrito nos registros de Beladona como ${body.species}`,
          detail:
            [
              body.clan ? `Linhagem: ${body.clan}` : null,
              body.characterClass ? `Classe: ${body.characterClass}` : null,
              primaryCraftSpec?.craftName || normalizedIdentityPatch?.craftName
                ? `Ofício: ${primaryCraftSpec?.craftName || normalizedIdentityPatch?.craftName}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ') || undefined,
        },
      ]

      const created = await upsertCharacter(req.user!.email, {
        name: body.name,
        species: body.species,
        clan: body.clan ?? undefined,
        faith: body.faith,
        identityPatch: normalizedIdentityPatch,
        inventory: starterInventory,
        createdSkills: normalizedCreatedSkills,
        level: startLevel,
        approval: 'draft',
        isPrimary: body.isPrimary ?? true,
        hp: resolvedHpPool,
        blood: isVampireSpecies(body.species) ? body.blood : undefined,
        mana: resolvedManaPool,
        will: resolvedWillPool,
        dreamEssence: resolveSpeciesTraitRaceKey(body.species) === 'feerico' ? body.dreamEssence : undefined,
        xp: { current: startingXp, toNext: xpRequiredToAdvance(startLevel), total: startingXp },
        subclass: null,
        secondarySubclass: null,
        characterClass: body.characterClass ?? null,
        balanceStats: enforcedBalanceStats,
        vitals: {
          hpDie: body.vitals?.hpDie ?? (verifiedRolls.hpRoll != null ? (classProfile?.hpDie ?? null) : null),
          dadoHp: body.vitals?.hpDie ?? (verifiedRolls.hpRoll != null ? (classProfile?.hpDie ?? null) : null),
          hpRoll: verifiedRolls.hpRoll ?? null,
          manaDie: usesMana ? (body.vitals?.manaDie ?? (verifiedRolls.manaRoll != null ? (classProfile?.manaDie ?? null) : null)) : null,
          dadoMana: usesMana ? (body.vitals?.manaDie ?? (verifiedRolls.manaRoll != null ? (classProfile?.manaDie ?? null) : null)) : null,
          manaRoll: usesMana ? (verifiedRolls.manaRoll ?? null) : null,
          caDie: body.vitals?.caDie ?? (resolvedCaBaseRoll != null ? (classProfile?.caDie ?? null) : null),
          dadoCa: body.vitals?.caDie ?? (resolvedCaBaseRoll != null ? (classProfile?.caDie ?? null) : null),
          divisorCa: 2,
          iniciativa: classProfile?.initiativeByClass.formula ?? '1d20 + Raciocínio',
          caBaseRoll: resolvedCaBaseRoll,
          caValue: resolvedCaBase,
          locked: true,
        },
        claimedRewardLevels: startLevel >= 1 ? [1] : [],
        unlockedSpeciesTraitTiers: startLevel >= 1 ? [1] : [],
        pendingRewards: {
          aptitudePoints: 0,
          attributePoints: 0,
          pendingPrimarySubclass: false,
          pendingSecondarySubclass: false,
        },
        schemaVersion: CURRENT_CHARACTER_SCHEMA_VERSION,
        levelUpHistory: [],
        lastRolledLevel: startLevel,
        wallet: { gold: 0, silver: 0, bronze: 0, bloodCoins: 0, sealedContracts: 0, faeFavors: 0 },
        walletLedger: [],
        initialToolGranted: Boolean(starterToolSpec),
        startingBronzeGranted: !isValidatedPostDeathReplacement,
        ...(clanWeaponGrantKey ? { clanWeaponGrantedKey: clanWeaponGrantKey } : {}),
        predecessorCharacterId: isValidatedPostDeathReplacement ? body.replacingCharacterId : undefined,
        turnEconomy: { action: false, reaction: false, movement: false },
        discoveredCodexIds: [],
        pendingMigrationChoices: {},
        history: creationHistory,
      })

      // R02: creditar 40 Bronze com rollback da ficha se o crédito falhar
      if (!isValidatedPostDeathReplacement) {
        try {
          await creditCoins(
            req.user!.email,
            'copper',
            STARTING_CHARACTER_BRONZE,
            'Moedas iniciais da criação do personagem',
            { characterId: created.id },
          )
        } catch (creditErr) {
          await deleteOwnedCharacter(req.user!.email, created.id).catch(() => undefined)
          throw creditErr
        }
      }

      // R10: consumir token de rolagem SOMENTE após confirmação completa da gravação + moedas
      if (submittedRollToken) {
        await consumeCreationRollToken(submittedRollToken, req.user!.email)
      }

      const finalChar = getCharacter(req.user!.email, created.id) ?? created
      return { status: 201, body: finalChar as unknown as Record<string, unknown> }
    }

    const { operationId: _ignoredOperationId, ...canonicalCreationPayload } = body
    const result = resolvedOperationId
      ? await runIdempotent({
          actorEmail: req.user!.email,
          operationId: resolvedOperationId,
          kind: 'character_create',
          requestPayload: canonicalCreationPayload,
          execute: executeCreation,
        })
      : await executeCreation()

    res.status(result.status).json(result.body)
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

const characterSheetPdfSchema = z.object({
  theme: z.enum(['white', 'beige', 'dark']),
  markup: z.string().min(1).max(2_500_000),
  css: z.string().min(1).max(100_000),
})

meRouter.post('/characters/:characterId/sheet-pdf', async (req, res, next) => {
  try {
    const character = getCharacter(req.user!.email, req.params.characterId)
    if (!character) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }

    const body = characterSheetPdfSchema.parse(req.body)
    if (
      !body.markup.includes('class="gothic-sheet"') ||
      !body.markup.includes(`data-character-id="${req.params.characterId}"`) ||
      !body.markup.includes(`data-theme="${body.theme}"`)
    ) {
      throw new ValidationError('Modelo de ficha inválido para este personagem.')
    }

    const pdf = await renderCharacterSheetPdf(body)
    const safeName =
      character.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'personagem'
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="ficha-${safeName}-${body.theme}.pdf"`)
    res.setHeader('Cache-Control', 'no-store, private')
    res.status(200).send(pdf)
  } catch (error) {
    next(error)
  }
})

const patchCharacterSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  clan: z.string().max(160).nullable().optional(),
  faith: z.string().max(240).nullable().optional(),
  portraitUrl: z.string().url().or(z.string().startsWith('data:image/')).nullable().optional(),
  isPrimary: z.boolean().optional(),
  showOnHome: z.boolean().optional(),
  hp: poolSchema.optional(),
  blood: poolSchema.optional(),
  mana: poolSchema.optional(),
  will: poolSchema.optional(),
  dreamEssence: poolSchema.optional(),
  subclass: optionalNonEmptyString(120),
  secondarySubclass: optionalNonEmptyString(120),
  characterClass: optionalNonEmptyString(80),
  identityPatch: identityPatchSchema.optional(),
  inventory: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.string().optional(),
        category: z.enum(['weapon', 'armor', 'elixir', 'food', 'ritual', 'material', 'trinket', 'other']),
        rarity: z.enum(['comum', 'incomum', 'raro', 'ancestral', 'proibido']),
        weightKg: z.number(),
        equipped: z.boolean().optional(),
        slot: z.enum(['head', 'torso', 'hands', 'feet', 'rings', 'accessory']).nullable().optional(),
        status: z.enum(['ok', 'broken', 'cooldown', 'drop']).optional(),
        statsLabel: z.string().optional(),
        durability: z.object({ current: z.number(), max: z.number() }).optional(),
        charges: z.number().int().min(0).max(999).optional(),
        quantity: z.number().int().min(1).max(9999).optional(),
        removesConditions: z.array(z.string().max(80)).max(20).optional(),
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
    const effectiveStats = body.balanceStats !== undefined ? body.balanceStats : current.balanceStats
    const effectiveFaith = body.faith !== undefined ? body.faith : current.identity?.faith

    if (body.identityPatch) {
      if (body.identityPatch.specialties !== undefined) {
        validateAptitudeSpecialties({
          specialties: body.identityPatch.specialties,
          balanceStats: effectiveStats,
          enforceMinDots: 1,
          species: current.species,
          clan: current.clan,
          characterClass: resolvedClass,
          subclass: current.subclass,
          secondarySubclass: current.secondarySubclass,
          religion: effectiveFaith,
        })
      }
    }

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
      const evaluated = await evaluateSubclassesForCharacter({
        className: resolvedClass,
        attributes: effectiveStats,
        faith: effectiveFaith,
        level: current.level,
      })
      const match = evaluated.find((item) => item.name === body.subclass)
      if (!match) {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', `Subclasse indisponível para a classe ${resolvedClass}.`, {
            requestId: req.requestId,
          }),
        )
        return
      }
      if (!match.eligible) {
        res.status(400).json(
          errorPayload(
            'VALIDATION_ERROR',
            `Subclasse "${body.subclass}" inelegível para esta ficha: ${match.missingRequirements.join('; ')}.`,
            { requestId: req.requestId, details: { missingRequirements: match.missingRequirements } },
          ),
        )
        return
      }
      if (current.subclass && foldLookup(current.subclass) !== foldLookup(body.subclass)) {
        res.status(409).json(
          errorPayload(
            'CONFLICT',
            'A primeira subclasse já foi escolhida e não pode ser trocada por esta ação.',
            { requestId: req.requestId },
          ),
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
      const evaluated = await evaluateSubclassesForCharacter({
        className: resolvedClass,
        attributes: effectiveStats,
        faith: effectiveFaith,
        level: current.level,
      })
      const match = evaluated.find((item) => item.name === body.secondarySubclass)
      if (!match) {
        res.status(400).json(
          errorPayload('VALIDATION_ERROR', `Subclasse II indisponível para a classe ${resolvedClass}.`, {
            requestId: req.requestId,
          }),
        )
        return
      }
      if (!match.eligible) {
        res.status(400).json(
          errorPayload(
            'VALIDATION_ERROR',
            `Subclasse II "${body.secondarySubclass}" inelegível para esta ficha: ${match.missingRequirements.join('; ')}.`,
            { requestId: req.requestId, details: { missingRequirements: match.missingRequirements } },
          ),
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
      ...(body.identityPatch !== undefined ? { identityPatch: body.identityPatch } : {}),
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
    res.json(redactCharacterForPlayer(updated, req.user!.email))
  } catch (e) {
    next(e)
  }
})

meRouter.post('/characters/:characterId/items/:itemId/action', async (req, res, next) => {
  try {
    const body = z
      .object({
        action: z.enum(['equip', 'unequip', 'use', 'consume', 'discard', 'dismantle']),
        slot: z.enum(['head', 'torso', 'hands', 'feet', 'rings', 'accessory']).nullable().optional(),
        sessionId: z.string().max(80).optional(),
        operationId: z.string().min(4).max(120).optional(),
      })
      .parse(req.body)

    const ch = getCharacter(req.user!.email, req.params.characterId)
    if (!ch) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    // R40: Política única da ficha oficial — equipar, desequipar, descartar, usar, consumir e desmontar
    // exigem sessão online aberta com o personagem sentado e ativo (no presencial passam pelo fechamento aprovado).
    requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: req.params.characterId,
      sessionId: body.sessionId,
      requireAlive: body.action === 'use',
      characterHpCurrent: ch.hp.current,
    })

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

/** Etapa 2.1: Ações reais de Espécie, Clã e Linhagem (Consumir Reserva de Sangue / Ativar Poder). */
meRouter.post('/characters/:characterId/species-action', async (req, res, next) => {
  try {
    const body = z
      .object({
        action: z.enum(['consume_blood_reserve', 'activate_power']),
        itemId: z.string().max(120).optional(),
        powerName: z.string().max(120).optional(),
        resource: z.enum(['blood', 'glamour', 'mana', 'will']).optional(),
        cost: z.number().int().min(1).max(20).optional(),
        healHp: z.number().int().min(0).max(100).optional(),
        sessionId: z.string().max(80).optional(),
      })
      .parse(req.body)

    const ch = getCharacter(req.user!.email, req.params.characterId)
    if (!ch) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const openSession = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: req.params.characterId,
      sessionId: body.sessionId,
      requireAlive: true,
      characterHpCurrent: ch.hp.current,
    })

    const result = await performSpeciesAction({
      email: req.user!.email,
      characterId: req.params.characterId,
      ...body,
      sessionId: openSession.id,
    })

    await recordSessionAction({
      sessionId: openSession.id,
      actorEmail: req.user!.email,
      characterId: result.character.id,
      characterName: result.character.name,
      kind: body.action === 'consume_blood_reserve' ? 'potion' : 'skill',
      summary: `${result.character.name}: ${result.summary}`,
    }).catch(() => undefined)

    res.json({
      ...result,
      character: redactCharacterForPlayer(result.character, req.user!.email),
    })
  } catch (e) {
    next(e)
  }
})

/** Etapa 2.2: Conjurar magia ou ritual com checagem automática de componentes rituais no inventário. */
meRouter.post('/characters/:characterId/cast-ritual', async (req, res, next) => {
  try {
    const body = z
      .object({
        spellId: z.string().max(160).optional(),
        spellName: z.string().max(160).optional(),
        componentItemId: z.string().max(120).optional(),
        sessionId: z.string().max(80).optional(),
      })
      .refine((v) => Boolean(v.spellId || v.spellName), { message: 'Informe a magia ou ritual.' })
      .parse(req.body)

    const ch = getCharacter(req.user!.email, req.params.characterId)
    if (!ch) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const openSession = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: req.params.characterId,
      sessionId: body.sessionId,
      requireAlive: true,
      characterHpCurrent: ch.hp.current,
    })

    const result = await castCharacterRitual({
      email: req.user!.email,
      characterId: req.params.characterId,
      ...body,
      sessionId: openSession.id,
    })

    await recordSessionAction({
      sessionId: openSession.id,
      actorEmail: req.user!.email,
      characterId: result.character.id,
      characterName: result.character.name,
      kind: 'skill',
      summary: `${result.character.name}: ${result.summary}`,
    }).catch(() => undefined)

    res.json({
      ...result,
      character: redactCharacterForPlayer(result.character, req.user!.email),
    })
  } catch (e) {
    next(e)
  }
})

/** Acúmulo e gasto de cargas em habilidades com recurso próprio — somente em mesa aberta. */
meRouter.post('/characters/:characterId/skill-charges', async (req, res, next) => {
  try {
    const body = z
      .object({
        skillId: z.string().min(1).max(160),
        delta: z.union([z.literal(1), z.literal(-1)]),
        sessionId: z.string().max(80).optional(),
      })
      .parse(req.body ?? {})

    const ch = getCharacter(req.user!.email, req.params.characterId)
    if (!ch) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const openSession = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: req.params.characterId,
      sessionId: body.sessionId,
      requireAlive: true,
      characterHpCurrent: ch.hp.current,
    })

    const result = await adjustCreatedSkillCharge({
      email: req.user!.email,
      characterId: req.params.characterId,
      skillId: body.skillId,
      delta: body.delta,
      sessionId: openSession.id,
    })
    await recordSessionAction({
      sessionId: openSession.id,
      actorEmail: req.user!.email,
      characterId: result.character.id,
      characterName: result.character.name,
      kind: 'skill',
      summary: result.summary,
    }).catch(() => undefined)

    res.json({
      ...result,
      character: redactCharacterForPlayer(result.character, req.user!.email),
    })
  } catch (e) {
    next(e)
  }
})

/** Grimório filtrado por Classe, Espécie e Religião no servidor. */
meRouter.get('/characters/:characterId/grimoire', async (req, res, next) => {
  try {
    await ensureProfileCharactersMigrated(req.user!.email)
    const ch = getCharacter(req.user!.email, req.params.characterId)
    if (!ch) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const hasAccess = canAccessGrimoireTab({
      species: ch.species,
      clan: ch.clan,
      otherSpeciesType: ch.identity?.lineageCondition,
      characterClass: ch.characterClass,
      subclass: ch.subclass,
      secondarySubclass: ch.secondarySubclass,
    })
    if (!hasAccess) {
      res.json({ accessible: false, entries: [] })
      return
    }
    await refreshEntitiesFromDatabase()
    const contexts = resolveCatalogScopeForViewer(req.user!.email, undefined, req.user!.role)
    const archiveGrimoire = listEntities({ kind: 'archive' }).filter(
      (e) =>
        e.visibility === 'published' &&
        e.classification !== 'relic' &&
        e.classification !== 'amulet' &&
        (e.classification === 'grimoire' || e.archiveCategory === 'rituals') &&
        (req.user!.role === 'admin' || entityMatchesCatalogScope(e, contexts)),
    )
    const spellsRef = [
      ...listEffectiveReference('magic', { includeProposed: false }),
      ...listEffectiveReference('grimoire', { includeProposed: false }),
    ].filter((row) => referenceVisibleToPlayer(row))
    const seenNames = new Set<string>()
    const combined = [
      ...archiveGrimoire.map((e) => ({
        id: e.id,
        itemKey: e.id,
        name: e.name,
        description: e.description ?? '',
        groupName: e.statsText || 'Grimório',
        kind: e.classification || 'grimoire',
        visibility: e.visibility,
        suggestedClass: e.suggestedClass ?? e.clan ?? undefined,
        magicType: e.magicType ?? undefined,
        restrictionText: e.restrictionText ?? undefined,
        metadata: {
          ...(e.extraMetadata ?? {}),
          Classe: e.suggestedClass ?? e.clan ?? '',
          suggestedClass: e.suggestedClass ?? e.clan ?? '',
          Raridade: e.rarity ?? 'comum',
          ...(e.magicType ? { magicType: e.magicType } : {}),
          ...(e.restrictionText ? { restriction: e.restrictionText } : {}),
          ...(e.roleText ? { role: e.roleText } : {}),
        } as Record<string, unknown>,
      })),
      ...spellsRef.map((r) => ({
        id: r.id,
        itemKey: r.itemKey,
        name: r.name,
        description: r.description ?? '',
        groupName: r.groupName ?? 'Magia',
        kind: r.kind,
        className: r.className,
        metadata: r.metadata ?? {},
      })),
    ].filter((row) => {
      const k = foldLookup(row.name)
      if (!k || seenNames.has(k)) return false
      seenNames.add(k)
      return true
    })

    const filtered = combined
      .map((entry) => {
        const evalRes = isGrimoireEntryAllowedForCharacter(entry, {
          species: ch.species,
          clan: ch.clan,
          otherSpeciesType: ch.identity?.lineageCondition,
          characterClass: ch.characterClass,
          subclass: ch.subclass,
          secondarySubclass: ch.secondarySubclass,
          religion: ch.identity?.faith,
          level: ch.level,
        })
        if (!evalRes.visible) return null
        return {
          ...entry,
          lockedByLevel: evalRes.lockedByLevel,
          requiredLevel: evalRes.requiredLevel,
          lockReason: evalRes.reason ?? null,
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)

    res.json({ accessible: true, entries: filtered })
  } catch (e) {
    next(e)
  }
})

/** Fase 4 (7.3): Caderno de Estudos dos Caçadores (leitura na ficha; interativo na mesa aberta). */
meRouter.get('/characters/:characterId/studies', async (req, res, next) => {
  try {
    await Promise.all([refreshEntitiesFromDatabase(), syncHunterStudiesIfStale().catch(() => undefined)])
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined
    let liveSessionId: string | undefined
    if (sessionId) {
      const sess = getScheduledSession(sessionId)
      const access = sessionLiveAccess(sessionId, req.user!)
      if (sess && sess.status === 'open' && access.ok) {
        liveSessionId = sess.id
      }
    }
    res.json(
      getCharacterStudiesWorkspace({
        email: req.user!.email,
        characterId: req.params.characterId,
        sessionId: liveSessionId,
      }),
    )
  } catch (e) {
    next(e)
  }
})

meRouter.post('/sessions/:sessionId/studies/evidence', async (req, res, next) => {
  try {
    await refreshEntitiesFromDatabase()
    const body = z
      .object({
        characterId: z.string().min(1).max(160),
        studyId: z.string().min(1).max(160),
        milestoneId: z.string().min(1).max(120),
        sourceType: z.enum([...HUNTER_STUDY_SOURCE_TYPES] as [HunterStudySourceType, ...HunterStudySourceType[]]),
        note: z.string().trim().min(3).max(2000),
        submitToNarrator: z.boolean().optional(),
      })
      .parse(req.body ?? {})

    const ch = getCharacter(req.user!.email, body.characterId)
    const seated = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: body.characterId,
      sessionId: req.params.sessionId,
      requireAlive: true,
      characterHpCurrent: ch?.hp.current,
    })

    const entry = await recordHunterStudyEvidence({
      email: req.user!.email,
      characterId: body.characterId,
      sessionId: seated.id,
      studyId: body.studyId,
      milestoneId: body.milestoneId,
      sourceType: body.sourceType,
      note: body.note,
      submitToNarrator: body.submitToNarrator,
    })
    res.status(201).json({ entry })
  } catch (e) {
    next(e)
  }
})

meRouter.post('/sessions/:sessionId/studies/:entryId/submit', async (req, res, next) => {
  try {
    const body = z.object({ characterId: z.string().min(1).max(160) }).parse(req.body ?? {})
    const ch = getCharacter(req.user!.email, body.characterId)
    const seated = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: body.characterId,
      sessionId: req.params.sessionId,
      requireAlive: true,
      characterHpCurrent: ch?.hp.current,
    })
    const entry = await submitHunterStudyToNarrator({
      email: req.user!.email,
      characterId: body.characterId,
      sessionId: seated.id,
      entryId: req.params.entryId,
    })
    res.json({ entry })
  } catch (e) {
    next(e)
  }
})

/** Etapa 2.4 & 2.5: Bancada de Crafting e Alquimia de Campo com trava rígida por nível de especialidade — 0 a 5. */
meRouter.post('/characters/:characterId/craft', async (req, res, next) => {
  try {
    const body = z
      .object({
        craftKey: z.string().max(120).optional(),
        recipeKey: z.string().trim().min(1).max(160),
        targetItemId: z.string().max(120).optional(),
        materialItemId: z.string().max(120).optional(),
        customItemName: z.string().max(120).optional(),
        sessionId: z.string().max(80).optional(),
      })
      .parse(req.body)

    const seated = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: req.params.characterId,
      sessionId: body.sessionId,
      requireAlive: true,
      characterHpCurrent: getCharacter(req.user!.email, req.params.characterId)?.hp.current,
    })

    const result = await executeCharacterCraft({
      email: req.user!.email,
      characterId: req.params.characterId,
      ...body,
      sessionId: seated.id,
    })

    if (body.sessionId) {
      const sess = getScheduledSession(body.sessionId)
      const access = sessionLiveAccess(body.sessionId, req.user!)
      if (sess && sess.status === 'open' && access.ok) {
        await recordSessionAction({
          sessionId: body.sessionId,
          actorEmail: req.user!.email,
          characterId: result.character.id,
          characterName: result.character.name,
          kind: 'declaration',
          summary: `${result.character.name} · Bancada: ${result.outcomeLabel}`,
        }).catch(() => undefined)
      }
    }

    res.json({
      ...result,
      character: redactCharacterForPlayer(result.character),
    })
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
      if (entity.classification === 'grimoire') {
        const grimEval = isGrimoireEntryAllowedForCharacter(
          {
            name: entity.name,
            description: entity.description,
            groupName: entity.archiveCategory,
            kind: entity.classification,
            visibility: entity.visibility,
            suggestedClass: entity.suggestedClass ?? entity.clan,
            magicType: entity.magicType,
            restrictionText: entity.restrictionText,
            metadata: {
              ...(entity.extraMetadata ?? {}),
              Classe: entity.suggestedClass ?? entity.clan ?? '',
              suggestedClass: entity.suggestedClass ?? entity.clan ?? '',
              Raridade: entity.rarity ?? 'comum',
              ...(entity.magicType ? { magicType: entity.magicType } : {}),
              ...(entity.restrictionText ? { restriction: entity.restrictionText } : {}),
            },
          },
          {
            species: ch.species,
            clan: ch.clan,
            otherSpeciesType: ch.identity?.lineageCondition,
            characterClass: ch.characterClass,
            subclass: ch.subclass,
            secondarySubclass: ch.secondarySubclass,
            religion: ch.identity?.faith,
            level: ch.level,
          },
        )
        if (!grimEval.visible) {
          throw new ValidationError(
            grimEval.reason || 'Este grimório pertence a outra classe, espécie ou religião.',
          )
        }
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

/** Jogador não concede XP a si mesmo — encaminha ficha ao mestre (exclusivo para mesa presencial fora de sessão online aberta). */
meRouter.post('/characters/:characterId/submit', async (req, res, next) => {
  try {
    const activeTable = findActiveTableForCharacter(req.user!.email, req.params.characterId)
    if (activeTable && activeTable.status === 'open') {
      res.status(409).json(
        errorPayload(
          'CONFLICT',
          `Este personagem está em sessão ao vivo aberta (${activeTable.title}). A ficha já está sendo atualizada ao vivo pela mesa do sistema; a solicitação de atualização presencial só se aplica fora de sessão online.`,
          { requestId: req.requestId, details: { sessionId: activeTable.sessionId } },
        ),
      )
      return
    }
    const body = z
      .object({
        note: z.string().max(1000).optional(),
        pendingUpdateRequest: z.string().max(1000).optional(),
      })
      .optional()
      .parse(req.body && typeof req.body === 'object' ? req.body : undefined)
    const requestNote = (body?.note ?? body?.pendingUpdateRequest ?? '').trim()
    const updated = await submitCharacter(req.user!.email, req.params.characterId, requestNote || null)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    await createTargetedNotice({
      recipientRole: 'narrator',
      senderEmail: req.user!.email,
      senderName: req.user!.displayName,
      title: `Ficha encaminhada: ${updated.name}`,
      message: requestNote
        ? `${req.user!.displayName} solicitou atualização presencial em ${updated.name}: ${requestNote.slice(0, 180)}`
        : `${req.user!.displayName} encaminhou a ficha de ${updated.name} para revisão/atualização presencial do mestre.`,
      href: '/admin/profile',
    }).catch(() => undefined)
    res.json(redactCharacterForPlayer(updated, req.user!.email))
  } catch (e) {
    next(e)
  }
})

/** Marca a nota do mestre (`reviewNote`) como visualizada pelo jogador, limpando-a do cabeçalho nas próximas visitas. */
meRouter.post('/characters/:characterId/ack-review-note', async (req, res, next) => {
  try {
    const updated = await acknowledgeCharacterReviewNote(req.user!.email, req.params.characterId)
    if (!updated) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    res.json({ ok: true, reviewNote: null })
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
        shopCategory: z.enum(['gear', 'consumables', 'food', 'materials', 'services']).optional(),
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

meRouter.post('/characters/:characterId/resolve-migration', async (req, res, next) => {
  try {
    await ensureProfileCharactersMigrated(req.user!.email)
    const current = getCharacter(req.user!.email, req.params.characterId)
    if (!current) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const body = z
      .object({
        craftFamilies: z.array(z.string().trim().min(1).max(120)).max(2).optional(),
        craftSpecializations: z.array(craftSpecializationSchema).max(2).optional(),
        skillWeaponTypes: z
          .array(
            z.object({
              skillId: z.string().min(1).max(160),
              weaponType: z.string().trim().max(80).nullable(),
              isWeaponDamageSkill: z.boolean().optional(),
            }),
          )
          .max(40)
          .optional(),
        subclass: optionalNonEmptyString(120),
      })
      .parse(req.body ?? {})

    let validatedCrafts:
      | {
          craftFamilies?: string[]
          craftSpecializations?: NonNullable<typeof body.craftSpecializations>
        }
      | undefined
    if (body.craftSpecializations !== undefined || body.craftFamilies !== undefined) {
      const checked = validateCraftSpecializations({
        craftFamilies: body.craftFamilies,
        craftSpecializations: body.craftSpecializations,
      })
      validatedCrafts = {
        craftFamilies: checked.craftFamilies,
        craftSpecializations: checked.craftSpecializations,
      }
    }

    if (body.subclass) {
      const rules = readRules()
      const unlockLevel = rules.subclassLevel ?? 5
      if (current.level < unlockLevel) {
        throw new ValidationError(`Subclasse só é desbloqueada a partir do nível ${unlockLevel}.`)
      }
      const resolvedClass = current.characterClass ?? classFromHouse(current.identity?.house)
      if (resolvedClass) {
        const evaluated = await evaluateSubclassesForCharacter({
          className: resolvedClass,
          faith: current.identity?.faith ?? null,
          level: current.level,
          attributes: current.balanceStats ?? {},
        })
        const match = evaluated.find((s) => s.name.toLowerCase() === body.subclass!.trim().toLowerCase())
        if (match && !match.eligible) {
          const reason = match.missingRequirements.join(' ') || 'Requisitos não atendidos.'
          throw new ValidationError(`Subclasse "${match.name}" não elegível: ${reason}`)
        }
      }
    }

    const result = await resolveCharacterMigrationChoices(req.user!.email, req.params.characterId, {
      craftFamilies: validatedCrafts?.craftFamilies,
      craftSpecializations: validatedCrafts?.craftSpecializations,
      skillWeaponTypes: body.skillWeaponTypes,
      subclass: body.subclass,
    })
    res.json({
      character: redactCharacterForPlayer(result.character),
      initialToolAdded: result.initialToolAdded,
    })
  } catch (e) {
    next(e)
  }
})

meRouter.post('/characters/:characterId/spend-reward', async (req, res, next) => {
  try {
    await ensureProfileCharactersMigrated(req.user!.email)
    const current = getCharacter(req.user!.email, req.params.characterId)
    if (!current) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const body = z
      .discriminatedUnion('kind', [
        z.object({
          kind: z.literal('attribute'),
          attributeKey: z.enum(OFFICIAL_ATTRIBUTE_KEYS as [OfficialAttributeKey, ...OfficialAttributeKey[]]),
        }),
        z.object({
          kind: z.literal('aptitude'),
          aptitudeKey: z.string().trim().min(1).max(80),
        }),
        z.object({
          kind: z.literal('primary_subclass'),
          subclass: z.string().trim().min(1).max(120),
        }),
        z.object({
          kind: z.literal('secondary_subclass'),
          subclass: z.string().trim().min(1).max(120),
        }),
      ])
      .parse(req.body ?? {})

    if (body.kind === 'primary_subclass' || body.kind === 'secondary_subclass') {
      const resolvedClass = current.characterClass ?? classFromHouse(current.identity?.house)
      if (resolvedClass) {
        const evaluated = await evaluateSubclassesForCharacter({
          className: resolvedClass,
          faith: current.identity?.faith ?? null,
          level: current.level,
          attributes: current.balanceStats ?? {},
        })
        const match = evaluated.find((s) => s.name.toLowerCase() === body.subclass.trim().toLowerCase())
        if (match && !match.eligible) {
          const reason = match.missingRequirements.join(' ') || 'Requisitos não atendidos.'
          throw new ValidationError(`Subclasse "${match.name}" não elegível: ${reason}`)
        }
      }
    }

    const updated = await spendCharacterPendingReward(req.user!.email, req.params.characterId, body)
    res.json(redactCharacterForPlayer(updated, req.user!.email))
  } catch (e) {
    next(e)
  }
})

/** Etapa 5.2: Remoção validada de condição pelo jogador (apenas via consumível compatível ou estado físico momentâneo). */
meRouter.post('/characters/:characterId/remove-condition', async (req, res, next) => {
  try {
    const body = z
      .object({
        conditionId: z.string().min(1).max(160).optional(),
        conditionKey: z.string().min(1).max(160).optional(),
        method: z.enum(['consumable', 'scene_physical']),
        itemId: z.string().min(1).max(160).optional(),
      })
      .parse(req.body ?? {})

    const ch = getCharacter(req.user!.email, req.params.characterId)
    if (!ch) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const openSession = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: req.params.characterId,
    })

    const result = await removePersistentConditionValidated({
      targetEmail: req.user!.email,
      targetCharacterId: req.params.characterId,
      conditionIds: body.conditionId ? [body.conditionId] : undefined,
      conditionKey: body.conditionKey,
      method: body.method,
      actorEmail: req.user!.email,
      actorCharacterId: req.params.characterId,
      itemId: body.itemId,
      sessionId: openSession.id,
    })
    res.json({
      character: redactCharacterForPlayer(result.targetCharacter, req.user!.email),
      removed: result.removed,
      removedBy: result.removedBy,
      consumedItemName: result.consumedItemName ?? null,
    })
  } catch (e) {
    next(e)
  }
})

meRouter.delete('/characters/:characterId/conditions/:conditionId', (_req, res) => {
  res.status(403).json(
    errorPayload(
      'FORBIDDEN',
      'Condições persistentes não podem ser apagadas manualmente. Use consumível compatível, habilidade de aliado ou atendimento de NPC especialista.',
    ),
  )
})

meRouter.post('/characters/:characterId/xp', (_req, res) => {
  res.status(403).json(
    errorPayload(
      'FORBIDDEN',
      'Somente o narrador ou administrador concede ou ajusta XP, ao vivo na mesa ou mediante solicitação de atualização da ficha presencial.',
    ),
  )
})

meRouter.get('/dashboard', async (req, res, next) => {
  try {
    await Promise.all([syncProfilesIfStale(), syncSessionsIfStale()])
    await ensureProfile(req.user!.email, req.user!.displayName, req.user!.role)
    const profile = (await ensureProfileCharactersMigrated(req.user!.email)) ?? getProfile(req.user!.email)!
    const scheduled = listPublishedSessionsForPlayers(req.user!.email)
    const now = Date.now()
    const upcoming = scheduled.filter((s) => s.status !== 'closed' && new Date(s.scheduledAt).getTime() >= now)
    const nextSession =
      scheduled.find((s) => s.canEnterLive) ??
      upcoming[0] ??
      scheduled.filter((s) => s.status !== 'closed').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0] ??
      null
    const activeChronicle = nextSession?.chronicleName ?? nextSession?.title ?? null
    const activeChars = profile.characters.filter((c) => !c.deceased)
    const homeCharacters =
      activeChars.length > 10
        ? activeChars.filter((c) => c.showOnHome).slice(0, 3)
        : activeChars
    const displayChars = homeCharacters.length > 0 ? homeCharacters : activeChars.slice(0, 3)
    res.json({
      activeChronicle: activeChronicle
        ? {
          name: activeChronicle,
          act: nextSession
            ? `Próximo encontro · ${formatDateBR(nextSession.scheduledAt, nextSession.timeZone || requestTimeZone(req))}`
            : '',
        }
        : null,
      nextSession: nextSession
        ? {
          id: nextSession.id,
          title: nextSession.chronicleName ?? nextSession.title,
          scheduledAt: nextSession.scheduledAt,
          timeZone: nextSession.timeZone,
          status: nextSession.status,
          hasConfirmedPresence: nextSession.hasConfirmedPresence,
          scheduledTimeReached: nextSession.scheduledTimeReached,
          canEnterLive: nextSession.canEnterLive,
        }
        : null,
      deceasedCount: profile.characters.filter((c) => c.deceased).length,
      characters: displayChars.map((c) => {
        const activeTable = findActiveTableForCharacter(req.user!.email, c.id)
        return {
          id: c.id,
          name: c.name,
          species: c.species,
          clan: c.clan,
          level: c.level,
          subclass: c.subclass ?? null,
          secondarySubclass: c.secondarySubclass ?? null,
          needsRuleReview: Boolean(c.needsRuleReview),
          selected: c.isPrimary,
          isPrimary: Boolean(c.isPrimary),
          activeTable,
          isActiveInTable: Boolean(activeTable && activeTable.status === 'open'),
          showOnHome: c.showOnHome,
          hp: c.hp,
          blood: c.blood,
          will: c.will ?? { current: 0, max: 0 },
          xp: { current: c.xp?.current ?? 0, max: c.xp?.toNext ?? 0, total: c.xp?.total ?? c.xp?.current ?? 0 },
        }
      }),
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
    if (character.deceased) {
      res.status(409).json(
        errorPayload('CONFLICT', 'Personagens falecidos permanecem em modo de leitura e não podem entrar na mesa.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const result = await joinSessionWithCode(
      req.params.sessionId,
      body.accessCode,
      { email: req.user!.email, displayName: req.user!.displayName },
      { id: character.id, name: character.name },
    )
    if (!result.ok) {
      if (result.reason === 'presencial_no_virtual_table') {
        res.status(409).json(
          errorPayload(
            'PRESENCIAL_NO_VIRTUAL_TABLE',
            'Sessões presenciais não possuem sala virtual ao vivo. Acompanhe pelo registro presencial.',
            { requestId: req.requestId },
          ),
        )
        return
      }
      if (result.reason === 'modality_required') {
        res.status(409).json(
          errorPayload(
            'MODALITY_REQUIRED',
            'A narradora precisa definir se esta sessão é Online ou Presencial antes de entrar ao vivo.',
            { requestId: req.requestId },
          ),
        )
        return
      }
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
    if (character.deceased) {
      res.status(409).json(
        errorPayload('CONFLICT', 'Personagens falecidos permanecem em modo de leitura e não podem entrar na mesa.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const session = getScheduledSession(req.params.sessionId)
    if (!session) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Sessão não encontrada', { requestId: req.requestId }))
      return
    }
    if (session.modalidade === 'presencial') {
      res.status(409).json(
        errorPayload(
          'PRESENCIAL_NO_VIRTUAL_TABLE',
          'Sessões presenciais não possuem sala virtual ao vivo para troca de assento.',
          { requestId: req.requestId },
        ),
      )
      return
    }
    if (session.needsModalityChoice || (session.status !== 'closed' && !session.modalidade)) {
      res.status(409).json(
        errorPayload(
          'MODALITY_REQUIRED',
          'A narradora precisa definir se esta sessão é Online ou Presencial antes de usar a sala virtual.',
          { requestId: req.requestId },
        ),
      )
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

/** R39: Consulta pelo jogador do próprio registro presencial e recibos confirmados. */
meRouter.get('/sessions/:sessionId/presencial-record', async (req, res, next) => {
  try {
    const email = req.user!.email.trim().toLowerCase()
    const session = getScheduledSession(req.params.sessionId)
    if (!session) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Sessão não encontrada.', { requestId: req.requestId }))
      return
    }
    const isAssociated =
      isSessionManager(session.id, req.user!) ||
      (session.effectiveParticipants ?? []).some((p) => p.participantEmail.trim().toLowerCase() === email) ||
      (session.seats ?? []).some((s) => s.email.trim().toLowerCase() === email) ||
      hasConfirmedSessionPresence(session, email)
    if (!isAssociated) {
      res.status(403).json(
        errorPayload('FORBIDDEN', 'Você não participou desta sessão presencial.', { requestId: req.requestId }),
      )
      return
    }
    const { record, previews } = await getOrInitPresencialRecord(req.params.sessionId)
    const ownEntries = record.entries.filter((e) => e.participantEmail.trim().toLowerCase() === email)
    const ownPreviews = previews.filter((p) => ownEntries.some((e) => e.characterId === p.characterId))
    const ownReceipts = record.receipts.filter((r) => r.participantEmail.trim().toLowerCase() === email)
    res.json({
      sessionId: record.sessionId,
      campaignId: record.campaignId,
      recordVersion: record.recordVersion,
      status: record.status,
      returnReason: record.returnReason ?? null,
      entries: ownEntries,
      previews: ownPreviews,
      receipts: ownReceipts,
    })
  } catch (e) {
    next(e)
  }
})

/** R39/R41/R42: Jogador envia proposta pós-sessão presencial apenas da ficha com que participou. */
meRouter.post('/sessions/:sessionId/presencial-proposal', async (req, res, next) => {
  try {
    const body = z
      .object({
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
            }),
          )
          .max(40)
          .optional(),
        notes: z.string().max(1000).optional(),
      })
      .parse(req.body ?? {})

    const result = await submitPlayerPresencialProposal({
      sessionId: req.params.sessionId,
      playerEmail: req.user!.email,
      entry: body,
    })
    res.json(result)
  } catch (e) {
    next(e)
  }
})

/** Seções 13 & 14: Ação validada no servidor para dano de HP ou ativação de habilidade na mesa aberta. */
meRouter.post('/characters/:characterId/session-action', async (req, res, next) => {
  try {
    const body = z
      .discriminatedUnion('kind', [
        z.object({
          kind: z.literal('damage'),
          sessionId: z.string().trim().min(1).max(160),
          amount: z.number().int().min(1).max(500),
          reason: z.string().trim().max(240).optional(),
        }),
        z.object({
          kind: z.literal('skill'),
          sessionId: z.string().trim().min(1).max(160),
          skillId: z.string().trim().min(1).max(160),
          note: z.string().trim().max(240).optional(),
        }),
      ])
      .parse(req.body ?? {})

    const ch = getCharacter(req.user!.email, req.params.characterId)
    if (!ch) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Personagem não encontrado', { requestId: req.requestId }))
      return
    }
    const openSession = requireSeatedOpenSessionForAction({
      email: req.user!.email,
      role: req.user!.role,
      characterId: req.params.characterId,
      sessionId: body.sessionId,
      requireAlive: body.kind === 'skill',
      characterHpCurrent: ch.hp.current,
    })

    const result = await executeSessionVitalOrSkillAction({
      email: req.user!.email,
      characterId: req.params.characterId,
      sessionId: openSession.id,
      ...(body.kind === 'damage'
        ? { action: 'damage' as const, damageAmount: body.amount }
        : { action: 'activate_skill' as const, skillId: body.skillId }),
    })

    const detail =
      body.kind === 'damage'
        ? (body.reason?.trim() || '')
        : (body.note?.trim() || '')

    await recordSessionAction({
      sessionId: openSession.id,
      actorEmail: req.user!.email,
      characterId: result.character.id,
      characterName: result.character.name,
      kind: body.kind === 'damage' ? 'damage' : 'skill',
      summary: result.summary,
      detail,
    }).catch(() => undefined)

    res.json({
      character: redactCharacterForPlayer(result.character, req.user!.email),
      summary: result.summary,
      detail,
    })
  } catch (e) {
    next(e)
  }
})

/** Seção 13.3: Rolagem de iniciativa do próprio personagem pelo jogador durante o combate na mesa aberta. */
meRouter.post('/sessions/:sessionId/combat-initiative', async (req, res, next) => {
  try {
    await syncRulesIfStale().catch(() => undefined)
    const body = z
      .object({
        characterId: z.string().trim().min(1).max(160),
        fixedRoll: z.number().int().min(1).max(20).optional(),
      })
      .parse(req.body ?? {})
    const result = await rollPlayerCombatInitiative(req.params.sessionId, req.user!, body.characterId, {
      fixedRoll: body.fixedRoll,
    })
    res.json({
      entry: result.entry,
      display: result.display,
      initiativeRound: result.initiativeRound,
      initiativeOrder: result.initiativeOrder,
    })
  } catch (e) {
    next(e)
  }
})

/** Seção 13.1: Aceitar ou recusar missão oferecida por NPC em cena. */
meRouter.post('/sessions/:sessionId/npc-missions/:missionId/respond', async (req, res, next) => {
  try {
    const body = z
      .object({
        decision: z.enum(['accept', 'decline']),
        characterId: z.string().trim().min(1).max(160).optional(),
      })
      .parse(req.body ?? {})
    const result = await respondNpcMission(req.params.sessionId, req.user!, req.params.missionId, body)
    res.json({ mission: result.mission })
  } catch (e) {
    next(e)
  }
})

/** Pós-morte na sessão aberta: substitui por outro personagem transferindo inventário e moedas ou entra como Espectador. */
meRouter.post('/sessions/:sessionId/death-choice', async (req, res, next) => {
  try {
    const rawBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
    const normalizedInput =
      rawBody.mode === 'replace'
        ? {
            mode: 'replace' as const,
            nextCharacterId:
              typeof rawBody.nextCharacterId === 'string' && rawBody.nextCharacterId.trim()
                ? rawBody.nextCharacterId
                : typeof rawBody.replacementCharacterId === 'string'
                  ? rawBody.replacementCharacterId
                  : '',
          }
        : rawBody
    const body = z
      .discriminatedUnion('mode', [
        z.object({ mode: z.literal('spectator') }),
        z.object({ mode: z.literal('replace'), nextCharacterId: z.string().trim().min(1).max(160) }),
      ])
      .parse(normalizedInput)

    const result = await handleSessionDeathChoice(req.params.sessionId, req.user!, body)
    res.json({
      session: toParticipantSessionDTO(result.session, req.user!.email),
      mode: result.mode,
      summary: result.summary,
      transferredItemsCount: result.transferredItemsCount ?? 0,
      replacementCharacter: result.replacementCharacter
        ? redactCharacterForPlayer(result.replacementCharacter, req.user!.email)
        : null,
    })
  } catch (e) {
    next(e)
  }
})

meRouter.get('/export', async (req, res, next) => {
  try {
    const email = req.user!.email
    await Promise.all([
      syncProfilesIfStale({ fresh: true }),
      syncCourtIfStale({ fresh: true }),
      syncFiltersIfStale(),
      syncOperationsIfStale({ fresh: true }),
    ])
    const profile = await ensureProfile(email, req.user!.displayName, req.user!.role)
    const court = exportCourtDataForUser(email)
    const savedFilters = readSavedFilters(email)
    const allOperations = req.query.allOperations === '1' || req.query.allOperations === 'true'
    const rawLimit = Number(req.query.operationsLimit)
    const rawOffset = Number(req.query.operationsOffset)
    const opsPage = listOperationsPageFor(email, { email, role: req.user!.role }, {
      all: allOperations,
      limit: Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 200,
      offset: Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0,
    })
    const payload = {
      schemaVersion: 'lgpd-export-v1',
      exportedAt: new Date().toISOString(),
      controller: 'As Crônicas de Beladona',
      legalNotice: 'Exportação integral de dados pessoais em formato estruturado (LGPD, Art. 18, II e V).',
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
      characters: redactProfileForPlayer(profile).characters,
      court,
      savedFilters,
      operations: opsPage.items,
      operationsMeta: {
        total: opsPage.total,
        returned: opsPage.items.length,
        offset: opsPage.offset,
        limit: opsPage.limit,
        hasMore: opsPage.hasMore,
        nextOffset: opsPage.nextOffset,
      },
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

type DeletionStepName = 'media' | 'revisions' | 'court' | 'sessions' | 'filters' | 'notifications' | 'profile' | 'authProvider'
type AccountDeletionJob = {
  email: string
  userId: string
  startedAt: string
  updatedAt: string
  mediaUrls: string[]
  remainingMediaUrls: string[]
  steps: Record<DeletionStepName, 'pending' | 'done' | 'failed'>
  lastErrors: Partial<Record<DeletionStepName, string>>
}

const DELETION_JOBS_DOC = 'account-deletion-jobs'

async function loadDeletionJobs(): Promise<Record<string, AccountDeletionJob>> {
  const doc = await loadDocument<Record<string, AccountDeletionJob>>(DELETION_JOBS_DOC).catch(() => null)
  return doc?.body && typeof doc.body === 'object' ? { ...doc.body } : {}
}

async function persistDeletionJobUpdate(
  emailKey: string,
  nextJob: AccountDeletionJob | null,
  localJobs: Record<string, AccountDeletionJob>,
): Promise<void> {
  if (nextJob) localJobs[emailKey] = nextJob
  else delete localJobs[emailKey]
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await commitDocument(DELETION_JOBS_DOC, localJobs)
      return
    } catch (err) {
      if (err instanceof ConflictError && attempt < 2) {
        const latest = await loadDeletionJobs()
        for (const k of Object.keys(localJobs)) delete localJobs[k]
        Object.assign(localJobs, latest)
        if (nextJob) localJobs[emailKey] = nextJob
        else delete localJobs[emailKey]
        continue
      }
      return
    }
  }
}

meRouter.delete('/account', async (req, res, next) => {
  try {
    const body = z
      .object({
        confirm: z.literal('excluir-minha-conta'),
      })
      .parse(req.body ?? {})
    void body
    const email = req.user!.email
    const emailKey = email.trim().toLowerCase()
    const userId = req.user!.userId
    const authHeader = req.headers.authorization

    const outcome = await runExclusive(`account-delete:${emailKey}`, async () => {
      const jobs = await loadDeletionJobs()
      const nowIso = new Date().toISOString()
      const existingJob = jobs[emailKey]
      const initialMedia = existingJob ? existingJob.mediaUrls : collectProfileMediaUrls(email)
      const job: AccountDeletionJob = existingJob
        ? { ...existingJob, updatedAt: nowIso, lastErrors: {} }
        : {
            email: emailKey,
            userId,
            startedAt: nowIso,
            updatedAt: nowIso,
            mediaUrls: initialMedia,
            remainingMediaUrls: [...initialMedia],
            steps: {
              media: 'pending',
              revisions: 'pending',
              court: 'pending',
              sessions: 'pending',
              filters: 'pending',
              notifications: 'pending',
              profile: 'pending',
              authProvider: 'pending',
            },
            lastErrors: {},
          }

      const persistProgress = async () => {
        job.updatedAt = new Date().toISOString()
        await persistDeletionJobUpdate(emailKey, job, jobs)
      }

      // 1) Mídia (retomável por URL pendente)
      if (job.steps.media !== 'done') {
        const failedUrls: string[] = []
        let mediaErrMsg = ''
        for (const url of job.remainingMediaUrls) {
          try {
            await deleteStoredMedia(url, {
              allowedBuckets: [PROFILE_BUCKET],
              ownerEmail: email,
              allowLegacyPath: !isProfileMediaReferencedByOthers(url, email),
              strict: true,
            })
          } catch (err) {
            failedUrls.push(url)
            mediaErrMsg = err instanceof Error ? err.message : String(err)
          }
        }
        job.remainingMediaUrls = failedUrls
        if (failedUrls.length === 0) {
          job.steps.media = 'done'
        } else {
          job.steps.media = 'failed'
          job.lastErrors.media = mediaErrMsg || 'Falha ao remover arquivos de mídia.'
        }
        await persistProgress()
      }

      // 2) Revisões de personagem
      if (job.steps.revisions !== 'done') {
        try {
          await purgeProfileRevisions(email)
          job.steps.revisions = 'done'
        } catch (err) {
          job.steps.revisions = 'failed'
          job.lastErrors.revisions = err instanceof Error ? err.message : String(err)
        }
        await persistProgress()
      }

      // 3) Corte, Sessões, Filtros e Notificações
      const parallelSteps: Array<[DeletionStepName, () => Promise<unknown>]> = [
        ['court', () => purgeUserCourtData(email)],
        ['sessions', () => purgeUserFromSessions(email)],
        ['filters', () => deleteSavedFiltersForUser(email)],
        ['notifications', () => purgeUserNotificationReads(email)],
      ]
      for (const [stepName, runner] of parallelSteps) {
        if (job.steps[stepName] === 'done') continue
        try {
          await runner()
          job.steps[stepName] = 'done'
        } catch (err) {
          job.steps[stepName] = 'failed'
          job.lastErrors[stepName] = err instanceof Error ? err.message : String(err)
        }
        await persistProgress()
      }

      // 4) Perfil (somente após mídia/revisões/vínculos concluídos ou para não perder lista de mídias)
      const preProfileReady =
        job.steps.media === 'done' &&
        job.steps.revisions === 'done' &&
        job.steps.court === 'done' &&
        job.steps.sessions === 'done' &&
        job.steps.filters === 'done' &&
        job.steps.notifications === 'done'

      if (preProfileReady && job.steps.profile !== 'done') {
        try {
          await deleteProfileRecord(email)
          job.steps.profile = 'done'
        } catch (err) {
          job.steps.profile = 'failed'
          job.lastErrors.profile = err instanceof Error ? err.message : String(err)
        }
        await persistProgress()
      }

      // Se o middleware de autenticação recriou um perfil mínimo durante a retomada após falha em authProvider,
      // remove-o novamente antes de encerrar o usuário no provedor de autenticação.
      if (preProfileReady && job.steps.profile === 'done' && getProfile(email)) {
        try {
          await deleteProfileRecord(email)
        } catch (err) {
          job.steps.profile = 'failed'
          job.lastErrors.profile = err instanceof Error ? err.message : String(err)
          await persistProgress()
        }
      }

      // 5) Provedor de autenticação (Supabase Auth) — somente após perfil removido
      if (preProfileReady && job.steps.profile === 'done' && job.steps.authProvider !== 'done') {
        try {
          await deleteSupabaseAuthUser(userId)
          job.steps.authProvider = 'done'
        } catch (err) {
          job.steps.authProvider = 'failed'
          job.lastErrors.authProvider = err instanceof Error ? err.message : String(err)
        }
        await persistProgress()
      }

      const pendingSteps = (Object.entries(job.steps) as Array<[DeletionStepName, string]>)
        .filter(([, st]) => st !== 'done')
        .map(([k]) => k)
      const completedSteps = (Object.entries(job.steps) as Array<[DeletionStepName, string]>)
        .filter(([, st]) => st === 'done')
        .map(([k]) => k)

      if (pendingSteps.length > 0) {
        return {
          complete: false as const,
          steps: job.steps,
          completedSteps,
          pendingSteps,
          errors: job.lastErrors,
        }
      }

      await persistDeletionJobUpdate(emailKey, null, jobs)
      return {
        complete: true as const,
        steps: job.steps,
        completedSteps,
        pendingSteps: [] as DeletionStepName[],
      }
    })

    if (!outcome.complete) {
      res.status(502).json(
        errorPayload(
          'ACCOUNT_DELETION_INCOMPLETE',
          `A exclusão da conta não foi concluída por completo. Etapas pendentes: ${outcome.pendingSteps.join(', ')}. Você pode tentar novamente para retomar apenas o que faltou.`,
          {
            requestId: req.requestId,
            details: {
              resumable: true,
              completedSteps: outcome.completedSteps,
              pendingSteps: outcome.pendingSteps,
              steps: outcome.steps,
              errors: outcome.errors,
            },
          },
        ),
      )
      return
    }

    invalidateAuthTokenCache({ token: authHeader, email })
    void recordOperation({
      email: 'anonimizado',
      actorEmail: 'titular',
      kind: 'action',
      summary: 'Conta excluída a pedido do titular (LGPD Art. 18, VI)',
    })
    res.json({ ok: true, deletedAt: new Date().toISOString(), steps: outcome.steps })
  } catch (e) {
    next(e)
  }
})
