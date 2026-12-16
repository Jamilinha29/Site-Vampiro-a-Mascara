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
import { listEffectiveReference, listReference } from './referenceCatalog.js'
import { readRules } from './rulesState.js'
import { deleteCharacterFromSql, deleteProfileFromSql, mirrorProfileToSql } from './profileSqlMirror.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import { getSupabaseAdmin } from './supabaseClient.js'
import {
  CURRENT_CHARACTER_SCHEMA_VERSION,
  FIELD_CRAFT_RECIPES,
  LEVEL_PROGRESSION_TABLE,
  OFFICIAL_ATTRIBUTE_KEYS,
  analyzeSpellRitual,
  canAdvanceSpecialtyLevel,
  checkRitualComponentsInInventory,
  computeLevelUpHpGain,
  computeShortRestRecovery,
  countPlayerSkills,
  dieSidesFromNotation,
  durabilityMaxForRarity,
  evaluateCraftActionPermission,
  findLongRestSuppliesInInventory,
  foldLookup,
  getManaAttributeForClass,
  getMaxPlayerSkills,
  getSpecialtyMasteryTier,
  getSpeciesTraitsForCharacter,
  initialToolForCraft,
  isBloodReserveItem,
  isConditionHidden,
  isPersistentCondition,
  isVampireSpecies,
  itemCanRemoveCondition,
  normalizeConditionVisibility,
  normalizeCraftCompetenceKey,
  resolveEffectiveClassProfile,
  resolvePrimaryCraftFamily,
  resolveSpeciesTraitRaceKey,
  skillCanRemoveCondition,
  sumConditionRollModifiers,
  sumEquippedDefenseBonus,
  type ActiveGripMode,
  type ConditionRemovalMethod,
  type ConditionTickTrigger,
  type ConditionVisibility,
  type OfficialAttributeKey,
  type SkillOrigin,
  type SubclassDiceOverride,
  type WeaponGripType,
} from './valdombraRules.js'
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
  category: 'weapon' | 'armor' | 'elixir' | 'ritual' | 'material' | 'trinket' | 'other'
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
  charges?: number
  quantity?: number
  sourceEntityId?: string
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
  socialRank?: string | null
  vampireStage?: string | null
  lineageCondition?: string | null
  bloodline?: string | null
  specialties?: Record<string, string[]>
  backgroundsNote?: string | null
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
  caValue?: number | null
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
  xp: { current: number; toNext: number }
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
  levelUpHistory?: CharacterLevelUpEntry[]
  lastRolledLevel?: number
  wallet?: CharacterWallet
  walletLedger?: CharacterWalletLedgerEntry[]
  initialToolGranted?: boolean
  pendingMigrationChoices?: PendingMigrationChoices
  sheetRevision?: number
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
      next.xp = { current: next.xp?.current ?? 0, toNext: 0 }
    }
  } else if (next.level >= MIN_CHARACTER_LEVEL && next.level <= MAX_CHARACTER_LEVEL) {
    const expectedToNext = xpRequiredToAdvance(next.level)
    if (!next.xp || next.xp.toNext !== expectedToNext) {
      next.xp = {
        current: next.level >= MAX_CHARACTER_LEVEL ? 0 : Math.max(0, next.xp?.current ?? 0),
        toNext: expectedToNext,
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
  if (doc && documentWeight(doc.body) > 0) {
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
  }
  if (revDoc && documentWeight(revDoc.body) > 0) {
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
    throw new ValidationError('O @usuário precisa ter entre 3 e 30 caracteres (letras, números ou _).')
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
        p.displayName = displayName.trim()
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
    const profile: UserProfile = {
      userId: email,
      email,
      publicId: numericId,
      displayName,
      handle: defaultHandleFor(displayName, numericId),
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
  const totalXp = profile.characters.reduce((sum, ch) => sum + (ch.xp?.current ?? 0), 0)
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
  const slices: { label: string; count: number }[] = []
  for (const profile of profiles.values()) {
    if (profile.role !== 'player') continue
    if (filterEmail && !filterEmail(profile.email)) continue
    const count = profile.characters.length
    if (count <= 0) continue
    slices.push({ label: profile.displayName || profile.handle, count })
  }
  slices.sort((a, b) => b.count - a.count)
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
      p.displayName = patch.displayName.trim()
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
          | 'craftFamilies'
          | 'craftSpecializations'
          | 'socialRank'
          | 'vampireStage'
          | 'lineageCondition'
          | 'bloodline'
          | 'specialties'
          | 'backgroundsNote'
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

    const identity: CharacterIdentity = {
      ...defaultIdentity(),
      ...current.identity,
      editCounts: { ...defaultIdentity().editCounts, ...current.identity?.editCounts },
    }
    if (patch.faith !== undefined) identity.faith = patch.faith

    if (patch.identityPatch) {
      const limit = 2
      for (const key of ['house', 'nature', 'demeanor', 'concept', 'residence'] as const) {
        const next = patch.identityPatch[key]
        if (next === undefined) continue
        if ((identity.editCounts[key] ?? 0) >= limit) continue
        if ((identity[key] ?? '') === (next ?? '')) continue
        identity[key] = next
        identity.editCounts[key] = (identity.editCounts[key] ?? 0) + 1
      }
      for (const key of ['sire', 'ambition', 'secretWeakness', 'sireRelation', 'craftKey', 'craftName', 'socialRank', 'vampireStage', 'lineageCondition', 'bloodline', 'backgroundsNote', 'extraLanguage'] as const) {
        const next = patch.identityPatch[key]
        if (next !== undefined) identity[key] = next
      }
      if (patch.identityPatch.specialties !== undefined) {
        identity.specialties = patch.identityPatch.specialties
      }
      if (patch.identityPatch.craftFamilies !== undefined) {
        identity.craftFamilies = patch.identityPatch.craftFamilies
      }
      if (patch.identityPatch.craftSpecializations !== undefined) {
        identity.craftSpecializations = patch.identityPatch.craftSpecializations
        const primary = patch.identityPatch.craftSpecializations[0]
        if (primary) {
          identity.craftKey = primary.craftKey
          identity.craftName = primary.craftName
        } else if (patch.identityPatch.craftKey === undefined && patch.identityPatch.craftName === undefined) {
          identity.craftKey = null
          identity.craftName = null
        }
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

    const { faith: _f, identityPatch: _i, expectedRevision: _rev, ...rest } = patch

    // Garante que patch do jogador nunca altera campos controlados pelo narrador ou apaga condições persistentes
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

    if (current.vitals?.locked) {
      if (rest.hp) {
        const nextCurrent = Math.max(0, Math.floor(rest.hp.current))
        rest.hp = { current: Math.min(nextCurrent, current.hp.max), max: current.hp.max }
      }
      if (rest.mana && current.mana) {
        const nextCurrent = Math.max(0, Math.floor(rest.mana.current))
        rest.mana = { current: Math.min(nextCurrent, current.mana.max), max: current.mana.max }
      } else if (rest.mana && !current.mana) {
        delete (rest as { mana?: unknown }).mana
      }
      if (rest.blood && current.blood) {
        const nextCurrent = Math.max(0, Math.floor(rest.blood.current))
        rest.blood = { current: Math.min(nextCurrent, current.blood.max), max: current.blood.max }
      } else if (rest.blood && !current.blood) {
        delete (rest as { blood?: unknown }).blood
      }
      if (rest.will && current.will) {
        const nextCurrent = Math.max(0, Math.floor(rest.will.current))
        rest.will = { current: Math.min(nextCurrent, current.will.max), max: current.will.max }
      } else if (rest.will && !current.will) {
        delete (rest as { will?: unknown }).will
      }
      if (rest.dreamEssence) {
        const maxEssence = current.dreamEssence?.max ?? 10
        const nextCurrent = Math.max(0, Math.floor(rest.dreamEssence.current))
        rest.dreamEssence = { current: Math.min(nextCurrent, maxEssence), max: maxEssence }
      }
    }

    const prevHumanidade = current.balanceStats?.humanidade
    const nextHumanidade = rest.balanceStats?.humanidade
    const nextHistory = [...(current.history ?? [])]
    if (
      prevHumanidade !== undefined &&
      nextHumanidade !== undefined &&
      prevHumanidade !== nextHumanidade
    ) {
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'humanity',
        title: `Humanidade alterada (${prevHumanidade} → ${nextHumanidade})`,
      })
    }

    const nextInventory = rest.inventory
      ? mergeOwnedInventory(current.inventory ?? [], rest.inventory)
      : (current.inventory ?? [])

    if (
      current.approval === 'approved' &&
      rest.balanceStats !== undefined &&
      JSON.stringify(rest.balanceStats) !== JSON.stringify(current.balanceStats ?? null)
    ) {
      throw new ForbiddenError('Ficha aprovada não permite alterar atributos de equilíbrio sem revisão do mestre.')
    }

    const nextVitals =
      rest.inventory &&
      current.vitals &&
      typeof current.vitals.caBaseRoll === 'number' &&
      current.vitals.caBaseRoll > 0
        ? {
            ...current.vitals,
            caValue: current.vitals.caBaseRoll + sumEquippedDefenseBonus(nextInventory),
          }
        : current.vitals

    const nextRevision = (current.sheetRevision ?? 0) + 1
    const nextSkills = guardApprovedSkills(current, rest.createdSkills)
    if (rest.createdSkills !== undefined) {
      const prevPlayerCount = countPlayerSkills(current.createdSkills)
      const nextPlayerCount = countPlayerSkills(nextSkills)
      const maxAllowed = getMaxPlayerSkills(current.level)
      if (nextPlayerCount > maxAllowed && nextPlayerCount > prevPlayerCount) {
        throw new ValidationError(
          `Limite de habilidades atingido para o nível ${current.level} (${prevPlayerCount} / ${maxAllowed}). Evolua de nível para liberar novos espaços.`,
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

    let current = Math.max(0, (ch.xp?.current ?? 0) + Math.floor(amount))
    let toNext = ch.xp?.toNext ?? xpRequiredToAdvance(level)

    while (level < levelCap && toNext > 0 && current >= toNext) {
      current -= toNext
      level += 1
      toNext = level >= levelCap ? 0 : xpRequiredToAdvance(level)
    }
    if (level >= levelCap) {
      // Preserva XP de fichas legadas que já ultrapassavam levelCap; zera excedente somente ao atingir o teto normalmente
      if (previousLevel < levelCap) current = 0
      toNext = 0
    }

    const levelsGained = Math.max(0, level - previousLevel)
    const manaBonus = levelsGained * VITALS_PER_LEVEL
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
        levelUpDetail = `HP +${hpGain} (${effectiveProfile?.hpDie ?? `1d${hpSides}`} + Vigor: ${rolls.join(', ')})`
      }
    }

    const hp = {
      current: ch.hp.current + hpGain,
      max: ch.hp.max + hpGain,
    }
    const mana = ch.mana
      ? {
          current: ch.mana.current + manaBonus,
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
        ...(ch.mana ? { manaGain: Math.trunc(manaBonus) } : {}),
        note: levelUpDetail,
      })
    }
    const baseUpdatedChar: ProfileCharacter = {
      ...ch,
      level,
      xp: { current, toNext },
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

export async function submitCharacter(email: string, characterId: string) {
  return runProfileMutation(async () => {
    const p = getProfile(email)
    const ch = p?.characters.find((item) => item.id === characterId)
    if (!p || !ch) return null
    ch.approval = 'submitted'
    ch.reviewNote = null
    ch.sheetRevision = (ch.sheetRevision ?? 0) + 1
    await commitProfiles([p])
    await recordOperationStrict({
      email: p.email,
      actorEmail: p.email,
      kind: 'approval',
      summary: `Ficha enviada: ${ch.name}`,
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
        | 'craftFamilies'
        | 'craftSpecializations'
        | 'socialRank'
        | 'vampireStage'
        | 'lineageCondition'
        | 'bloodline'
        | 'specialties'
        | 'backgroundsNote'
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
    let xpCurrent = Math.max(0, Math.floor(character.xp?.current ?? rules.startingXp ?? STARTING_CHARACTER_XP))
    let toNext = xpRequiredToAdvance(level)
    while (level < levelCap && toNext > 0 && xpCurrent >= toNext) {
      xpCurrent -= toNext
      level += 1
      toNext = level >= levelCap ? 0 : xpRequiredToAdvance(level)
    }
    if (level >= levelCap) toNext = 0

    const prevRev = idx >= 0 ? (profile.characters[idx].sheetRevision ?? 0) : 0
    const nextRev = idx >= 0 ? prevRev + 1 : 0
    const baseIdentity: CharacterIdentity = {
      ...defaultIdentity(),
      ...character.identity,
      editCounts: { ...defaultIdentity().editCounts, ...character.identity?.editCounts },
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
        'socialRank',
        'vampireStage',
        'lineageCondition',
        'bloodline',
        'backgroundsNote',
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
      xp: { current: xpCurrent, toNext },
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
      turnEconomy: character.turnEconomy,
      discoveredCodexIds: character.discoveredCodexIds,
      history: initialHistory,
      approval: character.approval,
      reviewNote: character.reviewNote,
      needsRuleReview: character.needsRuleReview,
      ruleReviewNote: character.ruleReviewNote,
      schemaVersion: character.schemaVersion,
      levelUpHistory: character.levelUpHistory,
      lastRolledLevel: character.lastRolledLevel,
      wallet: character.wallet,
      walletLedger: character.walletLedger,
      initialToolGranted: character.initialToolGranted,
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
    return incoming
  }
  const cap = Math.max(existing.length, 8 + Math.max(1, current.level))
  return incoming.slice(0, cap)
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
    xp?: { current: number; toNext: number }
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
      const targetItem =
        (params.itemId
          ? (character.inventory ?? []).find((i) => i.id === params.itemId)
          : (character.inventory ?? []).find((i) => isBloodReserveItem(i))) ?? null
      if (!targetItem) {
        throw new ValidationError('Nenhuma Reserva de Sangue encontrada no inventário.')
      }
      const { next } = consumeOneInventoryUnit(character.inventory ?? [], targetItem.id)
      character.inventory = next
      const curBlood = character.blood ?? { current: 5, max: 10 }
      const gain = 2
      const nextCurrent = Math.min(Math.floor(curBlood.max), Math.floor(curBlood.current) + gain)
      const actualGain = nextCurrent - Math.floor(curBlood.current)
      character.blood = { current: nextCurrent, max: Math.floor(curBlood.max) }
      const summary = `Consumiu ${targetItem.name} (+${actualGain} Sangue · ${nextCurrent}/${character.blood.max})`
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

    const powerName = (params.powerName || 'Poder de Espécie').trim().slice(0, 120)
    const resource = params.resource ?? 'will'
    const cost = Math.max(1, Math.floor(params.cost ?? 1))

    if (resource === 'blood') {
      const cur = character.blood ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Sangue insuficiente (${cur.current}/${cost}) para ativar ${powerName}.`)
      }
      character.blood = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else if (resource === 'glamour') {
      const cur = character.dreamEssence ?? character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Glamour insuficiente (${cur.current}/${cost}) para ativar ${powerName}.`)
      }
      if (character.dreamEssence) {
        character.dreamEssence = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
      } else {
        character.mana = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
      }
    } else if (resource === 'mana') {
      const cur = character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Mana insuficiente (${cur.current}/${cost}) para ativar ${powerName}.`)
      }
      character.mana = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else {
      const cur = character.will ?? { current: 0, max: 5 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Força de Vontade insuficiente (${cur.current}/${cost}) para ativar ${powerName}.`)
      }
      character.will = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    }

    let hpHealed = 0
    if (typeof params.healHp === 'number' && Number.isFinite(params.healHp) && params.healHp > 0) {
      const nextHp = Math.min(Math.floor(character.hp.max), Math.floor(character.hp.current) + Math.floor(params.healHp))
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
    const summary = `Ativou ${powerName} (-${cost} ${resLabel}${hpHealed > 0 ? `, +${hpHealed} HP` : ''})`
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

    const catalogMagic = listEffectiveReference('magic', { includeProposed: true })
    const entry = catalogMagic.find(
      (m) =>
        (params.spellId && (m.itemKey === params.spellId || m.id === params.spellId)) ||
        (params.spellName && foldLookup(m.name) === foldLookup(params.spellName)),
    )
    const analyzed = analyzeSpellRitual(
      entry
        ? {
            id: entry.id,
            itemKey: entry.itemKey,
            name: entry.name,
            description: entry.description,
            groupName: entry.groupName,
            metadata: entry.metadata,
          }
        : {
            id: params.spellId || 'ritual',
            name: params.spellName || 'Rito Arcano',
            description: params.spellName?.toLowerCase().includes('ritual')
              ? 'Ritual com componentes e recitação exata.'
              : 'Conjuração arcana.',
            groupName: 'Magia',
          },
    )

    const compCheck = checkRitualComponentsInInventory(character.inventory, analyzed)
    let matchedComponent = compCheck.matchedItem
    if (params.componentItemId) {
      const explicit = (character.inventory ?? []).find((i) => i.id === params.componentItemId)
      if (explicit) matchedComponent = explicit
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
        throw new ValidationError(`Sangue insuficiente (${cur.current}/${cost}) para ${analyzed.name}.`)
      }
      character.blood = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else if (analyzed.resourceType === 'glamour') {
      const cur = character.dreamEssence ?? character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Glamour insuficiente (${cur.current}/${cost}) para ${analyzed.name}.`)
      }
      if (character.dreamEssence) {
        character.dreamEssence = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
      } else {
        character.mana = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
      }
    } else if (analyzed.resourceType === 'will') {
      const cur = character.will ?? { current: 0, max: 5 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Força de Vontade / Fé insuficiente (${cur.current}/${cost}) para ${analyzed.name}.`)
      }
      character.will = { current: Math.floor(cur.current) - cost, max: Math.floor(cur.max) }
    } else {
      const cur = character.mana ?? { current: 0, max: 10 }
      if (Math.floor(cur.current) < cost) {
        throw new ValidationError(`Mana insuficiente (${cur.current}/${cost}) para ${analyzed.name}.`)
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
    const formula = mod > 0 ? `1d20+${mod}` : mod < 0 ? `1d20${mod}` : '1d20'
    const summary = `Conjurou ${analyzed.name} (-${cost} ${analyzed.resourceLabel}${consumedComponentName ? ` · consumiu ${consumedComponentName}` : ''}) · ${formula} = ${total}`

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
    if (specIndex < 0 && specs.length > 0) specIndex = 0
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
            difficulty: 10,
          }
        : null)

    if (!recipe) {
      throw new NotFoundError('Receita de ofício não encontrada.')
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
    if (recipe.materialKeywords.length > 0) {
      const mat =
        (params.materialItemId
          ? inventory.find((i) => i.id === params.materialItemId)
          : inventory.find((i) => {
              if (targetItem && i.id === targetItem.id) return false
              const blob = foldLookup(`${i.name} ${i.description ?? ''}`)
              return (
                i.category === 'material' ||
                recipe.materialKeywords.some((kw) => blob.includes(kw))
              )
            })) ?? null
      if (!mat) {
        throw new ValidationError(`Material necessário ausente no inventário: ${recipe.materialLabel}.`)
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
          const curDur = inventory[idx]!.durability ?? { current: 1, max: 3 }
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
          outcomeLabel = `Reparou ${outcomeItem.name} (+${nextCur - Math.floor(curDur.current)} durabilidade → ${nextCur}/${curDur.max})`
        }
      } else if (recipe.actionKind === 'evolve' && targetItem) {
        const idx = inventory.findIndex((i) => i.id === targetItem!.id)
        if (idx >= 0) {
          inventory[idx] = {
            ...inventory[idx]!,
            rarity: recipe.rarity,
            description: `${inventory[idx]!.description ? `${inventory[idx]!.description} ` : ''}Evoluído na Bancada de Ofício (${recipe.rarity}).`,
          }
          outcomeItem = inventory[idx]!
          outcomeLabel = `Evoluiu ${outcomeItem.name} para raridade ${recipe.rarity}`
        }
      } else {
        const created: CharacterInventoryItem = {
          id: randomUUID(),
          name: params.customItemName?.trim() || recipe.name,
          description: `${recipe.description} (Produzido por ${activeSpec.craftName} · Nv.${tier.level} ${tier.title})`,
          category: recipe.outputCategory,
          rarity: recipe.rarity,
          weightKg: recipe.outputCategory === 'weapon' ? 1 : 0.2,
          quantity: 1,
          ...(recipe.outputCategory === 'weapon' ? { durability: { current: 4, max: 4 }, status: 'ok' as const } : {}),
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
        title: `Bancada (${activeSpec.craftName} Nv.${tier.level}): ${outcomeLabel}`,
        detail: `Teste 1d20(${d20}) + ${attrVal} + ${aptVal} + ${tier.bonus} = ${total} (CD ${recipe.difficulty})${consumedMaterialName ? ` · Material: ${consumedMaterialName}` : ''}`,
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
        characterLevel: character.level,
      })
      if (!check.allowed) {
        throw new ValidationError(check.reason || 'Requisitos de nível do personagem não atendidos.')
      }
      nextLevel = check.nextLevel
      nextKnowledge += Math.max(1, Math.floor(params.knowledgeDelta ?? 1)) + humanVeteranBonus
      summary = `${current.craftName} evoluiu para Nível ${nextLevel} (${check.nextTitle}) com ${params.mentorName}`
    } else if (params.action === 'unlock_recipe') {
      const rKey = (params.recipeKey || params.recipeName || '').trim()
      if (!rKey) throw new ValidationError('Informe a receita a desbloquear.')
      if (!nextRecipes.includes(rKey)) nextRecipes.push(rKey)
      nextKnowledge += Math.max(1, Math.floor(params.knowledgeDelta ?? 1)) + humanVeteranBonus
      summary = `Receita desbloqueada em ${current.craftName}: ${params.recipeName || rKey} (Mentor: ${params.mentorName})`
    } else {
      const delta = Math.max(1, Math.min(20, Math.floor(params.knowledgeDelta ?? 2))) + humanVeteranBonus
      nextKnowledge += delta
      summary = `+${delta} ponto(s) de conhecimento em ${current.craftName} com ${params.mentorName}`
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
  action: 'equip' | 'unequip' | 'use' | 'consume' | 'discard'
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
      character.inventory.splice(itemIdx, 1)
    } else if (params.action === 'use' || params.action === 'consume') {
      if (item.status === 'broken') {
        throw new ValidationError('Item quebrado não pode ser ativado.')
      }
      if (item.status === 'cooldown') {
        throw new ValidationError('Item em recarga neste momento.')
      }
      let appliedEffectOrRecovery = false
      const duration = durationOf(item)
      if (duration.turns || duration.minutes) {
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

      // Recuperação simples descrita em statsLabel (ex.: +5 HP, +3 Mana, +2 Sangue)
      const labelText = `${item.statsLabel ?? ''} ${item.description ?? ''}`
      const fullText = `${item.name} ${labelText}`
      const hpMatch = /\+\s*(\d{1,3})\s*(?:hp|vida|vitalidade)/i.exec(labelText)
      if (hpMatch) {
        appliedEffectOrRecovery = true
        character.hp.current = Math.min(character.hp.max, character.hp.current + Number(hpMatch[1]))
      } else if (params.action === 'consume' && /cura|vitalidade|vida|\bhp\b/i.test(fullText)) {
        appliedEffectOrRecovery = true
        character.hp.current = Math.min(character.hp.max, character.hp.current + 10)
      }
      const manaMatch = /\+\s*(\d{1,3})\s*(?:mana|glamour)/i.exec(labelText)
      if (manaMatch && character.mana) {
        appliedEffectOrRecovery = true
        character.mana.current = Math.min(character.mana.max, character.mana.current + Number(manaMatch[1]))
      } else if (params.action === 'consume' && character.mana && /mana|energia|glamour/i.test(fullText)) {
        appliedEffectOrRecovery = true
        character.mana.current = Math.min(character.mana.max, character.mana.current + 10)
      }
      const bloodMatch = /\+\s*(\d{1,3})\s*(?:sangue)/i.exec(labelText)
      if (bloodMatch && character.blood) {
        appliedEffectOrRecovery = true
        character.blood.current = Math.min(character.blood.max, character.blood.current + Number(bloodMatch[1]))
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
        // action === 'use' (ex.: relíquia, ferramenta, ritual com cargas ou uso único até recarga)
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
      character.vitals = {
        ...character.vitals,
        caValue: character.vitals.caBaseRoll + sumEquippedDefenseBonus(character.inventory),
      }
    }

    character.sheetRevision = (character.sheetRevision ?? 0) + 1
    await commitProfiles([profile])
    await recordOperationStrict({
      email: profile.email,
      actorEmail: profile.email,
      kind: 'action',
      summary: `${params.action.toUpperCase()}: ${item.name} (${character.name})`,
      characterId: character.id,
      sessionId: params.sessionId,
      operationId: params.operationId,
    })
    return character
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

export async function restoreSingleProfile(profile: UserProfile) {
  if (!profile?.email) return
  return runProfileMutation(async () => {
    const normalized = normalizeRestoredProfile(clone(profile))
    const key = findProfileKey(normalized.email) ?? normalized.email
    profiles.set(key, normalized)
    await commitProfiles([normalized])
  })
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
    (ch) => (ch.schemaVersion ?? 0) < CURRENT_CHARACTER_SCHEMA_VERSION,
  )
  if (!needsMigration) return existing

  return runProfileMutation(async () => {
    const p = getProfile(email)
    if (!p) return null
    const catalog = loadMigrationCatalog()
    let changed = false
    p.characters = p.characters.map((ch) => {
      if ((ch.schemaVersion ?? 0) >= CURRENT_CHARACTER_SCHEMA_VERSION) return ch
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
        if ((ch.schemaVersion ?? 0) >= CURRENT_CHARACTER_SCHEMA_VERSION) {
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

  const speciesTraits = getSpeciesTraitsForCharacter(next.species)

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
        if (b.manaMax && next.mana) {
          next.mana = {
            current: Math.trunc(next.mana.current + b.manaMax),
            max: Math.trunc(next.mana.max + b.manaMax),
          }
        }
        if (b.caBaseRoll && next.vitals) {
          const curBase =
            next.vitals.caBaseRoll != null ? Math.trunc(next.vitals.caBaseRoll) : 10
          const curVal =
            next.vitals.caValue != null ? Math.trunc(next.vitals.caValue) : curBase
          next.vitals = {
            ...next.vitals,
            caBaseRoll: Math.trunc(curBase + b.caBaseRoll),
            caValue: Math.trunc(curVal + b.caBaseRoll),
          }
        }
      }
      if (trait) {
        next.history = [
          {
            id: randomUUID(),
            at: new Date().toISOString(),
            kind: 'reward' as const,
            title: `Traço de Espécie desbloqueado (Grau ${trait.tier}): ${trait.name}`,
            detail: trait.summary,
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
        const nextHpMax =
          ch.vitals?.hpRoll != null && Number.isFinite(ch.vitals.hpRoll)
            ? Math.max(1, Math.trunc(ch.vitals.hpRoll + nextVal))
            : Math.max(1, Math.trunc(ch.hp.max + 1))
        ch.hp = {
          max: nextHpMax,
          current: Math.min(nextHpMax, Math.max(0, Math.trunc(ch.hp.current + 1))),
        }
      }

      const manaAttr = getManaAttributeForClass(ch.characterClass)
      if (input.attributeKey === manaAttr && !isVampireSpecies(ch.species) && ch.mana) {
        const nextManaMax =
          ch.vitals?.manaRoll != null && Number.isFinite(ch.vitals.manaRoll)
            ? Math.max(1, Math.trunc(ch.vitals.manaRoll + nextVal))
            : Math.max(1, Math.trunc(ch.mana.max + 1))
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
        title: `Evolução · +1 em ${input.attributeKey} (${prevVal} → ${nextVal})`,
      })
    } else if (input.kind === 'aptitude') {
      if (pending.aptitudePoints < 1) {
        throw new ValidationError('Não há pontos de aptidão pendentes para gastar.')
      }
      const key = input.aptitudeKey.trim()
      if (!key) throw new ValidationError('Informe a aptidão a evoluir.')
      const prevVal = Math.max(0, Math.trunc(stats[key] ?? 0))
      const nextVal = Math.trunc(prevVal + 1)
      stats[key] = nextVal
      pending.aptitudePoints -= 1
      ch.balanceStats = stats
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward',
        title: `Evolução · +1 ponto de aptidão em ${key} (${prevVal} → ${nextVal})`,
      })
    } else if (input.kind === 'primary_subclass') {
      if (ch.level < SUBCLASS_CHOICE_LEVEL) {
        throw new ValidationError(`A 1ª Subclasse só é desbloqueada no nível ${SUBCLASS_CHOICE_LEVEL}.`)
      }
      const chosen = input.subclass.trim()
      if (!chosen) throw new ValidationError('Escolha uma subclasse válida.')
      ch.subclass = chosen
      pending.pendingPrimarySubclass = false
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward',
        title: `1ª Subclasse escolhida: ${chosen}`,
      })
    } else if (input.kind === 'secondary_subclass') {
      if (ch.level < SECOND_SUBCLASS_CHOICE_LEVEL || !pending.pendingSecondarySubclass) {
        throw new ValidationError(
          `A 2ª Subclasse só é desbloqueada no nível ${SECOND_SUBCLASS_CHOICE_LEVEL} com pendência ativa.`,
        )
      }
      const chosen = input.subclass.trim()
      if (!chosen) throw new ValidationError('Escolha uma 2ª subclasse válida.')
      if (ch.subclass && foldLookup(ch.subclass) === foldLookup(chosen)) {
        throw new ValidationError('A 2ª Subclasse deve ser estritamente diferente da 1ª Subclasse.')
      }
      ch.secondarySubclass = chosen
      pending.pendingSecondarySubclass = false
      nextHistory.unshift({
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'reward',
        title: `2ª Subclasse escolhida (Nível 10+): ${chosen}`,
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
        throw new ForbiddenError('A remoção por habilidade exige a ação de outro jogador/aliado compatível.')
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
          throw new ValidationError(`Mana/Glamour insuficiente em ${actorChar.name} (custo: ${manaCost}).`)
        }
        actorChar.mana = {
          ...actorChar.mana,
          current: Math.trunc(actorChar.mana.current - manaCost),
        }
      }
      if (bloodCost > 0) {
        if (!actorChar.blood || actorChar.blood.current < bloodCost) {
          throw new ValidationError(`Pontos de Sangue insuficientes em ${actorChar.name} (custo: ${bloodCost}).`)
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
        title: `Condição removida (${params.method}): ${matched.map((m) => m.name).join(', ')}`,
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
        detail: `HP: ${nextCur}/${max}`,
        sessionId: params.sessionId,
      },
      ...(ch.history ?? []),
    ].slice(0, 100)
    ch.sheetRevision = (ch.sheetRevision ?? 0) + 1
    await commitProfiles([p])
    return { hpCurrent: nextCur, hpMax: max }
  })
}

export { labelForAxis }
