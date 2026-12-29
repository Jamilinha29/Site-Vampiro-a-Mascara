import { createHash, randomInt, randomUUID } from 'node:crypto'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  documentWeight,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import { recordOperationStrict } from './operationLog.js'
import { computeCharacterBalanceFromSheet } from './characterBalance.js'
import { listEffectiveReference, listReference } from './compendiumCatalogStore.js'
import { referenceVisibleToPlayer } from './playerCatalogAccess.js'
import { evaluateSubclassesForCharacter } from './subclassCatalog.js'
import { readRules } from './campaignRulesConfig.js'
import { deleteCharacterFromSql, deleteProfileFromSql, mirrorProfileToSql } from './profileSqlMirror.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import { getSupabaseAdmin } from './supabaseClient.js'
import {
  CURRENT_CHARACTER_SCHEMA_VERSION,
  COIN_CONVERSION,
  CRAFT_DISCOUNT_BASE_PERCENT,
  CRAFT_DISCOUNT_MAX_AFFINITY,
  CRAFT_DISCOUNT_MAX_PERCENT,
  FIELD_CRAFT_RECIPES,
  HUNTER_FALLBACK_ATTRIBUTE_KEYS,
  INITIAL_APTITUDE_POINTS,
  LEVEL_PROGRESSION_TABLE,
  MAX_APTITUDE_DOTS,
  NPC_AFFINITY_LABELS,
  OFFICIAL_APTITUDE_KEYS,
  OFFICIAL_ATTRIBUTE_KEYS,
  SPECIES_POWER_PRESETS,
  analyzeSpellRitual,
  canAccessGrimoireTab,
  canAdvanceSpecialtyLevel,
  checkRitualComponentsInInventory,
  computeArmorClassFromState,
  computeEffectiveCraftDiscountPercent,
  computeLevelUpHpGain,
  computeShortRestRecovery,
  countPlayerSkills,
  dieSidesFromNotation,
  durabilityMaxForRarity,
  evaluateCraftActionPermission,
  filterCraftRecipesForCharacter,
  findLongRestSuppliesInInventory,
  foldLookup,
  getManaAttributeForClass,
  getMaxPlayerSkills,
  getSpecialtyMasteryTier,
  getSpeciesTraitsForCharacter,
  initialToolForCraft,
  isBloodReserveItem,
  isConditionHidden,
  isCraftFamilyDiscountEligible,
  isGrimoireEntryAllowedForCharacter,
  isItemCompatibleMaterialForRecipe,
  isMagicClassProfile,
  isPersistentCondition,
  isVampireSpecies,
  itemCanRemoveCondition,
  normalizeConditionVisibility,
  normalizeCoinsFromTotalBronze,
  normalizeCraftCompetenceKey,
  normalizeCraftExactKey,
  resolveCanonicalCraftFamily,
  resolveEffectiveClassProfile,
  resolvePrimaryCraftFamily,
  resolveSpeciesTraitRaceKey,
  skillCanRemoveCondition,
  subtractCoinsWithChange,
  sumConditionRollModifiers,
  sumEquippedDefenseBonus,
  totalBronzeFromCoins,
  type ActiveGripMode,
  type ConditionRemovalMethod,
  type ConditionTickTrigger,
  type ConditionVisibility,
  type CraftDiscountEligibleFamily,
  type OfficialAttributeKey,
  type SkillOrigin,
  type SubclassDiceOverride,
  type WeaponGripType,
} from './rpgRulesEngine.js'
import {
  computePendingMigrationChoices,
  migrateCharacterSheet,
} from './characterMigration.js'
import {
  MAX_CHARACTER_LEVEL,
  MIN_CHARACTER_LEVEL,
  SECOND_SUBCLASS_CHOICE_LEVEL,
  STARTING_CHARACTER_XP,
  SUBCLASS_CHOICE_LEVEL,
  VITALS_PER_LEVEL,
  xpRequiredToAdvance,
} from './progressionRules.js'

export {
  MIN_CHARACTER_LEVEL,
  MAX_CHARACTER_LEVEL,
  SUBCLASS_CHOICE_LEVEL,
  SECOND_SUBCLASS_CHOICE_LEVEL,
  STARTING_CHARACTER_XP,
  VITALS_PER_LEVEL,
  xpRequiredToAdvance,
}

export type CharacterInventoryItem = {
  id: string
  name: string
  description?: string
  category: 'weapon' | 'armor' | 'elixir' | 'food' | 'ritual' | 'material' | 'trinket' | 'other'
  rarity: 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'
  weightKg: number
  equipped?: boolean
  slot?: 'head' | 'torso' | 'hands' | 'feet' | 'rings' | 'accessory' | null
  status?: 'ok' | 'broken' | 'cooldown' | 'drop'
  statsLabel?: string
  durability?: { current: number; max: number }
  durabilityMax?: number
  durabilityCurrent?: number
  defenseBonus?: number
  weaponType?: string | null
  gripType?: WeaponGripType | null
  activeGrip?: ActiveGripMode | null
  damageDieOneHand?: string | null
  damageDieTwoHands?: string | null
  attackAttribute?: string | null
  damageTags?: string[]
  linkedSkillKey?: string | null
  removesConditions?: string[]
  healHp?: number
  healMana?: number
  healBlood?: number
  bonusAttribute?: string | null
  bonusValue?: number
  charges?: number
  quantity?: number
  reservedQuantity?: number
  missionProtected?: boolean
  sourceEntityId?: string
  recipeVersion?: number
  salvageReturns?: Array<{ name: string; quantity: number; sourceEntityId?: string }>
}

export type CraftSpecializationSelection = {
  oficioOrigemId: string
  craftKey: string
  craftName: string
  competenceKey?: string | null
  role?: 'primary' | 'secondary'
  specialtyLevel?: number
  knowledgePoints?: number
  lastMentorNpcId?: string | null
  lastMentorName?: string | null
  unlockedRecipes?: string[]
}

export type CraftDiscountGrant = {
  id: string
  family: CraftDiscountEligibleFamily
  npcId?: string | null
  npcName: string
  missionTitle: string
  basePercent: number
  npcAffinity: number
  missionsCompleted: number
  grantedAt: string
}

export type CharacterIdentity = {
  faith?: string | null
  house?: string | null
  nature?: string | null
  demeanor?: string | null
  concept?: string | null
  residence?: string | null
  extraLanguage?: string | null
  sire?: string | null
  ambition?: string | null
  secretWeakness?: string | null
  sireRelation?: string | null
  craftKey?: string | null
  craftName?: string | null
  craftFamilies?: string[]
  craftSpecializations?: CraftSpecializationSelection[]
  craftDiscountGrants?: CraftDiscountGrant[]
  hunterOrderKey?: string | null
  hunterOrderName?: string | null
  socialRank?: string | null
  vampireStage?: string | null
  lineageCondition?: string | null
  bloodline?: string | null
  specialties?: Record<string, string[]>
  backgroundsNote?: string | null
  loreSummary?: string | null
  lore?: string | null
  patrons: string[]
  chronicleName?: string | null
  editCounts: {
    house: number
    nature: number
    demeanor: number
    concept: number
    residence: number
  }
}

export type CreatedSkill = {
  id: string
  name: string
  die: string
  attribute: string
  attributeMod: number
  howItWorks: string
  description?: string
  readySkillKey?: string | null
  resourceName?: string | null
  maxCharges?: number
  currentCharges?: number
  manaCost?: number
  bloodCost?: number
  prerequisiteKey?: string
  origin?: SkillOrigin
  removesConditions?: string[]
  weaponType?: string | null
  isWeaponDamageSkill?: boolean
}

export type CharacterVitalsMeta = {
  hpDie?: string | null
  dadoHp?: string | null
  hpRoll?: number | null
  manaDie?: string | null
  dadoMana?: string | null
  manaRoll?: number | null
  caDie?: string | null
  dadoCa?: string | null
  divisorCa?: number | null
  iniciativa?: string | null
  caBaseRoll?: number | null
  caBaseBonus?: number | null
  caValue?: number | null
  draftRollToken?: string | null
  locked?: boolean
}

export type CharacterLevelUpEntry = {
  level: number
  at: string
  hpGain: number
  manaGain?: number
  note?: string
}

export type CharacterWallet = {
  gold: number
  silver: number
  bronze: number
  bloodCoins: number
  sealedContracts: number
  faeFavors: number
  lastConversionNotice?: string
}

export type CharacterWalletLedgerEntry = {
  id: string
  at: string
  kind: 'credit' | 'debit' | 'migration'
  coin: 'gold' | 'silver' | 'bronze' | 'bloodCoins' | 'sealedContracts' | 'faeFavors'
  amount: number
  label: string
}

export type PendingMigrationChoices = {
  needsProfessions?: boolean
  skillsMissingWeaponType?: string[]
  needsSubclass?: boolean
  needsNarratorStatsAudit?: boolean
}

export type PendingRewards = {
  aptitudePoints: number
  attributePoints: number
  pendingPrimarySubclass: boolean
  pendingSecondarySubclass: boolean
}

export type CharacterSubclasses = {
  primary: string | null
  secondary: string | null
}

export type CharacterTurnEconomy = {
  action: boolean
  reaction: boolean
  movement: boolean
}

export type CharacterHistoryEvent = {
  id: string
  at: string
  kind: 'creation' | 'session' | 'reward' | 'humanity' | 'condition' | 'system'
  title: string
  detail?: string
  sessionId?: string
}

export type ProfileCharacter = {
  id: string
  name: string
  species: string
  clan?: string
  level: number
  isPrimary?: boolean
  showOnHome?: boolean
  portraitUrl?: string | null
  hp: { current: number; max: number }
  blood?: { current: number; max: number }
  mana?: { current: number; max: number }
  will?: { current: number; max: number }
  dreamEssence?: { current: number; max: number }
  xp: { current: number; toNext: number; total?: number }
  /** Subclasse I (desbloqueada no nível 5). */
  subclass?: string | null
  /** Subclasse adicional (desbloqueada no nível 10). */
  secondarySubclass?: string | null
  subclasses?: CharacterSubclasses
  claimedRewardLevels?: number[]
  unlockedSpeciesTraitTiers?: number[]
  pendingRewards?: PendingRewards
  approval?: 'draft' | 'submitted' | 'changes' | 'approved'
  reviewNote?: string | null
  pendingUpdateRequest?: string | null
  /** Marca fichas legadas fora da regra 0–10 sem apagar nível ou subclasse. */
  needsRuleReview?: boolean
  ruleReviewNote?: string | null
  characterClass?: string | null
  identity: CharacterIdentity
  inventory: CharacterInventoryItem[]
  createdSkills: CreatedSkill[]
  carryCapacityKg: number
  balanceStats?: Record<string, number> | null
  vitals?: CharacterVitalsMeta | null
  effects?: ActiveEffect[]
  activeConditions?: ActiveEffect[]
  turnEconomy?: CharacterTurnEconomy
  discoveredCodexIds?: string[]
  history?: CharacterHistoryEvent[]
  schemaVersion?: number
  statsAuditVersion?: number
  statsAuditRev?: number
  levelUpHistory?: CharacterLevelUpEntry[]
  lastRolledLevel?: number
  wallet?: CharacterWallet
  walletLedger?: CharacterWalletLedgerEntry[]
  initialToolGranted?: boolean
  pendingMigrationChoices?: PendingMigrationChoices
  churchFavors?: ChurchFavor[]
  studyGrants?: CharacterStudyGrant[]
  /** Seção 15: estado definitivo de morte e vínculo de sucessão/herança (somente leitura na aba Mortos). */
  deceased?: boolean
  deathSessionId?: string | null
  deathDate?: string | null
  successorCharacterId?: string | null
  successorCharacterName?: string | null
  predecessorCharacterId?: string | null
  inheritanceSummary?: string | null
  /** Seção 13.8: chave única da arma representativa do clã já concedida (idempotente). */
  clanWeaponGrantedKey?: string | null
  /** Seção 15: crédito único de 40 Bronze na criação comum (falso em substituição pós-morte). */
  startingBronzeGranted?: boolean
  sheetRevision?: number
}

export type CharacterStudyGrant = {
  id: string
  grantKey: string
  studyId: string
  milestoneId: string
  orderKey: string
  targetLabel: string
  targetKind: 'aptitude' | 'attribute'
  targetKey: string
  beforeValue: number
  delta: number
  afterValue: number
  status: 'applied' | 'pending_review'
  reason?: string
  sessionId?: string
  approvedBy: string
  approvedAt: string
}

export type ChurchFavor = {
  id: string
  sessionId: string
  npcId: string
  churchName: string
  levelBand: string
  difficulty: string
  objective: string
  status: 'open' | 'settled'
  createdAt: string
  operationId?: string
}

export type ActiveEffect = {
  id: string
  itemId?: string
  conditionKey?: string
  pausedAt?: string | null
  name: string
  source?: string
  effectText?: string
  removalRule?: string
  visibility?: ConditionVisibility
  persistent?: boolean
  tickTrigger?: ConditionTickTrigger
  rollModifier?: number | null
  recurringDamage?: number | null
  damageType?: string | null
  startedAt: string
  remainingTurns: number | null
  durationRounds?: number | null
  endsAt: string | null
}

export type ConditionTickEvent = {
  targetType: 'character' | 'threat' | 'npc'
  targetId: string
  targetName: string
  conditionKey: string
  conditionName: string
  visibility: 'public' | 'hidden_gm'
  action: 'tick' | 'expired' | 'damage'
  remainingTurns: number | null
  damageApplied?: number
  damageType?: string | null
}

export type CharacterRevisionRecord = {
  id: string
  characterId: string
  profileEmail: string
  revision: number
  reason: string
  actorEmail: string
  createdAt: string
  snapshot: ProfileCharacter
}

export function defaultIdentity(): CharacterIdentity {
  return {
    faith: null,
    house: null,
    nature: null,
    demeanor: null,
    concept: null,
    residence: null,
    backgroundsNote: null,
    loreSummary: null,
    lore: null,
    patrons: [],
    chronicleName: null,
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  }
}

export const CURRENT_TERMS_VERSION = '2026-12-11'

export type UserProfile = {
  userId: string
  email: string
  publicId?: string
  displayName: string
  handle: string
  role: 'player' | 'narrator' | 'admin'
  memberSince: string
  termsAcceptedAt?: string | null
  termsVersion?: string | null
  marketingOptIn?: boolean
  avatarUrl: string | null
  bannerUrl: string | null
  badges: string[]
  preferences: {
    fiefOrigin: string | null
    narrativePreference: string | null
    bio: string | null
    visibility: 'private' | 'court' | 'open'
    notifySessions: boolean
    notifyChronicle: boolean
    courtTitle: string | null
    chronicleSlogan: string | null
    archiveFocus: string | null
    defaultRpgTitle: string | null
  }
  accountMetrics: {
    characters: number | null
    sessions: number | null
    chronicles: number | null
    totalXp: number | null
  }
  lineageStats: {
    charactersCreated: number | null
    sessionsParticipated: number | null
    hoursPlayed: number | null
    chronicleWins: number | null
    xpAccumulated: number | null
    favoriteClass: string | null
  }
  characters: ProfileCharacter[]
}

const PROFILES_DOC = 'profiles'
const REVISIONS_DOC = 'character-revisions'
const SCHEMA_RETRY_COOLDOWN_MS = 10 * 60_000
const profiles = new Map<string, UserProfile>()
const revisionsByChar = new Map<string, CharacterRevisionRecord[]>()
let revisionsTableUnavailableUntil = 0

export function publicPlayerId(email: string): string {
  const hex = createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
  const num = (BigInt(`0x${hex.slice(0, 15)}`) % 9_000_000_000n) + 1_000_000_000n
  return num.toString()
}

function resolveNumericPublicId(email: string, stored?: string | null): string {
  const trimmed = stored?.trim()
  if (trimmed && /^\d{8,12}$/.test(trimmed)) return trimmed
  return publicPlayerId(email)
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function revKey(email: string, characterId: string) {
  return `${email.trim().toLowerCase()}::${characterId}`
}

export type LegacyProfileCharacterInput = Omit<
  ProfileCharacter,
  'identity' | 'inventory' | 'createdSkills' | 'carryCapacityKg'
> & {
  identity?: Partial<CharacterIdentity>
  inventory?: CharacterInventoryItem[]
  createdSkills?: CreatedSkill[]
  carryCapacityKg?: number
}

/** Migra ficha legada de forma não destrutiva e idempotente (C12). */
export function migrateLegacyCharacter(ch: LegacyProfileCharacterInput): ProfileCharacter {
  const next: ProfileCharacter = {
    ...ch,
    identity: { ...defaultIdentity(), ...ch.identity },
    inventory: ch.inventory ?? [],
    createdSkills: ch.createdSkills ?? [],
    carryCapacityKg: ch.carryCapacityKg ?? 28,
    secondarySubclass: ch.secondarySubclass ?? null,
    sheetRevision: ch.sheetRevision ?? 0,
  }

  const reasons: string[] = []
  if (next.level > MAX_CHARACTER_LEVEL) {
    reasons.push(`Nível legado (${next.level}) acima do teto atual (${MAX_CHARACTER_LEVEL}).`)
  }
  if (next.subclass && next.level < SUBCLASS_CHOICE_LEVEL) {
    reasons.push(`Subclasse principal (${next.subclass}) registrada abaixo do nível ${SUBCLASS_CHOICE_LEVEL}.`)
  }
  if (next.secondarySubclass && next.level < SECOND_SUBCLASS_CHOICE_LEVEL) {
    reasons.push(`Subclasse adicional (${next.secondarySubclass}) registrada abaixo do nível ${SECOND_SUBCLASS_CHOICE_LEVEL}.`)
  }

  if (reasons.length > 0) {
    next.needsRuleReview = true
    next.ruleReviewNote = next.ruleReviewNote || reasons.join(' ')
    if (next.level > MAX_CHARACTER_LEVEL) {
      next.xp = {
        current: next.xp?.current ?? 0,
        toNext: 0,
        ...(typeof next.xp?.total === 'number' ? { total: next.xp.total } : {}),
      }
    }
  } else if (next.level >= MIN_CHARACTER_LEVEL && next.level <= MAX_CHARACTER_LEVEL) {
    const expectedToNext = xpRequiredToAdvance(next.level)
    if (!next.xp || next.xp.toNext !== expectedToNext) {
      next.xp = {
        current: next.level >= MAX_CHARACTER_LEVEL ? 0 : Math.max(0, next.xp?.current ?? 0),
        toNext: expectedToNext,
        ...(typeof next.xp?.total === 'number' ? { total: next.xp.total } : {}),
      }
    }
  }

  return next
}

async function commitProfiles(changedProfiles?: UserProfile[]): Promise<void> {
  await commitDocument(PROFILES_DOC, [...profiles.values()])
  if (changedProfiles?.length) {
    for (const p of changedProfiles) {
      try {
        await mirrorProfileToSql(p)
      } catch (err) {
        console.warn('[sql-mirror] espelho secundário falhou após commit:', err instanceof Error ? err.message : err)
      }
    }
  }
}

async function persistRevisionRecord(record: CharacterRevisionRecord) {
  const key = revKey(record.profileEmail, record.characterId)
  const list = revisionsByChar.get(key) ?? []
  list.unshift(record)
  if (list.length > 30) list.length = 30
  revisionsByChar.set(key, list)

  const allRevs = [...revisionsByChar.values()].flat().slice(0, 600)
  try {
    await commitDocument(REVISIONS_DOC, allRevs)
  } catch (err) {
    // Se outra instância gravou uma revisão em paralelo, recarrega as revisões remotas, mescla e tenta mais uma vez.
    if (err instanceof ConflictError) {
      const remoteDoc = await loadDocument<CharacterRevisionRecord[]>(REVISIONS_DOC).catch(() => null)
      if (remoteDoc && Array.isArray(remoteDoc.body)) {
        const seen = new Set(allRevs.map((r) => r.id))
        const merged = [...allRevs]
        for (const r of remoteDoc.body) {
          if (r?.id && !seen.has(r.id)) {
            seen.add(r.id)
            merged.push(r)
          }
        }
        await commitDocument(REVISIONS_DOC, merged.slice(0, 600)).catch((retryErr) => {
          console.warn('[revisoes] Falha ao regravar revisões mescladas:', retryErr instanceof Error ? retryErr.message : retryErr)
        })
      }
    } else {
      console.warn('[revisoes] Falha não-fatal ao salvar histórico de revisões:', err instanceof Error ? err.message : err)
    }
  }

  const sb = getSupabaseAdmin()
  if (
    sb &&
    Date.now() >= revisionsTableUnavailableUntil &&
    (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')
  ) {
    try {
      const { error } = await sb.from('RevisoesPersonagem').insert({
        id: record.id,
        character_id: record.characterId,
        profile_email: record.profileEmail.trim().toLowerCase(),
        revision: record.revision,
        snapshot: record.snapshot,
        reason: record.reason,
        actor_email: record.actorEmail.trim().toLowerCase(),
        created_at: record.createdAt,
      })
      if (error) {
        if (error.code === 'PGRST205' || /RevisoesPersonagem|schema cache|does not exist/i.test(error.message)) {
          revisionsTableUnavailableUntil = Date.now() + SCHEMA_RETRY_COOLDOWN_MS
        } else {
          console.warn('[revisoes] Falha ao gravar RevisoesPersonagem:', error.message)
        }
      }
    } catch (err) {
      console.warn('[revisoes] Falha de rede ao gravar RevisoesPersonagem:', err instanceof Error ? err.message : err)
    }
  }
}

export async function syncProfilesIfStale(opts?: { fresh?: boolean }) {
  const [remoteProfilesRev, remoteRevsRev] = await Promise.all([
    checkRemoteDocumentRevision(PROFILES_DOC, opts),
    checkRemoteDocumentRevision(REVISIONS_DOC, opts),
  ])
  if (
    remoteProfilesRev > getLoadedDocumentRevision(PROFILES_DOC) ||
    remoteRevsRev > getLoadedDocumentRevision(REVISIONS_DOC)
  ) {
    await hydrateProfiles()
  }
}

export async function hydrateProfiles() {
  const [doc, revDoc] = await Promise.all([
    loadDocument<UserProfile[]>(PROFILES_DOC),
    loadDocument<CharacterRevisionRecord[]>(REVISIONS_DOC),
  ])
  if (doc && Array.isArray(doc.body)) {
    profiles.clear()
    for (const profile of doc.body) {
      if (profile?.email) {
        const publicId = resolveNumericPublicId(profile.email, profile.publicId)
        const legacyEmailHandle = handleFromEmail(profile.email)
        const handle =
          !profile.handle || profile.handle === legacyEmailHandle
            ? defaultHandleFor(profile.displayName || 'cainita', publicId)
            : profile.handle
        const normalized: UserProfile = {
          ...profile,
          publicId,
          handle,
          preferences: { ...defaultPreferences(), ...profile.preferences },
          characters: (profile.characters ?? []).map(migrateLegacyCharacter),
        }
        profiles.set(profile.email, normalized)
      }
    }
    // Saneamento determinístico de nomes duplicados (case-insensitive) em contas legadas:
    // o cadastro mais antigo preserva o nome original; os seguintes recebem sufixo numérico (ex.: jamili1, jamili2).
    const ordered = [...profiles.values()].sort(
      (a, b) => (a.memberSince || '').localeCompare(b.memberSince || '') || a.email.localeCompare(b.email),
    )
    const usedNameKeys = new Set<string>()
    const renamedProfiles: UserProfile[] = []
    for (const prof of ordered) {
      const base = (prof.displayName || '').trim().replace(/\s+/g, ' ').slice(0, 80) || 'Cainita'
      const key = normalizeDisplayNameKey(base)
      if (!usedNameKeys.has(key)) {
        usedNameKeys.add(key)
        continue
      }
      for (let n = 1; n <= 9999; n += 1) {
        const suffix = String(n)
        const candidate = `${base.slice(0, Math.max(1, 80 - suffix.length))}${suffix}`
        const candKey = normalizeDisplayNameKey(candidate)
        if (!usedNameKeys.has(candKey)) {
          prof.displayName = candidate
          usedNameKeys.add(candKey)
          renamedProfiles.push(prof)
          break
        }
      }
    }
    if (renamedProfiles.length > 0 && process.env.NODE_ENV !== 'test') {
      void commitProfiles(renamedProfiles).catch(() => undefined)
    }
  }
  if (revDoc && Array.isArray(revDoc.body)) {
    revisionsByChar.clear()
    for (const rev of revDoc.body) {
      if (!rev?.characterId || !rev?.profileEmail) continue
      const k = revKey(rev.profileEmail, rev.characterId)
      const arr = revisionsByChar.get(k) ?? []
      arr.push(rev)
      revisionsByChar.set(k, arr)
    }
  }
}

export function resetProfilesForTests() {
  profiles.clear()
  revisionsByChar.clear()
}

function handleFromEmail(email: string) {
  return `@${email.split('@')[0]?.replace(/\W/g, '_') ?? 'cainita'}`
}

function defaultHandleFor(displayName: string, publicId: string) {
  const slug = displayName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 16)
  const suffix = publicId.replace(/\D/g, '').slice(-4) || '0000'
  return `@${slug || 'cainita'}_${suffix}`
}

export function normalizeHandleInput(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^@+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (cleaned.length < 3 || cleaned.length > 30) {
    throw new ValidationError('O @usuário precisa ter entre 3 e 30 caracteres — letras, números ou _.')
  }
  return `@${cleaned}`
}

const defaultPreferences = (): UserProfile['preferences'] => ({
  fiefOrigin: null,
  narrativePreference: null,
  bio: null,
  visibility: 'private',
  notifySessions: true,
  notifyChronicle: true,
  courtTitle: null,
  chronicleSlogan: null,
  archiveFocus: null,
  defaultRpgTitle: null,
})

function findProfileKey(email: string): string | null {
  if (profiles.has(email)) return email
  const target = email.trim().toLowerCase()
  for (const key of profiles.keys()) {
    if (key.trim().toLowerCase() === target) return key
  }
  return null
}

function isProfilesCasConflict(err: unknown): boolean {
  if (!(err instanceof ConflictError)) return false
  if (!err.details || Array.isArray(err.details)) return false
  return err.details.documentId === PROFILES_DOC
}

async function runProfileMutation<T>(fn: () => Promise<T> | T): Promise<T> {
  return runExclusive('store:profiles', async () => {
    await syncProfilesIfStale({ fresh: true })
    const maxAttempts = 3
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const backup = clone([...profiles.entries()])
      try {
        return await fn()
      } catch (err) {
        profiles.clear()
        for (const [k, v] of backup) profiles.set(k, v)
        if (isProfilesCasConflict(err) && attempt < maxAttempts) {
          await hydrateProfiles()
          continue
        }
        throw err
      }
    }
    throw new ConflictError('Estado concorrente detectado ao salvar perfis.')
  })
}

export function normalizeDisplayNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR')
}

export function isDisplayNameTaken(displayName: string, excludeEmail?: string): boolean {
  const target = normalizeDisplayNameKey(displayName)
  if (!target) return false
  const excludeKey = excludeEmail?.trim().toLowerCase()
  for (const p of profiles.values()) {
    if (excludeKey && p.email.trim().toLowerCase() === excludeKey) continue
    if (normalizeDisplayNameKey(p.displayName) === target) return true
  }
  return false
}

export function resolveUniqueDisplayName(desiredName: string, excludeEmail?: string): string {
  const base = desiredName.trim().replace(/\s+/g, ' ').slice(0, 80) || 'Cainita'
  if (!isDisplayNameTaken(base, excludeEmail)) return base
  for (let n = 1; n <= 9999; n += 1) {
    const suffix = String(n)
    const candidate = `${base.slice(0, Math.max(1, 80 - suffix.length))}${suffix}`
    if (!isDisplayNameTaken(candidate, excludeEmail)) return candidate
  }
  return `${base.slice(0, 72)}${Date.now().toString().slice(-6)}`
}

export async function ensureProfile(
  email: string,
  displayName: string,
  role: UserProfile['role'] = 'player',
  options?: { authoritative?: boolean },
): Promise<UserProfile> {
  return runProfileMutation(async () => {
    const existingKey = findProfileKey(email)
    if (existingKey) {
      const p = profiles.get(existingKey)!
      const previousName = p.displayName
      const previousRole = p.role
      const previousPublicId = p.publicId
      p.preferences = { ...defaultPreferences(), ...p.preferences }
      p.publicId = resolveNumericPublicId(p.email, p.publicId)
      if (!p.displayName?.trim() && displayName.trim()) {
        p.displayName = resolveUniqueDisplayName(displayName, p.email)
      }
      if (role === 'narrator' || role === 'admin' || options?.authoritative) {
        p.role = role
        if (role === 'narrator' || role === 'admin') {
          if (!p.badges.includes('Mestre da Mesa')) p.badges.push('Mestre da Mesa')
        }
      } else if (p.role !== 'narrator' && p.role !== 'admin') {
        p.role = role
      }
      const previousHandle = p.handle
      const legacyEmailHandle = handleFromEmail(email)
      if (!p.handle || p.handle === legacyEmailHandle) {
        p.handle = defaultHandleFor(p.displayName, p.publicId)
      }
      if (
        previousName !== p.displayName ||
        previousRole !== p.role ||
        previousPublicId !== p.publicId ||
        previousHandle !== p.handle
      ) {
        await commitProfiles([p])
      }
      return p
    }
    const numericId = publicPlayerId(email)
    const uniqueDisplayName = resolveUniqueDisplayName(displayName, email)
    const profile: UserProfile = {
      userId: email,
      email,
      publicId: numericId,
      displayName: uniqueDisplayName,
      handle: defaultHandleFor(uniqueDisplayName, numericId),
      role,
      memberSince: new Date().toISOString(),
      avatarUrl: null,
      bannerUrl: null,
      badges: role === 'narrator' || role === 'admin' ? ['Mestre da Mesa'] : [],
      preferences: defaultPreferences(),
      accountMetrics: {
        characters: null,
        sessions: null,
        chronicles: null,
        totalXp: null,
      },
      lineageStats: {
        charactersCreated: null,
        sessionsParticipated: null,
        hoursPlayed: null,
        chronicleWins: null,
        xpAccumulated: null,
        favoriteClass: null,
      },
      characters: [],
    }
    profiles.set(email, profile)
    syncDerivedMetrics(profile)
    await commitProfiles([profile])
    return profile
  })
}

function syncDerivedMetrics(profile: UserProfile) {
  const count = profile.characters.length
  profile.accountMetrics.characters = count > 0 ? count : null
  profile.lineageStats.charactersCreated = count > 0 ? count : null
  const totalXp = profile.characters.reduce(
    (sum, ch) => sum + (ch.xp?.total ?? ch.xp?.current ?? 0),
    0,
  )
  profile.accountMetrics.totalXp = count > 0 ? totalXp : null
  profile.lineageStats.xpAccumulated = count > 0 ? totalXp : null
  if (count === 0) {
    profile.lineageStats.favoriteClass = null
  }
}

export function getProfile(email: string) {
  const key = findProfileKey(email)
  return key ? profiles.get(key) ?? null : null
}

export function findProfileByPublicId(publicIdOrEmail: string): UserProfile | null {
  const direct = getProfile(publicIdOrEmail)
  if (direct) return direct
  const needle = publicIdOrEmail.trim().toLowerCase()
  if (!needle) return null
  const needleHandle = needle.startsWith('@') ? needle : `@${needle}`
  for (const p of profiles.values()) {
    const pub = resolveNumericPublicId(p.email, p.publicId).toLowerCase()
    const h = p.handle.toLowerCase()
    if (pub === needle || h === needle || h === needleHandle) {
      return p
    }
  }
  return null
}

export function isProfileMediaReferencedByOthers(url: string, ownerEmail: string): boolean {
  const normalizedOwner = ownerEmail.trim().toLowerCase()
  for (const profile of profiles.values()) {
    if (profile.email.trim().toLowerCase() === normalizedOwner) continue
    if (profile.avatarUrl === url || profile.bannerUrl === url) return true
    if (profile.characters.some((c) => c.portraitUrl === url)) return true
  }
  return false
}

export function adminPlayerCharactersByUser(filterEmail?: (email: string) => boolean) {
  const slices: { id: string; label: string; handle: string; count: number }[] = []
  for (const profile of profiles.values()) {
    if (profile.role !== 'player') continue
    if (filterEmail && !filterEmail(profile.email)) continue
    slices.push({
      id: resolveNumericPublicId(profile.email, profile.publicId),
      label: profile.displayName || profile.handle,
      handle: profile.handle,
      count: profile.characters.length,
    })
  }
  slices.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
  return slices
}

export function listRegisteredPlayers() {
  return [...profiles.values()]
    .filter((p) => p.role === 'player')
    .map((p) => ({
      id: resolveNumericPublicId(p.email, p.publicId),
      email: p.email,
      displayName: p.displayName,
      handle: p.handle,
      role: p.role,
      memberSince: p.memberSince,
      characters: p.characters.length,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
}

/** Lista todas as contas cadastradas (jogadores e narradores) para busca de amizades. */
export function listSearchableAccounts() {
  return [...profiles.values()]
    .map((p) => ({
      id: resolveNumericPublicId(p.email, p.publicId),
      email: p.email,
      displayName: p.displayName,
      handle: p.handle,
      role: p.role,
      memberSince: p.memberSince,
      characters: p.characters.length,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
}

export async function updateProfileMedia(
  email: string,
  patch: { avatarUrl?: string | null; bannerUrl?: string | null },
) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    if (patch.avatarUrl !== undefined) p.avatarUrl = patch.avatarUrl
    if (patch.bannerUrl !== undefined) p.bannerUrl = patch.bannerUrl
    await commitProfiles([p])
    return p
  })
}

export async function updateProfilePreferences(
  email: string,
  patch: Partial<UserProfile['preferences']>,
) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    p.preferences = { ...p.preferences, ...patch }
    await commitProfiles([p])
    return p
  })
}

export async function updateProfileAccount(
  email: string,
  patch: { displayName?: string; handle?: string },
) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    if (patch.displayName !== undefined) {
      const trimmed = patch.displayName.trim().replace(/\s+/g, ' ')
      if (trimmed.length < 2 || trimmed.length > 80) {
        throw new ValidationError('O nome de exibição precisa ter entre 2 e 80 caracteres.')
      }
      if (isDisplayNameTaken(trimmed, p.email)) {
        throw new ConflictError(
          `Já existe uma conta cadastrada com o nome "${trimmed}". Escolha outro nome (por exemplo, "${trimmed}1").`,
        )
      }
      p.displayName = trimmed
    }
    if (patch.handle !== undefined) {
      const normalized = normalizeHandleInput(patch.handle)
      const meKey = p.email.trim().toLowerCase()
      const taken = [...profiles.values()].some(
        (other) => other.email.trim().toLowerCase() !== meKey && other.handle.toLowerCase() === normalized,
      )
      if (taken) {
        throw new ConflictError('Este @usuário já está em uso por outra conta.')
      }
      p.handle = normalized
    }
    await commitProfiles([p])
    return p
  })
}

/** R17: grava conta e preferências em uma única transação atômica após validação completa. */
export async function updateProfileSettingsAtomic(
  email: string,
  patch: {
    displayName?: string
    handle?: string
    preferences?: Partial<UserProfile['preferences']>
  },
) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    let nextDisplayName = p.displayName
    if (patch.displayName !== undefined) {
      const trimmed = patch.displayName.trim().replace(/\s+/g, ' ')
      if (trimmed.length < 2 || trimmed.length > 80) {
        throw new ValidationError('O nome de exibição precisa ter entre 2 e 80 caracteres.')
      }
      if (isDisplayNameTaken(trimmed, p.email)) {
        throw new ConflictError(
          `Já existe uma conta cadastrada com o nome "${trimmed}". Escolha outro nome (por exemplo, "${trimmed}1").`,
        )
      }
      nextDisplayName = trimmed
    }
    let nextHandle = p.handle
    if (patch.handle !== undefined) {
      const normalized = normalizeHandleInput(patch.handle)
      const meKey = p.email.trim().toLowerCase()
      const taken = [...profiles.values()].some(
        (other) => other.email.trim().toLowerCase() !== meKey && other.handle.toLowerCase() === normalized,
      )
      if (taken) {
        throw new ConflictError('Este @usuário já está em uso por outra conta.')
      }
      nextHandle = normalized
    }
    const nextPrefs: UserProfile['preferences'] = {
      ...p.preferences,
      ...(patch.preferences ?? {}),
    }
    if (nextPrefs.bio && nextPrefs.bio.length > 500) {
      throw new ValidationError('A biografia pode ter no máximo 500 caracteres.')
    }
    p.displayName = nextDisplayName
    p.handle = nextHandle
    p.preferences = nextPrefs
    await commitProfiles([p])
    return p
  })
}

export async function updateProfileDisplayName(email: string, displayName: string) {
  return updateProfileAccount(email, { displayName })
}

export function listCharacters(email: string) {
  return getProfile(email)?.characters ?? []
}

export function getCharacter(email: string, characterId: string) {
  return listCharacters(email).find((c) => c.id === characterId) ?? null
}

export async function deleteOwnedCharacter(email: string, characterId: string) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    const current = p.characters.find((c) => c.id === characterId)
    if (!current) return null
    const rest = p.characters.filter((c) => c.id !== characterId)
    if (current.isPrimary && rest.length > 0 && !rest.some((c) => c.isPrimary)) {
      rest[0] = { ...rest[0], isPrimary: true }
    }
    p.characters = rest
    await commitProfiles([p])
    await deleteCharacterFromSql(characterId)

    const key = revKey(email, characterId)
    if (revisionsByChar.delete(key)) {
      const allRevs = [...revisionsByChar.values()].flat().slice(0, 600)
      await commitDocument(REVISIONS_DOC, allRevs).catch(() => undefined)
    }
    const sb = getSupabaseAdmin()
    if (
      sb &&
      Date.now() >= revisionsTableUnavailableUntil &&
      (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')
    ) {
      await sb
        .from('RevisoesPersonagem')
        .delete()
        .eq('profile_email', email.trim().toLowerCase())
        .eq('character_id', characterId)
        .then(
          () => undefined,
          () => undefined,
        )
    }
    return { removed: true as const, portraitUrl: current.portraitUrl ?? null, name: current.name }
  })
}

export async function patchCharacter(
  email: string,
  characterId: string,
  patch: Partial<
    Pick<
      ProfileCharacter,
      | 'name'
      | 'clan'
      | 'portraitUrl'
      | 'hp'
      | 'blood'
      | 'mana'
      | 'will'
      | 'dreamEssence'
      | 'subclass'
      | 'secondarySubclass'
      | 'characterClass'
      | 'inventory'
      | 'carryCapacityKg'
      | 'isPrimary'
      | 'showOnHome'
      | 'createdSkills'
      | 'balanceStats'
    >
  > & {
    faith?: string | null
    expectedRevision?: number
    identityPatch?: Partial<
      Pick<
        CharacterIdentity,
        | 'house'
        | 'nature'
        | 'demeanor'
        | 'concept'
        | 'residence'
        | 'extraLanguage'
        | 'sire'
        | 'ambition'
        | 'secretWeakness'
        | 'sireRelation'
        | 'craftKey'
        | 'craftName'
        | 'hunterOrderKey'
        | 'hunterOrderName'
        | 'craftFamilies'
        | 'craftSpecializations'
        | 'socialRank'
        | 'vampireStage'
        | 'lineageCondition'
        | 'bloodline'
        | 'specialties'
        | 'backgroundsNote'
        | 'loreSummary'
        | 'lore'
      >
    >
  },
) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    const idx = p.characters.findIndex((c) => c.id === characterId)
    if (idx < 0) return null
    const current = p.characters[idx]

    if (patch.expectedRevision != null && (current.sheetRevision ?? 0) !== patch.expectedRevision) {
      throw new ConflictError('Outra aba ou dispositivo alterou esta ficha. Recarregue e tente de novo.', {
        revision: current.sheetRevision ?? 0,
        character: current,
      })
    }

    // Etapa 8 & 12: Bloqueio definitivo após a criação (independentemente de aprovação)
    if (
      patch.balanceStats !== undefined &&
      JSON.stringify(patch.balanceStats ?? null) !== JSON.stringify(current.balanceStats ?? null)
    ) {
      throw new ForbiddenError(
        'Atributos, aptidões, humanidade, virtudes e antecedentes ficam bloqueados na ficha após a criação.',
      )
    }

    if (
      (patch.hp && JSON.stringify(patch.hp) !== JSON.stringify(current.hp)) ||
      (patch.mana && JSON.stringify(patch.mana) !== JSON.stringify(current.mana ?? null)) ||
      (patch.blood && JSON.stringify(patch.blood) !== JSON.stringify(current.blood ?? null)) ||
      (patch.will && JSON.stringify(patch.will) !== JSON.stringify(current.will ?? null)) ||
      (patch.dreamEssence &&
        JSON.stringify(patch.dreamEssence) !== JSON.stringify(current.dreamEssence ?? null)) ||
      (patch.carryCapacityKg !== undefined && patch.carryCapacityKg !== current.carryCapacityKg)
    ) {
      throw new ForbiddenError(
        'HP, Mana, Sangue, Força de Vontade, Essência e capacidade de carga só mudam na mesa da sessão ou por evolução oficial.',
      )
    }

    if (
      (patch.characterClass !== undefined &&
        (patch.characterClass ?? null) !== (current.characterClass ?? null)) ||
      (patch.clan !== undefined && (patch.clan ?? '') !== (current.clan ?? ''))
    ) {
      throw new ForbiddenError('Classe e clã ficam bloqueados após a criação do personagem.')
    }

    if (
      patch.inventory !== undefined &&
      JSON.stringify(patch.inventory) !== JSON.stringify(current.inventory ?? [])
    ) {
      throw new ForbiddenError(
        'O inventário não pode ser sobrescrito manualmente. Utilize as ações de item, mercado ou bancada.',
      )
    }

    if (patch.faith !== undefined && (patch.faith ?? null) !== (current.identity?.faith ?? null)) {
      throw new ForbiddenError('Religião é bloqueada após a criação da ficha.')
    }

    const identity: CharacterIdentity = {
      ...defaultIdentity(),
      ...current.identity,
      editCounts: { ...defaultIdentity().editCounts, ...current.identity?.editCounts },
    }

    if (patch.identityPatch) {
      const ip = patch.identityPatch
      if (
        (ip.house !== undefined && (ip.house ?? null) !== (current.identity?.house ?? null)) ||
        (ip.socialRank !== undefined &&
          (ip.socialRank ?? null) !== (current.identity?.socialRank ?? null)) ||
        (ip.vampireStage !== undefined &&
          (ip.vampireStage ?? null) !== (current.identity?.vampireStage ?? null)) ||
        (ip.lineageCondition !== undefined &&
          (ip.lineageCondition ?? null) !== (current.identity?.lineageCondition ?? null)) ||
        (ip.bloodline !== undefined &&
          (ip.bloodline ?? null) !== (current.identity?.bloodline ?? null)) ||
        (ip.hunterOrderKey !== undefined &&
          (ip.hunterOrderKey ?? null) !== (current.identity?.hunterOrderKey ?? null)) ||
        (ip.hunterOrderName !== undefined &&
          (ip.hunterOrderName ?? null) !== (current.identity?.hunterOrderName ?? null)) ||
        (ip.sire !== undefined && (ip.sire ?? null) !== (current.identity?.sire ?? null)) ||
        (ip.craftKey !== undefined &&
          (ip.craftKey ?? null) !== (current.identity?.craftKey ?? null)) ||
        (ip.craftName !== undefined &&
          (ip.craftName ?? null) !== (current.identity?.craftName ?? null)) ||
        (ip.craftFamilies !== undefined &&
          JSON.stringify(ip.craftFamilies) !== JSON.stringify(current.identity?.craftFamilies ?? [])) ||
        (ip.craftSpecializations !== undefined &&
          JSON.stringify(ip.craftSpecializations) !==
            JSON.stringify(current.identity?.craftSpecializations ?? [])) ||
        (ip.specialties !== undefined &&
          JSON.stringify(ip.specialties) !== JSON.stringify(current.identity?.specialties ?? {}))
      ) {
        throw new ForbiddenError(
          'Condição social, ofícios, linhagem e especialidades são bloqueados após a criação da ficha.',
        )
      }

      const limit = 2
      for (const key of ['nature', 'demeanor', 'residence'] as const) {
        const next = ip[key]
        if (next === undefined) continue
        if ((identity.editCounts[key] ?? 0) >= limit) continue
        if ((identity[key] ?? '') === (next ?? '')) continue
        identity[key] = next
        identity.editCounts[key] = (identity.editCounts[key] ?? 0) + 1
      }
      for (const key of [
        'concept',
        'ambition',
        'secretWeakness',
        'sireRelation',
        'backgroundsNote',
        'extraLanguage',
        'loreSummary',
        'lore',
      ] as const) {
        const next = ip[key]
        if (next !== undefined) identity[key] = next
      }
    }

    if (patch.isPrimary === true) {
      p.characters = p.characters.map((c) => ({ ...c, isPrimary: c.id === characterId }))
    }

    if (patch.showOnHome === true && p.characters.length > 10) {
      const already = p.characters.filter((c) => c.showOnHome && c.id !== characterId).length
      if (already >= 3) {
        throw new ConflictError('Já há 3 personagens destacados no Início')
      }
    }

    const { faith: _f, identityPatch: _i, expectedRevision: _rev, balanceStats: _bs, inventory: _inv, hp: _hp, mana: _mn, blood: _bl, will: _wl, dreamEssence: _de, carryCapacityKg: _cc, characterClass: _cl, clan: _cln, ...rest } = patch

    // Garante que patch do jogador nunca altera campos controlados pelo narrador
    delete (rest as Record<string, unknown>).level
    delete (rest as Record<string, unknown>).xp
    delete (rest as Record<string, unknown>).approval
    delete (rest as Record<string, unknown>).reviewNote
    delete (rest as Record<string, unknown>).needsRuleReview
    delete (rest as Record<string, unknown>).ruleReviewNote
    delete (rest as Record<string, unknown>).effects
    delete (rest as Record<string, unknown>).activeConditions
    delete (rest as Record<string, unknown>).claimedRewardLevels
    delete (rest as Record<string, unknown>).unlockedSpeciesTraitTiers
    delete (rest as Record<string, unknown>).pendingRewards
    delete (rest as Record<string, unknown>).pendingUpdateRequest

    const nextHistory = [...(current.history ?? [])]
    const nextInventory = current.inventory ?? []
    const nextVitals = current.vitals

    const nextRevision = (current.sheetRevision ?? 0) + 1
    const nextSkills = guardApprovedSkills(current, rest.createdSkills)
    if (rest.createdSkills !== undefined) {
      const prevPlayerCount = countPlayerSkills(current.createdSkills)
      const nextPlayerCount = countPlayerSkills(nextSkills)
      const maxAllowed = getMaxPlayerSkills(current.level)
      if (nextPlayerCount > maxAllowed && nextPlayerCount > prevPlayerCount) {
        throw new ValidationError(
          `Limite de habilidades atingido para o nível ${current.level} — ${prevPlayerCount} de ${maxAllowed}. Evolua de nível para liberar novos espaços.`,
        )
      }
    }
    const nextSubclass = rest.subclass !== undefined ? rest.subclass : current.subclass
    const nextSecondarySubclass =
      rest.secondarySubclass !== undefined ? rest.secondarySubclass : current.secondarySubclass
    const nextEffects = effectsAfterUse(current, nextInventory)
    const nextPending =
      (current.schemaVersion ?? 0) >= CURRENT_CHARACTER_SCHEMA_VERSION
        ? computePendingMigrationChoices({
            level: current.level,
            subclass: nextSubclass,
            identity,
            createdSkills: nextSkills,
          })
        : current.pendingMigrationChoices
    const nextPendingRewards = current.pendingRewards
      ? {
          ...current.pendingRewards,
          pendingPrimarySubclass: nextSubclass ? false : current.pendingRewards.pendingPrimarySubclass,
          pendingSecondarySubclass: nextSecondarySubclass
            ? false
            : current.pendingRewards.pendingSecondarySubclass,
        }
      : current.pendingRewards
    const updatedChar: ProfileCharacter = {
      ...current,
      ...rest,
      subclass: nextSubclass,
      secondarySubclass: nextSecondarySubclass,
      subclasses: { primary: nextSubclass ?? null, secondary: nextSecondarySubclass ?? null },
      pendingRewards: nextPendingRewards,
      identity,
      inventory: nextInventory,
      createdSkills: nextSkills,
      vitals: nextVitals,
      effects: nextEffects,
      activeConditions: nextEffects,
      pendingMigrationChoices: nextPending,
      history: nextHistory.slice(0, 100),
      sheetRevision: nextRevision,
    }

    p.characters[idx] = updatedChar
    await commitProfiles([p])
    const prevRev = current.sheetRevision ?? 0
    const existingRevs = listCharacterRevisions(p.email, current.id)
    if (!existingRevs.some((r) => r.revision === prevRev)) {
      await persistRevisionRecord({
        id: randomUUID(),
        characterId: current.id,
        profileEmail: p.email,
        revision: prevRev,
        reason: 'pre_patch',
        actorEmail: p.email,
        createdAt: new Date().toISOString(),
        snapshot: clone(current),
      })
    }
    await persistRevisionRecord({
      id: randomUUID(),
      characterId: updatedChar.id,
      profileEmail: p.email,
      revision: nextRevision,
      reason: 'sheet_patch',
      actorEmail: p.email,
      createdAt: new Date().toISOString(),
      snapshot: clone(updatedChar),
    })
    return updatedChar
  })
}

function resolveSubclassDiceOverrideForCharacter(
  className: string | null | undefined,
  subclassName: string | null | undefined,
): SubclassDiceOverride | null {
  if (!subclassName?.trim()) return null
  const targetSub = foldLookup(subclassName)
  const targetClass = foldLookup(className)
  const entries = listReference('subclass')
  const match = entries.find((entry) => {
    if (foldLookup(entry.name) !== targetSub) return false
    if (!targetClass) return true
    const parent = foldLookup(entry.className || entry.parentKey)
    return !parent || parent === targetClass
  })
  if (!match?.metadata) return null
  const md = match.metadata
  const override: SubclassDiceOverride = {
    hpDie: typeof md.hpDie === 'string' ? md.hpDie : null,
    manaDie: typeof md.manaDie === 'string' ? md.manaDie : null,
    caDie: typeof md.caDie === 'string' ? md.caDie : null,
    initiativeBase: typeof md.initiativeBase === 'string' ? md.initiativeBase : null,
    initiativeClass: typeof md.initiativeClass === 'string' ? md.initiativeClass : null,
  }
  return override.hpDie || override.manaDie || override.caDie || override.initiativeBase || override.initiativeClass
    ? override
    : null
}

function applyFullVitalsRestoreOnLevelUp(ch: ProfileCharacter, usesMana: boolean): void {
  ch.hp = { current: ch.hp.max, max: ch.hp.max }
  if (usesMana && ch.mana) {
    ch.mana = { current: ch.mana.max, max: ch.mana.max }
  }
  if (ch.will) {
    ch.will = { current: ch.will.max, max: ch.will.max }
  }
  if (ch.dreamEssence) {
    ch.dreamEssence = { current: ch.dreamEssence.max, max: ch.dreamEssence.max }
  }
  if (ch.blood) {
    ch.blood = { current: ch.blood.max, max: ch.blood.max }
  }
}

function rollLevelGainVitals(
  ch: ProfileCharacter,
  levelsGained: number,
): {
  usesMana: boolean
  hpGain: number
  manaBonus: number
  levelUpDetail: string | undefined
} {
  const usesMana =
    !isVampireSpecies(ch.species) &&
    (resolveSpeciesTraitRaceKey(ch.species) === 'feerico' ||
      isMagicClassProfile(ch.characterClass, ch.subclass, ch.secondarySubclass))
  const manaBonus = usesMana ? levelsGained * VITALS_PER_LEVEL : 0
  let hpGain = levelsGained * VITALS_PER_LEVEL
  let levelUpDetail: string | undefined

  if (levelsGained > 0) {
    const subOverride = resolveSubclassDiceOverrideForCharacter(ch.characterClass, ch.subclass)
    const effectiveProfile = resolveEffectiveClassProfile(ch.characterClass, subOverride)
    const hpDieLabel = effectiveProfile?.hpDie ?? ch.vitals?.hpDie ?? null
    const hpSides = dieSidesFromNotation(hpDieLabel)
    if (hpSides != null && (effectiveProfile != null || ch.vitals?.hpRoll != null)) {
      const vigor = Math.max(0, Math.floor(ch.balanceStats?.vigor ?? 0))
      const rolls: string[] = []
      let rolledHpTotal = 0
      for (let step = 0; step < levelsGained; step += 1) {
        const dieRoll = randomInt(1, hpSides + 1)
        rolledHpTotal += computeLevelUpHpGain(dieRoll, ch.balanceStats)
        rolls.push(`${dieRoll}+${vigor}`)
      }
      hpGain = rolledHpTotal
      levelUpDetail = `HP +${hpGain} — ${effectiveProfile?.hpDie ?? `1d${hpSides}`} + Vigor: ${rolls.join(', ')}`
    }
  }

  return { usesMana, hpGain, manaBonus, levelUpDetail }
}

export async function applyCharacterXp(
  email: string,
  characterId: string,
  amount: number,
  meta?: { actorEmail?: string; sessionId?: string; operationId?: string },
) {
  if (!Number.isFinite(amount)) return null
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    const idx = p.characters.findIndex((c) => c.id === characterId)
    if (idx < 0) return null
    const ch = p.characters[idx]
    let level = ch.level
    const previousLevel = level
    const rules = readRules()
    const levelCap = Math.min(MAX_CHARACTER_LEVEL, rules.maxLevel)

    const previousTotalXp = Math.max(0, Math.floor(ch.xp?.total ?? ch.xp?.current ?? 0))
    const nextTotalXp = Math.max(0, previousTotalXp + Math.floor(amount))
    let current = Math.max(0, (ch.xp?.current ?? 0) + Math.floor(amount))
    let toNext = level >= levelCap ? 0 : xpRequiredToAdvance(level, levelCap)

    while (level < levelCap && toNext > 0 && current >= toNext) {
      current -= toNext
      level += 1
      toNext = level >= levelCap ? 0 : xpRequiredToAdvance(level, levelCap)
    }
    if (level >= levelCap) {
      // Preserva XP de fichas legadas que já ultrapassavam levelCap; zera excedente somente ao atingir o teto normalmente
      if (previousLevel < levelCap) current = 0
      toNext = 0
    }

    const levelsGained = Math.max(0, level - previousLevel)
    const { usesMana, hpGain, manaBonus, levelUpDetail } = rollLevelGainVitals(ch, levelsGained)

    const nextHpMax = ch.hp.max + hpGain
    const hp = {
      current: levelsGained > 0 ? nextHpMax : ch.hp.current,
      max: nextHpMax,
    }
    const mana =
      usesMana && ch.mana
        ? {
            current: levelsGained > 0 ? ch.mana.max + manaBonus : ch.mana.current,
            max: ch.mana.max + manaBonus,
          }
        : ch.mana

    const nextRevision = (ch.sheetRevision ?? 0) + 1
    const xpHistoryEntry: CharacterHistoryEvent = {
      id: randomUUID(),
      at: new Date().toISOString(),
      kind: 'reward',
      title:
        levelsGained > 0
          ? `Recebeu ${amount >= 0 ? `+${amount}` : amount} XP e avançou para o nível ${level}`
          : `Recebeu ${amount >= 0 ? `+${amount}` : amount} XP`,
      detail: levelUpDetail,
      sessionId: meta?.sessionId,
    }
    const nextLevelUpHistory: CharacterLevelUpEntry[] = [...(ch.levelUpHistory ?? [])]
    if (levelsGained > 0) {
      nextLevelUpHistory.push({
        level,
        at: xpHistoryEntry.at,
        hpGain: Math.trunc(hpGain),
        ...(usesMana && ch.mana ? { manaGain: Math.trunc(manaBonus) } : {}),
        note: levelUpDetail,
      })
    }
    const baseUpdatedChar: ProfileCharacter = {
      ...ch,
      level,
      xp: { current, toNext, total: nextTotalXp },
      hp,
      mana,
      levelUpHistory: nextLevelUpHistory,
      lastRolledLevel: Math.max(ch.lastRolledLevel ?? previousLevel, level),
      ...(ch.schemaVersion && ch.schemaVersion >= CURRENT_CHARACTER_SCHEMA_VERSION
        ? {
            pendingMigrationChoices: computePendingMigrationChoices({
              level,
              subclass: ch.subclass,
              identity: ch.identity,
              createdSkills: ch.createdSkills,
            }),
          }
        : {}),
      history: [xpHistoryEntry, ...(ch.history ?? [])].slice(0, 100),
      sheetRevision: nextRevision,
    }
    const updatedChar =
      levelsGained > 0
        ? applyLevelUpRewardsToCharacter(baseUpdatedChar, previousLevel, level)
        : baseUpdatedChar
    if (levelsGained > 0) {
      applyFullVitalsRestoreOnLevelUp(updatedChar, usesMana)
    }
    p.characters[idx] = updatedChar
    syncDerivedMetrics(p)
    await commitProfiles([p])
    await persistRevisionRecord({
      id: randomUUID(),
      characterId: updatedChar.id,
      profileEmail: p.email,
      revision: nextRevision,
      reason: `xp:${amount}`,
      actorEmail: meta?.actorEmail?.trim() || p.email,
      createdAt: new Date().toISOString(),
      snapshot: clone(updatedChar),
    })
    await recordOperationStrict({
      email: p.email,
      actorEmail: meta?.actorEmail?.trim() || p.email,
      kind: 'xp',
      summary: `XP ${amount >= 0 ? '+' : ''}${amount}`,
      before: String(previousLevel),
      after: String(level),
      sessionId: meta?.sessionId,
      characterId: updatedChar.id,
      operationId: meta?.operationId,
    })
    return updatedChar
  })
}

export function listProfiles() {
  return [...profiles.values()]
}

export async function submitCharacter(email: string, characterId: string, note?: string | null) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    const ch = p?.characters.find((item) => item.id === characterId)
    if (!p || !ch) return null
    if (ch.deceased) {
      throw new ConflictError('Personagem falecido está em modo de leitura e não pode ser encaminhado.')
    }
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 1000) : ''
    ch.approval = 'submitted'
    ch.reviewNote = null
    ch.pendingUpdateRequest = cleanNote || null
    ch.sheetRevision = (ch.sheetRevision ?? 0) + 1
    await commitProfiles([p])
    await persistRevisionRecord({
      id: randomUUID(),
      characterId: ch.id,
      profileEmail: p.email,
      revision: ch.sheetRevision,
      reason: 'submit_for_update',
      actorEmail: p.email,
      createdAt: new Date().toISOString(),
      snapshot: clone(ch),
    })
    await recordOperationStrict({
      email: p.email,
      actorEmail: p.email,
      kind: 'approval',
      summary: `Ficha enviada: ${ch.name}`,
      after: cleanNote || undefined,
      characterId: ch.id,
    })
    return ch
  })
}

export async function reviewCharacter(
  email: string,
  characterId: string,
  status: 'approved' | 'changes',
  note: string,
  actorEmail: string,
) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    const ch = p?.characters.find((item) => item.id === characterId)
    if (!p || !ch) return null
    ch.approval = status
    ch.reviewNote = note.trim() || null
    if (status === 'approved') {
      ch.pendingUpdateRequest = null
    }
    ch.needsRuleReview = false
    ch.ruleReviewNote = null
    ch.sheetRevision = (ch.sheetRevision ?? 0) + 1
    await commitProfiles([p])
    await persistRevisionRecord({
      id: randomUUID(),
      characterId: ch.id,
      profileEmail: p.email,
      revision: ch.sheetRevision,
      reason: `review:${status}`,
      actorEmail,
      createdAt: new Date().toISOString(),
      snapshot: clone(ch),
    })
    await recordOperationStrict({
      email: p.email,
      actorEmail,
      kind: 'approval',
      summary: status === 'approved' ? `Ficha aprovada: ${ch.name}` : `Ajustes pedidos: ${ch.name}`,
      after: note.trim() || undefined,
      characterId: ch.id,
    })
    return ch
  })
}

/** Limpa a nota transitória do mestre (`reviewNote`) assim que o jogador a visualiza na ficha. */
export async function acknowledgeCharacterReviewNote(email: string, characterId: string) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    const ch = p?.characters.find((item) => item.id === characterId)
    if (!p || !ch) return null
    if (!ch.reviewNote) return ch
    ch.reviewNote = null
    await commitProfiles([p])
    return ch
  })
}

export type MasterDirectSheetUpdateParams = {
  email: string
  characterId: string
  actorEmail: string
  operationId?: string
  level?: number
  subclass?: string | null
  secondarySubclass?: string | null
  attributes?: Record<string, number>
  aptitudes?: Record<string, number>
  specialties?: Record<string, string[]>
  virtues?: Record<string, number>
  humanity?: number
  backgrounds?: Record<string, number>
  skillAdditions?: Array<{
    name: string
    die: string
    attribute: string
    attributeMod: number
    howItWorks: string
    description?: string
    resourceName?: string | null
    maxCharges?: number
    currentCharges?: number
    manaCost?: number
    bloodCost?: number
    origin?: SkillOrigin
  }>
  skillUpdates?: Array<{
    id: string
    name?: string
    die?: string
    attribute?: string
    attributeMod?: number
    howItWorks?: string
    description?: string
    resourceName?: string | null
    maxCharges?: number
    currentCharges?: number
  }>
  skillRemovals?: string[]
  inventoryAdditions?: Array<{
    id?: string
    sourceEntityId?: string
    name: string
    description?: string
    category?: CharacterInventoryItem['category']
    rarity?: CharacterInventoryItem['rarity']
    weightKg?: number
    quantity?: number
    statsLabel?: string
    equipped?: boolean
    durabilityCurrent?: number
    durabilityMax?: number
  }>
  inventoryUpdates?: Array<{
    itemId: string
    equipped?: boolean
    quantity?: number
    durabilityCurrent?: number
    durabilityMax?: number
    status?: CharacterInventoryItem['status']
  }>
  inventoryRemovals?: Array<{
    itemId: string
    quantity?: number
  }>
  vitals?: {
    hpCurrent?: number
    hpMax?: number
    caValue?: number
    manaCurrent?: number
    manaMax?: number
    bloodCurrent?: number
    bloodMax?: number
    willCurrent?: number
    willMax?: number
    dreamEssenceCurrent?: number
    dreamEssenceMax?: number
  }
  conditions?: Array<{
    action: 'add' | 'remove'
    name: string
    conditionId?: string
    effectText?: string
    remainingTurns?: number | null
  }>
  identityUpdates?: {
    faith?: string | null
    socialRank?: string | null
    house?: string | null
    sire?: string | null
    residence?: string | null
    ambition?: string | null
    secretWeakness?: string | null
    sireRelation?: string | null
    loreSummary?: string | null
    lore?: string | null
    backgroundsNote?: string | null
  }
  unlockedSpeciesTraitTiers?: number[]
  favorAdditions?: Array<{
    churchName: string
    objective: string
    difficulty?: string
    levelBand?: string
  }>
  favorUpdates?: Array<{
    id: string
    status: 'open' | 'settled'
  }>
  favorRemovals?: string[]
  craftDiscountGrants?: Array<{
    id?: string
    family: string
    npcId?: string | null
    npcName: string
    missionTitle?: string
    basePercent?: number
    npcAffinity?: number
  }>
  craftDiscountGrantRemovals?: string[]
  extraSummaryLines?: string[]
  note?: string
}

/**
 * Concede ou evolui o desconto comercial progressivo de uma família de ofício elegível
 * ao concluir missão de NPC. Começa em 5% (base configurável 5..15%) e escala com
 * afinidade com o NPC (+2%/nível até +6%) e Maestria do próprio Ofício (+1%/nível até +5%),
 * com teto máximo de 15%.
 */
export async function grantCharacterCraftDiscount(
  email: string,
  characterId: string,
  input: {
    family: string
    npcId?: string | null
    npcName: string
    missionTitle: string
    basePercent?: number
    affinityDelta?: number
    setAffinity?: number
    sessionId?: string
    actorEmail?: string
  },
) {
  const canonFamily = resolveCanonicalCraftFamily(input.family)
  if (!canonFamily || !isCraftFamilyDiscountEligible(canonFamily)) {
    throw new ValidationError(
      `A família de ofício "${input.family}" não é elegível para desconto comercial no Mercado/Ferreiro.`,
    )
  }
  const cleanNpcName = input.npcName.trim() || 'NPC Aliado'
  const cleanMissionTitle = input.missionTitle.trim() || 'Serviço de Guilda'
  const rawBase =
    typeof input.basePercent === 'number' && Number.isFinite(input.basePercent)
      ? Math.floor(input.basePercent)
      : CRAFT_DISCOUNT_BASE_PERCENT
  const cleanBase = Math.max(CRAFT_DISCOUNT_BASE_PERCENT, Math.min(CRAFT_DISCOUNT_MAX_PERCENT, rawBase))

  return runProfileMutation(async () => {
    const p = getProfile(email)
    const ch = p?.characters.find((c) => c.id === characterId)
    if (!p || !ch) throw new NotFoundError('Personagem não encontrado.')
    if (ch.deceased) {
      throw new ConflictError('Personagem falecido está em modo de leitura e não pode ser alterado.')
    }

    const identity: CharacterIdentity = { ...defaultIdentity(), ...ch.identity }
    const existingGrants = [...(identity.craftDiscountGrants ?? [])]
    const foldedNpc = foldLookup(cleanNpcName)
    const matchIdx = existingGrants.findIndex(
      (g) =>
        resolveCanonicalCraftFamily(g.family) === canonFamily &&
        ((input.npcId && g.npcId && g.npcId === input.npcId) || foldLookup(g.npcName) === foldedNpc),
    )

    const nowIso = new Date().toISOString()
    let savedGrant: CraftDiscountGrant
    if (matchIdx >= 0) {
      const prev = existingGrants[matchIdx]!
      const nextAffinity =
        typeof input.setAffinity === 'number' && Number.isFinite(input.setAffinity)
          ? Math.max(0, Math.min(CRAFT_DISCOUNT_MAX_AFFINITY, Math.floor(input.setAffinity)))
          : Math.min(
              CRAFT_DISCOUNT_MAX_AFFINITY,
              Math.max(0, prev.npcAffinity ?? 0) + Math.max(1, Math.floor(input.affinityDelta ?? 1)),
            )
      savedGrant = {
        ...prev,
        family: canonFamily,
        npcId: input.npcId ?? prev.npcId ?? null,
        npcName: cleanNpcName,
        missionTitle: cleanMissionTitle,
        basePercent: Math.max(prev.basePercent, cleanBase),
        npcAffinity: nextAffinity,
        missionsCompleted: (prev.missionsCompleted ?? 1) + 1,
        grantedAt: nowIso,
      }
      existingGrants[matchIdx] = savedGrant
    } else {
      const initialAffinity =
        typeof input.setAffinity === 'number' && Number.isFinite(input.setAffinity)
          ? Math.max(0, Math.min(CRAFT_DISCOUNT_MAX_AFFINITY, Math.floor(input.setAffinity)))
          : Math.max(0, Math.min(CRAFT_DISCOUNT_MAX_AFFINITY, Math.floor(input.affinityDelta ?? 0)))
      savedGrant = {
        id: randomUUID(),
        family: canonFamily,
        npcId: input.npcId ?? null,
        npcName: cleanNpcName,
        missionTitle: cleanMissionTitle,
        basePercent: cleanBase,
        npcAffinity: initialAffinity,
        missionsCompleted: 1,
        grantedAt: nowIso,
      }
      existingGrants.unshift(savedGrant)
    }

    identity.craftDiscountGrants = existingGrants.slice(0, 24)
    ch.identity = identity

    const matchingSpecs = (identity.craftSpecializations ?? []).filter(
      (s) => resolveCanonicalCraftFamily(s.oficioOrigemId) === canonFamily,
    )
    const masteryLevel = matchingSpecs.reduce(
      (best, spec) => Math.max(best, Math.max(0, Math.min(5, Math.floor(spec.specialtyLevel ?? 0)))),
      0,
    )
    const calc = computeEffectiveCraftDiscountPercent({
      basePercent: savedGrant.basePercent,
      npcAffinity: savedGrant.npcAffinity,
      specialtyLevel: masteryLevel,
    })
    const affinityLabel = NPC_AFFINITY_LABELS[savedGrant.npcAffinity] ?? `Nível ${savedGrant.npcAffinity}`

    ch.history = [
      {
        id: randomUUID(),
        at: nowIso,
        kind: 'reward' as const,
        title: `Desconto comercial (${canonFamily}): −${calc.totalPercent}%`,
        detail: `Missão "${cleanMissionTitle}" de ${cleanNpcName} · Base ${calc.basePercent}% · Afinidade ${affinityLabel} · Maestria +${calc.masteryBonus}%`,
        ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      },
      ...(ch.history ?? []),
    ].slice(0, 100)

    await commitProfiles([p])
    if (input.actorEmail) {
      await recordOperationStrict({
        email: p.email,
        actorEmail: input.actorEmail,
        kind: 'adjustment',
        summary: `Desconto comercial (${canonFamily} −${calc.totalPercent}%) concedido a ${ch.name} via ${cleanNpcName}`,
        after: JSON.stringify({
          family: canonFamily,
          npcName: cleanNpcName,
          basePercent: savedGrant.basePercent,
          npcAffinity: savedGrant.npcAffinity,
          effectivePercent: calc.totalPercent,
        }),
        characterId: ch.id,
        sessionId: input.sessionId,
      }).catch(() => undefined)
    }

    return {
      grant: savedGrant,
      character: ch,
      effectiveDiscountPercent: calc.totalPercent,
    }
  })
}

const MASTER_ATTR_KEY_SET = new Set<string>(OFFICIAL_ATTRIBUTE_KEYS as readonly string[])
const MASTER_VIRTUE_KEY_SET = new Set<string>(['consciencia', 'autocontrole', 'coragem', 'nobreza', 'esperteza'])
const MASTER_BACKGROUND_KEY_SET = new Set<string>([
  'recursos',
  'refugio',
  'dominio',
  'aliados',
  'contatos',
  'influencia',
  'reputacao',
  'mentor',
  'criados',
])

/**
 * Atualização oficial parcial da ficha pelo mestre fora de sessão (mesa presencial),
 * preservando campos não modificados, registrando revisão, histórico e auditoria.
 */
export async function applyMasterDirectSheetUpdate(params: MasterDirectSheetUpdateParams): Promise<{
  character: ProfileCharacter
  summary: string[]
}> {
  return runProfileMutation(async () => {
    const p = getProfile(params.email)
    const ch = p?.characters.find((c) => c.id === params.characterId)
    if (!p || !ch) throw new NotFoundError('Personagem não encontrado.')
    if (ch.deceased) {
      throw new ConflictError('Personagem falecido está em modo de leitura e não pode ser alterado.')
    }

    const summary: string[] = [...(params.extraSummaryLines ?? [])]
    const stats: Record<string, number> = { ...(ch.balanceStats ?? {}) }
    const beforeSnapshot = {
      level: ch.level,
      hp: { ...ch.hp },
      inventoryCount: (ch.inventory ?? []).length,
      revision: ch.sheetRevision ?? 0,
    }

    // Ajuste direto de nível: ao subir de nível aplica os mesmos cálculos e recompensas da subida por XP
    if (params.level !== undefined) {
      const levelCap = readRules().maxLevel || MAX_CHARACTER_LEVEL
      const nextLv = Math.max(MIN_CHARACTER_LEVEL, Math.min(levelCap, Math.trunc(Number(params.level))))
      if (nextLv !== ch.level) {
        const prevLv = ch.level
        ch.level = nextLv
        const nextToNext = nextLv >= levelCap ? 0 : xpRequiredToAdvance(nextLv, levelCap)
        const curXp = Math.max(0, Math.floor(ch.xp?.current ?? 0))
        const totalXp = Math.max(0, Math.floor(ch.xp?.total ?? curXp))
        ch.xp = {
          current: nextLv >= levelCap ? 0 : nextToNext > 0 ? Math.min(curXp, nextToNext - 1) : 0,
          toNext: nextToNext,
          total: totalXp,
        }

        if (nextLv > prevLv) {
          const levelsGained = nextLv - prevLv
          const { usesMana, hpGain, manaBonus, levelUpDetail } = rollLevelGainVitals(ch, levelsGained)
          const nextHpMax = ch.hp.max + hpGain
          ch.hp = { current: nextHpMax, max: nextHpMax }
          if (usesMana && ch.mana) {
            const nextManaMax = ch.mana.max + manaBonus
            ch.mana = { current: nextManaMax, max: nextManaMax }
          }
          ch.levelUpHistory = [
            ...(ch.levelUpHistory ?? []),
            {
              level: nextLv,
              at: new Date().toISOString(),
              hpGain: Math.trunc(hpGain),
              ...(usesMana && ch.mana ? { manaGain: Math.trunc(manaBonus) } : {}),
              note: levelUpDetail,
            },
          ]
          ch.lastRolledLevel = Math.max(ch.lastRolledLevel ?? prevLv, nextLv)
          if (ch.schemaVersion && ch.schemaVersion >= CURRENT_CHARACTER_SCHEMA_VERSION) {
            ch.pendingMigrationChoices = computePendingMigrationChoices({
              level: nextLv,
              subclass: ch.subclass,
              identity: ch.identity,
              createdSkills: ch.createdSkills,
            })
          }
          const rewarded = applyLevelUpRewardsToCharacter(ch, prevLv, nextLv)
          applyFullVitalsRestoreOnLevelUp(rewarded, usesMana)
          ch.hp = rewarded.hp
          if (rewarded.mana) ch.mana = rewarded.mana
          if (rewarded.blood) ch.blood = rewarded.blood
          if (rewarded.will) ch.will = rewarded.will
          if (rewarded.dreamEssence) ch.dreamEssence = rewarded.dreamEssence
          ch.vitals = rewarded.vitals
          ch.claimedRewardLevels = rewarded.claimedRewardLevels
          ch.unlockedSpeciesTraitTiers = rewarded.unlockedSpeciesTraitTiers
          ch.pendingRewards = rewarded.pendingRewards
          ch.history = rewarded.history
          summary.push(
            `Nível: ${prevLv} → ${nextLv}${levelUpDetail ? ` (${levelUpDetail}; vitais restaurados e recompensas liberadas)` : ' (vitais restaurados e recompensas liberadas)'}`,
          )
        } else {
          summary.push(`Nível: ${prevLv} → ${nextLv}`)
        }
      }
    }

    // Subclasses I / II
    if (params.subclass !== undefined || params.secondarySubclass !== undefined) {
      const subNotes: string[] = []
      if (params.subclass !== undefined) {
        const nextSub = params.subclass?.trim() || null
        if (nextSub !== (ch.subclass ?? null)) {
          ch.subclass = nextSub
          subNotes.push(`Subclasse I: ${nextSub ?? 'removida'}`)
          if (nextSub && ch.pendingRewards?.pendingPrimarySubclass) {
            ch.pendingRewards = { ...ch.pendingRewards, pendingPrimarySubclass: false }
          }
        }
      }
      if (params.secondarySubclass !== undefined) {
        const nextSub2 = params.secondarySubclass?.trim() || null
        if (nextSub2 !== (ch.secondarySubclass ?? null)) {
          ch.secondarySubclass = nextSub2
          subNotes.push(`Subclasse II: ${nextSub2 ?? 'removida'}`)
          if (nextSub2 && ch.pendingRewards?.pendingSecondarySubclass) {
            ch.pendingRewards = { ...ch.pendingRewards, pendingSecondarySubclass: false }
          }
        }
      }
      ch.subclasses = {
        primary: ch.subclass ?? null,
        secondary: ch.secondarySubclass ?? null,
      }
      if (subNotes.length > 0) summary.push(subNotes.join(', '))
    }

    // Atributos (teto /6)
    if (params.attributes) {
      const attrChanges: string[] = []
      for (const [key, rawVal] of Object.entries(params.attributes)) {
        if (!MASTER_ATTR_KEY_SET.has(key)) {
          throw new ValidationError(`Atributo inválido: ${key}.`)
        }
        const nextVal = Math.max(0, Math.min(6, Math.trunc(Number(rawVal))))
        const prevVal = Math.max(0, Math.trunc(Number(stats[key] ?? 0)))
        if (nextVal !== prevVal) {
          stats[key] = nextVal
          attrChanges.push(`${key}: ${prevVal} → ${nextVal}`)
        }
      }
      if (attrChanges.length > 0) summary.push(`Atributos (${attrChanges.join(', ')})`)
    }

    // Aptidões (teto /5)
    if (params.aptitudes) {
      const allowedAptitudes = new Set<string>(OFFICIAL_APTITUDE_KEYS as readonly string[])
      for (const ref of listEffectiveReference('aptitude', { includeProposed: true })) {
        if (ref.itemKey) allowedAptitudes.add(ref.itemKey)
      }
      for (const ref of listEffectiveReference('ability', { includeProposed: true })) {
        if (ref.itemKey) allowedAptitudes.add(ref.itemKey)
      }
      const aptChanges: string[] = []
      for (const [rawKey, rawVal] of Object.entries(params.aptitudes)) {
        const normalized = normalizeCraftCompetenceKey(rawKey)
        const key = allowedAptitudes.has(rawKey)
          ? rawKey
          : allowedAptitudes.has(normalized)
            ? normalized
            : null
        if (!key) {
          throw new ValidationError(`Aptidão inválida: ${rawKey}.`)
        }
        const nextVal = Math.max(0, Math.min(MAX_APTITUDE_DOTS, Math.trunc(Number(rawVal))))
        const prevVal = Math.max(0, Math.trunc(Number(stats[key] ?? 0)))
        if (nextVal !== prevVal) {
          stats[key] = nextVal
          aptChanges.push(`${key}: ${prevVal} → ${nextVal}`)
        }
      }
      if (aptChanges.length > 0) summary.push(`Aptidões (${aptChanges.join(', ')})`)
    }

    // Virtudes (teto /5)
    if (params.virtues) {
      const virtueChanges: string[] = []
      for (const [key, rawVal] of Object.entries(params.virtues)) {
        if (!MASTER_VIRTUE_KEY_SET.has(key)) {
          throw new ValidationError(`Virtude inválida: ${key}.`)
        }
        const nextVal = Math.max(0, Math.min(5, Math.trunc(Number(rawVal))))
        const prevVal = Math.max(0, Math.trunc(Number(stats[key] ?? 0)))
        if (nextVal !== prevVal) {
          stats[key] = nextVal
          virtueChanges.push(`${key}: ${prevVal} → ${nextVal}`)
        }
      }
      if (virtueChanges.length > 0) summary.push(`Virtudes (${virtueChanges.join(', ')})`)
    }

    // Humanidade (teto /10)
    if (params.humanity !== undefined) {
      const nextHum = Math.max(0, Math.min(10, Math.trunc(Number(params.humanity))))
      const prevHum = Math.max(0, Math.trunc(Number(stats.humanidade ?? 0)))
      if (nextHum !== prevHum) {
        stats.humanidade = nextHum
        summary.push(`Humanidade: ${prevHum} → ${nextHum}`)
      }
    }

    // Antecedentes (teto /5)
    if (params.backgrounds) {
      const bgChanges: string[] = []
      for (const [key, rawVal] of Object.entries(params.backgrounds)) {
        if (!MASTER_BACKGROUND_KEY_SET.has(key)) {
          throw new ValidationError(`Antecedente inválido: ${key}.`)
        }
        const nextVal = Math.max(0, Math.min(5, Math.trunc(Number(rawVal))))
        const prevVal = Math.max(0, Math.trunc(Number(stats[key] ?? 0)))
        if (nextVal !== prevVal) {
          stats[key] = nextVal
          bgChanges.push(`${key}: ${prevVal} → ${nextVal}`)
        }
      }
      if (bgChanges.length > 0) summary.push(`Antecedentes (${bgChanges.join(', ')})`)
    }

    ch.balanceStats = stats

    // Especialidades das aptidões (identity.specialties)
    if (params.specialties) {
      const allowedSpecAptitudes = new Set<string>(OFFICIAL_APTITUDE_KEYS as readonly string[])
      for (const ref of listEffectiveReference('aptitude', { includeProposed: true })) {
        if (ref.itemKey) allowedSpecAptitudes.add(ref.itemKey)
      }
      for (const ref of listEffectiveReference('ability', { includeProposed: true })) {
        if (ref.itemKey) allowedSpecAptitudes.add(ref.itemKey)
      }
      const nextSpecs: Record<string, string[]> = { ...(ch.identity?.specialties ?? {}) }
      const specNotes: string[] = []
      for (const [rawKey, rawList] of Object.entries(params.specialties)) {
        const normalized = normalizeCraftCompetenceKey(rawKey)
        const key = allowedSpecAptitudes.has(rawKey)
          ? rawKey
          : allowedSpecAptitudes.has(normalized)
            ? normalized
            : normalized || rawKey.trim()
        if (!key) continue
        const cleanList = Array.from(
          new Set(rawList.map((s) => s.trim()).filter(Boolean)),
        ).slice(0, 20)
        const prevJoined = (nextSpecs[key] ?? []).join('|')
        const nextJoined = cleanList.join('|')
        if (prevJoined !== nextJoined) {
          if (cleanList.length === 0) {
            delete nextSpecs[key]
            specNotes.push(`${key}: limpo`)
          } else {
            nextSpecs[key] = cleanList
            specNotes.push(`${key}: ${cleanList.join(', ')}`)
          }
        }
      }
      if (specNotes.length > 0) {
        ch.identity = { ...defaultIdentity(), ...ch.identity, specialties: nextSpecs }
        summary.push(`Especialidades (${specNotes.join('; ')})`)
      }
    }

    // Habilidades (adições, ajustes de carga/texto e remoções)
    if (
      (params.skillRemovals && params.skillRemovals.length > 0) ||
      (params.skillUpdates && params.skillUpdates.length > 0) ||
      (params.skillAdditions && params.skillAdditions.length > 0)
    ) {
      let nextSkills = [...(ch.createdSkills ?? [])]
      const skillNotes: string[] = []
      if (params.skillRemovals?.length) {
        const rmSet = new Set(params.skillRemovals)
        for (const sk of nextSkills) {
          if (rmSet.has(sk.id)) skillNotes.push(`−${sk.name}`)
        }
        nextSkills = nextSkills.filter((sk) => !rmSet.has(sk.id))
      }
      if (params.skillUpdates?.length) {
        for (const upd of params.skillUpdates) {
          const idx = nextSkills.findIndex((s) => s.id === upd.id)
          if (idx < 0) continue
          const prev = nextSkills[idx]!
          const nextMax =
            upd.maxCharges !== undefined ? Math.max(0, Math.min(20, Math.trunc(upd.maxCharges))) : prev.maxCharges
          const nextCur =
            upd.currentCharges !== undefined
              ? Math.max(0, Math.min(nextMax ?? 20, Math.trunc(upd.currentCharges)))
              : prev.currentCharges
          nextSkills[idx] = {
            ...prev,
            ...(upd.name !== undefined && upd.name.trim() ? { name: upd.name.trim() } : {}),
            ...(upd.die !== undefined && upd.die.trim() ? { die: upd.die.trim() } : {}),
            ...(upd.attribute !== undefined && upd.attribute.trim() ? { attribute: upd.attribute.trim() } : {}),
            ...(upd.attributeMod !== undefined ? { attributeMod: Math.trunc(upd.attributeMod) } : {}),
            ...(upd.howItWorks !== undefined ? { howItWorks: upd.howItWorks.trim() } : {}),
            ...(upd.description !== undefined ? { description: upd.description.trim() || undefined } : {}),
            ...(upd.resourceName !== undefined ? { resourceName: upd.resourceName?.trim() || null } : {}),
            ...(nextMax !== undefined ? { maxCharges: nextMax } : {}),
            ...(nextCur !== undefined ? { currentCharges: nextCur } : {}),
          }
          skillNotes.push(`~${nextSkills[idx]!.name}`)
        }
      }
      if (params.skillAdditions?.length) {
        for (const add of params.skillAdditions) {
          const cleanName = add.name.trim()
          if (!cleanName) continue
          const maxCh = add.maxCharges != null ? Math.max(0, Math.min(20, Math.trunc(add.maxCharges))) : undefined
          const curCh =
            add.currentCharges != null
              ? Math.max(0, Math.min(maxCh ?? 20, Math.trunc(add.currentCharges)))
              : undefined
          nextSkills.push({
            id: randomUUID(),
            name: cleanName,
            die: add.die.trim() || '1d6',
            attribute: add.attribute.trim() || 'Destreza',
            attributeMod: Math.trunc(add.attributeMod ?? 0),
            howItWorks: add.howItWorks.trim(),
            description: add.description?.trim() || undefined,
            resourceName: add.resourceName?.trim() || null,
            ...(maxCh !== undefined ? { maxCharges: maxCh } : {}),
            ...(curCh !== undefined ? { currentCharges: curCh } : {}),
            ...(add.manaCost != null ? { manaCost: Math.max(0, Math.trunc(add.manaCost)) } : {}),
            ...(add.bloodCost != null ? { bloodCost: Math.max(0, Math.trunc(add.bloodCost)) } : {}),
            origin: add.origin ?? 'gm',
          })
          skillNotes.push(`+${cleanName}`)
        }
      }
      ch.createdSkills = nextSkills
      if (skillNotes.length > 0) summary.push(`Habilidades (${skillNotes.join(', ')})`)
    }

    // Inventário: remoções, atualizações e adições
    let nextInventory = [...(ch.inventory ?? [])]
    if (params.inventoryRemovals && params.inventoryRemovals.length > 0) {
      const removedNames: string[] = []
      for (const rem of params.inventoryRemovals) {
        const idx = nextInventory.findIndex((it) => it.id === rem.itemId)
        if (idx < 0) continue
        const target = nextInventory[idx]!
        const curQty = Math.max(1, Math.floor(target.quantity ?? 1))
        const dropQty = rem.quantity != null ? Math.max(1, Math.floor(rem.quantity)) : curQty
        if (dropQty >= curQty) {
          nextInventory.splice(idx, 1)
          removedNames.push(`${target.name}${curQty > 1 ? ` (×${curQty})` : ''}`)
        } else {
          nextInventory[idx] = { ...target, quantity: curQty - dropQty }
          removedNames.push(`${target.name} (−${dropQty})`)
        }
      }
      if (removedNames.length > 0) summary.push(`Itens removidos: ${removedNames.join(', ')}`)
    }

    if (params.inventoryUpdates && params.inventoryUpdates.length > 0) {
      const updatedItemNames: string[] = []
      for (const upd of params.inventoryUpdates) {
        const idx = nextInventory.findIndex((it) => it.id === upd.itemId)
        if (idx < 0) continue
        const prev = nextInventory[idx]!
        const nextDurMax =
          upd.durabilityMax !== undefined
            ? Math.max(1, Math.trunc(upd.durabilityMax))
            : prev.durability?.max !== undefined
              ? prev.durability.max
              : upd.durabilityCurrent !== undefined
                ? Math.max(1, Math.trunc(upd.durabilityCurrent))
                : undefined
        const nextDurCur =
          upd.durabilityCurrent !== undefined
            ? Math.max(0, Math.min(nextDurMax ?? 100, Math.trunc(upd.durabilityCurrent)))
            : prev.durability?.current !== undefined
              ? Math.min(nextDurMax ?? prev.durability.current, prev.durability.current)
              : nextDurMax
        nextInventory[idx] = {
          ...prev,
          ...(upd.equipped !== undefined ? { equipped: upd.equipped } : {}),
          ...(upd.quantity !== undefined ? { quantity: Math.max(1, Math.trunc(upd.quantity)) } : {}),
          ...(upd.status !== undefined ? { status: upd.status } : {}),
          ...(nextDurMax !== undefined && nextDurCur !== undefined
            ? { durability: { current: nextDurCur, max: nextDurMax } }
            : {}),
        }
        updatedItemNames.push(prev.name)
      }
      if (updatedItemNames.length > 0) summary.push(`Itens ajustados: ${updatedItemNames.join(', ')}`)
    }

    // Inventário: adições
    if (params.inventoryAdditions && params.inventoryAdditions.length > 0) {
      const addedNames: string[] = []
      for (const add of params.inventoryAdditions) {
        const qty = Math.max(1, Math.floor(add.quantity ?? 1))
        const category = add.category ?? 'other'
        const rarity = add.rarity ?? 'comum'
        const defaultDur = durabilityMaxForRarity(rarity)
        const durMax =
          add.durabilityMax != null
            ? Math.max(1, Math.trunc(add.durabilityMax))
            : category === 'weapon' || category === 'armor'
              ? defaultDur
              : undefined
        const durCur =
          durMax !== undefined
            ? add.durabilityCurrent != null
              ? Math.max(0, Math.min(durMax, Math.trunc(add.durabilityCurrent)))
              : durMax
            : undefined
        const item: CharacterInventoryItem = {
          id: add.id || randomUUID(),
          name: add.name.trim(),
          description: add.description?.trim() || undefined,
          category,
          rarity,
          weightKg: Math.max(0, Number(add.weightKg ?? 0.5)),
          equipped: Boolean(add.equipped),
          status: durCur === 0 ? 'broken' : 'ok',
          quantity: qty,
          statsLabel: add.statsLabel?.trim() || undefined,
          ...(durMax !== undefined && durCur !== undefined
            ? { durability: { current: durCur, max: durMax } }
            : {}),
          ...(add.sourceEntityId ? { sourceEntityId: add.sourceEntityId } : {}),
        }
        nextInventory = [item, ...nextInventory]
        addedNames.push(`${item.name}${qty > 1 ? ` (×${qty})` : ''}`)
      }
      if (addedNames.length > 0) summary.push(`Itens adicionados: ${addedNames.join(', ')}`)
    }
    ch.inventory = nextInventory

    // Vitais opcionais
    if (params.vitals) {
      const v = params.vitals
      const vitalChanges: string[] = []
      if (v.hpCurrent !== undefined || v.hpMax !== undefined) {
        const nextMax = Math.max(1, Math.trunc(v.hpMax ?? ch.hp.max))
        const nextCur = Math.max(0, Math.min(nextMax, Math.trunc(v.hpCurrent ?? ch.hp.current)))
        if (nextCur !== ch.hp.current || nextMax !== ch.hp.max) {
          ch.hp = { current: nextCur, max: nextMax }
          vitalChanges.push(`HP ${nextCur}/${nextMax}`)
        }
      }
      if (v.caValue !== undefined) {
        const nextCa = Math.max(0, Math.min(99, Math.trunc(v.caValue)))
        const prevCa = ch.vitals?.caValue ?? null
        if (nextCa !== prevCa) {
          ch.vitals = { ...(ch.vitals ?? {}), caValue: nextCa }
          vitalChanges.push(`CA ${nextCa}`)
        }
      }
      if (v.manaCurrent !== undefined || v.manaMax !== undefined) {
        const base = ch.mana ?? { current: 0, max: 0 }
        const nextMax = Math.max(0, Math.trunc(v.manaMax ?? base.max))
        const nextCur = Math.max(0, Math.min(nextMax, Math.trunc(v.manaCurrent ?? base.current)))
        if (nextCur !== base.current || nextMax !== base.max) {
          ch.mana = { current: nextCur, max: nextMax }
          vitalChanges.push(`Mana ${nextCur}/${nextMax}`)
        }
      }
      if (v.bloodCurrent !== undefined || v.bloodMax !== undefined) {
        const base = ch.blood ?? { current: 0, max: 10 }
        const nextMax = Math.max(0, Math.trunc(v.bloodMax ?? base.max))
        const nextCur = Math.max(0, Math.min(nextMax, Math.trunc(v.bloodCurrent ?? base.current)))
        if (nextCur !== base.current || nextMax !== base.max) {
          ch.blood = { current: nextCur, max: nextMax }
          vitalChanges.push(`Sangue ${nextCur}/${nextMax}`)
        }
      }
      if (v.willCurrent !== undefined || v.willMax !== undefined) {
        const base = ch.will ?? { current: 0, max: 5 }
        const nextMax = Math.max(0, Math.trunc(v.willMax ?? base.max))
        const nextCur = Math.max(0, Math.min(nextMax, Math.trunc(v.willCurrent ?? base.current)))
        if (nextCur !== base.current || nextMax !== base.max) {
          ch.will = { current: nextCur, max: nextMax }
          vitalChanges.push(`Vontade ${nextCur}/${nextMax}`)
        }
      }
      if (v.dreamEssenceCurrent !== undefined || v.dreamEssenceMax !== undefined) {
        const base = ch.dreamEssence ?? { current: 0, max: 10 }
        const nextMax = Math.max(0, Math.trunc(v.dreamEssenceMax ?? base.max))
        const nextCur = Math.max(0, Math.min(nextMax, Math.trunc(v.dreamEssenceCurrent ?? base.current)))
        if (nextCur !== base.current || nextMax !== base.max) {
          ch.dreamEssence = { current: nextCur, max: nextMax }
          vitalChanges.push(`Essência ${nextCur}/${nextMax}`)
        }
      }
      if (vitalChanges.length > 0) summary.push(`Vitais (${vitalChanges.join(', ')})`)
    }

    // Condições opcionais
    if (params.conditions && params.conditions.length > 0) {
      let effects = [...(ch.effects ?? [])]
      const condNotes: string[] = []
      const nowIso = new Date().toISOString()
      for (const cond of params.conditions) {
        if (cond.action === 'remove') {
          const beforeLen = effects.length
          effects = effects.filter(
            (ef) =>
              (cond.conditionId ? ef.id !== cond.conditionId : true) &&
              foldLookup(ef.name) !== foldLookup(cond.name),
          )
          if (effects.length < beforeLen) condNotes.push(`−${cond.name}`)
        } else {
          const cleanName = cond.name.trim()
          if (!cleanName) continue
          const nextEff: ActiveEffect = {
            id: randomUUID(),
            conditionKey: foldLookup(cleanName).replace(/\s+/g, '_'),
            name: cleanName,
            source: 'Mestre (Presencial)',
            effectText: cond.effectText?.trim() || undefined,
            visibility: 'public',
            persistent: isPersistentCondition({ name: cleanName }),
            tickTrigger: 'none',
            startedAt: nowIso,
            remainingTurns: cond.remainingTurns ?? null,
            durationRounds: cond.remainingTurns ?? null,
            endsAt: null,
          }
          effects = [nextEff, ...effects.filter((ef) => foldLookup(ef.name) !== foldLookup(cleanName))]
          condNotes.push(`+${cleanName}`)
        }
      }
      ch.effects = effects
      ch.activeConditions = [...effects]
      if (condNotes.length > 0) summary.push(`Condições (${condNotes.join(', ')})`)
    }

    // Identidade, Lore e Traços (ajustes excepcionais pelo mestre em mesa presencial)
    if (params.identityUpdates) {
      const idBase: CharacterIdentity = { ...defaultIdentity(), ...ch.identity }
      const idChanges: string[] = []
      const fields: Array<keyof NonNullable<MasterDirectSheetUpdateParams['identityUpdates']>> = [
        'faith',
        'socialRank',
        'house',
        'sire',
        'residence',
        'ambition',
        'secretWeakness',
        'sireRelation',
        'loreSummary',
        'lore',
        'backgroundsNote',
      ]
      const labels: Record<string, string> = {
        faith: 'Religião/Fé',
        socialRank: 'Posição',
        house: 'Facção',
        sire: 'Senhor',
        residence: 'Residência/Lema',
        ambition: 'Objetivo',
        secretWeakness: 'Medo/Fraqueza',
        sireRelation: 'Segredo/Vínculo',
        loreSummary: 'Resumo da história',
        lore: 'Lore',
        backgroundsNote: 'Notas de antecedentes',
      }
      const nextId: CharacterIdentity = { ...idBase }
      for (const f of fields) {
        const incoming = params.identityUpdates[f]
        if (incoming === undefined) continue
        const cleanVal = incoming === null ? null : incoming.trim() || null
        if (cleanVal !== (idBase[f] ?? null)) {
          nextId[f] = cleanVal
          idChanges.push(labels[f] ?? f)
        }
      }
      if (idChanges.length > 0) {
        ch.identity = nextId
        summary.push(`Identidade/Lore (${idChanges.join(', ')})`)
      }
    }

    if (params.unlockedSpeciesTraitTiers !== undefined) {
      const cleanTiers = Array.from(
        new Set(
          params.unlockedSpeciesTraitTiers
            .map((t) => Math.trunc(t))
            .filter((t) => t >= 1 && t <= 4),
        ),
      ).sort((a, b) => a - b)
      const prevTiers = (ch.unlockedSpeciesTraitTiers ?? []).join(',')
      if (cleanTiers.join(',') !== prevTiers) {
        ch.unlockedSpeciesTraitTiers = cleanTiers
        summary.push(`Traços de Espécie (Graus: ${cleanTiers.length > 0 ? cleanTiers.join(', ') : 'nenhum'})`)
      }
    }

    // Dívidas e Favores (churchFavors)
    if (
      (params.favorAdditions && params.favorAdditions.length > 0) ||
      (params.favorUpdates && params.favorUpdates.length > 0) ||
      (params.favorRemovals && params.favorRemovals.length > 0)
    ) {
      let nextFavors = [...(ch.churchFavors ?? [])]
      const favorNotes: string[] = []
      if (params.favorRemovals?.length) {
        const rmSet = new Set(params.favorRemovals)
        for (const f of nextFavors) {
          if (rmSet.has(f.id)) favorNotes.push(`−${f.churchName}`)
        }
        nextFavors = nextFavors.filter((f) => !rmSet.has(f.id))
      }
      if (params.favorUpdates?.length) {
        for (const upd of params.favorUpdates) {
          const idx = nextFavors.findIndex((f) => f.id === upd.id)
          if (idx < 0) continue
          const prev = nextFavors[idx]!
          if (prev.status !== upd.status) {
            nextFavors[idx] = { ...prev, status: upd.status }
            favorNotes.push(`${prev.churchName}: ${upd.status === 'settled' ? 'quitado' : 'em aberto'}`)
          }
        }
      }
      if (params.favorAdditions?.length) {
        const nowIso = new Date().toISOString()
        for (const add of params.favorAdditions) {
          const church = add.churchName.trim()
          const objective = add.objective.trim()
          if (!church || !objective) continue
          nextFavors.unshift({
            id: randomUUID(),
            sessionId: 'presencial',
            npcId: 'mestre-presencial',
            churchName: church,
            levelBand: add.levelBand?.trim() || `Nv. ${ch.level}`,
            difficulty: add.difficulty?.trim() || 'Média',
            objective,
            status: 'open',
            createdAt: nowIso,
          })
          favorNotes.push(`+${church}`)
        }
      }
      ch.churchFavors = nextFavors.slice(0, 40)
      if (favorNotes.length > 0) summary.push(`Dívidas/Favores (${favorNotes.join(', ')})`)
    }

    // Descontos comerciais de Ofício desbloqueados por missões de NPC (presencial)
    if (
      (params.craftDiscountGrants && params.craftDiscountGrants.length > 0) ||
      (params.craftDiscountGrantRemovals && params.craftDiscountGrantRemovals.length > 0)
    ) {
      for (const item of params.craftDiscountGrants ?? []) {
        const canon = resolveCanonicalCraftFamily(item.family)
        if (!canon || !isCraftFamilyDiscountEligible(canon)) {
          throw new ValidationError(
            `A família de ofício "${item.family}" não é elegível para desconto comercial.`,
          )
        }
      }
      const nextIdentity: CharacterIdentity = { ...defaultIdentity(), ...ch.identity }
      let nextGrants = [...(nextIdentity.craftDiscountGrants ?? [])]
      const grantNotes: string[] = []
      if (params.craftDiscountGrantRemovals?.length) {
        const rmSet = new Set(params.craftDiscountGrantRemovals)
        for (const g of nextGrants) {
          if (rmSet.has(g.id)) grantNotes.push(`−${g.family} (${g.npcName})`)
        }
        nextGrants = nextGrants.filter((g) => !rmSet.has(g.id))
      }
      const nowIso = new Date().toISOString()
      for (const item of params.craftDiscountGrants ?? []) {
        const canon = resolveCanonicalCraftFamily(item.family)! as CraftDiscountEligibleFamily
        const cleanNpc = item.npcName.trim() || 'NPC Aliado'
        const cleanMission = item.missionTitle?.trim() || 'Missão de Guilda (Presencial)'
        const cleanBase = Math.max(
          CRAFT_DISCOUNT_BASE_PERCENT,
          Math.min(CRAFT_DISCOUNT_MAX_PERCENT, Math.floor(item.basePercent ?? CRAFT_DISCOUNT_BASE_PERCENT)),
        )
        const cleanAffinity = Math.max(
          0,
          Math.min(CRAFT_DISCOUNT_MAX_AFFINITY, Math.floor(item.npcAffinity ?? 0)),
        )
        const existingIdx = item.id
          ? nextGrants.findIndex((g) => g.id === item.id)
          : nextGrants.findIndex(
              (g) => resolveCanonicalCraftFamily(g.family) === canon && foldLookup(g.npcName) === foldLookup(cleanNpc),
            )
        if (existingIdx >= 0) {
          const prev = nextGrants[existingIdx]!
          nextGrants[existingIdx] = {
            ...prev,
            family: canon,
            npcId: item.npcId ?? prev.npcId ?? null,
            npcName: cleanNpc,
            missionTitle: cleanMission,
            basePercent: cleanBase,
            npcAffinity: cleanAffinity,
            grantedAt: nowIso,
          }
          grantNotes.push(`${canon} (${cleanNpc}: base ${cleanBase}%, afinidade ${cleanAffinity})`)
        } else {
          nextGrants.unshift({
            id: randomUUID(),
            family: canon,
            npcId: item.npcId ?? null,
            npcName: cleanNpc,
            missionTitle: cleanMission,
            basePercent: cleanBase,
            npcAffinity: cleanAffinity,
            missionsCompleted: 1,
            grantedAt: nowIso,
          })
          grantNotes.push(`+${canon} (${cleanNpc}: base ${cleanBase}%, afinidade ${cleanAffinity})`)
        }
      }
      nextIdentity.craftDiscountGrants = nextGrants.slice(0, 24)
      ch.identity = nextIdentity
      if (grantNotes.length > 0) summary.push(`Descontos de Ofício (${grantNotes.join(', ')})`)
    }

    const cleanNote = params.note?.trim() || null
    ch.approval = 'approved'
    ch.pendingUpdateRequest = null
    ch.reviewNote = cleanNote
    ch.needsRuleReview = false
    ch.ruleReviewNote = null

    const summaryText =
      summary.length > 0
        ? summary.join(' · ')
        : cleanNote || 'Ficha revisada e aprovada pelo mestre.'
    ch.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward' as const,
        title: 'Atualização de ficha presencial pelo mestre',
        detail: cleanNote && summary.length > 0 ? `${summaryText} — Nota: ${cleanNote}` : summaryText,
      },
      ...(ch.history ?? []),
    ].slice(0, 100)

    const nextRevision = (ch.sheetRevision ?? 0) + 1
    ch.sheetRevision = nextRevision
    syncDerivedMetrics(p)
    await commitProfiles([p])

    await persistRevisionRecord({
      id: randomUUID(),
      characterId: ch.id,
      profileEmail: p.email,
      revision: nextRevision,
      reason: 'master_sheet_update',
      actorEmail: params.actorEmail,
      createdAt: new Date().toISOString(),
      snapshot: clone(ch),
    })

    await recordOperationStrict({
      email: p.email,
      actorEmail: params.actorEmail,
      kind: 'adjustment',
      summary: `Atualização presencial de ${ch.name}: ${summaryText}`.slice(0, 500),
      before: JSON.stringify(beforeSnapshot),
      after: JSON.stringify({
        level: ch.level,
        hp: ch.hp,
        inventoryCount: ch.inventory.length,
        revision: nextRevision,
      }),
      characterId: ch.id,
      operationId: params.operationId,
    })

    return { character: ch, summary }
  })
}

export function listCharacterRevisions(email: string, characterId: string): CharacterRevisionRecord[] {
  const key = revKey(email, characterId)
  return [...(revisionsByChar.get(key) ?? [])].sort((a, b) => b.revision - a.revision)
}

export async function restoreCharacterRevision(params: {
  email: string
  characterId: string
  revisionId: string
  actorEmail: string
  dryRun?: boolean
  confirm?: string
}) {
  return runProfileMutation(async () => {
    const p = getProfile(params.email)
    if (!p) throw new NotFoundError('Perfil não encontrado.')
    const idx = p.characters.findIndex((c) => c.id === params.characterId)
    if (idx < 0) throw new NotFoundError('Personagem não encontrado.')

    const revs = listCharacterRevisions(p.email, params.characterId)
    const target = revs.find((r) => r.id === params.revisionId || String(r.revision) === params.revisionId)
    if (!target) throw new NotFoundError('Revisão da ficha não encontrada.')

    const current = p.characters[idx]
    const snap = clone(target.snapshot)
    if (snap.id !== current.id) {
      throw new ValidationError('Revisão incompatível com este personagem.')
    }

    // Preserva inventário atual adquirido por compra/leilão e vínculos legítimos se solicitado
    const currentOwnedIds = new Set((current.inventory ?? []).map((i) => i.id))
    const mergedInventory = [...(snap.inventory ?? [])]
    for (const item of current.inventory ?? []) {
      if (!mergedInventory.some((x) => x.id === item.id) && currentOwnedIds.has(item.id)) {
        mergedInventory.push(item)
      }
    }

    const preview = {
      dryRun: Boolean(params.dryRun),
      characterId: current.id,
      fromRevision: current.sheetRevision ?? 0,
      toRevision: target.revision,
      levelBefore: current.level,
      levelAfter: snap.level,
      inventoryCountBefore: (current.inventory ?? []).length,
      inventoryCountAfter: mergedInventory.length,
    }

    if (params.dryRun) {
      return { ...preview, restored: false as const }
    }
    if (params.confirm !== 'restaurar-revisao') {
      throw new ValidationError('Confirmação explícita obrigatória para restaurar revisão.')
    }

    const nextRevision = (current.sheetRevision ?? 0) + 1
    const restoredChar: ProfileCharacter = {
      ...snap,
      inventory: mergedInventory,
      sheetRevision: nextRevision,
    }
    p.characters[idx] = restoredChar
    syncDerivedMetrics(p)
    await commitProfiles([p])
    await persistRevisionRecord({
      id: randomUUID(),
      characterId: restoredChar.id,
      profileEmail: p.email,
      revision: nextRevision,
      reason: `restore_from:${target.revision}`,
      actorEmail: params.actorEmail,
      createdAt: new Date().toISOString(),
      snapshot: clone(restoredChar),
    })
    await recordOperationStrict({
      email: p.email,
      actorEmail: params.actorEmail,
      kind: 'restore',
      summary: `Revisão ${target.revision} restaurada em ${restoredChar.name}`,
      before: String(current.sheetRevision ?? 0),
      after: String(nextRevision),
      characterId: restoredChar.id,
    })
    return { ...preview, restored: true as const, character: restoredChar }
  })
}

export function findCharacterOwnerBySeat(characterId: string, emailHint?: string) {
  if (emailHint) {
    const p = getProfile(emailHint)
    const ch = p?.characters.find((c) => c.id === characterId)
    if (p && ch) return { email: p.email, character: ch }
  }
  for (const [email, p] of profiles.entries()) {
    const ch = p.characters.find((c) => c.id === characterId)
    if (ch) return { email, character: ch }
  }
  return null
}

export async function upsertCharacter(
  email: string,
  character: Omit<
    ProfileCharacter,
    'id' | 'xp' | 'identity' | 'inventory' | 'createdSkills' | 'carryCapacityKg' | 'vitals'
  > & {
    id?: string
    xp?: ProfileCharacter['xp']
    identity?: CharacterIdentity
    faith?: string | null
    identityPatch?: Partial<
      Pick<
        CharacterIdentity,
        | 'house'
        | 'nature'
        | 'demeanor'
        | 'concept'
        | 'residence'
        | 'extraLanguage'
        | 'sire'
        | 'ambition'
        | 'secretWeakness'
        | 'sireRelation'
        | 'craftKey'
        | 'craftName'
        | 'hunterOrderKey'
        | 'hunterOrderName'
        | 'craftFamilies'
        | 'craftSpecializations'
        | 'socialRank'
        | 'vampireStage'
        | 'lineageCondition'
        | 'bloodline'
        | 'specialties'
        | 'backgroundsNote'
        | 'loreSummary'
        | 'lore'
      >
    >
    inventory?: CharacterInventoryItem[]
    createdSkills?: CreatedSkill[]
    carryCapacityKg?: number
    vitals?: CharacterVitalsMeta | null
  },
) {
  const p = await ensureProfile(email, pDisplayName(email), 'player')
  return runProfileMutation(async () => {
    const profile = getProfile(p.email)!
    const id = character.id ?? randomUUID()
    const idx = profile.characters.findIndex((c) => c.id === id)
    const rules = readRules()
    const levelCap = Math.min(MAX_CHARACTER_LEVEL, rules.maxLevel ?? MAX_CHARACTER_LEVEL)
    const rawLevel = Number.isFinite(character.level) ? Math.floor(character.level) : 1
    let level = Math.min(levelCap, Math.max(MIN_CHARACTER_LEVEL, rawLevel))
    const rawStartingXp = Math.max(0, Math.floor(character.xp?.current ?? rules.startingXp ?? STARTING_CHARACTER_XP))
    const xpTotal = Math.max(
      rawStartingXp,
      typeof character.xp?.total === 'number' && Number.isFinite(character.xp.total)
        ? Math.floor(character.xp.total)
        : rawStartingXp,
    )
    let xpCurrent = rawStartingXp
    let toNext = level >= levelCap ? 0 : xpRequiredToAdvance(level, levelCap)
    while (level < levelCap && toNext > 0 && xpCurrent >= toNext) {
      xpCurrent -= toNext
      level += 1
      toNext = level >= levelCap ? 0 : xpRequiredToAdvance(level, levelCap)
    }
    if (level >= levelCap) toNext = 0

    const prevRev = idx >= 0 ? (profile.characters[idx].sheetRevision ?? 0) : 0
    const nextRev = idx >= 0 ? prevRev + 1 : 0
    const baseIdentity: CharacterIdentity = {
      ...defaultIdentity(),
      ...(idx >= 0 ? profile.characters[idx].identity : {}),
      ...character.identity,
      craftDiscountGrants:
        character.identity?.craftDiscountGrants !== undefined
          ? character.identity.craftDiscountGrants
          : idx >= 0
            ? profile.characters[idx].identity?.craftDiscountGrants
            : undefined,
      editCounts: {
        ...defaultIdentity().editCounts,
        ...(idx >= 0 ? profile.characters[idx].identity?.editCounts : {}),
        ...character.identity?.editCounts,
      },
    }
    if (character.faith !== undefined) baseIdentity.faith = character.faith
    if (character.identityPatch) {
      for (const key of [
        'house',
        'nature',
        'demeanor',
        'concept',
        'residence',
        'extraLanguage',
        'sire',
        'ambition',
        'secretWeakness',
        'sireRelation',
        'craftKey',
        'craftName',
        'hunterOrderKey',
        'hunterOrderName',
        'socialRank',
        'vampireStage',
        'lineageCondition',
        'bloodline',
        'backgroundsNote',
        'loreSummary',
        'lore',
      ] as const) {
        const val = character.identityPatch[key]
        if (val !== undefined) baseIdentity[key] = val
      }
      if (character.identityPatch.specialties !== undefined) {
        baseIdentity.specialties = character.identityPatch.specialties
      }
      if (character.identityPatch.craftFamilies !== undefined) {
        baseIdentity.craftFamilies = character.identityPatch.craftFamilies
      }
      if (character.identityPatch.craftSpecializations !== undefined) {
        baseIdentity.craftSpecializations = character.identityPatch.craftSpecializations
        const primary = character.identityPatch.craftSpecializations[0]
        if (primary) {
          baseIdentity.craftKey = primary.craftKey
          baseIdentity.craftName = primary.craftName
        }
      }
    }
    const normSpecies = character.species.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const isFae = normSpecies.includes('feer') || normSpecies.includes('fada') || normSpecies.includes('changeling')
    const creationStamp = new Date().toISOString()
    const initialHistory: CharacterHistoryEvent[] =
      character.history ??
      (idx >= 0
        ? (profile.characters[idx].history ?? [])
        : [
            {
              id: randomUUID(),
              at: creationStamp,
              kind: 'creation',
              title: `Inscrito nos registros de Beladona como ${character.species}`,
              detail: [
                character.clan ? `Linhagem: ${character.clan}` : null,
                character.characterClass ? `Classe: ${character.characterClass}` : null,
                baseIdentity.craftName ? `Ofício: ${baseIdentity.craftName}` : null,
              ]
                .filter(Boolean)
                .join(' · ') || undefined,
            },
          ])
    const row: ProfileCharacter = {
      id,
      name: character.name,
      species: character.species,
      clan: character.clan ?? undefined,
      level,
      isPrimary: character.isPrimary,
      showOnHome: character.showOnHome,
      portraitUrl: character.portraitUrl ?? null,
      hp: character.hp,
      blood: character.blood,
      mana: character.mana,
      will: character.will,
      dreamEssence: character.dreamEssence ?? (isFae ? { current: 10, max: 10 } : undefined),
      xp: { current: xpCurrent, toNext, total: xpTotal },
      subclass: character.subclass ?? null,
      secondarySubclass: character.secondarySubclass ?? null,
      subclasses: character.subclasses ?? {
        primary: character.subclass ?? null,
        secondary: character.secondarySubclass ?? null,
      },
      claimedRewardLevels: character.claimedRewardLevels,
      unlockedSpeciesTraitTiers: character.unlockedSpeciesTraitTiers,
      pendingRewards: character.pendingRewards,
      characterClass: character.characterClass ?? null,
      identity: baseIdentity,
      inventory: character.inventory ?? [],
      createdSkills: character.createdSkills ?? [],
      carryCapacityKg: character.carryCapacityKg ?? 28,
      balanceStats: character.balanceStats ?? null,
      vitals: character.vitals ?? null,
      effects: character.effects,
      activeConditions: character.activeConditions,
      churchFavors:
        character.churchFavors !== undefined
          ? character.churchFavors
          : idx >= 0
            ? profile.characters[idx].churchFavors
            : undefined,
      turnEconomy: character.turnEconomy,
      discoveredCodexIds: character.discoveredCodexIds,
      history: initialHistory,
      approval: character.approval,
      reviewNote: character.reviewNote,
      pendingUpdateRequest:
        character.pendingUpdateRequest !== undefined
          ? character.pendingUpdateRequest
          : idx >= 0
            ? profile.characters[idx].pendingUpdateRequest
            : undefined,
      deceased:
        character.deceased !== undefined
          ? character.deceased
          : idx >= 0
            ? profile.characters[idx].deceased
            : undefined,
      needsRuleReview: character.needsRuleReview,
      ruleReviewNote: character.ruleReviewNote,
      schemaVersion: character.schemaVersion,
      levelUpHistory: character.levelUpHistory,
      lastRolledLevel: character.lastRolledLevel,
      wallet: character.wallet,
      walletLedger: character.walletLedger,
      initialToolGranted: character.initialToolGranted,
      startingBronzeGranted: character.startingBronzeGranted,
      clanWeaponGrantedKey: character.clanWeaponGrantedKey,
      predecessorCharacterId: character.predecessorCharacterId,
      pendingMigrationChoices: character.pendingMigrationChoices,
      sheetRevision: nextRev,
    }
    if (character.isPrimary) {
      profile.characters = profile.characters.map((c) => ({ ...c, isPrimary: c.id === id }))
    }
    if (idx >= 0) profile.characters[idx] = row
    else profile.characters.push(row)
    syncDerivedMetrics(profile)
    await commitProfiles([profile])
    await persistRevisionRecord({
      id: randomUUID(),
      characterId: row.id,
      profileEmail: profile.email,
      revision: nextRev,
      reason: idx >= 0 ? 'upsert' : 'created',
      actorEmail: profile.email,
      createdAt: new Date().toISOString(),
      snapshot: clone(row),
    })
    return row
  })
}

function skillPower(skill: CreatedSkill) {
  return [skill.name, skill.die, skill.attribute, skill.attributeMod, skill.howItWorks, skill.manaCost ?? 0].join('|')
}

function guardApprovedSkills(current: ProfileCharacter, incoming: CreatedSkill[] | undefined) {
  const existing = current.createdSkills ?? []
  if (!incoming) return existing
  const isVampire = isVampireSpecies(current.species)
  const usesMana =
    !isVampire &&
    (resolveSpeciesTraitRaceKey(current.species) === 'feerico' ||
      isMagicClassProfile(current.characterClass, current.subclass, current.secondarySubclass))

  const sanitizeSkill = (skill: CreatedSkill): CreatedSkill => {
    const prev = existing.find((item) => item.id === skill.id)
    const maxCharges =
      typeof skill.maxCharges === 'number' && Number.isFinite(skill.maxCharges) && skill.maxCharges > 0
        ? Math.max(1, Math.min(5, Math.floor(skill.maxCharges)))
        : undefined
    const safeCurrentCharges =
      maxCharges != null
        ? Math.max(0, Math.min(maxCharges, Math.floor(prev?.currentCharges ?? 0)))
        : undefined
    return {
      ...skill,
      // Servidor determina a origem: jogador nunca converte habilidade própria em 'item' ou 'gm'
      origin: prev?.origin ?? 'player',
      manaCost: usesMana ? Math.max(0, Math.floor(skill.manaCost ?? 0)) : undefined,
      bloodCost: isVampire ? Math.max(0, Math.floor(skill.bloodCost ?? 0)) : undefined,
      maxCharges,
      ...(maxCharges != null ? { currentCharges: safeCurrentCharges } : {}),
    }
  }

  if (current.approval === 'approved') {
    const same =
      incoming.length === existing.length &&
      incoming.every((skill) => {
        const previous = existing.find((item) => item.id === skill.id)
        return previous && skillPower(previous) === skillPower(skill)
      })
    if (!same) {
      throw new ForbiddenError('Habilidade aprovada não pode ser trocada. Peça revisão ao mestre.')
    }
    return incoming.map(sanitizeSkill)
  }

  return incoming.map(sanitizeSkill)
}

function mergeOwnedInventory(
  current: CharacterInventoryItem[],
  incoming: CharacterInventoryItem[],
) {
  const byId = new Map(current.map((item) => [item.id, item]))
  const seen = new Set<string>()
  return incoming.flatMap((item) => {
    if (seen.has(item.id)) return []
    const previous = byId.get(item.id)
    if (!previous) return []
    seen.add(item.id)
    const nextStatus =
      previous.status === 'broken' || previous.status === 'cooldown'
        ? previous.status
        : (item.status ?? previous.status)
    return [
      {
        ...previous,
        equipped: nextStatus === 'broken' ? false : (item.equipped ?? previous.equipped),
        slot: item.slot === undefined ? previous.slot : item.slot,
        status: nextStatus,
        durability: previous.durability
          ? {
            current: Math.max(
              0,
              Math.min(previous.durability.current, item.durability?.current ?? previous.durability.current),
            ),
            max: previous.durability.max,
          }
          : undefined,
      },
    ]
  })
}

function pDisplayName(email: string) {
  return getProfile(email)?.displayName ?? email.split('@')[0] ?? 'Cainita'
}

export const BALANCE_AXES = [
  'combate',
  'social',
  'investigacao',
  'ocultismo',
  'estrategia',
  'exploracao',
  'sobrevivencia',
  'interpretacao',
] as const

export function getCharacterBalanceStats(email: string, characterId: string) {
  const ch = getCharacter(email, characterId)
  if (!ch) return { found: false as const }
  const computed = computeCharacterBalanceFromSheet(ch)
  if (!computed.hasData) {
    return { found: true as const, hasData: false as const, characterName: ch.name }
  }
  return {
    found: true as const,
    hasData: true as const,
    characterName: ch.name,
    axes: computed.axes,
    balancePercent: computed.balancePercent,
  }
}

function durationOf(item: CharacterInventoryItem) {
  const text = `${item.statsLabel ?? ''} ${item.description ?? ''}`
  const turns = /turnos?\s*[:=]?\s*(\d{1,3})/i.exec(text) ?? /(\d{1,3})\s*turnos?/i.exec(text)
  const minutes = /minutos?\s*[:=]?\s*(\d{1,4})/i.exec(text) ?? /(\d{1,4})\s*minutos?/i.exec(text)
  return {
    turns: turns ? Number(turns[1]) : null,
    minutes: minutes ? Number(minutes[1]) : null,
  }
}

function liveEffects(effects: ActiveEffect[] | undefined, now = Date.now()) {
  return (effects ?? []).filter((effect) => {
    if (effect.pausedAt) return true
    if (effect.endsAt && Date.parse(effect.endsAt) <= now) return false
    if (effect.remainingTurns != null && effect.remainingTurns <= 0) return false
    return true
  })
}

function effectsAfterUse(current: ProfileCharacter, inventory: CharacterInventoryItem[]) {
  const kept = liveEffects(current.effects)
  const owned = new Set(inventory.map((item) => item.id))
  for (const item of current.inventory ?? []) {
    if (owned.has(item.id) || kept.some((effect) => effect.itemId === item.id)) continue
    const duration = durationOf(item)
    if (!duration.turns && !duration.minutes) continue
    kept.push({
      id: randomUUID(),
      itemId: item.id,
      name: item.name,
      startedAt: new Date().toISOString(),
      remainingTurns: duration.turns,
      endsAt: duration.minutes ? new Date(Date.now() + duration.minutes * 60_000).toISOString() : null,
    })
  }
  return kept
}

export async function refreshEffects(email: string) {
  return runProfileMutation(async () => {
    const profile = getProfile(email)
    if (!profile) return
    let changed = false
    for (const character of profile.characters) {
      const next = liveEffects(character.effects)
      if (next.length !== (character.effects ?? []).length) {
        character.effects = next
        changed = true
      }
    }
    if (changed) await commitProfiles([profile])
  })
}

export async function advanceTurnEffects(
  targets: Array<{ email: string; characterId: string }>,
  options?: {
    trigger?: 'start_of_turn' | 'end_of_turn' | 'round_wrap' | 'all'
    autoApplyDamage?: boolean
  },
): Promise<{ changed: number; events: ConditionTickEvent[] }> {
  const trigger = options?.trigger ?? 'all'
  const autoApplyDamage = options?.autoApplyDamage !== false
  return runProfileMutation(async () => {
    let changed = 0
    const events: ConditionTickEvent[] = []
    const dirtyProfiles: UserProfile[] = []
    for (const target of targets) {
      const profile = getProfile(target.email)
      const character = profile?.characters.find((item) => item.id === target.characterId)
      if (!profile || !character?.effects?.length) continue
      let charChanged = false
      character.effects = character.effects.flatMap((effect) => {
        if (effect.pausedAt) return [effect]
        const effTrigger: ConditionTickTrigger = effect.tickTrigger ?? 'none'
        const matches =
          trigger === 'all' ||
          (trigger === 'round_wrap' && effTrigger === 'none') ||
          effTrigger === trigger
        if (!matches) return [effect]

        const vis = normalizeConditionVisibility(effect.visibility)
        const dmg =
          typeof effect.recurringDamage === 'number' && Number.isFinite(effect.recurringDamage) && effect.recurringDamage > 0
            ? Math.floor(effect.recurringDamage)
            : 0
        if (dmg > 0) {
          if (autoApplyDamage) {
            character.hp = {
              ...character.hp,
              current: Math.max(0, Math.floor(character.hp.current) - dmg),
            }
            charChanged = true
            changed += 1
          }
          events.push({
            targetType: 'character',
            targetId: character.id,
            targetName: character.name,
            conditionKey: effect.conditionKey || effect.id,
            conditionName: effect.name,
            visibility: vis,
            action: 'damage',
            remainingTurns: effect.remainingTurns,
            damageApplied: autoApplyDamage ? dmg : 0,
            damageType: effect.damageType ?? null,
          })
        }

        const currentTurns = effect.remainingTurns ?? effect.durationRounds ?? null
        if (currentTurns == null) return [effect]
        changed += 1
        charChanged = true
        const remainingTurns = Math.floor(currentTurns) - 1
        if (remainingTurns <= 0) {
          events.push({
            targetType: 'character',
            targetId: character.id,
            targetName: character.name,
            conditionKey: effect.conditionKey || effect.id,
            conditionName: effect.name,
            visibility: vis,
            action: 'expired',
            remainingTurns: 0,
          })
          return []
        }
        events.push({
          targetType: 'character',
          targetId: character.id,
          targetName: character.name,
          conditionKey: effect.conditionKey || effect.id,
          conditionName: effect.name,
          visibility: vis,
          action: 'tick',
          remainingTurns,
        })
        return [{ ...effect, remainingTurns, durationRounds: remainingTurns }]
      })
      if (charChanged) {
        character.sheetRevision = (character.sheetRevision ?? 0) + 1
        if (!dirtyProfiles.includes(profile)) dirtyProfiles.push(profile)
      }
    }
    if (dirtyProfiles.length > 0) await commitProfiles(dirtyProfiles)
    return { changed, events }
  })
}

export async function pauseEffectsForSeats(
  seats: Array<{ email: string; characterId: string; leftAt?: string | null }>,
  options?: { expireTurnBased?: boolean },
) {
  return runProfileMutation(async () => {
    const stamp = new Date().toISOString()
    let changed = 0
    const dirtyProfiles: UserProfile[] = []
    for (const seat of seats) {
      if (seat.leftAt) continue
      const profile = getProfile(seat.email)
      const character = profile?.characters.find((item) => item.id === seat.characterId)
      if (!profile || !character?.effects?.length) continue
      const nextEffects: ActiveEffect[] = []
      for (const effect of character.effects) {
        if (options?.expireTurnBased && effect.remainingTurns != null && !effect.endsAt) {
          changed += 1
          if (!dirtyProfiles.includes(profile)) dirtyProfiles.push(profile)
          continue
        }
        if (!effect.pausedAt) {
          effect.pausedAt = stamp
          changed += 1
          if (!dirtyProfiles.includes(profile)) dirtyProfiles.push(profile)
        }
        nextEffects.push(effect)
      }
      character.effects = nextEffects
    }
    if (changed > 0) await commitProfiles(dirtyProfiles)
    return changed
  })
}

export async function resumeEffectsForSeats(
  seats: Array<{ email: string; characterId: string; leftAt?: string | null }>,
) {
  return runProfileMutation(async () => {
    const now = Date.now()
    let changed = 0
    const dirtyProfiles: UserProfile[] = []
    for (const seat of seats) {
      if (seat.leftAt) continue
      const profile = getProfile(seat.email)
      const character = profile?.characters.find((item) => item.id === seat.characterId)
      if (!profile || !character?.effects?.length) continue
      for (const effect of character.effects) {
        if (effect.pausedAt) {
          const pausedMs = Math.max(0, now - Date.parse(effect.pausedAt))
          if (effect.endsAt && Number.isFinite(pausedMs)) {
            effect.endsAt = new Date(Date.parse(effect.endsAt) + pausedMs).toISOString()
          }
          effect.pausedAt = null
          changed += 1
          if (!dirtyProfiles.includes(profile)) dirtyProfiles.push(profile)
        }
      }
    }
    if (changed > 0) await commitProfiles(dirtyProfiles)
    return changed
  })
}

export async function appendCharacterHistoryEvent(
  email: string,
  characterId: string,
  entry: Omit<CharacterHistoryEvent, 'id' | 'at'> & { at?: string },
) {
  return runProfileMutation(async () => {
    const profile = getProfile(email)
    const character = profile?.characters.find((c) => c.id === characterId)
    if (!profile || !character) return null
    character.history = [
      {
        id: randomUUID(),
        at: entry.at ?? new Date().toISOString(),
        kind: entry.kind,
        title: entry.title,
        detail: entry.detail,
        sessionId: entry.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    await commitProfiles([profile])
    return character
  })
}

export async function applyConditionToCharacter(params: {
  email: string
  characterId: string
  conditionKey: string
  name: string
  effectText?: string
  removalRule?: string
  source?: string
  visibility?: ConditionVisibility
  persistent?: boolean
  tickTrigger?: ConditionTickTrigger
  rollModifier?: number | null
  recurringDamage?: number | null
  damageType?: string | null
  remainingTurns?: number | null
  durationRounds?: number | null
  durationMinutes?: number | null
  actorEmail: string
  sessionId?: string
  characterLevelOverride?: number
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const nowIso = new Date().toISOString()
    const endsAt =
      params.durationMinutes && params.durationMinutes > 0
        ? new Date(Date.now() + Math.floor(params.durationMinutes) * 60_000).toISOString()
        : null
    const existing = (character.effects ?? []).filter((e) => e.conditionKey !== params.conditionKey)
    const rawTurns = params.durationRounds !== undefined ? params.durationRounds : params.remainingTurns
    const normalizedTurns =
      typeof rawTurns === 'number' && Number.isFinite(rawTurns) && rawTurns >= 1
        ? Math.floor(rawTurns)
        : null
    const visibility = normalizeConditionVisibility(params.visibility)
    const rollModifier =
      typeof params.rollModifier === 'number' && Number.isFinite(params.rollModifier) && params.rollModifier !== 0
        ? Math.trunc(params.rollModifier)
        : null
    const recurringDamage =
      typeof params.recurringDamage === 'number' && Number.isFinite(params.recurringDamage) && params.recurringDamage > 0
        ? Math.floor(params.recurringDamage)
        : null
    const nextEffect: ActiveEffect = {
      id: randomUUID(),
      conditionKey: params.conditionKey,
      name: params.name,
      source: params.source || 'Narrador',
      effectText: params.effectText,
      removalRule: params.removalRule,
      visibility,
      persistent: params.persistent ?? isPersistentCondition({ conditionKey: params.conditionKey, name: params.name }),
      tickTrigger: params.tickTrigger ?? 'none',
      rollModifier,
      recurringDamage,
      damageType: params.damageType ?? null,
      startedAt: nowIso,
      remainingTurns: normalizedTurns,
      durationRounds: normalizedTurns,
      endsAt,
    }
    character.effects = [nextEffect, ...existing]
    if (!isConditionHidden(visibility)) {
      character.history = [
        {
          id: randomUUID(),
          at: nowIso,
          kind: 'condition' as const,
          title: `Condição aplicada: ${params.name}`,
          detail: params.effectText || undefined,
          sessionId: params.sessionId,
        },
        ...(character.history ?? []),
      ].slice(0, 100)
    }
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    await recordOperationStrict({
      email: profile.email,
      actorEmail: params.actorEmail,
      kind: 'action',
      summary: `Condição ${params.name} aplicada em ${character.name}`,
      characterId: character.id,
      sessionId: params.sessionId,
    })
    return { character, effect: nextEffect }
  })
}

export async function addItemToCharacterInventory(params: {
  email: string
  characterId: string
  item: Omit<CharacterInventoryItem, 'id'> & { id?: string }
  actorEmail: string
  reason?: string
  sessionId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const qty = Math.max(1, Math.floor(params.item.quantity ?? 1))
    const newItem: CharacterInventoryItem = {
      ...params.item,
      id: params.item.id || randomUUID(),
      quantity: qty,
    }
    character.inventory = [newItem, ...(character.inventory ?? [])]
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward' as const,
        title: params.reason || `Item recebido: ${newItem.name}${qty > 1 ? ` (×${qty})` : ''}`,
        detail: newItem.description,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, item: newItem }
  })
}

export async function removeItemFromCharacterInventory(params: {
  email: string
  characterId: string
  itemId: string
  reason?: string
  sessionId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const idx = (character.inventory ?? []).findIndex((i) => i.id === params.itemId)
    if (idx < 0) throw new NotFoundError('Item não encontrado no inventário do personagem.')
    const target = character.inventory[idx]!
    const next = [...character.inventory]
    let removedItem: CharacterInventoryItem
    if (typeof target.quantity === 'number' && target.quantity > 1) {
      next[idx] = { ...target, quantity: Math.floor(target.quantity) - 1 }
      removedItem = { ...target, id: randomUUID(), quantity: 1, equipped: false }
    } else {
      next.splice(idx, 1)
      removedItem = { ...target, quantity: 1, equipped: false }
    }
    character.inventory = next
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: params.reason || `Item transferido: ${removedItem.name}`,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, item: removedItem }
  })
}

export async function restoreCharacterVitalsSnapshot(params: {
  email: string
  characterId: string
  snapshot: {
    level?: number
    xp?: { current: number; toNext: number; total?: number }
    hp?: { current: number; max: number }
    mana?: { current: number; max: number }
    blood?: { current: number; max: number }
    will?: { current: number; max: number }
    dreamEssence?: { current: number; max: number }
    effects?: ActiveEffect[]
  }
  reason?: string
  sessionId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    if (typeof params.snapshot.level === 'number') character.level = Math.floor(params.snapshot.level)
    if (params.snapshot.xp) character.xp = { ...params.snapshot.xp }
    if (params.snapshot.hp) character.hp = { ...params.snapshot.hp }
    if (params.snapshot.mana) character.mana = { ...params.snapshot.mana }
    if (params.snapshot.blood) character.blood = { ...params.snapshot.blood }
    if (params.snapshot.will) character.will = { ...params.snapshot.will }
    if (params.snapshot.dreamEssence) character.dreamEssence = { ...params.snapshot.dreamEssence }
    if (params.snapshot.effects) character.effects = [...params.snapshot.effects]
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'system' as const,
        title: params.reason || 'Ação revertida pelo narrador (Undo)',
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return character
  })
}

function consumeOneInventoryUnit(
  inventory: CharacterInventoryItem[],
  itemId: string,
): { next: CharacterInventoryItem[]; consumed: CharacterInventoryItem | null } {
  const idx = inventory.findIndex((i) => i.id === itemId)
  if (idx < 0) return { next: inventory, consumed: null }
  const item = inventory[idx]!
  const next = [...inventory]
  if (typeof item.charges === 'number' && item.charges > 1) {
    next[idx] = { ...item, charges: Math.floor(item.charges) - 1 }
  } else if (typeof item.quantity === 'number' && item.quantity > 1) {
    next[idx] = { ...item, quantity: Math.floor(item.quantity) - 1 }
  } else {
    next.splice(idx, 1)
  }
  return { next, consumed: item }
}

/**
 * Etapa 2.1: Ações reais de Espécie, Clã e Linhagem:
 * - Consumir Reserva de Sangue do inventário direto na barra de sangue
 * - Ativar poder/disciplina descontando Sangue, Glamour, Mana ou Força de Vontade (estritamente inteiros)
 */
export async function performSpeciesAction(params: {
  email: string
  characterId: string
  action: 'consume_blood_reserve' | 'activate_power'
  itemId?: string
  powerName?: string
  resource?: 'blood' | 'glamour' | 'mana' | 'will'
  cost?: number
  healHp?: number
  sessionId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const nowIso = new Date().toISOString()

    if (params.action === 'consume_blood_reserve') {
      if (!isVampireSpecies(character.species)) {
        throw new ForbiddenError('Apenas Vampiros podem consumir reservas de Sangue.')
      }
      const targetItem =
        (params.itemId
          ? (character.inventory ?? []).find((i) => i.id === params.itemId)
          : (character.inventory ?? []).find((i) => isBloodReserveItem(i))) ?? null
      if (!targetItem) {
        throw new ValidationError('Nenhuma Reserva de Sangue encontrada no inventário.')
      }
      if (!isBloodReserveItem(targetItem)) {
        throw new ValidationError(`O item "${targetItem.name}" não é uma reserva de Sangue válida.`)
      }
      const { next } = consumeOneInventoryUnit(character.inventory ?? [], targetItem.id)
      character.inventory = next
      const curBlood = character.blood ?? { current: 5, max: 10 }
      const gain = 2
      const nextCurrent = Math.min(Math.floor(curBlood.max), Math.floor(curBlood.current) + gain)
      const actualGain = nextCurrent - Math.floor(curBlood.current)
      character.blood = { current: nextCurrent, max: Math.floor(curBlood.max) }
      const summary = `Consumiu ${targetItem.name} — +${actualGain} de Sangue · ${nextCurrent} de ${character.blood.max}`
      character.history = [
        {
          id: randomUUID(),
          at: nowIso,
          kind: 'session' as const,
          title: summary,
          sessionId: params.sessionId,
        },
        ...(character.history ?? []),
      ].slice(0, 100)
      character.sheetRevision = (character.sheetRevision ?? 0) + 1
      await commitProfiles([profile])
      return { character, summary, consumedItemName: targetItem.name, bloodGain: actualGain }
    }

    const matchedPreset = SPECIES_POWER_PRESETS.find(
      (p) => params.powerName && foldLookup(p.name) === foldLookup(params.powerName),
    )
    const powerName = (matchedPreset?.name ?? params.powerName ?? 'Poder de Espécie').trim().slice(0, 120)
    const resource = matchedPreset?.resource ?? params.resource ?? 'will'
    const cost = Math.max(1, Math.floor(matchedPreset?.cost ?? params.cost ?? 1))

    if (resource === 'blood') {
      if (!isVampireSpecies(character.species)) {
        throw new ForbiddenError('Apenas Vampiros utilizam Pontos de Sangue.')
      }
      const cur = character.blood ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Sangue insuficiente — ${cur.current} de ${cost} para ativar ${powerName}.`)
      }
      character.blood = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else if (resource === 'glamour') {
      if (resolveSpeciesTraitRaceKey(character.species) !== 'feerico') {
        throw new ForbiddenError('Apenas personagens Feéricos utilizam Glamour.')
      }
      // Seção 14: Glamour utiliza a reserva principal de magia (mana), nunca drena Essência dos Sonhos (dreamEssence).
      const cur = character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Glamour insuficiente — ${cur.current} de ${cost} para ativar ${powerName}.`)
      }
      character.mana = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else if (resource === 'mana') {
      const cur = character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Mana insuficiente — ${cur.current} de ${cost} para ativar ${powerName}.`)
      }
      character.mana = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else {
      const cur = character.will ?? { current: 0, max: 5 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Força de Vontade insuficiente — ${cur.current} de ${cost} para ativar ${powerName}.`)
      }
      character.will = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    }

    // Etapa 12: Cura derivada exclusivamente de poderes oficiais no servidor (nunca aceitar valor arbitrário do cliente)
    let hpHealed = 0
    const serverHealAmount =
      matchedPreset?.id === 'vamp_regeneracao'
        ? 3
        : matchedPreset == null && typeof params.healHp === 'number' && params.healHp > 0 && foldLookup(powerName).includes('cura')
          ? Math.min(3, Math.floor(params.healHp))
          : 0
    if (serverHealAmount > 0) {
      const nextHp = Math.min(Math.floor(character.hp.max), Math.floor(character.hp.current) + serverHealAmount)
      hpHealed = nextHp - Math.floor(character.hp.current)
      character.hp = { current: nextHp, max: Math.floor(character.hp.max) }
    }

    const resLabel =
      resource === 'blood'
        ? 'Sangue'
        : resource === 'glamour'
          ? 'Glamour'
          : resource === 'mana'
            ? 'Mana'
            : 'Força de Vontade'
    const summary = `Ativou ${powerName} — -${cost} ${resLabel}${hpHealed > 0 ? `, +${hpHealed} HP` : ''}`
    character.history = [
      {
        id: randomUUID(),
        at: nowIso,
        kind: 'session' as const,
        title: summary,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, summary, hpHealed }
  })
}

/**
 * Etapa 2.2: Conjuração de Grimório / Ritual com checagem obrigatória de componentes
 * rituais no inventário, desconto inteiro de reserva e rolagem.
 */
export async function castCharacterRitual(params: {
  email: string
  characterId: string
  spellId?: string
  spellName?: string
  componentItemId?: string
  sessionId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const grimoireAccess = canAccessGrimoireTab({
      species: character.species,
      clan: character.clan,
      otherSpeciesType: character.identity?.lineageCondition,
      characterClass: character.characterClass,
      subclass: character.subclass,
      secondarySubclass: character.secondarySubclass,
    })
    if (!grimoireAccess) {
      throw new ForbiddenError('Esta classe e espécie não possuem acesso ao Grimório e rituais.')
    }

    const catalogMagic = [
      ...listEffectiveReference('magic', { includeProposed: false }),
      ...listEffectiveReference('grimoire', { includeProposed: false }),
    ].filter((row) => referenceVisibleToPlayer(row))
    const entry = catalogMagic.find(
      (m) =>
        (params.spellId && (m.itemKey === params.spellId || m.id === params.spellId)) ||
        (params.spellName && foldLookup(m.name) === foldLookup(params.spellName)),
    )
    if (!entry) {
      throw new NotFoundError('Magia ou ritual não encontrado no catálogo autorizado.')
    }

    const eligibility = isGrimoireEntryAllowedForCharacter(
      {
        name: entry.name,
        description: entry.description,
        groupName: entry.groupName,
        kind: entry.kind,
        className: entry.className,
        metadata: entry.metadata,
      },
      {
        species: character.species,
        clan: character.clan,
        otherSpeciesType: character.identity?.lineageCondition,
        characterClass: character.characterClass,
        subclass: character.subclass,
        secondarySubclass: character.secondarySubclass,
        religion: character.identity?.faith,
        level: character.level,
      },
    )
    if (!eligibility.visible) {
      throw new ForbiddenError(
        eligibility.reason || 'Esta magia ou ritual não pertence à classe, espécie ou religião deste personagem.',
      )
    }
    if (eligibility.lockedByLevel) {
      throw new ForbiddenError(
        eligibility.reason || `Requer Nível ${eligibility.requiredLevel} para conjurar ${entry.name}.`,
      )
    }

    const analyzed = analyzeSpellRitual({
      id: entry.id,
      itemKey: entry.itemKey,
      name: entry.name,
      description: entry.description,
      groupName: entry.groupName,
      metadata: entry.metadata,
    })

    const compCheck = checkRitualComponentsInInventory(character.inventory, analyzed)
    let matchedComponent = compCheck.matchedItem
    if (params.componentItemId) {
      const explicit = (character.inventory ?? []).find((i) => i.id === params.componentItemId)
      if (!explicit) {
        throw new NotFoundError('Componente selecionado não encontrado na bolsa.')
      }
      const explicitText = foldLookup(`${explicit.name} ${explicit.description ?? ''} ${explicit.category}`)
      const isRitualOrValidHint =
        explicit.category === 'ritual' ||
        analyzed.componentHints.some((kw) => explicitText.includes(foldLookup(kw)))
      if (analyzed.requiresComponents && !isRitualOrValidHint) {
        throw new ValidationError(
          `O item "${explicit.name}" não serve como componente ritual compatível para ${analyzed.name}.`,
        )
      }
      matchedComponent = explicit
    }
    if (analyzed.requiresComponents && !matchedComponent) {
      throw new ValidationError(
        compCheck.missingLabel || `Componentes rituais ausentes no inventário para conjurar ${analyzed.name}.`,
      )
    }

    const cost = Math.max(1, Math.floor(analyzed.resourceCost))
    if (analyzed.resourceType === 'blood') {
      const cur = character.blood ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Sangue insuficiente — ${cur.current} de ${cost} para ${analyzed.name}.`)
      }
      character.blood = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else if (analyzed.resourceType === 'glamour') {
      // Seção 14: Glamour utiliza character.mana (nunca dreamEssence).
      const cur = character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Glamour insuficiente — ${cur.current} de ${cost} para ${analyzed.name}.`)
      }
      character.mana = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else if (analyzed.resourceType === 'will') {
      const cur = character.will ?? { current: 0, max: 5 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Força de Vontade insuficiente — ${cur.current} de ${cost} para ${analyzed.name}.`)
      }
      character.will = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else {
      const cur = character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Mana insuficiente — ${cur.current} de ${cost} para ${analyzed.name}.`)
      }
      character.mana = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    }

    let consumedComponentName: string | null = null
    if (analyzed.requiresComponents && analyzed.consumesComponent && matchedComponent) {
      const { next, consumed } = consumeOneInventoryUnit(character.inventory ?? [], matchedComponent.id)
      character.inventory = next
      consumedComponentName = consumed?.name ?? null
    }

    const attrVal = Math.max(0, Math.floor(character.balanceStats?.[analyzed.attributeKey] ?? 1))
    const condMod = sumConditionRollModifiers(character.effects)
    const d20 = randomInt(1, 21)
    const total = d20 + attrVal + condMod
    const mod = attrVal + condMod
    const formula = mod > 0 ? `1d20 + ${mod}` : mod < 0 ? `1d20 ${mod}` : '1d20'
    const summary = `Conjurou ${analyzed.name} — -${cost} ${analyzed.resourceLabel}${consumedComponentName ? ` · consumiu ${consumedComponentName}` : ''} · ${formula} = ${total}`

    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: summary,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])

    return {
      character,
      ritual: analyzed,
      roll: { d20, modifier: mod, total, formula },
      consumedComponentName,
      summary,
    }
  })
}

/**
 * Etapa 2.4 & 2.5: Bancada de Crafting e Alquimia de Campo com trava rígida de Nível
 * de Especialidade (0 a 5), consumo de materiais, rolagem e +1 ponto de conhecimento.
 */
export async function executeCharacterCraft(params: {
  email: string
  characterId: string
  craftKey?: string
  recipeKey: string
  targetItemId?: string
  materialItemId?: string
  customItemName?: string
  sessionId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const specs = character.identity?.craftSpecializations ?? []
    let specIndex = params.craftKey
      ? specs.findIndex((s) => s.craftKey === params.craftKey || foldLookup(s.craftName) === foldLookup(params.craftKey))
      : 0
    if (params.craftKey && specIndex < 0) {
      const legacyMatch =
        foldLookup(character.identity?.craftKey) === foldLookup(params.craftKey) ||
        foldLookup(character.identity?.craftName) === foldLookup(params.craftKey)
      if (!legacyMatch) {
        throw new NotFoundError('Ofício informado não pertence a este personagem.')
      }
    }
    if (specIndex < 0 && specs.length > 0 && !params.craftKey) specIndex = 0
    const activeSpec =
      specIndex >= 0 && specs[specIndex]
        ? specs[specIndex]!
        : character.identity?.craftKey || character.identity?.craftName
          ? {
              oficioOrigemId: character.identity.craftFamilies?.[0] ?? 'Ofício',
              craftKey: character.identity.craftKey || foldLookup(character.identity.craftName),
              craftName: character.identity.craftName || character.identity.craftKey || 'Ofício',
              competenceKey: 'oficios',
              role: 'primary' as const,
              specialtyLevel: 0,
              knowledgePoints: 0,
              unlockedRecipes: [] as string[],
            }
          : null

    if (!activeSpec) {
      throw new ForbiddenError('O personagem precisa possuir uma Especialização de Ofício para usar a Bancada.')
    }

    const recipe =
      FIELD_CRAFT_RECIPES.find((r) => r.key === params.recipeKey) ??
      (activeSpec.unlockedRecipes?.includes(params.recipeKey)
        ? {
            key: params.recipeKey,
            name: params.customItemName?.trim() || params.recipeKey,
            description: 'Receita especial ensinada por NPC Mentor.',
            actionKind: 'craft_full_gear' as const,
            requiredLevel: Math.min(5, getSpecialtyMasteryTier(activeSpec.specialtyLevel).level) as 0 | 1 | 2 | 3 | 4 | 5,
            rarity: 'raro' as const,
            outputCategory: 'elixir' as const,
            requiresSecretRecipe: true,
            families: [activeSpec.oficioOrigemId],
            materialLabel: '1 Material ou Planta compatível',
            materialKeywords: ['material', 'planta', 'erva', 'ferro', 'cristal', 'runa'],
            attributeKey: 'inteligencia' as const,
            difficulty: 14,
          }
        : null)

    if (!recipe) {
      throw new NotFoundError('Receita de ofício não encontrada.')
    }

    // Etapa 5 & 15: Receitas fora dos Ofícios do personagem ficam estritamente bloqueadas
    if (!recipe.requiresSecretRecipe) {
      const charFamilies = Array.from(
        new Set([
          ...(character.identity?.craftFamilies ?? []),
          ...specs.map((s) => s.oficioOrigemId),
          activeSpec.oficioOrigemId,
        ].filter(Boolean)),
      )
      const allowedByFamily = filterCraftRecipesForCharacter(charFamilies).some((r) => r.key === recipe.key)
      if (!allowedByFamily) {
        throw new ForbiddenError('Esta receita pertence a outro Ofício e não faz parte da trilha do personagem.')
      }
    }

    const tier = getSpecialtyMasteryTier(activeSpec.specialtyLevel)
    const perm = evaluateCraftActionPermission({
      specialtyLevel: tier.level,
      actionKind: recipe.actionKind,
      targetRarity: recipe.rarity,
      isPoison: recipe.isPoison,
      requiresSecretRecipe: recipe.requiresSecretRecipe,
      recipeKey: recipe.key,
      unlockedRecipes: activeSpec.unlockedRecipes,
      familyLabel: activeSpec.oficioOrigemId,
    })

    if (!perm.allowed) {
      throw new ForbiddenError(perm.reason || 'Nível de especialidade insuficiente para esta receita.')
    }

    const inventory = [...(character.inventory ?? [])]
    let targetItem: CharacterInventoryItem | null = null
    if (recipe.actionKind === 'repair_minor' || recipe.actionKind === 'repair_full' || recipe.actionKind === 'evolve') {
      targetItem =
        (params.targetItemId
          ? inventory.find((i) => i.id === params.targetItemId)
          : inventory.find((i) => i.durability && i.durability.current < i.durability.max)) ??
        (params.targetItemId ? null : inventory.find((i) => i.category === 'weapon' || i.category === 'armor')) ??
        null
      if (!targetItem) {
        throw new ValidationError('Selecione um equipamento no inventário para reparar ou evoluir.')
      }
      // Revalida raridade do equipamento-alvo contra o nível da especialidade
      const targetPerm = evaluateCraftActionPermission({
        specialtyLevel: tier.level,
        actionKind: recipe.actionKind,
        targetRarity: targetItem.rarity,
        familyLabel: activeSpec.oficioOrigemId,
      })
      if (!targetPerm.allowed) {
        throw new ForbiddenError(targetPerm.reason || 'Equipamento acima da raridade permitida pela sua especialidade.')
      }
    }

    let consumedMaterialName: string | null = null
    if (
      (recipe.actionKind === 'repair_minor' || recipe.actionKind === 'repair_full') &&
      targetItem
    ) {
      const dur = targetItem.durability
      if (!dur || !Number.isInteger(dur.max) || dur.max <= 0) {
        throw new ValidationError('Esta peça não tem máximo de durabilidade para reparo.')
      }
      if (dur.current >= dur.max) {
        throw new ValidationError('A peça já está íntegra. Nenhum material, moeda ou teste é consumido.')
      }
    }

    if (recipe.materialKeywords.length > 0) {
      let mat: CharacterInventoryItem | null = null
      if (params.materialItemId) {
        const candidate = inventory.find((i) => i.id === params.materialItemId) ?? null
        if (!candidate) {
          throw new ValidationError('Material informado não foi encontrado na bolsa.')
        }
        if (targetItem && candidate.id === targetItem.id) {
          throw new ValidationError('O equipamento alvo não pode ser usado como material consumível.')
        }
        if (candidate.missionProtected) {
          throw new ValidationError(`O item "${candidate.name}" é protegido por missão e não pode ser consumido.`)
        }
        const availQty = Math.max(0, Math.floor(candidate.quantity ?? 1) - Math.floor(candidate.reservedQuantity ?? 0))
        if (availQty < 1) {
          throw new ValidationError(`Todas as unidades de "${candidate.name}" já estão reservadas em pedidos ativos.`)
        }
        if (!isItemCompatibleMaterialForRecipe(candidate, recipe)) {
          throw new ValidationError(
            `O item "${candidate.name}" não é um material compatível para ${recipe.name}. Ferramentas e equipamentos não podem ser consumidos.`,
          )
        }
        mat = candidate
      } else {
        mat =
          inventory.find((i) => {
            if (targetItem && i.id === targetItem.id) return false
            if (i.missionProtected) return false
            const availQty = Math.max(0, Math.floor(i.quantity ?? 1) - Math.floor(i.reservedQuantity ?? 0))
            if (availQty < 1) return false
            return isItemCompatibleMaterialForRecipe(i, recipe)
          }) ?? null
      }
      if (!mat) {
        throw new ValidationError(`Material necessário ausente na bolsa: ${recipe.materialLabel}.`)
      }
      const consumedRes = consumeOneInventoryUnit(inventory, mat.id)
      inventory.splice(0, inventory.length, ...consumedRes.next)
      consumedMaterialName = consumedRes.consumed?.name ?? mat.name
    }

    const attrVal = Math.max(0, Math.floor(character.balanceStats?.[recipe.attributeKey] ?? 1))
    const compKey = activeSpec.competenceKey ? normalizeCraftCompetenceKey(activeSpec.competenceKey) : 'oficios'
    const aptVal = Math.max(0, Math.floor(character.balanceStats?.[compKey] ?? character.balanceStats?.oficios ?? 0))
    const condMod = sumConditionRollModifiers(character.effects)
    const d20 = randomInt(1, 21)
    const total = d20 + attrVal + aptVal + tier.bonus + condMod
    const succeeded = total >= recipe.difficulty

    let outcomeItem: CharacterInventoryItem | null = null
    let outcomeLabel = ''
    if (succeeded) {
      if ((recipe.actionKind === 'repair_minor' || recipe.actionKind === 'repair_full') && targetItem) {
        const idx = inventory.findIndex((i) => i.id === targetItem!.id)
        if (idx >= 0) {
          const curDur = inventory[idx]!.durability
          if (!curDur) throw new ValidationError('Esta peça não tem durabilidade para reparo.')
          const gain =
            recipe.actionKind === 'repair_minor'
              ? 1
              : Math.max(1, Math.floor(curDur.max) - Math.floor(curDur.current))
          const nextCur = Math.min(Math.floor(curDur.max), Math.floor(curDur.current) + gain)
          inventory[idx] = {
            ...inventory[idx]!,
            status: 'ok',
            durability: { current: nextCur, max: Math.floor(curDur.max) },
          }
          outcomeItem = inventory[idx]!
          outcomeLabel = `Reparou ${outcomeItem.name} — +${nextCur - Math.floor(curDur.current)} de durabilidade · ${nextCur} de ${curDur.max}`
        }
      } else if (recipe.actionKind === 'evolve' && targetItem) {
        const idx = inventory.findIndex((i) => i.id === targetItem!.id)
        if (idx >= 0) {
          inventory[idx] = {
            ...inventory[idx]!,
            rarity: recipe.rarity,
            description: `${inventory[idx]!.description ? `${inventory[idx]!.description} ` : ''}Evoluído na Bancada de Ofício como ${recipe.rarity}.`,
          }
          outcomeItem = inventory[idx]!
          outcomeLabel = `Evoluiu ${outcomeItem.name} para raridade ${recipe.rarity}`
        }
      } else {
        const created: CharacterInventoryItem = {
          id: randomUUID(),
          name: params.customItemName?.trim() || recipe.name,
          description: `${recipe.description} — Produzido por ${activeSpec.craftName} · Nível ${tier.level} ${tier.title}`,
          category: recipe.outputCategory,
          rarity: recipe.rarity,
          weightKg: recipe.outputCategory === 'weapon' ? 1 : 0.2,
          quantity: 1,
          status: 'ok' as const,
        }
        inventory.unshift(created)
        outcomeItem = created
        outcomeLabel = `Produziu ${created.name}`
      }

      // Soma +1 ponto de conhecimento na especialidade em caso de sucesso
      const nextKnowledge = Math.floor(activeSpec.knowledgePoints ?? 0) + 1
      if (specs.length > 0 && specIndex >= 0) {
        const nextSpecs = [...specs]
        nextSpecs[specIndex] = {
          ...activeSpec,
          specialtyLevel: tier.level,
          knowledgePoints: nextKnowledge,
        }
        character.identity = { ...character.identity, craftSpecializations: nextSpecs }
      } else {
        character.identity = {
          ...character.identity,
          craftSpecializations: [
            {
              ...activeSpec,
              specialtyLevel: tier.level,
              knowledgePoints: nextKnowledge,
            },
          ],
        }
      }
    } else {
      outcomeLabel = `Falhou no teste de ${recipe.name} (${total} vs CD ${recipe.difficulty}); material consumido.`
    }

    character.inventory = inventory
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: `Bancada · ${activeSpec.craftName} Nível ${tier.level}: ${outcomeLabel}`,
        detail: `Teste 1d20 com resultado ${d20} + ${attrVal} + ${aptVal} + ${tier.bonus} = ${total} contra CD ${recipe.difficulty}${consumedMaterialName ? ` · Material: ${consumedMaterialName}` : ''}`,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])

    return {
      character,
      succeeded,
      roll: {
        d20,
        attribute: attrVal,
        aptitude: aptVal,
        specialtyBonus: tier.bonus,
        conditionMod: condMod,
        total,
        difficulty: recipe.difficulty,
      },
      consumedMaterialName,
      outcomeItem,
      outcomeLabel,
      knowledgePoints:
        character.identity.craftSpecializations?.[Math.max(0, specIndex)]?.knowledgePoints ??
        Math.floor(activeSpec.knowledgePoints ?? 0),
    }
  })
}

/**
 * Etapa 2.3: Aplica Descanso Curto, Longo ou Entre Atos a um personagem sentado,
 * garantindo recuperação estritamente inteira e verificação/consumo de suprimentos no Descanso Longo.
 */
export async function applyCharacterRest(params: {
  email: string
  characterId: string
  mode: 'short' | 'long' | 'between_acts'
  shortRestPercent?: number
  consumeSupplies?: boolean
  sessionId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const beforeHp = Math.floor(character.hp.current)
    const beforeMana = Math.floor(character.mana?.current ?? 0)
    const beforeWill = Math.floor(character.will?.current ?? 0)
    const consumedSupplies: string[] = []
    let missingSupplies: string[] = []
    let clearedConditions = 0

    if (params.mode === 'short') {
      const rec = computeShortRestRecovery({
        hpCurrent: character.hp.current,
        hpMax: character.hp.max,
        manaCurrent: character.mana?.current,
        manaMax: character.mana?.max,
        percent: params.shortRestPercent ?? 25,
      })
      character.hp = { current: rec.hpNext, max: Math.floor(character.hp.max) }
      if (character.mana) {
        character.mana = { current: rec.manaNext, max: Math.floor(character.mana.max) }
      }
      const prevEff = character.effects ?? []
      character.effects = prevEff.filter((e) => {
        if (isPersistentCondition(e)) return true
        const turns = e.remainingTurns ?? e.durationRounds ?? null
        if (turns != null && turns <= 3) {
          clearedConditions += 1
          return false
        }
        return true
      })
    } else if (params.mode === 'long') {
      const check = findLongRestSuppliesInInventory(character.inventory)
      missingSupplies = check.missing
      let inv = [...(character.inventory ?? [])]
      if (params.consumeSupplies !== false) {
        for (const item of [check.ration, check.water, check.fuel]) {
          if (!item) continue
          const res = consumeOneInventoryUnit(inv, item.id)
          inv = res.next
          if (res.consumed) consumedSupplies.push(res.consumed.name)
        }
      }
      character.inventory = inv
      character.hp = { current: Math.floor(character.hp.max), max: Math.floor(character.hp.max) }
      if (character.mana) {
        character.mana = { current: Math.floor(character.mana.max), max: Math.floor(character.mana.max) }
      }
      if (character.dreamEssence) {
        character.dreamEssence = {
          current: Math.floor(character.dreamEssence.max),
          max: Math.floor(character.dreamEssence.max),
        }
      }
      if (character.will) {
        character.will = { current: Math.floor(character.will.max), max: Math.floor(character.will.max) }
      }
      const prevEff = character.effects ?? []
      character.effects = prevEff.filter((e) => {
        if (isPersistentCondition(e)) return true
        const turns = e.remainingTurns ?? e.durationRounds ?? null
        if (turns != null || e.endsAt != null) {
          clearedConditions += 1
          return false
        }
        return true
      })
    } else {
      // between_acts: recuperação completa de reservas + limpeza apenas de estados momentâneos (preserva condições persistentes)
      character.hp = { current: Math.floor(character.hp.max), max: Math.floor(character.hp.max) }
      if (character.mana) {
        character.mana = { current: Math.floor(character.mana.max), max: Math.floor(character.mana.max) }
      }
      if (character.dreamEssence) {
        character.dreamEssence = {
          current: Math.floor(character.dreamEssence.max),
          max: Math.floor(character.dreamEssence.max),
        }
      }
      if (character.will) {
        character.will = { current: Math.floor(character.will.max), max: Math.floor(character.will.max) }
      }
      const prevEff = character.effects ?? []
      character.effects = prevEff.filter((e) => {
        if (isPersistentCondition(e)) return true
        const turns = e.remainingTurns ?? e.durationRounds ?? null
        if (turns != null || e.endsAt != null) {
          clearedConditions += 1
          return false
        }
        return true
      })
    }

    character.activeConditions = [...(character.effects ?? [])]
    const persistedConditions = (character.effects ?? [])
      .filter((e) => isPersistentCondition(e))
      .map((e) => e.name)
    const persistedRestLogs = persistedConditions.map(
      (condName) =>
        `${character.name} descansou, mas permanece ${condName} — requer habilidade de aliado, consumível ou atendimento de NPC`,
    )

    const hpGain = Math.floor(character.hp.current) - beforeHp
    const manaGain = Math.floor(character.mana?.current ?? 0) - beforeMana
    const willGain = Math.floor(character.will?.current ?? 0) - beforeWill
    const modeLabel =
      params.mode === 'short'
        ? 'Descanso Curto'
        : params.mode === 'long'
          ? 'Descanso Longo'
          : 'Descanso Entre Atos'
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: `${modeLabel}: +${hpGain} HP${manaGain > 0 ? `, +${manaGain} Mana` : ''}${willGain > 0 ? `, +${willGain} Vontade` : ''}`,
        detail: [
          consumedSupplies.length ? `Suprimentos consumidos: ${consumedSupplies.join(', ')}` : '',
          missingSupplies.length ? `Alerta · sem suprimentos: ${missingSupplies.join(', ')}` : '',
          ...persistedRestLogs,
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])

    return {
      character,
      characterId: character.id,
      characterName: character.name,
      hpGain,
      manaGain,
      willGain,
      clearedConditions,
      consumedSupplies,
      missingSupplies,
      persistedConditions,
      persistedRestLogs,
    }
  })
}

/**
 * Etapa 2.4 & 3.1: Treino com NPC Mentor — concede conhecimento, sobe o nível da
 * especialidade (validando o nível mínimo do personagem) ou desbloqueia receita secreta.
 */
export async function trainCharacterSpecialtyWithMentor(params: {
  email: string
  characterId: string
  craftKey?: string
  mentorNpcId?: string | null
  mentorName: string
  action: 'knowledge' | 'level_up' | 'unlock_recipe'
  knowledgeDelta?: number
  recipeKey?: string
  recipeName?: string
  actorEmail: string
  sessionId?: string
  characterLevelOverride?: number
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const specs = [...(character.identity?.craftSpecializations ?? [])]
    if (specs.length === 0 && (character.identity?.craftKey || character.identity?.craftName)) {
      specs.push({
        oficioOrigemId: character.identity.craftFamilies?.[0] ?? 'Ofício',
        craftKey: character.identity.craftKey || foldLookup(character.identity.craftName),
        craftName: character.identity.craftName || character.identity.craftKey || 'Ofício',
        competenceKey: 'oficios',
        role: 'primary',
        specialtyLevel: 0,
        knowledgePoints: 0,
        unlockedRecipes: [],
      })
    }
    if (specs.length === 0) {
      throw new ValidationError('O personagem não possui nenhuma Especialização de Ofício cadastrada.')
    }
    let idx = params.craftKey
      ? specs.findIndex(
          (s) => s.craftKey === params.craftKey || foldLookup(s.craftName) === foldLookup(params.craftKey),
        )
      : 0
    if (idx < 0) idx = 0

    const current = specs[idx]!
    const curTier = getSpecialtyMasteryTier(current.specialtyLevel)
    let nextLevel: number = curTier.level
    let nextKnowledge = Math.floor(current.knowledgePoints ?? 0)
    const nextRecipes = [...(current.unlockedRecipes ?? [])]
    let summary = ''

    const humanVeteranBonus =
      resolveSpeciesTraitRaceKey(character.species) === 'humano' &&
      (character.unlockedSpeciesTraitTiers ?? []).includes(3)
        ? 1
        : 0

    if (params.action === 'level_up') {
      const check = canAdvanceSpecialtyLevel({
        currentSpecialtyLevel: curTier.level,
        characterLevel: params.characterLevelOverride ?? character.level,
      })
      if (!check.allowed) {
        throw new ValidationError(check.reason || 'Requisitos de nível do personagem não atendidos.')
      }
      nextLevel = check.nextLevel
      nextKnowledge += Math.max(1, Math.floor(params.knowledgeDelta ?? 1)) + humanVeteranBonus
      summary = `${current.craftName} evoluiu para Nível ${nextLevel} — ${check.nextTitle} com ${params.mentorName}`
    } else if (params.action === 'unlock_recipe') {
      const rKey = (params.recipeKey || params.recipeName || '').trim()
      if (!rKey) throw new ValidationError('Informe a receita a desbloquear.')
      if (!nextRecipes.includes(rKey)) nextRecipes.push(rKey)
      nextKnowledge += Math.max(1, Math.floor(params.knowledgeDelta ?? 1)) + humanVeteranBonus
      summary = `Receita desbloqueada em ${current.craftName}: ${params.recipeName || rKey} com Mentor ${params.mentorName}`
    } else {
      const delta = Math.max(1, Math.min(20, Math.floor(params.knowledgeDelta ?? 2))) + humanVeteranBonus
      nextKnowledge += delta
      summary = `+${delta} pontos de conhecimento em ${current.craftName} com ${params.mentorName}`
    }

    specs[idx] = {
      ...current,
      specialtyLevel: nextLevel,
      knowledgePoints: nextKnowledge,
      lastMentorNpcId: params.mentorNpcId ?? current.lastMentorNpcId ?? null,
      lastMentorName: params.mentorName,
      unlockedRecipes: nextRecipes,
    }
    character.identity = { ...character.identity, craftSpecializations: specs }
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward' as const,
        title: `Treino com Mentor · ${summary}`,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    await recordOperationStrict({
      email: profile.email,
      actorEmail: params.actorEmail,
      kind: 'action',
      summary,
      characterId: character.id,
      sessionId: params.sessionId,
    })
    return {
      character,
      specialization: specs[idx]!,
      summary,
    }
  })
}

export async function removeConditionFromCharacter(params: {
  email: string
  characterId: string
  effectIdOrKey: string
  actorEmail: string
  sessionId?: string
  characterLevelOverride?: number
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const target = (character.effects ?? []).find(
      (e) => e.id === params.effectIdOrKey || e.conditionKey === params.effectIdOrKey,
    )
    if (!target) return { character, removed: false }
    character.effects = (character.effects ?? []).filter((e) => e.id !== target.id)
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'condition' as const,
        title: `Condição encerrada: ${target.name}`,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    await recordOperationStrict({
      email: profile.email,
      actorEmail: params.actorEmail,
      kind: 'action',
      summary: `Condição ${target.name} removida de ${character.name}`,
      characterId: character.id,
      sessionId: params.sessionId,
    })
    return { character, removed: true }
  })
}

export async function performInventoryItemAction(params: {
  email: string
  characterId: string
  itemId: string
  action: 'equip' | 'unequip' | 'use' | 'consume' | 'discard' | 'dismantle'
  slot?: CharacterInventoryItem['slot']
  sessionId?: string
  operationId?: string
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const itemIdx = (character.inventory ?? []).findIndex((i) => i.id === params.itemId)
    if (itemIdx < 0) throw new NotFoundError('Item não encontrado no inventário.')
    const item = character.inventory[itemIdx]
    const nowIso = new Date().toISOString()

    if (params.action === 'equip') {
      if (item.status === 'broken') {
        throw new ValidationError('Item quebrado precisa ser reparado antes de equipar.')
      }
      const targetSlot = params.slot ?? item.slot ?? 'accessory'
      if (targetSlot !== 'rings' && targetSlot !== 'accessory') {
        for (const other of character.inventory) {
          if (other.id !== item.id && other.equipped && other.slot === targetSlot) {
            other.equipped = false
          }
        }
      }
      item.equipped = true
      item.slot = targetSlot
    } else if (params.action === 'unequip') {
      item.equipped = false
    } else if (params.action === 'discard') {
      if (item.missionProtected) {
        throw new ValidationError('Item protegido pela narrativa só pode ser removido com autorização do narrador.')
      }
      if (Math.floor(item.reservedQuantity ?? 0) > 0) {
        throw new ValidationError('Este item possui unidades reservadas em pedido de oficina ativo.')
      }
      const broken = item.status === 'broken' || (item.durability != null && item.durability.current <= 0 && item.durability.max > 0)
      if (broken) {
        throw new ValidationError(
          item.salvageReturns?.length
            ? 'Peça quebrada não se descarta. Use Quebrar e recuperar materiais.'
            : 'Peça quebrada sem retorno aprovado permanece na bolsa até haver reparo ou desmontagem configurada.',
        )
      }
      character.inventory.splice(itemIdx, 1)
    } else if (params.action === 'dismantle') {
      const broken = item.status === 'broken' || (item.durability != null && item.durability.current <= 0 && item.durability.max > 0)
      if (!broken) throw new ValidationError('Só uma peça quebrada pode ser desmontada.')
      const returns = item.salvageReturns ?? []
      if (returns.length === 0 || returns.some((row) => !row.name.trim() || !Number.isInteger(row.quantity) || row.quantity <= 0)) {
        throw new ValidationError('O retorno desta peça não está configurado. Ela permanece na bolsa.')
      }
      character.inventory.splice(itemIdx, 1)
      for (const row of returns) {
        const existing = character.inventory.find(
          (inv) => inv.category === 'material' && foldLookup(inv.name) === foldLookup(row.name),
        )
        if (existing) {
          existing.quantity = Math.floor(existing.quantity ?? 1) + row.quantity
        } else {
          character.inventory.unshift({
            id: randomUUID(),
            name: row.name.trim(),
            category: 'material',
            rarity: 'comum',
            weightKg: 0.2,
            quantity: row.quantity,
            sourceEntityId: row.sourceEntityId,
            description: `Recuperado da desmontagem de ${item.name}.`,
          })
        }
      }
      character.history = [
        {
          id: randomUUID(),
          at: nowIso,
          kind: 'session' as const,
          title: `Desmontou ${item.name}`,
          detail: returns.map((row) => `${row.quantity} ${row.name}`).join(', '),
          sessionId: params.sessionId,
        },
        ...(character.history ?? []),
      ].slice(0, 100)
    } else if (params.action === 'use' || params.action === 'consume') {
      if (item.status === 'broken') {
        throw new ValidationError('Item quebrado não pode ser ativado.')
      }
      if (item.status === 'cooldown') {
        throw new ValidationError('Item em recarga neste momento.')
      }
      let appliedEffectOrRecovery = false
      const isVampire = isVampireSpecies(character.species)
      const isBloodItem = isBloodReserveItem(item)
      const isFoodItem =
        item.category === 'food' ||
        /alimentacao|racao|pao|carne|ensopado|caldo|vinho|cerveja|queijo|fruta|peixe|refeicao/i.test(
          foldLookup(`${item.name} ${item.description ?? ''}`),
        )

      if (params.action === 'consume') {
        if (item.missionProtected) {
          throw new ValidationError('Item protegido pela narrativa não pode ser consumido livremente.')
        }
        const availQty = Math.max(0, Math.floor(item.quantity ?? 1) - Math.floor(item.reservedQuantity ?? 0))
        if (availQty < 1) {
          throw new ValidationError('Todas as unidades deste item estão reservadas em pedidos de oficina ativos.')
        }
        if (isBloodItem && !isVampire) {
          throw new ForbiddenError('Apenas Vampiros podem consumir reservas ou bolsas de Sangue.')
        }
        if (isVampire && isFoodItem && !isBloodItem && (item.healHp ?? 0) > 0) {
          throw new ForbiddenError('Alimentos mortais comuns não restauram HP de Vampiros.')
        }
        if (isVampire && isFoodItem && !isBloodItem && !(item.healBlood ?? 0) && !(item.healMana ?? 0)) {
          throw new ForbiddenError('Alimentos mortais não nutrem o organismo vampírico.')
        }
      }

      const duration = durationOf(item)
      const existingFoodAttrEffect =
        isFoodItem && item.bonusAttribute && (item.bonusValue ?? 0) > 0
      if (existingFoodAttrEffect) {
        // Impede acúmulo simultâneo de dois alimentos com bônus de atributo
        const cleaned = liveEffects(character.effects).filter(
          (eff) => !eff.conditionKey?.startsWith('food_attr:'),
        )
        cleaned.unshift({
          id: randomUUID(),
          itemId: item.id,
          conditionKey: `food_attr:${foldLookup(item.bonusAttribute)}`,
          name: `${item.name} — +${Math.floor(item.bonusValue!)} ${item.bonusAttribute}`,
          source: 'Alimentação',
          effectText: `+${Math.floor(item.bonusValue!)} em ${item.bonusAttribute}`,
          startedAt: nowIso,
          remainingTurns: duration.turns ?? 10,
          endsAt: duration.minutes ? new Date(Date.now() + duration.minutes * 60_000).toISOString() : null,
        })
        character.effects = cleaned
        appliedEffectOrRecovery = true
      } else if (duration.turns || duration.minutes) {
        appliedEffectOrRecovery = true
        const active = liveEffects(character.effects)
        active.unshift({
          id: randomUUID(),
          itemId: item.id,
          name: item.name,
          source: params.action === 'consume' ? 'Consumível' : 'Item ativado',
          effectText: item.statsLabel || item.description,
          startedAt: nowIso,
          remainingTurns: duration.turns,
          endsAt: duration.minutes ? new Date(Date.now() + duration.minutes * 60_000).toISOString() : null,
        })
        character.effects = active
      }

      const labelText = `${item.statsLabel ?? ''} ${item.description ?? ''}`
      const hpMatch = /\+\s*(\d{1,3})\s*(?:hp|vida|vitalidade)/i.exec(labelText)
      const healHpVal =
        typeof item.healHp === 'number' && item.healHp > 0
          ? Math.floor(item.healHp)
          : hpMatch
            ? Math.floor(Number(hpMatch[1]))
            : 0
      if (healHpVal > 0 && !(isVampire && isFoodItem && !isBloodItem)) {
        appliedEffectOrRecovery = true
        character.hp.current = Math.min(character.hp.max, Math.floor(character.hp.current) + healHpVal)
      }

      const manaMatch = /\+\s*(\d{1,3})\s*(?:mana|glamour)/i.exec(labelText)
      const healManaVal =
        typeof item.healMana === 'number' && item.healMana > 0
          ? Math.floor(item.healMana)
          : manaMatch
            ? Math.floor(Number(manaMatch[1]))
            : 0
      if (healManaVal > 0 && character.mana) {
        appliedEffectOrRecovery = true
        character.mana.current = Math.min(character.mana.max, Math.floor(character.mana.current) + healManaVal)
      }

      const bloodMatch = /\+\s*(\d{1,3})\s*(?:sangue)/i.exec(labelText)
      const healBloodVal =
        typeof item.healBlood === 'number' && item.healBlood > 0
          ? Math.floor(item.healBlood)
          : bloodMatch
            ? Math.floor(Number(bloodMatch[1]))
            : isBloodItem && params.action === 'consume'
              ? 2
              : 0
      if (healBloodVal > 0 && character.blood && isVampire) {
        appliedEffectOrRecovery = true
        character.blood.current = Math.min(character.blood.max, Math.floor(character.blood.current) + healBloodVal)
      }

      if (params.action === 'consume') {
        if (item.charges != null && item.charges > 1) {
          item.charges -= 1
        } else if (item.quantity != null && item.quantity > 1) {
          item.quantity -= 1
        } else {
          character.inventory.splice(itemIdx, 1)
        }
      } else {
        if (item.charges != null) {
          if (item.charges <= 0) {
            throw new ValidationError('Este item está sem cargas disponíveis.')
          }
          item.charges -= 1
          if (item.charges === 0) item.status = 'cooldown'
        } else if (appliedEffectOrRecovery) {
          item.status = 'cooldown'
        }
      }
    }

    if (
      (params.action === 'equip' || params.action === 'unequip' || params.action === 'discard') &&
      character.vitals &&
      typeof character.vitals.caBaseRoll === 'number' &&
      character.vitals.caBaseRoll > 0
    ) {
      const ac = computeArmorClassFromState({
        caBaseRoll: character.vitals.caBaseRoll,
        caBaseBonus: character.vitals.caBaseBonus,
        caValue: character.vitals.caValue,
        level: character.level,
        inventory: character.inventory,
      })
      character.vitals = {
        ...character.vitals,
        caValue: ac.total,
      }
    }

    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    await recordOperationStrict({
      email: profile.email,
      actorEmail: profile.email,
      kind: 'action',
      summary: `${params.action.toUpperCase()}: ${item.name} — ${character.name}`,
      characterId: character.id,
      sessionId: params.sessionId,
      operationId: params.operationId,
    })
    return character
  })
}

export async function wearCharacterWeapon(email: string, characterId: string, weaponId: string) {
  return runProfileMutation(async () => {
    const profile = getProfile(email)
    const character = profile?.characters.find((c) => c.id === characterId)
    if (!profile || !character) return null
    const item = character.inventory.find((row) => row.id === weaponId)
    if (!item?.durability || item.durability.max <= 0) return character
    if (item.status === 'broken' || item.durability.current <= 0) {
      item.status = 'broken'
      item.equipped = false
      item.durability = { current: 0, max: item.durability.max }
    } else {
      const next = Math.max(0, Math.floor(item.durability.current) - 1)
      item.durability = { current: next, max: Math.floor(item.durability.max) }
      item.durabilityCurrent = next
      item.durabilityMax = item.durability.max
      if (next <= 0) {
        item.status = 'broken'
        item.equipped = false
      }
    }
    if (character.vitals && typeof character.vitals.caBaseRoll === 'number') {
      const ac = computeArmorClassFromState({
        caBaseRoll: character.vitals.caBaseRoll,
        caBaseBonus: character.vitals.caBaseBonus,
        caValue: character.vitals.caValue,
        level: character.level,
        inventory: character.inventory,
      })
      character.vitals = { ...character.vitals, caValue: ac.total }
    }
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return character
  })
}

export async function creditCharacterPurse(
  email: string,
  characterId: string,
  coin: 'gold' | 'silver' | 'copper',
  amount: number,
  label: string,
) {
  return runProfileMutation(async () => {
    const profile = getProfile(email)
    if (!profile?.characters.some((c) => c.id === characterId)) {
      throw new NotFoundError('Personagem não encontrado.')
    }
    const res = adjustCharacterWalletCoinInMemory(email, characterId, coin, amount, label)
    if (!res.ok) throw new ValidationError(res.error)
    await commitProfiles([profile])
    return res.wallet
  })
}

export async function debitCharacterTrackedBalance(
  email: string,
  characterId: string,
  key: 'bloodCoins' | 'sealedContracts',
  amount: number,
  label = 'Depósito no Tesouro do Grupo',
) {
  return runProfileMutation(async () => {
    const profile = getProfile(email)
    const character = profile?.characters.find((c) => c.id === characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const qty = Math.floor(amount)
    if (qty <= 0) throw new ValidationError('Informe uma quantidade inteira positiva.')
    const wallet = character.wallet ?? {
      gold: 0,
      silver: 0,
      bronze: 0,
      bloodCoins: 0,
      sealedContracts: 0,
      faeFavors: 0,
    }
    const available = Math.floor(wallet[key] ?? 0)
    if (available < qty) {
      throw new ValidationError('Saldo insuficiente para esta transferência.')
    }
    character.wallet = { ...wallet, [key]: available - qty }
    character.walletLedger = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'debit' as const,
        coin: key,
        amount: qty,
        label,
      },
      ...(character.walletLedger ?? []),
    ].slice(0, 120)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return character.wallet
  })
}

export async function creditCharacterTrackedBalance(
  email: string,
  characterId: string,
  key: 'bloodCoins' | 'sealedContracts',
  amount: number,
  label: string,
) {
  return runProfileMutation(async () => {
    const profile = getProfile(email)
    const character = profile?.characters.find((c) => c.id === characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const qty = Math.floor(amount)
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new ValidationError('Informe uma quantidade inteira positiva.')
    }
    const wallet = character.wallet ?? {
      gold: 0,
      silver: 0,
      bronze: 0,
      bloodCoins: 0,
      sealedContracts: 0,
      faeFavors: 0,
    }
    character.wallet = { ...wallet, [key]: Math.floor(wallet[key] ?? 0) + qty }
    character.walletLedger = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'credit' as const,
        coin: key,
        amount: qty,
        label,
      },
      ...(character.walletLedger ?? []),
    ].slice(0, 120)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return character.wallet
  })
}

export async function adjustCreatedSkillCharge(params: {
  email: string
  characterId: string
  skillId: string
  delta: 1 | -1
  sessionId?: string
}): Promise<{ character: ProfileCharacter; skill: CreatedSkill; summary: string }> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const idx = (character.createdSkills ?? []).findIndex((sk) => sk.id === params.skillId)
    if (idx < 0) throw new NotFoundError('Habilidade não encontrada na ficha.')
    const skill = character.createdSkills[idx]!
    const maxCharges = Math.max(0, Math.floor(skill.maxCharges ?? 0))
    if (maxCharges <= 0) {
      throw new ValidationError('Esta habilidade não utiliza acúmulo de cargas ou pontos.')
    }
    const curCharges = Math.max(0, Math.min(maxCharges, Math.floor(skill.currentCharges ?? 0)))
    const nextCharges = curCharges + params.delta
    if (nextCharges < 0 || nextCharges > maxCharges) {
      throw new ValidationError(
        params.delta > 0
          ? `${skill.resourceName || 'Cargas'} já atingiu o limite máximo de ${maxCharges} de ${maxCharges}.`
          : `Sem cargas disponíveis para gastar em ${skill.name}.`,
      )
    }
    const updatedSkill: CreatedSkill = {
      ...skill,
      currentCharges: nextCharges,
    }
    character.createdSkills = character.createdSkills.map((sk, i) => (i === idx ? updatedSkill : sk))
    const resLabel = skill.resourceName?.trim() || 'Cargas'
    const summary = `${skill.name} — ${params.delta > 0 ? 'Acumulou +1' : 'Gastou -1'} ${resLabel} · ${nextCharges} de ${maxCharges}`
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: summary,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, skill: updatedSkill, summary }
  })
}

export async function linkPublishedArchiveItemToCharacter(params: {
  email: string
  characterId: string
  entity: {
    id: string
    name: string
    description?: string
    rarity?: CharacterInventoryItem['rarity']
    weightKg?: number
    statsText?: string
    classification?: string
  }
}) {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    if (character.approval === 'approved') {
      throw new ForbiddenError('Ficha aprovada não recebe vínculo novo sem revisão do mestre.')
    }
    if (params.entity.classification === 'grimoire') {
      const skills = character.createdSkills ?? []
      if (skills.some((skill) => skill.name.trim().toLowerCase() === params.entity.name.trim().toLowerCase())) {
        throw new ConflictError(`“${params.entity.name}” já está nas habilidades de ${character.name}.`)
      }
      const cap = Math.max(skills.length, 8 + Math.max(1, character.level))
      if (skills.length >= cap) {
        throw new ValidationError('Esta ficha já está no limite de habilidades.')
      }
      const skill: CreatedSkill = {
        id: randomUUID(),
        name: params.entity.name,
        die: '1d10',
        attribute: 'Inteligência',
        attributeMod: 0,
        howItWorks: params.entity.description || params.entity.statsText || 'Grimório vinculado pelo Glossário.',
        manaCost: 1,
        origin: 'item',
      }
      character.createdSkills = [...skills, skill]
      character.history = [
        {
          id: randomUUID(),
          at: new Date().toISOString(),
          kind: 'reward' as const,
          title: `Grimório vinculado à ficha: ${params.entity.name}`,
        },
        ...(character.history ?? []),
      ].slice(0, 100)
      character.sheetRevision = (character.sheetRevision ?? 0) + 1
      await commitProfiles([profile])
      await recordOperationStrict({
        email: profile.email,
        actorEmail: profile.email,
        kind: 'adjustment',
        summary: `Vinculou o grimório ${params.entity.name} a ${character.name}`,
        characterId: character.id,
        entityId: params.entity.id,
      })
      return { character, item: null, skill }
    }
    const already = (character.inventory ?? []).some(
      (it) => it.sourceEntityId === params.entity.id || it.id === params.entity.id || it.name.toLowerCase() === params.entity.name.toLowerCase(),
    )
    if (already) {
      throw new ConflictError(`“${params.entity.name}” já está vinculado ao inventário de ${character.name}.`)
    }
    const newItem: CharacterInventoryItem = {
      id: randomUUID(),
      sourceEntityId: params.entity.id,
      name: params.entity.name,
      description: params.entity.description ?? '',
      category: params.entity.classification === 'grimoire' ? 'ritual' : 'trinket',
      rarity: params.entity.rarity ?? 'raro',
      weightKg: params.entity.weightKg ?? 0.5,
      equipped: false,
      slot: 'accessory',
      status: 'ok',
      statsLabel: params.entity.statsText,
    }
    character.inventory = [...(character.inventory ?? []), newItem]
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward' as const,
        title: `Relíquia / tomo vinculado à ficha: ${params.entity.name}`,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    await persistRevisionRecord({
      id: randomUUID(),
      characterId: character.id,
      profileEmail: profile.email,
      revision: character.sheetRevision,
      reason: `link_archive:${params.entity.id}`,
      actorEmail: profile.email,
      createdAt: new Date().toISOString(),
      snapshot: clone(character),
    })
    await recordOperationStrict({
      email: profile.email,
      actorEmail: profile.email,
      kind: 'adjustment',
      summary: `Vinculou ${params.entity.name} a ${character.name}`,
      characterId: character.id,
      entityId: params.entity.id,
    })
    return { character, item: newItem }
  })
}

export function charactersOutsideRules(
  maxLevel: number,
  subclassLevel: number,
  secondarySubclassLevel = SECOND_SUBCLASS_CHOICE_LEVEL,
) {
  const rows: Array<{ email: string; characterId: string; name: string; reason: string }> = []
  for (const profile of profiles.values()) {
    for (const character of profile.characters) {
      if (character.level > maxLevel) {
        rows.push({
          email: profile.email,
          characterId: character.id,
          name: character.name,
          reason: `Nível ${character.level} passa do máximo ${maxLevel}.`,
        })
      }
      if (character.subclass && character.level < subclassLevel) {
        rows.push({
          email: profile.email,
          characterId: character.id,
          name: character.name,
          reason: `Subclasse escolhida antes do nível ${subclassLevel}.`,
        })
      }
      if (character.secondarySubclass && character.level < secondarySubclassLevel) {
        rows.push({
          email: profile.email,
          characterId: character.id,
          name: character.name,
          reason: `Subclasse adicional escolhida antes do nível ${secondarySubclassLevel}.`,
        })
      }
    }
  }
  return rows
}

export async function noteRuleChange(email: string, characterId: string, note: string) {
  return runProfileMutation(async () => {
    const profile = getProfile(email)
    const character = profile?.characters.find((item) => item.id === characterId)
    if (!profile || !character) return
    character.reviewNote = note
    character.needsRuleReview = true
    character.ruleReviewNote = note
    if (character.approval === 'approved') character.approval = 'changes'
    await commitProfiles([profile])
  })
}

function normalizeRestoredProfile(profile: UserProfile): UserProfile {
  const publicId = resolveNumericPublicId(profile.email, profile.publicId)
  const legacyEmailHandle = handleFromEmail(profile.email)
  const handle =
    !profile.handle || profile.handle === legacyEmailHandle
      ? defaultHandleFor(profile.displayName || 'cainita', publicId)
      : profile.handle
  return {
    ...profile,
    publicId,
    handle,
    role: profile.role || 'player',
    memberSince: profile.memberSince || new Date().toISOString(),
    avatarUrl: profile.avatarUrl ?? null,
    bannerUrl: profile.bannerUrl ?? null,
    badges: Array.isArray(profile.badges) ? profile.badges : [],
    preferences: { ...defaultPreferences(), ...profile.preferences },
    accountMetrics: profile.accountMetrics ?? { characters: null, sessions: null, chronicles: null, totalXp: null },
    lineageStats: profile.lineageStats ?? {
      charactersCreated: null,
      sessionsParticipated: null,
      hoursPlayed: null,
      chronicleWins: null,
      xpAccumulated: null,
      favoriteClass: null,
    },
    characters: (profile.characters ?? []).map(migrateLegacyCharacter),
  }
}

export function restoreSingleProfileInMemory(profile: UserProfile) {
  if (!profile?.email) return
  const normalized = normalizeRestoredProfile(clone(profile))
  const key = findProfileKey(normalized.email) ?? normalized.email
  profiles.set(key, normalized)
}

export async function restoreSingleProfile(profile: UserProfile) {
  if (!profile?.email) return
  try {
    return await runProfileMutation(async () => {
      const normalized = normalizeRestoredProfile(clone(profile))
      const key = findProfileKey(normalized.email) ?? normalized.email
      profiles.set(key, normalized)
      await commitProfiles([normalized])
    })
  } catch {
    restoreSingleProfileInMemory(profile)
  }
}

export async function replaceProfiles(rows: UserProfile[]) {
  return runProfileMutation(async () => {
    profiles.clear()
    for (const profile of rows) {
      if (profile?.email) {
        profiles.set(profile.email, normalizeRestoredProfile(profile))
      }
    }
    await commitProfiles([...profiles.values()])
  })
}

function labelForAxis(key: string) {
  const map: Record<string, string> = {
    combate: 'Combate',
    social: 'Social',
    investigacao: 'Investigação',
    ocultismo: 'Ocultismo',
    estrategia: 'Estratégia',
    exploracao: 'Exploração',
    sobrevivencia: 'Sobrevivência',
    interpretacao: 'Interpretação',
  }
  return map[key] ?? key
}

export async function recordRegistrationConsent(
  email: string,
  params: { termsAcceptedAt?: string; termsVersion?: string; marketingOptIn?: boolean },
): Promise<UserProfile | null> {
  return runProfileMutation(async () => {
    const key = findProfileKey(email)
    if (!key) return null
    const p = profiles.get(key)!
    p.termsAcceptedAt = params.termsAcceptedAt ?? new Date().toISOString()
    p.termsVersion = params.termsVersion ?? CURRENT_TERMS_VERSION
    if (params.marketingOptIn !== undefined) {
      p.marketingOptIn = Boolean(params.marketingOptIn)
    }
    await commitProfiles([p])
    return p
  })
}

export function collectProfileMediaUrls(email: string): string[] {
  const existing = getProfile(email)
  if (!existing) return []
  const urls: string[] = []
  if (existing.avatarUrl) urls.push(existing.avatarUrl)
  if (existing.bannerUrl) urls.push(existing.bannerUrl)
  for (const ch of existing.characters) {
    if (ch.portraitUrl) urls.push(ch.portraitUrl)
  }
  return [...new Set(urls)]
}

export async function purgeProfileRevisions(email: string): Promise<void> {
  const normalizedPrefix = `${email.trim().toLowerCase()}::`
  let revisionsChanged = false
  for (const rKey of [...revisionsByChar.keys()]) {
    if (rKey.startsWith(normalizedPrefix)) {
      revisionsByChar.delete(rKey)
      revisionsChanged = true
    }
  }
  if (revisionsChanged) {
    const allRevs = [...revisionsByChar.values()].flat().slice(0, 600)
    await commitDocument(REVISIONS_DOC, allRevs)
  }
  const sb = getSupabaseAdmin()
  if (
    sb &&
    Date.now() >= revisionsTableUnavailableUntil &&
    (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')
  ) {
    const { error } = await sb.from('RevisoesPersonagem').delete().eq('profile_email', email.trim().toLowerCase())
    if (error && !/RevisoesPersonagem|schema cache|does not exist/i.test(error.message) && error.code !== 'PGRST205') {
      throw new ConflictError(`Falha ao remover revisões do personagem: ${error.message}`)
    }
  }
}

export async function deleteProfileRecord(email: string): Promise<{
  removed: boolean
  mediaUrls: string[]
  publicId: string | null
}> {
  return runProfileMutation(async () => {
    const key = findProfileKey(email)
    if (!key) return { removed: false, mediaUrls: [], publicId: null }
    const existing = profiles.get(key)!
    const mediaUrls: string[] = []
    if (existing.avatarUrl) mediaUrls.push(existing.avatarUrl)
    if (existing.bannerUrl) mediaUrls.push(existing.bannerUrl)
    for (const ch of existing.characters) {
      if (ch.portraitUrl) mediaUrls.push(ch.portraitUrl)
    }
    const pubId = existing.publicId ?? publicPlayerId(existing.email)
    const normalizedPrefix = `${existing.email.trim().toLowerCase()}::`
    let revisionsChanged = false
    for (const rKey of [...revisionsByChar.keys()]) {
      if (rKey.startsWith(normalizedPrefix)) {
        revisionsByChar.delete(rKey)
        revisionsChanged = true
      }
    }
    profiles.delete(key)
    await commitProfiles()
    if (revisionsChanged) {
      const allRevs = [...revisionsByChar.values()].flat().slice(0, 600)
      await commitDocument(REVISIONS_DOC, allRevs).catch(() => undefined)
    }
    await deleteProfileFromSql(existing.email).catch(() => undefined)
    const sb = getSupabaseAdmin()
    if (
      sb &&
      Date.now() >= revisionsTableUnavailableUntil &&
      (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')
    ) {
      await sb.from('RevisoesPersonagem').delete().eq('profile_email', existing.email.trim().toLowerCase()).then(
        () => undefined,
        () => undefined,
      )
    }
    return { removed: true, mediaUrls, publicId: pubId }
  })
}

function loadMigrationCatalog() {
  return {
    equipment: listEffectiveReference('equipment_type', { includeProposed: true }),
    subclasses: listEffectiveReference('subclass', { includeProposed: true }),
    crafts: listEffectiveReference('craft', { includeProposed: true }),
    mortalOrders: listEffectiveReference('mortal_order', { includeProposed: true }),
  }
}

function isDraftOrRevertedDraft(ch: Pick<ProfileCharacter, 'approval' | 'needsRuleReview'>): boolean {
  return (
    !ch.approval ||
    ch.approval === 'draft' ||
    ch.approval === 'changes' ||
    Boolean(ch.needsRuleReview)
  )
}

/**
 * Migração automática na leitura (Lazy Migration):
 * Atualiza e persiste qualquer ficha do perfil com `schemaVersion < CURRENT_CHARACTER_SCHEMA_VERSION`,
 * incluindo fichas em rascunho (`draft`), fichas que viraram rascunho/revisão (`changes` / `needsRuleReview`),
 * aguardando (`submitted`) e aprovadas (`approved`), sem perda de dados.
 */
export async function ensureProfileCharactersMigrated(email: string): Promise<UserProfile | null> {
  const existing = getProfile(email)
  if (!existing) return null
  const needsMigration = existing.characters.some(
    (ch) => (ch.schemaVersion ?? 0) < CURRENT_CHARACTER_SCHEMA_VERSION || (ch.statsAuditRev ?? 0) < 2,
  )
  if (!needsMigration) return existing

  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    const catalog = loadMigrationCatalog()
    let changed = false
    p.characters = p.characters.map((ch) => {
      if ((ch.schemaVersion ?? 0) >= CURRENT_CHARACTER_SCHEMA_VERSION && (ch.statsAuditRev ?? 0) >= 2) return ch
      changed = true
      return migrateCharacterSheet(ch, catalog)
    })
    if (changed) {
      await commitProfiles([p])
    }
    return p
  })
}

export type BatchMigrationSummary = {
  schemaVersion: number
  totalScanned: number
  updated: number
  draftsUpdated: number
  alreadyUpToDate: number
  errors: number
}

/**
 * Executa a migração em lote de todas as fichas da campanha com `schemaVersion < 2`,
 * abrangendo fichas aprovadas, enviadas, em rascunho (`draft`) e que viraram rascunho/revisão
 * (`changes` / `needsRuleReview`).
 */
export async function migrateAllLegacyCharacters(actorEmail?: string): Promise<BatchMigrationSummary> {
  return runProfileMutation(async () => {
    const catalog = loadMigrationCatalog()
    let totalScanned = 0
    let updated = 0
    let draftsUpdated = 0
    let alreadyUpToDate = 0
    let errors = 0
    const changedProfiles: UserProfile[] = []

    for (const profile of profiles.values()) {
      let profileChanged = false
      const nextChars: ProfileCharacter[] = []
      for (const ch of profile.characters) {
        totalScanned += 1
        if ((ch.schemaVersion ?? 0) >= CURRENT_CHARACTER_SCHEMA_VERSION && (ch.statsAuditRev ?? 0) >= 2) {
          alreadyUpToDate += 1
          nextChars.push(ch)
          continue
        }
        try {
          const wasDraft = isDraftOrRevertedDraft(ch)
          const migrated = migrateCharacterSheet(ch, catalog)
          nextChars.push(migrated)
          updated += 1
          if (wasDraft) draftsUpdated += 1
          profileChanged = true
        } catch {
          errors += 1
          nextChars.push(ch)
        }
      }
      if (profileChanged) {
        profile.characters = nextChars
        changedProfiles.push(profile)
      }
    }

    if (changedProfiles.length > 0) {
      await commitProfiles(changedProfiles)
      if (actorEmail) {
        await recordOperationStrict({
          email: actorEmail,
          actorEmail,
          kind: 'action',
          summary: `Migração em lote de fichas antigas (v${CURRENT_CHARACTER_SCHEMA_VERSION}): ${updated} atualizadas (${draftsUpdated} rascunhos/revisão), ${errors} erros.`,
        }).catch(() => undefined)
      }
    }

    return {
      schemaVersion: CURRENT_CHARACTER_SCHEMA_VERSION,
      totalScanned,
      updated,
      draftsUpdated,
      alreadyUpToDate,
      errors,
    }
  })
}

export type ResolveMigrationInput = {
  craftFamilies?: string[]
  craftSpecializations?: CraftSpecializationSelection[]
  skillWeaponTypes?: Array<{
    skillId: string
    weaponType: string | null
    isWeaponDamageSkill?: boolean
  }>
  subclass?: string | null
}

/**
 * Resolve pendências visuais do banner de migração (T07) para qualquer estado da ficha
 * (`draft`, `changes`, `submitted` ou `approved`), garantindo entrega única da ferramenta inicial.
 */
export async function resolveCharacterMigrationChoices(
  email: string,
  characterId: string,
  input: ResolveMigrationInput,
): Promise<{ character: ProfileCharacter; initialToolAdded: string | null }> {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) throw new NotFoundError('Perfil não encontrado.')
    const idx = p.characters.findIndex((c) => c.id === characterId)
    if (idx < 0) throw new NotFoundError('Personagem não encontrado.')

    const catalog = loadMigrationCatalog()
    let ch =
      (p.characters[idx]!.schemaVersion ?? 0) < CURRENT_CHARACTER_SCHEMA_VERSION
        ? migrateCharacterSheet(p.characters[idx]!, catalog)
        : clone(p.characters[idx]!)

    let initialToolAdded: string | null = null
    const nextHistory = [...(ch.history ?? [])]

    // 1. Ofícios e Especializações (Nível 0 - Iniciante + ferramenta inicial única)
    if (input.craftSpecializations !== undefined || input.craftFamilies !== undefined) {
      const specs = (input.craftSpecializations ?? []).map((spec, index): CraftSpecializationSelection => ({
        ...spec,
        role: index === 0 ? 'primary' : 'secondary',
        specialtyLevel: Math.max(0, Math.min(5, Math.trunc(spec.specialtyLevel ?? 0))),
        knowledgePoints: Math.max(0, Math.trunc(spec.knowledgePoints ?? 0)),
        unlockedRecipes: Array.isArray(spec.unlockedRecipes) ? [...spec.unlockedRecipes] : [],
      }))
      const families =
        input.craftFamilies && input.craftFamilies.length > 0
          ? input.craftFamilies.slice(0, 2)
          : Array.from(new Set(specs.map((s) => s.oficioOrigemId).filter(Boolean))).slice(0, 2)

      const primarySpec = specs[0]
      ch = {
        ...ch,
        identity: {
          ...ch.identity,
          craftFamilies: families,
          craftSpecializations: specs,
          craftKey: primarySpec?.craftKey ?? ch.identity.craftKey ?? null,
          craftName: primarySpec?.craftName ?? ch.identity.craftName ?? null,
        },
      }

      const primaryFamily = resolvePrimaryCraftFamily(ch.identity)
      if (!ch.initialToolGranted && primaryFamily) {
        const tool = initialToolForCraft({ family: primaryFamily })
        if (tool) {
          const alreadyHas = ch.inventory.some(
            (i) =>
              foldLookup(i.name) === foldLookup(tool.name) ||
              foldLookup(i.sourceEntityId ?? '') === foldLookup(`initial-tool:${primaryFamily}`),
          )
          if (!alreadyHas) {
            const durMax = durabilityMaxForRarity('comum')
            ch.inventory = [
              ...ch.inventory,
              {
                id: randomUUID(),
                name: tool.name,
                description: tool.description,
                category: 'trinket',
                rarity: 'comum',
                weightKg: tool.weightKg,
                equipped: false,
                slot: null,
                status: 'ok',
                statsLabel: `+1 ${primaryFamily}`,
                durabilityMax: durMax,
                durabilityCurrent: durMax,
                durability: { current: durMax, max: durMax },
                quantity: 1,
                sourceEntityId: `initial-tool:${primaryFamily}`,
              },
            ]
            initialToolAdded = tool.name
            nextHistory.unshift({
              id: randomUUID(),
              at: new Date().toISOString(),
              kind: 'system',
              title: `Ofícios definidos na migração (${families.join(' / ')})`,
              detail: `Ferramenta inicial entregue: ${tool.name}.`,
            })
          }
          ch.initialToolGranted = true
        }
      }
    }

    // 2. Vincular Tipo de Arma em Habilidades Antigas (ou dispensar como não-arma)
    if (Array.isArray(input.skillWeaponTypes) && input.skillWeaponTypes.length > 0) {
      const byId = new Map(input.skillWeaponTypes.map((u) => [u.skillId, u]))
      ch.createdSkills = (ch.createdSkills ?? []).map((sk) => {
        const upd = byId.get(sk.id)
        if (!upd) return sk
        if (upd.isWeaponDamageSkill === false) {
          return { ...sk, weaponType: null, isWeaponDamageSkill: false }
        }
        return {
          ...sk,
          weaponType: upd.weaponType?.trim() || null,
          isWeaponDamageSkill: true,
        }
      })
    }

    // 3. Subclasse Desbloqueada (Nível 5+)
    if (input.subclass !== undefined && input.subclass?.trim()) {
      ch.subclass = input.subclass.trim()
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'system',
        title: `Subclasse definida na migração: ${ch.subclass}`,
      })
    }

    ch.pendingMigrationChoices = computePendingMigrationChoices({
      level: ch.level,
      subclass: ch.subclass,
      identity: ch.identity,
      createdSkills: ch.createdSkills,
    })
    ch.history = nextHistory.slice(0, 100)
    ch.sheetRevision = (ch.sheetRevision ?? 0) + 1

    p.characters[idx] = ch
    await commitProfiles([p])
    return { character: ch, initialToolAdded }
  })
}

/**
 * Etapa 3.2: Concede de forma idempotente todas as recompensas da LEVEL_PROGRESSION_TABLE
 * para os níveis de `fromLevel + 1` até `toLevel` ainda ausentes em `claimedRewardLevels`.
 */
export function applyLevelUpRewardsToCharacter(
  character: ProfileCharacter,
  fromLevel: number,
  toLevel: number,
): ProfileCharacter {
  const start = Math.max(1, Math.trunc(fromLevel) + 1)
  const end = Math.min(MAX_CHARACTER_LEVEL, Math.trunc(toLevel))
  const claimed = new Set<number>((character.claimedRewardLevels ?? []).map((n) => Math.trunc(n)))
  const unlockedTiers = new Set<number>(
    (character.unlockedSpeciesTraitTiers ?? []).map((n) => Math.trunc(n)),
  )
  const pending: PendingRewards = {
    aptitudePoints: Math.max(0, Math.trunc(character.pendingRewards?.aptitudePoints ?? 0)),
    attributePoints: Math.max(0, Math.trunc(character.pendingRewards?.attributePoints ?? 0)),
    pendingPrimarySubclass: Boolean(character.pendingRewards?.pendingPrimarySubclass),
    pendingSecondarySubclass: Boolean(character.pendingRewards?.pendingSecondarySubclass),
  }

  const next: ProfileCharacter = {
    ...character,
    hp: { ...character.hp },
    ...(character.mana ? { mana: { ...character.mana } } : {}),
    ...(character.blood ? { blood: { ...character.blood } } : {}),
    ...(character.will ? { will: { ...character.will } } : {}),
    vitals: character.vitals ? { ...character.vitals } : character.vitals,
    history: [...(character.history ?? [])],
  }

  const speciesTraits = getSpeciesTraitsForCharacter({
    species: next.species,
    characterClass: next.characterClass,
    subclass: next.subclass,
    secondarySubclass: next.secondarySubclass,
    clan: next.clan,
    otherSpeciesType: next.identity?.lineageCondition,
  })
  const usesMana =
    !isVampireSpecies(next.species) &&
    (resolveSpeciesTraitRaceKey(next.species) === 'feerico' ||
      isMagicClassProfile(next.characterClass, next.subclass, next.secondarySubclass))

  for (let lvl = start; lvl <= end; lvl += 1) {
    if (claimed.has(lvl)) continue
    const row = LEVEL_PROGRESSION_TABLE[lvl]
    if (!row) continue

    pending.aptitudePoints += row.aptitudePoints
    pending.attributePoints += row.attributePoints
    if (row.unlocksPrimarySubclass && !next.subclass) {
      pending.pendingPrimarySubclass = true
    }
    if (row.unlocksSecondarySubclass && !next.secondarySubclass) {
      pending.pendingSecondarySubclass = true
    }

    if (row.speciesTraitTier != null && !unlockedTiers.has(row.speciesTraitTier)) {
      unlockedTiers.add(row.speciesTraitTier)
      const trait = speciesTraits.find((t) => t.tier === row.speciesTraitTier)
      if (trait?.passiveBonus) {
        const b = trait.passiveBonus
        if (b.willMax && next.will) {
          next.will = {
            current: Math.trunc(next.will.current + b.willMax),
            max: Math.trunc(next.will.max + b.willMax),
          }
        }
        if (b.bloodMax && next.blood) {
          next.blood = {
            current: Math.trunc(next.blood.current + b.bloodMax),
            max: Math.trunc(next.blood.max + b.bloodMax),
          }
        }
        if (b.manaMax && next.mana && usesMana) {
          next.mana = {
            current: Math.trunc(next.mana.current + b.manaMax),
            max: Math.trunc(next.mana.max + b.manaMax),
          }
        }
        const extraCa = (b.caBaseBonus ?? 0) + (b.caBaseRoll ?? 0)
        if (extraCa > 0 && next.vitals) {
          const nextBonus = Math.max(0, Math.trunc((next.vitals.caBaseBonus ?? 0) + extraCa))
          const ac = computeArmorClassFromState({
            caBaseRoll: next.vitals.caBaseRoll,
            caBaseBonus: nextBonus,
            caValue: next.vitals.caValue,
            level: lvl,
            inventory: next.inventory,
          })
          next.vitals = {
            ...next.vitals,
            caBaseBonus: nextBonus,
            caValue: ac.total,
          }
        }
      }
      if (trait) {
        next.history = [
          {
            id: randomUUID(),
            at: new Date().toISOString(),
            kind: 'reward' as const,
            title: `Traço de Espécie desbloqueado — Grau ${trait.tier}: ${trait.name}`,
            detail: trait.classSynergyTitle
              ? `${trait.summary} Sinergia ${trait.classSynergyTitle}: ${trait.classSynergyEffect}`
              : trait.summary,
          },
          ...(next.history ?? []),
        ].slice(0, 100)
      }
    }

    claimed.add(lvl)
  }

  next.claimedRewardLevels = [...claimed].sort((a, b) => a - b)
  next.unlockedSpeciesTraitTiers = [...unlockedTiers].sort((a, b) => a - b)
  next.pendingRewards = pending
  next.subclasses = {
    primary: next.subclass ?? null,
    secondary: next.secondarySubclass ?? null,
  }
  return next
}

export type SpendPendingRewardInput =
  | { kind: 'attribute'; attributeKey: OfficialAttributeKey }
  | { kind: 'aptitude'; aptitudeKey: string }
  | { kind: 'primary_subclass'; subclass: string }
  | { kind: 'secondary_subclass'; subclass: string }

/**
 * Etapa 3.3 & 3.4: Gasta pontos pendentes (`pendingRewards`) com recálculo automático inteiro
 * de HP/Mana ao subir Vigor/Atributo de Mana, e validação da 1ª (Nv.5) e 2ª (Nv.10) Subclasses.
 */
export async function spendCharacterPendingReward(
  email: string,
  characterId: string,
  input: SpendPendingRewardInput,
): Promise<ProfileCharacter> {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) throw new NotFoundError('Perfil não encontrado.')
    const idx = p.characters.findIndex((c) => c.id === characterId)
    if (idx < 0) throw new NotFoundError('Personagem não encontrado.')

    const ch = clone(p.characters[idx]!)
    const pending: PendingRewards = {
      aptitudePoints: Math.max(0, Math.trunc(ch.pendingRewards?.aptitudePoints ?? 0)),
      attributePoints: Math.max(0, Math.trunc(ch.pendingRewards?.attributePoints ?? 0)),
      pendingPrimarySubclass:
        ch.pendingRewards?.pendingPrimarySubclass ?? (ch.level >= SUBCLASS_CHOICE_LEVEL && !ch.subclass),
      pendingSecondarySubclass:
        ch.pendingRewards?.pendingSecondarySubclass ??
        (ch.level >= SECOND_SUBCLASS_CHOICE_LEVEL && !ch.secondarySubclass),
    }

    const stats: Record<string, number> = { ...(ch.balanceStats ?? {}) }
    const nextHistory = [...(ch.history ?? [])]

    if (input.kind === 'attribute') {
      if (pending.attributePoints < 1) {
        throw new ValidationError('Não há pontos de atributo pendentes para gastar.')
      }
      if (!(OFFICIAL_ATTRIBUTE_KEYS as readonly string[]).includes(input.attributeKey)) {
        throw new ValidationError('Atributo inválido.')
      }
      const prevVal = Math.max(0, Math.trunc(stats[input.attributeKey] ?? 0))
      const nextVal = Math.trunc(prevVal + 1)
      stats[input.attributeKey] = nextVal
      pending.attributePoints -= 1

      if (input.attributeKey === 'vigor') {
        const baselineHpMax =
          ch.vitals?.hpRoll != null && Number.isFinite(ch.vitals.hpRoll)
            ? Math.trunc(ch.vitals.hpRoll + nextVal)
            : Math.trunc(ch.hp.max + 1)
        const nextHpMax = Math.max(1, Math.trunc(ch.hp.max + 1), baselineHpMax)
        ch.hp = {
          max: nextHpMax,
          current: Math.min(nextHpMax, Math.max(0, Math.trunc(ch.hp.current + 1))),
        }
      }

      const manaAttr = getManaAttributeForClass(ch.characterClass)
      const usesMana =
        !isVampireSpecies(ch.species) &&
        (resolveSpeciesTraitRaceKey(ch.species) === 'feerico' ||
          isMagicClassProfile(ch.characterClass, ch.subclass, ch.secondarySubclass))
      if (input.attributeKey === manaAttr && usesMana && ch.mana) {
        const baselineManaMax =
          ch.vitals?.manaRoll != null && Number.isFinite(ch.vitals.manaRoll)
            ? Math.trunc(ch.vitals.manaRoll + nextVal)
            : Math.trunc(ch.mana.max + 1)
        const nextManaMax = Math.max(1, Math.trunc(ch.mana.max + 1), baselineManaMax)
        ch.mana = {
          max: nextManaMax,
          current: Math.min(nextManaMax, Math.max(0, Math.trunc(ch.mana.current + 1))),
        }
      }

      ch.balanceStats = stats
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward',
        title: `Evolução · +1 em ${input.attributeKey} — de ${prevVal} para ${nextVal}`,
      })
    } else if (input.kind === 'aptitude') {
      if (pending.aptitudePoints < 1) {
        throw new ValidationError('Não há pontos de aptidão pendentes para gastar.')
      }
      const key = input.aptitudeKey.trim()
      if (!key || !(OFFICIAL_APTITUDE_KEYS as readonly string[]).includes(key)) {
        throw new ValidationError('Aptidão oficial inválida.')
      }
      const prevVal = Math.max(0, Math.trunc(stats[key] ?? 0))
      if (prevVal >= MAX_APTITUDE_DOTS) {
        throw new ValidationError(`A aptidão já atingiu o teto de ${MAX_APTITUDE_DOTS} pontos.`)
      }
      const nextVal = Math.trunc(prevVal + 1)
      stats[key] = nextVal
      pending.aptitudePoints -= 1
      ch.balanceStats = stats
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward',
        title: `Evolução · +1 ponto de aptidão em ${key} — de ${prevVal} para ${nextVal}`,
      })
    } else if (input.kind === 'primary_subclass') {
      if (ch.level < SUBCLASS_CHOICE_LEVEL) {
        throw new ValidationError(`A 1ª Subclasse só é desbloqueada no nível ${SUBCLASS_CHOICE_LEVEL}.`)
      }
      const chosen = input.subclass.trim()
      if (!chosen) throw new ValidationError('Escolha uma subclasse válida.')
      if (ch.subclass) {
        if (foldLookup(ch.subclass) === foldLookup(chosen)) return ch
        throw new ConflictError('A primeira subclasse já foi escolhida. Outra opção não a substitui.')
      }
      if (!pending.pendingPrimarySubclass) {
        throw new ValidationError('Não há pendência aberta para a primeira subclasse.')
      }
      if (!ch.characterClass) throw new ValidationError('A ficha não tem classe para escolher subclasse.')
      const options = await evaluateSubclassesForCharacter({
        className: ch.characterClass,
        attributes: ch.balanceStats,
        faith: ch.identity?.faith,
        level: ch.level,
      })
      if (options.length === 0) {
        throw new ValidationError('Esta classe não tem subclasses configuradas.')
      }
      const match = options.find((item) => foldLookup(item.name) === foldLookup(chosen))
      if (!match) {
        throw new ValidationError('Essa opção não existe na lista da classe. O direito não foi consumido.')
      }
      if (!match.eligible) {
        throw new ValidationError(
          `Subclasse inelegível: ${match.missingRequirements.join('; ') || 'requisito pendente'}.`,
        )
      }
      ch.subclass = match.name
      pending.pendingPrimarySubclass = false
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward',
        title: `1ª Subclasse escolhida: ${chosen}`,
      })
    } else if (input.kind === 'secondary_subclass') {
      if (ch.level < SECOND_SUBCLASS_CHOICE_LEVEL) {
        throw new ValidationError(
          `A 2ª Subclasse só é desbloqueada no nível ${SECOND_SUBCLASS_CHOICE_LEVEL}.`,
        )
      }
      const chosen = input.subclass.trim()
      if (!chosen) throw new ValidationError('Escolha uma 2ª subclasse válida.')
      if (ch.secondarySubclass) {
        if (foldLookup(ch.secondarySubclass) === foldLookup(chosen)) return ch
        throw new ConflictError('A 2ª subclasse já foi escolhida. Outra opção não a substitui.')
      }
      if (!pending.pendingSecondarySubclass) {
        throw new ValidationError('Não há pendência aberta para a 2ª subclasse.')
      }
      if (ch.subclass && foldLookup(ch.subclass) === foldLookup(chosen)) {
        throw new ValidationError('A 2ª Subclasse deve ser estritamente diferente da 1ª Subclasse.')
      }
      if (ch.characterClass) {
        const options = await evaluateSubclassesForCharacter({
          className: ch.characterClass,
          attributes: ch.balanceStats,
          faith: ch.identity?.faith,
          level: ch.level,
        })
        if (options.length > 0) {
          const match = options.find((item) => foldLookup(item.name) === foldLookup(chosen))
          if (!match) {
            throw new ValidationError('Essa opção não existe na lista da classe. O direito não foi consumido.')
          }
          if (!match.eligible) {
            throw new ValidationError(
              `Subclasse inelegível: ${match.missingRequirements.join('; ') || 'requisito pendente'}.`,
            )
          }
          ch.secondarySubclass = match.name
        } else {
          ch.secondarySubclass = chosen
        }
      } else {
        ch.secondarySubclass = chosen
      }
      pending.pendingSecondarySubclass = false
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward',
        title: `2ª Subclasse escolhida — Nível 10+: ${ch.secondarySubclass}`,
      })
    }

    ch.subclasses = {
      primary: ch.subclass ?? null,
      secondary: ch.secondarySubclass ?? null,
    }
    ch.pendingRewards = pending
    if ((ch.schemaVersion ?? 0) >= CURRENT_CHARACTER_SCHEMA_VERSION) {
      ch.pendingMigrationChoices = computePendingMigrationChoices({
        level: ch.level,
        subclass: ch.subclass,
        identity: ch.identity,
        createdSkills: ch.createdSkills,
      })
    }
    ch.history = nextHistory.slice(0, 100)
    ch.sheetRevision = (ch.sheetRevision ?? 0) + 1
    p.characters[idx] = ch
    await commitProfiles([p])
    return ch
  })
}

/**
 * Etapa 5.2: Remoção estritamente validada de Condições Persistentes pelas 3 vias exclusivas
 * (`ally_skill`, `consumable`, `npc_care`) ou `scene_physical` apenas para estados momentâneos.
 */
export async function removePersistentConditionValidated(params: {
  targetEmail: string
  targetCharacterId: string
  conditionIds?: string[]
  conditionKey?: string
  method: ConditionRemovalMethod
  actorEmail: string
  actorCharacterId?: string
  skillId?: string
  itemId?: string
  npcName?: string
  npcSpecialty?: string
  feeLabel?: string
  sessionId?: string
}): Promise<{
  targetCharacter: ProfileCharacter
  actorCharacter?: ProfileCharacter
  removed: ActiveEffect[]
  removedBy: ConditionRemovalMethod
  consumedItemName?: string
  usedSkillName?: string
}> {
  return runProfileMutation(async () => {
    const targetProfile = getProfile(params.targetEmail)
    const targetChar = targetProfile?.characters.find((c) => c.id === params.targetCharacterId)
    if (!targetProfile || !targetChar) throw new NotFoundError('Personagem alvo não encontrado.')

    const currentEffects = [...(targetChar.effects ?? [])]
    const matched = currentEffects.filter((eff) => {
      if (params.conditionIds?.length) {
        return (
          params.conditionIds.includes(eff.id) ||
          (eff.conditionKey != null && params.conditionIds.includes(eff.conditionKey))
        )
      }
      if (params.conditionKey) {
        return (
          eff.id === params.conditionKey ||
          foldLookup(eff.conditionKey) === foldLookup(params.conditionKey) ||
          foldLookup(eff.name) === foldLookup(params.conditionKey)
        )
      }
      return false
    })

    if (matched.length === 0) {
      throw new NotFoundError('Condição não encontrada na ficha do personagem alvo.')
    }

    const anyPersistent = matched.some((m) => isPersistentCondition(m))
    if (params.method === 'scene_physical' && anyPersistent) {
      throw new ForbiddenError(
        'Condições persistentes não podem ser removidas manualmente — exigem habilidade de aliado, consumível compatível ou atendimento de NPC especialista.',
      )
    }

    const changedProfiles: UserProfile[] = [targetProfile]
    let actorChar: ProfileCharacter | undefined
    let consumedItemName: string | undefined
    let usedSkillName: string | undefined
    let detailText = ''

    if (params.method === 'ally_skill') {
      const actorProfile = getProfile(params.actorEmail)
      actorChar = actorProfile?.characters.find((c) => c.id === params.actorCharacterId)
      if (!actorProfile || !actorChar) {
        throw new NotFoundError('Personagem aliado não encontrado.')
      }
      if (actorChar.id === targetChar.id && params.targetEmail.toLowerCase() === params.actorEmail.toLowerCase()) {
        throw new ForbiddenError('A remoção por habilidade exige a ação de outro jogador ou aliado compatível.')
      }
      const skill = (actorChar.createdSkills ?? []).find((s) => s.id === params.skillId)
      if (!skill) throw new NotFoundError('Habilidade de remoção não encontrada no aliado.')
      const compatible = matched.filter((cond) => skillCanRemoveCondition(skill, cond))
      if (compatible.length === 0) {
        throw new ValidationError(
          `A habilidade "${skill.name}" não é compatível com a condição "${matched[0]!.name}".`,
        )
      }
      const manaCost = Math.max(0, Math.trunc(skill.manaCost ?? 0))
      const bloodCost = Math.max(0, Math.trunc(skill.bloodCost ?? 0))
      if (manaCost > 0) {
        if (!actorChar.mana || actorChar.mana.current < manaCost) {
          throw new ValidationError(`Mana ou Glamour insuficiente em ${actorChar.name} — custo ${manaCost}.`)
        }
        actorChar.mana = {
          ...actorChar.mana,
          current: Math.trunc(actorChar.mana.current - manaCost),
        }
      }
      if (bloodCost > 0) {
        if (!actorChar.blood || actorChar.blood.current < bloodCost) {
          throw new ValidationError(`Pontos de Sangue insuficientes em ${actorChar.name} — custo ${bloodCost}.`)
        }
        actorChar.blood = {
          ...actorChar.blood,
          current: Math.trunc(actorChar.blood.current - bloodCost),
        }
      }
      usedSkillName = skill.name
      detailText = `Removida por habilidade de aliado: ${actorChar.name} usou "${skill.name}".`
      if (actorProfile.email !== targetProfile.email) changedProfiles.push(actorProfile)
    } else if (params.method === 'consumable') {
      const holderProfile = getProfile(params.actorEmail)
      const holderChar = params.actorCharacterId
        ? holderProfile?.characters.find((c) => c.id === params.actorCharacterId)
        : targetChar
      if (!holderProfile || !holderChar) {
        throw new NotFoundError('Personagem portador do consumível não encontrado.')
      }
      const item = (holderChar.inventory ?? []).find((i) => i.id === params.itemId)
      if (!item) throw new NotFoundError('Item consumível não encontrado no inventário.')
      const compatible = matched.filter((cond) => itemCanRemoveCondition(item, cond))
      if (compatible.length === 0) {
        throw new ValidationError(
          `O item "${item.name}" não remove a condição "${matched[0]!.name}".`,
        )
      }
      const res = consumeOneInventoryUnit(holderChar.inventory, item.id)
      if (!res.consumed) throw new ValidationError('Não foi possível consumir o item selecionado.')
      holderChar.inventory = res.next
      consumedItemName = res.consumed.name
      actorChar = holderChar
      detailText = `Removida por consumível: ${res.consumed.name} (usado por ${holderChar.name}).`
      if (holderProfile.email !== targetProfile.email) changedProfiles.push(holderProfile)
    } else if (params.method === 'npc_care') {
      const npcLabel = params.npcName?.trim() || 'NPC Especialista'
      const specLabel = params.npcSpecialty?.trim() ? ` (${params.npcSpecialty.trim()})` : ''
      const fee = params.feeLabel?.trim() ? ` · Oferenda/Custo: ${params.feeLabel.trim()}` : ''
      detailText = `Atendimento / Purificação por ${npcLabel}${specLabel}${fee}.`
    } else {
      detailText = 'Estado momentâneo de cena encerrado.'
    }

    const removedIds = new Set(matched.map((m) => m.id))
    targetChar.effects = currentEffects.filter((e) => !removedIds.has(e.id))
    targetChar.activeConditions = [...targetChar.effects]
    targetChar.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'condition' as const,
        title: `Condição removida — ${params.method}: ${matched.map((m) => m.name).join(', ')}`,
        detail: detailText,
        sessionId: params.sessionId,
      },
      ...(targetChar.history ?? []),
    ].slice(0, 100)
    targetChar.sheetRevision = (targetChar.sheetRevision ?? 0) + 1

    await commitProfiles(changedProfiles)
    return {
      targetCharacter: targetChar,
      actorCharacter: actorChar,
      removed: matched,
      removedBy: params.method,
      consumedItemName,
      usedSkillName,
    }
  })
}

export async function applyNpcCareOnCharacter(params: {
  email: string
  characterId: string
  healBy: number
  removeEffectIds: string[]
  favor?: ChurchFavor | null
  historyDetail: string
  sessionId?: string
}): Promise<{ hpCurrent: number; hpMax: number; removed: ActiveEffect[]; favor: ChurchFavor | null }> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem alvo não encontrado.')
    if (Math.trunc(character.hp.current) <= 0) {
      throw new ValidationError('O atendimento comum não restaura um personagem morto.')
    }
    const max = Math.max(1, Math.trunc(character.hp.max))
    const current = Math.max(0, Math.trunc(character.hp.current))
    const missing = Math.max(0, max - current)
    const healBy = Math.max(0, Math.trunc(params.healBy))
    const nextHp = Math.min(max, current + Math.min(missing, healBy))
    const effects = [...(character.effects ?? [])]
    const removeIds = new Set(params.removeEffectIds)
    const removed = effects.filter((effect) => removeIds.has(effect.id))
    if (removed.length !== removeIds.size) {
      throw new ValidationError('Uma condição selecionada não está mais na ficha.')
    }
    if (nextHp === current && removed.length === 0 && !params.favor) {
      throw new ValidationError('Não há HP nem condição tratável neste atendimento.')
    }
    character.hp = { current: nextHp, max }
    if (removed.length) {
      const gone = new Set(removed.map((effect) => effect.id))
      character.effects = effects.filter((effect) => !gone.has(effect.id))
      character.activeConditions = [...character.effects]
    }
    let storedFavor: ChurchFavor | null = null
    if (params.favor) {
      const favors = [...(character.churchFavors ?? [])]
      const same = favors.find((favor) => favor.operationId && favor.operationId === params.favor?.operationId)
      if (same) storedFavor = same
      else {
        favors.unshift(params.favor)
        character.churchFavors = favors.slice(0, 40)
        storedFavor = params.favor
      }
    }
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'condition' as const,
        title: 'Atendimento por NPC',
        detail: params.historyDetail,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { hpCurrent: nextHp, hpMax: max, removed, favor: storedFavor }
  })
}

export async function restoreNpcCareSnapshot(params: {
  email: string
  characterId: string
  hp: { current: number; max: number }
  effects: ActiveEffect[] | undefined
  churchFavors: ChurchFavor[] | undefined
  history: ProfileCharacter['history']
  sheetRevision: number | undefined
}): Promise<void> {
  await runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) return
    character.hp = { ...params.hp }
    character.effects = params.effects ? params.effects.map((effect) => ({ ...effect })) : undefined
    character.activeConditions = character.effects ? [...character.effects] : undefined
    character.churchFavors = params.churchFavors ? params.churchFavors.map((favor) => ({ ...favor })) : undefined
    character.history = params.history
    character.sheetRevision = params.sheetRevision
    await commitProfiles([profile])
  })
}

export async function settleChurchFavor(params: {
  email: string
  characterId: string
  favorId: string
}): Promise<ChurchFavor> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const favor = (character.churchFavors ?? []).find((row) => row.id === params.favorId)
    if (!favor) throw new NotFoundError('Favor não encontrado.')
    favor.status = 'settled'
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { ...favor }
  })
}

export async function adjustCharacterHp(params: {
  email: string
  characterId: string
  delta: number
  reason: string
  sessionId?: string
}): Promise<{ hpCurrent: number; hpMax: number } | null> {
  return runProfileMutation(async () => {
    const p = getProfile(params.email)
    const ch = p?.characters.find((c) => c.id === params.characterId)
    if (!p || !ch) return null
    const d = Math.trunc(params.delta)
    const max = Math.max(1, Math.trunc(ch.hp.max))
    const nextCur = Math.max(0, Math.min(max, Math.trunc(ch.hp.current) + d))
    ch.hp = { current: nextCur, max }
    ch.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: params.reason,
        detail: `HP ${nextCur} de ${max}`,
        sessionId: params.sessionId,
      },
      ...(ch.history ?? []),
    ].slice(0, 100)
    ch.sheetRevision = (ch.sheetRevision ?? 0) + 1
    await commitProfiles([p])
    return { hpCurrent: nextCur, hpMax: max }
  })
}

function resolveWalletCharacter(p: UserProfile, characterId?: string | null): ProfileCharacter | null {
  if (characterId) {
    return p.characters.find((c) => c.id === characterId) ?? null
  }
  return p.characters.find((c) => c.isPrimary) ?? p.characters[0] ?? null
}

function ensureCharWalletStruct(ch: ProfileCharacter): CharacterWallet {
  const cur: CharacterWallet = {
    gold: Math.max(0, Math.floor(ch.wallet?.gold ?? 0)),
    silver: Math.max(0, Math.floor(ch.wallet?.silver ?? 0)),
    bronze: Math.max(0, Math.floor(ch.wallet?.bronze ?? 0)),
    bloodCoins: Math.max(0, Math.floor(ch.wallet?.bloodCoins ?? 0)),
    sealedContracts: Math.max(0, Math.floor(ch.wallet?.sealedContracts ?? 0)),
    faeFavors: Math.max(0, Math.floor(ch.wallet?.faeFavors ?? 0)),
  }
  ch.wallet = cur
  if (!Array.isArray(ch.walletLedger)) ch.walletLedger = []
  return cur
}

export function seedCharacterWalletIfUninitializedInMemory(
  email: string,
  characterId: string | null | undefined,
  legacyMirror: { gold: number; silver: number; copper: number } | null | undefined,
): void {
  const p = getProfile(email)
  if (!p) return
  const ch = resolveWalletCharacter(p, characterId)
  if (!ch) return
  const w = ensureCharWalletStruct(ch)
  const hasAny =
    w.gold > 0 || w.silver > 0 || w.bronze > 0 || (ch.walletLedger?.length ?? 0) > 0
  if (!hasAny && legacyMirror) {
    const legacyTotal = totalBronzeFromCoins({
      gold: legacyMirror.gold,
      silver: legacyMirror.silver,
      bronze: legacyMirror.copper,
    })
    if (legacyTotal > 0) {
      ch.wallet = {
        ...w,
        gold: Math.max(0, Math.floor(legacyMirror.gold)),
        silver: Math.max(0, Math.floor(legacyMirror.silver)),
        bronze: Math.max(0, Math.floor(legacyMirror.copper)),
      }
      ch.walletLedger = [
        {
          id: randomUUID(),
          at: new Date().toISOString(),
          kind: 'migration' as const,
          coin: 'bronze' as const,
          amount: legacyTotal,
          label: 'Saldo migrado para a carteira do personagem',
        },
        ...(ch.walletLedger ?? []),
      ].slice(0, 120)
    }
  }
}

export function foldCharacterCoins(w: { gold: number; silver: number; bronze: number }): string | null {
  const notes: string[] = []
  const bronzeGroups = Math.floor(w.bronze / 100)
  if (bronzeGroups > 0) {
    const bronzeSpent = bronzeGroups * 100
    w.bronze -= bronzeSpent
    w.silver += bronzeGroups
    notes.push(`${bronzeSpent} Bronze convertidos em ${bronzeGroups} Prata`)
  }
  const silverGroups = Math.floor(w.silver / 500)
  if (silverGroups > 0) {
    const silverSpent = silverGroups * 500
    w.silver -= silverSpent
    w.gold += silverGroups
    notes.push(`${silverSpent} Prata convertidos em ${silverGroups} Ouro`)
  }
  if (!notes.length) return null
  return `${notes.join('. ')}. Saldo atual de ${w.gold} Ouro, ${w.silver} Prata e ${w.bronze} Bronze.`
}

export function adjustCharacterWalletCoinInMemory(
  email: string,
  characterId: string | null | undefined,
  coin: 'gold' | 'silver' | 'copper',
  delta: number,
  label: string,
): { ok: true; wallet: CharacterWallet; conversionNotice?: string } | { ok: false; error: string } {
  const p = getProfile(email)
  if (!p) return { ok: true, wallet: { gold: 0, silver: 0, bronze: 0, bloodCoins: 0, sealedContracts: 0, faeFavors: 0 } }
  const ch = resolveWalletCharacter(p, characterId)
  if (!ch) return { ok: true, wallet: { gold: 0, silver: 0, bronze: 0, bloodCoins: 0, sealedContracts: 0, faeFavors: 0 } }
  const w = ensureCharWalletStruct(ch)
  const walletCoin = (coin === 'copper' ? 'bronze' : coin) as 'gold' | 'silver' | 'bronze'
  const intDelta = Math.trunc(delta)
  if (intDelta === 0) return { ok: true, wallet: { ...w } }
  if (intDelta > 0) {
    w[walletCoin] += intDelta
    const notice = foldCharacterCoins(w)
    if (notice) w.lastConversionNotice = notice
    const at = new Date().toISOString()
    ch.walletLedger = [
      ...(notice
        ? [
            {
              id: randomUUID(),
              at,
              kind: 'credit' as const,
              coin: walletCoin,
              amount: 0,
              label: notice,
            },
          ]
        : []),
      {
        id: randomUUID(),
        at,
        kind: 'credit' as const,
        coin: walletCoin,
        amount: intDelta,
        label,
      },
      ...(ch.walletLedger ?? []),
    ].slice(0, 120)
    return { ok: true, wallet: { ...w }, ...(notice ? { conversionNotice: notice } : {}) }
  }
  const costAmount = Math.abs(intDelta)
  const res = subtractCoinsWithChange(w, { [walletCoin]: costAmount })
  if (!res.ok) {
    return { ok: false, error: 'Saldo insuficiente de moedas nesta ficha.' }
  }
  w.gold = res.gold
  w.silver = res.silver
  w.bronze = res.bronze
  ch.walletLedger = [
    {
      id: randomUUID(),
      at: new Date().toISOString(),
      kind: 'debit' as const,
      coin: walletCoin,
      amount: costAmount,
      label,
    },
    ...(ch.walletLedger ?? []),
  ].slice(0, 120)
  return { ok: true, wallet: { ...w } }
}

export function debitCharacterWalletPartsInMemory(
  email: string,
  characterId: string | null | undefined,
  parts: ReadonlyArray<{ coin: 'gold' | 'silver' | 'copper'; amount: number }>,
  label: string,
  legacyMirror?: { gold: number; silver: number; copper: number } | null,
): { ok: true; wallet: CharacterWallet } | { ok: false; error: string } {
  const p = getProfile(email)
  if (!p) return { ok: false, error: 'Perfil do personagem não encontrado.' }
  const ch = resolveWalletCharacter(p, characterId)
  if (!ch) return { ok: false, error: 'Personagem não encontrado para pagamento.' }
  seedCharacterWalletIfUninitializedInMemory(email, ch.id, legacyMirror)
  const w = ensureCharWalletStruct(ch)
  const cost = {
    gold: Math.max(0, Math.floor(parts.find((x) => x.coin === 'gold')?.amount ?? 0)),
    silver: Math.max(0, Math.floor(parts.find((x) => x.coin === 'silver')?.amount ?? 0)),
    bronze: Math.max(0, Math.floor(parts.find((x) => x.coin === 'copper')?.amount ?? 0)),
  }
  const sub = subtractCoinsWithChange(w, cost)
  if (!sub.ok) {
    return { ok: false, error: 'Saldo insuficiente de moedas — 100 Bronze valem 1 Prata e 500 Prata valem 1 Ouro.' }
  }
  w.gold = sub.gold
  w.silver = sub.silver
  w.bronze = sub.bronze
  const totalCostBronze = totalBronzeFromCoins(cost)
  if (totalCostBronze > 0) {
    const ledgerCoin = (cost.gold > 0 ? 'gold' : cost.silver > 0 ? 'silver' : 'bronze') as 'gold' | 'silver' | 'bronze'
    ch.walletLedger = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'debit' as const,
        coin: ledgerCoin,
        amount: cost.gold > 0 ? cost.gold : cost.silver > 0 ? cost.silver : cost.bronze,
        label,
      },
      ...(ch.walletLedger ?? []),
    ].slice(0, 120)
  }
  return { ok: true, wallet: { ...w } }
}

export async function commitProfileIfExists(email: string): Promise<void> {
  const p = getProfile(email)
  if (!p) return
  await commitProfiles([p])
}

export function getCharacterWalletSnapshot(
  email: string,
  characterId?: string | null,
): CharacterWallet | null {
  const p = getProfile(email)
  if (!p) return null
  const ch = resolveWalletCharacter(p, characterId)
  if (!ch?.wallet) return null
  return { ...ch.wallet }
}

export async function transferCharacterInheritance(params: {
  email: string
  deadCharacterId: string
  replacementCharacterId: string
  sessionId: string
}): Promise<{
  deadCharacter: ProfileCharacter
  replacementCharacter: ProfileCharacter
  transferredItemsCount: number
  transferredWallet: CharacterWallet
}> {
  return runProfileMutation(async () => {
    const p = getProfile(params.email)
    if (!p) throw new NotFoundError('Perfil não encontrado.')
    const deadIdx = p.characters.findIndex((c) => c.id === params.deadCharacterId)
    const nextIdx = p.characters.findIndex((c) => c.id === params.replacementCharacterId)
    if (deadIdx < 0 || nextIdx < 0) {
      throw new NotFoundError('Personagem de origem ou substituto não encontrado.')
    }
    if (deadIdx === nextIdx) {
      throw new ValidationError('Escolha um personagem diferente para substituir o que caiu na sessão.')
    }
    const deadChar = p.characters[deadIdx]!
    const nextChar = p.characters[nextIdx]!
    // Idempotência (Seção 15): repetir confirmação de sucessão devolve o resultado sem duplicar moedas ou itens.
    if (deadChar.deceased && deadChar.successorCharacterId === nextChar.id) {
      return {
        deadCharacter: deadChar,
        replacementCharacter: nextChar,
        transferredItemsCount: 0,
        transferredWallet: { gold: 0, silver: 0, bronze: 0, bloodCoins: 0, sealedContracts: 0, faeFavors: 0 },
      }
    }
    if (deadChar.deceased) {
      throw new ConflictError('Este personagem já foi encerrado e teve seu espólio transferido.')
    }
    if (deadChar.hp.current > 0) {
      throw new ConflictError('A transferência automática por morte só ocorre quando o personagem atual está com 0 de HP.')
    }
    if (nextChar.deceased || nextChar.hp.current <= 0) {
      throw new ValidationError('Escolha um personagem substituto vivo — HP acima de 0.')
    }

    const deadInventory = [...(deadChar.inventory ?? [])]
    const transferredItems = deadInventory.map((item) => ({
      ...item,
      equipped: false,
      description: item.description
        ? `${item.description} — Herdado de ${deadChar.name}`
        : `Herdado de ${deadChar.name}`,
    }))
    nextChar.inventory = [...(nextChar.inventory ?? []), ...transferredItems]
    deadChar.inventory = []

    const deadWallet = ensureCharWalletStruct(deadChar)
    const nextWallet = ensureCharWalletStruct(nextChar)
    const transferredWallet: CharacterWallet = { ...deadWallet }

    nextWallet.gold += deadWallet.gold
    nextWallet.silver += deadWallet.silver
    nextWallet.bronze += deadWallet.bronze
    nextWallet.bloodCoins += deadWallet.bloodCoins
    nextWallet.sealedContracts += deadWallet.sealedContracts
    nextWallet.faeFavors += deadWallet.faeFavors

    deadWallet.gold = 0
    deadWallet.silver = 0
    deadWallet.bronze = 0
    deadWallet.bloodCoins = 0
    deadWallet.sealedContracts = 0
    deadWallet.faeFavors = 0

    // Transferir favores abertos à igreja (pendências narrativas)
    const openFavors = (deadChar.churchFavors ?? []).filter((f) => f.status === 'open')
    if (openFavors.length > 0) {
      const existingIds = new Set((nextChar.churchFavors ?? []).map((f) => f.id))
      nextChar.churchFavors = [
        ...openFavors.filter((f) => !existingIds.has(f.id)),
        ...(nextChar.churchFavors ?? []),
      ]
      deadChar.churchFavors = (deadChar.churchFavors ?? []).map((f) =>
        f.status === 'open' ? { ...f, status: 'settled' as const } : f,
      )
    }

    const totalTransferredBronze = totalBronzeFromCoins(transferredWallet)
    const nowIso = new Date().toISOString()
    if (totalTransferredBronze > 0) {
      nextChar.walletLedger = [
        {
          id: randomUUID(),
          at: nowIso,
          kind: 'migration' as const,
          coin: 'bronze' as const,
          amount: totalTransferredBronze,
          label: `Herança de moedas de ${deadChar.name}`,
        },
        ...(nextChar.walletLedger ?? []),
      ].slice(0, 120)
      deadChar.walletLedger = [
        {
          id: randomUUID(),
          at: nowIso,
          kind: 'migration' as const,
          coin: 'bronze' as const,
          amount: totalTransferredBronze,
          label: `Espólio transferido para ${nextChar.name}`,
        },
        ...(deadChar.walletLedger ?? []),
      ].slice(0, 120)
    }

    const summary = `${nextChar.name} assumiu o lugar de ${deadChar.name}, herdando ${transferredItems.length} itens e todo o espólio de moedas.`
    deadChar.deceased = true
    deadChar.deathSessionId = params.sessionId
    deadChar.deathDate = nowIso
    deadChar.successorCharacterId = nextChar.id
    deadChar.successorCharacterName = nextChar.name
    deadChar.inheritanceSummary = summary
    deadChar.isPrimary = false
    nextChar.predecessorCharacterId = deadChar.id
    nextChar.inheritanceSummary = summary
    if (!p.characters.some((c) => !c.deceased && c.isPrimary)) {
      nextChar.isPrimary = true
    }
    deadChar.history = [
      {
        id: randomUUID(),
        at: nowIso,
        kind: 'session' as const,
        title: `${deadChar.name} tombou na sessão — espólio entregue a ${nextChar.name}`,
        sessionId: params.sessionId,
      },
      ...(deadChar.history ?? []),
    ].slice(0, 100)
    nextChar.history = [
      {
        id: randomUUID(),
        at: nowIso,
        kind: 'session' as const,
        title: summary,
        sessionId: params.sessionId,
      },
      ...(nextChar.history ?? []),
    ].slice(0, 100)

    deadChar.sheetRevision = (deadChar.sheetRevision ?? 0) + 1
    nextChar.sheetRevision = (nextChar.sheetRevision ?? 0) + 1
    await commitProfiles([p])
    return {
      deadCharacter: deadChar,
      replacementCharacter: nextChar,
      transferredItemsCount: transferredItems.length,
      transferredWallet,
    }
  })
}

export type MaterialReservationRequest = {
  inventoryItemId: string
  quantity: number
}

export type ReservedMaterialSnapshot = {
  inventoryItemId: string
  sourceEntityId?: string
  name: string
  quantity: number
}

export async function reserveCharacterMaterialsForOrder(params: {
  email: string
  characterId: string
  items: MaterialReservationRequest[]
}): Promise<{ character: ProfileCharacter; reserved: ReservedMaterialSnapshot[] }> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const merged = new Map<string, number>()
    for (const req of params.items) {
      const qty = Math.floor(req.quantity)
      if (!req.inventoryItemId || !Number.isInteger(qty) || qty <= 0) {
        throw new ValidationError('Quantidade inválida de insumo para reserva.')
      }
      merged.set(req.inventoryItemId, (merged.get(req.inventoryItemId) ?? 0) + qty)
    }

    const snapshots: ReservedMaterialSnapshot[] = []
    for (const [itemId, needQty] of merged.entries()) {
      const invItem = (character.inventory ?? []).find((i) => i.id === itemId)
      if (!invItem) throw new ValidationError('Insumo selecionado não está mais na bolsa.')
      if (invItem.missionProtected) {
        throw new ValidationError(`"${invItem.name}" é um item de missão protegido e não pode ser usado em fabricação.`)
      }
      const totalQty = Math.max(0, Math.floor(invItem.quantity ?? 1))
      const alreadyReserved = Math.max(0, Math.floor(invItem.reservedQuantity ?? 0))
      const available = totalQty - alreadyReserved
      if (available < needQty) {
        throw new ValidationError(
          `Quantidade disponível insuficiente de "${invItem.name}" (${available} livre, precisa de ${needQty}).`,
        )
      }
      snapshots.push({
        inventoryItemId: invItem.id,
        sourceEntityId: invItem.sourceEntityId,
        name: invItem.name,
        quantity: needQty,
      })
    }

    for (const snap of snapshots) {
      const invItem = character.inventory.find((i) => i.id === snap.inventoryItemId)!
      invItem.reservedQuantity = Math.max(0, Math.floor(invItem.reservedQuantity ?? 0)) + snap.quantity
    }

    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, reserved: snapshots }
  })
}

export async function releaseCharacterMaterialsForOrder(params: {
  email: string
  characterId: string
  reserved: ReservedMaterialSnapshot[]
}): Promise<ProfileCharacter | null> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) return null
    for (const snap of params.reserved) {
      const invItem = (character.inventory ?? []).find((i) => i.id === snap.inventoryItemId)
      if (!invItem) continue
      const nextReserved = Math.max(0, Math.floor(invItem.reservedQuantity ?? 0) - Math.floor(snap.quantity))
      if (nextReserved > 0) invItem.reservedQuantity = nextReserved
      else delete invItem.reservedQuantity
    }
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return character
  })
}

export async function consumeCharacterReservedMaterials(params: {
  email: string
  characterId: string
  reserved: ReservedMaterialSnapshot[]
}): Promise<ProfileCharacter | null> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) return null
    const nextInv = [...(character.inventory ?? [])]
    for (const snap of params.reserved) {
      const idx = nextInv.findIndex((i) => i.id === snap.inventoryItemId)
      if (idx < 0) continue
      const item = { ...nextInv[idx]! }
      const total = Math.max(0, Math.floor(item.quantity ?? 1))
      const res = Math.max(0, Math.floor(item.reservedQuantity ?? 0))
      const qtyToConsume = Math.max(0, Math.floor(snap.quantity))
      const nextTotal = Math.max(0, total - qtyToConsume)
      const nextRes = Math.max(0, Math.min(nextTotal, res - qtyToConsume))
      if (nextTotal <= 0) {
        nextInv.splice(idx, 1)
      } else {
        item.quantity = nextTotal
        if (nextRes > 0) item.reservedQuantity = nextRes
        else delete item.reservedQuantity
        nextInv[idx] = item
      }
    }
    character.inventory = nextInv
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return character
  })
}

export async function deliverCraftedItemToCharacter(params: {
  email: string
  characterId: string
  item: Omit<CharacterInventoryItem, 'id'>
  grantKnowledgeCraftKey?: string | null
  historyTitle: string
  historyDetail?: string
  sessionId?: string
}): Promise<{ character: ProfileCharacter; item: CharacterInventoryItem }> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const capacity = Math.max(1, Number(character.carryCapacityKg ?? 28))
    const currentWeight = (character.inventory ?? []).reduce(
      (sum, row) => sum + Number(row.weightKg ?? 0) * Math.max(1, Math.floor(row.quantity ?? 1)),
      0,
    )
    const incomingWeight = Number(params.item.weightKg ?? 0) * Math.max(1, Math.floor(params.item.quantity ?? 1))
    if (currentWeight + incomingWeight > capacity + 0.001) {
      throw new ConflictError(
        `Capacidade da bolsa insuficiente (${currentWeight.toFixed(1)} de ${capacity.toFixed(1)} kg; item pesa ${incomingWeight.toFixed(1)} kg). O pedido permanece Pronto para retirada.`,
      )
    }

    const created: CharacterInventoryItem = {
      ...params.item,
      id: randomUUID(),
      equipped: false,
      status: params.item.status ?? 'ok',
    }
    character.inventory = [created, ...(character.inventory ?? [])]

    if (params.grantKnowledgeCraftKey) {
      const targetKey = normalizeCraftExactKey(params.grantKnowledgeCraftKey)
      const specs = [...(character.identity?.craftSpecializations ?? [])]
      const idx = specs.findIndex(
        (s) =>
          normalizeCraftExactKey(s.craftKey) === targetKey ||
          normalizeCraftExactKey(s.craftName) === targetKey,
      )
      if (idx >= 0) {
        const cur = specs[idx]!
        specs[idx] = {
          ...cur,
          knowledgePoints: Math.floor(cur.knowledgePoints ?? 0) + 1,
        }
        character.identity = { ...character.identity, craftSpecializations: specs }
      }
    }

    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: params.historyTitle,
        detail: params.historyDetail,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, item: created }
  })
}

/**
 * Concede recompensa de marco de Estudo dos Caçadores de forma atômica e 100% idempotente.
 * - Usa `grantKey` único por campanha + personagem + estudo + marco (inclusive em novas sessões).
 * - Se o personagem possui a aptidão relacionada (> 0 e < 5), aplica nela.
 * - Se não possui a aptidão relacionada (0), aplica no atributo fallback (`raciocinio` padrão, ou `percepcao`/`inteligencia`).
 * - Chave desconhecida ou teto atingido fica em `pending_review` sem gerar ponto extra nem recompensa genérica.
 */
export async function applyHunterStudyRewardToCharacter(params: {
  email: string
  characterId: string
  grantKey: string
  studyId: string
  milestoneId: string
  orderKey: string
  targetLabel: string
  pointsAmount: number
  relatedAptitudeKey?: string | null
  fallbackAttributeKey?: string | null
  sessionId?: string
  approvedBy: string
}): Promise<{ character: ProfileCharacter; grant: CharacterStudyGrant; replayed: boolean }> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')

    const existingGrants = character.studyGrants ?? []
    const already = existingGrants.find((g) => g.grantKey === params.grantKey)
    if (already) {
      return { character, grant: already, replayed: true }
    }

    const deltaRequested = Math.max(1, Math.min(5, Math.floor(params.pointsAmount || 1)))
    const stats: Record<string, number> = { ...(character.balanceStats ?? {}) }
    const nowIso = new Date().toISOString()

    const allowedAptitudes = new Set<string>(OFFICIAL_APTITUDE_KEYS as readonly string[])
    for (const ref of listEffectiveReference('aptitude', { includeProposed: true })) {
      if (ref.itemKey) allowedAptitudes.add(ref.itemKey)
    }
    const allowedFallbacks = new Set<string>(HUNTER_FALLBACK_ATTRIBUTE_KEYS as readonly string[])
    const fallbackKey = params.fallbackAttributeKey?.trim() || 'raciocinio'

    const rawAptKey = params.relatedAptitudeKey?.trim() || null
    let targetKind: 'aptitude' | 'attribute' = 'attribute'
    let targetKey = fallbackKey
    let status: 'applied' | 'pending_review' = 'applied'
    let reason: string | undefined
    let beforeValue = 0
    let deltaApplied = 0
    let afterValue = 0

    if (rawAptKey) {
      const normalizedApt = normalizeCraftCompetenceKey(rawAptKey)
      const resolvedAptKey = allowedAptitudes.has(rawAptKey)
        ? rawAptKey
        : allowedAptitudes.has(normalizedApt)
          ? normalizedApt
          : null

      if (!resolvedAptKey) {
        targetKind = 'aptitude'
        targetKey = rawAptKey
        status = 'pending_review'
        reason = `Identificador de aptidão desconhecido: "${rawAptKey}". Revisão do narrador necessária.`
      } else {
        const curApt = Math.max(0, Math.floor(Number(stats[resolvedAptKey] ?? 0)))
        if (curApt > 0) {
          targetKind = 'aptitude'
          targetKey = resolvedAptKey
          beforeValue = curApt
          if (curApt + deltaRequested > MAX_APTITUDE_DOTS) {
            status = 'pending_review'
            afterValue = curApt
            reason = `Aptidão "${resolvedAptKey}" já atingiu ou ultrapassaria o teto (${curApt}/${MAX_APTITUDE_DOTS}). Mantida para revisão.`
          } else {
            deltaApplied = deltaRequested
            afterValue = curApt + deltaApplied
            stats[resolvedAptKey] = afterValue
          }
        } else {
          // Aptidão ausente na ficha -> aplica no atributo configurado (raciocinio por padrão)
          targetKind = 'attribute'
          targetKey = fallbackKey
          if (!allowedFallbacks.has(fallbackKey)) {
            status = 'pending_review'
            reason = `Atributo alternativo inválido: "${fallbackKey}". Use raciocinio, percepcao ou inteligencia.`
          } else {
            const curAttr = Math.max(0, Math.floor(Number(stats[fallbackKey] ?? 0)))
            beforeValue = curAttr
            const attrCap = 10
            if (curAttr + deltaRequested > attrCap) {
              status = 'pending_review'
              afterValue = curAttr
              reason = `Atributo "${fallbackKey}" atingiu o teto (${curAttr}/${attrCap}). Mantido para revisão.`
            } else {
              deltaApplied = deltaRequested
              afterValue = curAttr + deltaApplied
              stats[fallbackKey] = afterValue
            }
          }
        }
      }
    } else {
      targetKind = 'attribute'
      targetKey = fallbackKey
      if (!allowedFallbacks.has(fallbackKey)) {
        status = 'pending_review'
        reason = `Atributo alternativo inválido: "${fallbackKey}". Use raciocinio, percepcao ou inteligencia.`
      } else {
        const curAttr = Math.max(0, Math.floor(Number(stats[fallbackKey] ?? 0)))
        beforeValue = curAttr
        const attrCap = 10
        if (curAttr + deltaRequested > attrCap) {
          status = 'pending_review'
          afterValue = curAttr
          reason = `Atributo "${fallbackKey}" atingiu o teto (${curAttr}/${attrCap}). Mantido para revisão.`
        } else {
          deltaApplied = deltaRequested
          afterValue = curAttr + deltaApplied
          stats[fallbackKey] = afterValue
        }
      }
    }

    const grant: CharacterStudyGrant = {
      id: randomUUID(),
      grantKey: params.grantKey,
      studyId: params.studyId,
      milestoneId: params.milestoneId,
      orderKey: params.orderKey,
      targetLabel: params.targetLabel,
      targetKind,
      targetKey,
      beforeValue,
      delta: deltaApplied,
      afterValue,
      status,
      ...(reason ? { reason } : {}),
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      approvedBy: params.approvedBy,
      approvedAt: nowIso,
    }

    if (status === 'applied') {
      character.balanceStats = stats
    }
    character.studyGrants = [grant, ...existingGrants].slice(0, 200)
    character.history = [
      {
        id: randomUUID(),
        at: nowIso,
        kind: 'reward' as const,
        title:
          status === 'applied'
            ? `Estudo de Caçador · ${params.targetLabel}: +${deltaApplied} em ${targetKey}`
            : `Estudo de Caçador pendente de revisão · ${params.targetLabel}`,
        detail:
          status === 'applied'
            ? `Marco ${params.milestoneId} validado por ${params.approvedBy} (${beforeValue} → ${afterValue}).`
            : reason,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, grant, replayed: false }
  })
}

const NARRATOR_ADJUSTABLE_STAT_KEYS: Record<string, { label: string; min: number; max: number }> = {
  humanidade: { label: 'Humanidade', min: 0, max: 10 },
  consciencia: { label: 'Consciência / Convicção', min: 0, max: 5 },
  autocontrole: { label: 'Autocontrole / Instinto', min: 0, max: 5 },
  coragem: { label: 'Coragem', min: 0, max: 5 },
  nobreza: { label: 'Nobreza', min: 0, max: 5 },
  esperteza: { label: 'Esperteza', min: 0, max: 5 },
  recursos: { label: 'Recursos', min: 0, max: 5 },
  refugio: { label: 'Refúgio', min: 0, max: 5 },
  dominio: { label: 'Domínio', min: 0, max: 5 },
  aliados: { label: 'Aliados', min: 0, max: 5 },
  contatos: { label: 'Contatos', min: 0, max: 5 },
  influencia: { label: 'Influência', min: 0, max: 5 },
  reputacao: { label: 'Reputação', min: 0, max: 5 },
  mentor: { label: 'Mentor', min: 0, max: 5 },
  criados: { label: 'Séquito', min: 0, max: 5 },
}

/**
 * Seção 13: permite ao narrador ajustar Virtudes, Humanidade e Antecedentes do personagem sentado,
 * com motivo obrigatório, log antes/depois e sem abrir edição ao jogador.
 */
export async function adjustCharacterNarratorStats(params: {
  email: string
  characterId: string
  updates: Record<string, number>
  reason: string
  actorEmail: string
  sessionId?: string
}): Promise<{ character: ProfileCharacter; summary: string; changes: Array<{ key: string; label: string; before: number; after: number }> }> {
  const cleanReason = params.reason.trim()
  if (!cleanReason) {
    throw new ValidationError('Informe o motivo do ajuste de Virtudes, Humanidade ou Antecedentes.')
  }
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    if (character.deceased) {
      throw new ConflictError('Personagem morto está em modo de leitura e não pode ser alterado.')
    }

    const stats: Record<string, number> = { ...(character.balanceStats ?? {}) }
    const changes: Array<{ key: string; label: string; before: number; after: number }> = []
    for (const [key, rawVal] of Object.entries(params.updates)) {
      const rule = NARRATOR_ADJUSTABLE_STAT_KEYS[key]
      if (!rule) {
        throw new ValidationError(`Campo não permitido neste ajuste: ${key}.`)
      }
      const nextVal = Math.max(rule.min, Math.min(rule.max, Math.trunc(Number(rawVal))))
      const prevVal = Math.max(rule.min, Math.min(rule.max, Math.trunc(Number(stats[key] ?? 0))))
      if (nextVal !== prevVal) {
        stats[key] = nextVal
        changes.push({ key, label: rule.label, before: prevVal, after: nextVal })
      }
    }
    if (changes.length === 0) {
      return { character, summary: 'Nenhuma alteração aplicada.', changes: [] }
    }

    character.balanceStats = stats
    const changesText = changes.map((c) => `${c.label}: ${c.before} → ${c.after}`).join(' · ')
    const summary = `Ajuste do narrador em ${character.name} (${changesText}) — Motivo: ${cleanReason}`
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: changes.some((c) => c.key === 'humanidade') ? ('humanity' as const) : ('session' as const),
        title: `Ajuste do narrador · ${changesText}`,
        detail: `Motivo: ${cleanReason}`,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, summary, changes }
  })
}

/**
 * Seções 13 & 14: executa dano de HP ou ativação de habilidade na mesa ativa sob validação do servidor.
 * Impede conversão de Mana em Sangue e cobrança de Glamour na Essência dos Sonhos.
 */
export async function executeSessionVitalOrSkillAction(params: {
  email: string
  characterId: string
  sessionId: string
  action: 'damage' | 'activate_skill'
  damageAmount?: number
  skillId?: string
}): Promise<{ character: ProfileCharacter; summary: string; detail?: string }> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    if (character.deceased || character.hp.current <= 0) {
      throw new ConflictError('Personagem incapacitado ou morto não pode executar ações na mesa.')
    }

    if (params.action === 'damage') {
      const dmg = Math.max(0, Math.floor(params.damageAmount ?? 0))
      if (dmg <= 0) throw new ValidationError('Informe uma quantidade positiva de dano.')
      const prevHp = Math.floor(character.hp.current)
      const nextHp = Math.max(0, prevHp - dmg)
      character.hp = { current: nextHp, max: Math.floor(character.hp.max) }
      const summary = `${character.name} sofreu ${dmg} de dano — HP ${nextHp} de ${character.hp.max}`
      character.history = [
        {
          id: randomUUID(),
          at: new Date().toISOString(),
          kind: 'session' as const,
          title: summary,
          sessionId: params.sessionId,
        },
        ...(character.history ?? []),
      ].slice(0, 100)
      character.sheetRevision = (character.sheetRevision ?? 0) + 1
      await commitProfiles([profile])
      return { character, summary }
    }

    const skill = (character.createdSkills ?? []).find((s) => s.id === params.skillId)
    if (!skill) throw new NotFoundError('Habilidade não encontrada na ficha.')
    const isVamp = isVampireSpecies(character.species)
    const isFae = resolveSpeciesTraitRaceKey(character.species) === 'feerico'
    const usesMana = !isVamp && (isFae || isMagicClassProfile(character.characterClass, character.subclass, character.secondarySubclass))
    const manaCost = usesMana ? Math.max(0, Math.floor(skill.manaCost ?? 0)) : 0
    // Seção 14: nunca converter manaCost em bloodCost; sangue só é cobrado se skill.bloodCost > 0 em vampiros.
    const bloodCost = isVamp ? Math.max(0, Math.floor(skill.bloodCost ?? 0)) : 0

    if (manaCost > 0) {
      if (!character.mana || Math.floor(character.mana.current) < manaCost) {
        const label = isFae ? 'Glamour' : 'Mana'
        throw new ValidationError(
          `${label} insuficiente — ${character.mana?.current ?? 0} de ${character.mana?.max ?? 0} (precisa de ${manaCost}).`,
        )
      }
      character.mana = {
        current: Math.floor(character.mana.current) - manaCost,
        max: Math.floor(character.mana.max),
      }
    }
    if (bloodCost > 0) {
      if (!character.blood || Math.floor(character.blood.current) < bloodCost) {
        throw new ValidationError(
          `Sangue insuficiente — ${character.blood?.current ?? 0} de ${character.blood?.max ?? 0} (precisa de ${bloodCost}).`,
        )
      }
      character.blood = {
        current: Math.floor(character.blood.current) - bloodCost,
        max: Math.floor(character.blood.max),
      }
    }

    const mod = skill.attributeMod >= 0 ? `+${skill.attributeMod}` : `${skill.attributeMod}`
    const manaLabel = isFae ? 'glamour' : 'mana'
    const manaBit = manaCost > 0 ? ` · −${manaCost} ${manaLabel}` : ''
    const bloodBit = bloodCost > 0 ? ` · −${bloodCost} sangue` : ''
    const summary = `${character.name} usou ${skill.name} · ${skill.die} · ${skill.attribute} ${mod}${manaBit}${bloodBit}`
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: summary,
        sessionId: params.sessionId,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, summary }
  })
}

/**
 * Seção 13.8: concede a arma representativa configurada do clã uma única vez (idempotente),
 * sem equipar automaticamente, sem cobrar moedas e sem remover ferramenta de ofício.
 */
export async function grantClanWeaponToCharacter(params: {
  email: string
  characterId: string
  clanKey: string
  weaponItem: Omit<CharacterInventoryItem, 'id' | 'equipped'>
  actorEmail?: string
}): Promise<{ character: ProfileCharacter; granted: boolean; reason?: string }> {
  return runProfileMutation(async () => {
    const profile = getProfile(params.email)
    const character = profile?.characters.find((c) => c.id === params.characterId)
    if (!profile || !character) throw new NotFoundError('Personagem não encontrado.')
    const grantKey = `clan-weapon:${foldLookup(params.clanKey)}`
    if (character.clanWeaponGrantedKey) {
      return { character, granted: false, reason: 'Concessão de arma de clã já registrada nesta ficha.' }
    }
    const copy: CharacterInventoryItem = {
      ...params.weaponItem,
      id: randomUUID(),
      equipped: false,
      slot: null,
      status: params.weaponItem.status ?? 'ok',
    }
    character.inventory = [...(character.inventory ?? []), copy]
    character.clanWeaponGrantedKey = grantKey
    character.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'creation' as const,
        title: `Arma representativa do clã recebida: ${copy.name}`,
        detail: `Entregue ao inventário sem equipar automaticamente (${params.clanKey}).`,
      },
      ...(character.history ?? []),
    ].slice(0, 100)
    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    return { character, granted: true }
  })
}

export { labelForAxis }
