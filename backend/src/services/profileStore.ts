import { createHash, randomUUID } from 'node:crypto'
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
import { readRules } from './rulesState.js'
import { deleteProfileFromSql, mirrorProfileToSql } from './profileSqlMirror.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import { getSupabaseAdmin } from './supabaseClient.js'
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
  charges?: number
  quantity?: number
  sourceEntityId?: string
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
  socialRank?: string | null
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
}

export type CharacterVitalsMeta = {
  hpDie?: string | null
  manaDie?: string | null
  caDie?: string | null
  caValue?: number | null
  locked?: boolean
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
  /** Subclasse adicional (desbloqueada no nível 7). */
  secondarySubclass?: string | null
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
  history?: CharacterHistoryEvent[]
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
  visibility?: 'public' | 'private'
  startedAt: string
  remainingTurns: number | null
  endsAt: string | null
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
      await mirrorProfileToSql(p)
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
        await commitDocument(REVISIONS_DOC, merged.slice(0, 600)).catch(() => undefined)
      }
    } else {
      throw err
    }
  }

  const sb = getSupabaseAdmin()
  if (
    sb &&
    Date.now() >= revisionsTableUnavailableUntil &&
    (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')
  ) {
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

async function runProfileMutation<T>(fn: () => Promise<T> | T): Promise<T> {
  return runExclusive('store:profiles', async () => {
    await syncProfilesIfStale({ fresh: true })
    const backup = clone([...profiles.entries()])
    try {
      return await fn()
    } catch (err) {
      profiles.clear()
      for (const [k, v] of backup) profiles.set(k, v)
      throw err
    }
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
          | 'socialRank'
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
      for (const key of ['sire', 'ambition', 'secretWeakness', 'sireRelation', 'craftKey', 'craftName', 'socialRank', 'backgroundsNote', 'extraLanguage'] as const) {
        const next = patch.identityPatch[key]
        if (next !== undefined) identity[key] = next
      }
      if (patch.identityPatch.specialties !== undefined) {
        identity.specialties = patch.identityPatch.specialties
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

    // Garante que patch do jogador nunca altera campos controlados pelo narrador
    delete (rest as Record<string, unknown>).level
    delete (rest as Record<string, unknown>).xp
    delete (rest as Record<string, unknown>).approval
    delete (rest as Record<string, unknown>).reviewNote
    delete (rest as Record<string, unknown>).needsRuleReview
    delete (rest as Record<string, unknown>).ruleReviewNote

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

    const nextRevision = (current.sheetRevision ?? 0) + 1
    const updatedChar: ProfileCharacter = {
      ...current,
      ...rest,
      identity,
      inventory: nextInventory,
      createdSkills: guardApprovedSkills(current, rest.createdSkills),
      vitals: current.vitals,
      effects: effectsAfterUse(current, nextInventory),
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
    const bonus = levelsGained * VITALS_PER_LEVEL
    const hp = {
      current: ch.hp.current + bonus,
      max: ch.hp.max + bonus,
    }
    const mana = ch.mana
      ? {
        current: ch.mana.current + bonus,
        max: ch.mana.max + bonus,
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
      sessionId: meta?.sessionId,
    }
    const updatedChar: ProfileCharacter = {
      ...ch,
      level,
      xp: { current, toNext },
      hp,
      mana,
      history: [xpHistoryEntry, ...(ch.history ?? [])].slice(0, 100),
      sheetRevision: nextRevision,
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
        | 'socialRank'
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
        'backgroundsNote',
      ] as const) {
        const val = character.identityPatch[key]
        if (val !== undefined) baseIdentity[key] = val
      }
      if (character.identityPatch.specialties !== undefined) {
        baseIdentity.specialties = character.identityPatch.specialties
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
      characterClass: character.characterClass ?? null,
      identity: baseIdentity,
      inventory: character.inventory ?? [],
      createdSkills: character.createdSkills ?? [],
      carryCapacityKg: character.carryCapacityKg ?? 28,
      balanceStats: character.balanceStats ?? null,
      vitals: character.vitals ?? null,
      effects: character.effects,
      history: initialHistory,
      approval: character.approval,
      reviewNote: character.reviewNote,
      needsRuleReview: character.needsRuleReview,
      ruleReviewNote: character.ruleReviewNote,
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

export async function advanceTurnEffects(targets: Array<{ email: string; characterId: string }>) {
  return runProfileMutation(async () => {
    let changed = 0
    const dirtyProfiles: UserProfile[] = []
    for (const target of targets) {
      const profile = getProfile(target.email)
      const character = profile?.characters.find((item) => item.id === target.characterId)
      if (!profile || !character?.effects?.length) continue
      let charChanged = false
      character.effects = character.effects.flatMap((effect) => {
        if (effect.pausedAt) return [effect]
        if (effect.remainingTurns == null) return [effect]
        changed += 1
        charChanged = true
        const remainingTurns = effect.remainingTurns - 1
        return remainingTurns > 0 ? [{ ...effect, remainingTurns }] : []
      })
      if (charChanged && !dirtyProfiles.includes(profile)) dirtyProfiles.push(profile)
    }
    if (changed > 0) await commitProfiles(dirtyProfiles)
    return changed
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
  visibility?: 'public' | 'private'
  remainingTurns?: number | null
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
        ? new Date(Date.now() + params.durationMinutes * 60_000).toISOString()
        : null
    const existing = (character.effects ?? []).filter((e) => e.conditionKey !== params.conditionKey)
    const nextEffect: ActiveEffect = {
      id: randomUUID(),
      conditionKey: params.conditionKey,
      name: params.name,
      source: params.source || 'Narrador',
      effectText: params.effectText,
      removalRule: params.removalRule,
      visibility: params.visibility ?? 'public',
      startedAt: nowIso,
      remainingTurns: params.remainingTurns ?? null,
      endsAt,
    }
    character.effects = [nextEffect, ...existing]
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

export { labelForAxis }
