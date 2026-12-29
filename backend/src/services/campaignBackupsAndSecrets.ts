import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  documentWeight,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import {
  listEntities,
  listHandouts,
  listScheduledSessions,
  openSeats,
  replaceSessionBundle,
  seatedSessionIds,
  syncSessionsIfStale,
  type ScheduledSession,
  type SessionHandout,
} from './sessionsAndCatalogStore.js'
import {
  listWalletSnapshot,
  replaceWalletMap,
  syncCourtIfStale,
} from './alliancesWalletsAndAuctionsStore.js'
import {
  restoreShopSnapshotDurable,
  snapshotShopState,
  syncShopIfStale,
} from './shopStore.js'
import {
  restoreWorkshopOrdersDurable,
  snapshotWorkshopOrders,
  syncWorkshopOrdersIfStale,
  type WorkshopOrder,
} from './workshopOrders.js'
import {
  charactersOutsideRules,
  listProfiles,
  noteRuleChange,
  replaceProfiles,
  syncProfilesIfStale,
  type UserProfile,
} from './profileStore.js'
import {
  MAX_CHARACTER_LEVEL,
  SECOND_SUBCLASS_CHOICE_LEVEL,
} from './progressionRules.js'
import { readRules, writeRules, type CampaignRules } from './campaignRulesConfig.js'
import { recordOperation } from './operationLog.js'
import { ConflictError, ValidationError } from './errors.js'
import { getSupabaseAdmin } from './supabaseClient.js'

export type BoardCard = {
  id: string
  kind: 'mystery' | 'mission' | 'place' | 'pending' | 'npc'
  title: string
  status: 'confirmed' | 'proposed' | 'pending'
  detail: string
  owner: string
  priority: 'baixa' | 'media' | 'alta'
}

export type TableSecret = {
  id: string
  sessionId: string
  entityId: string
  audienceEmail: string | null
  text: string
  createdAt: string
}

type SavedFilter = {
  shopCategory?: 'gear' | 'consumables' | 'food' | 'materials' | 'services'
  shopQuery?: string
  archiveQuery?: string
  archiveRarity?: string
  savedGrimoireIds?: string[]
}

export type BackupMetadataEntry = {
  id: string
  createdAt: string
  scope: string
  schemaVersion: string
  status: 'verified' | 'completed_unverified' | 'pending_external_destination' | 'failed'
  recordCounts: Record<string, number>
  checksumSha256: string
  externalRef: string | null
  verifiedAt: string | null
  operatorEmail: string
  notes: string | null
}

type BackupFile = {
  schemaVersion?: string
  exportedAt?: string
  profiles?: UserProfile[]
  sessions?: ScheduledSession[]
  handouts?: SessionHandout[]
  wallets?: ReturnType<typeof listWalletSnapshot>
  rules?: Partial<CampaignRules>
  board?: BoardCard[]
  shop?: ReturnType<typeof snapshotShopState>
  workshopOrders?: WorkshopOrder[]
}

const SCHEMA_VERSION = '2026-12-22'
export const RESTORE_POINT_COVERAGE_INCLUDED = [
  'Perfis, fichas, inventários, atributos, habilidades e revisões',
  'Sessões agendadas, mesas ao vivo, participantes e materiais (handouts)',
  'Carteiras e saldos da corte',
  'Estoque da loja e compras acumuladas',
  'Pedidos e reservas de materiais da oficina',
  'Regras globais da campanha e quadro narrativo',
] as const
export const RESTORE_POINT_COVERAGE_EXCLUDED = [
  'Arquivos binários de mídia no Storage (apenas referências são restauradas)',
  'Contas e credenciais no provedor de autenticação (Supabase Auth)',
  'Log imutável de auditoria operacional e variáveis de ambiente',
] as const
const board: BoardCard[] = []
const secrets: TableSecret[] = []
const filters = new Map<string, SavedFilter>()
const backupMetadata: BackupMetadataEntry[] = []

export type VisualRestorePointSummary = {
  id: string
  name: string
  createdAt: string
  operatorEmail: string
  schemaVersion?: string
  economicCoherent?: boolean
  counts: {
    profiles: number
    characters: number
    sessions: number
    wallets: number
    shopSoldUnits?: number
    workshopOrders?: number
  }
  coverage?: {
    included: readonly string[]
    excluded: readonly string[]
  }
}

type StoredVisualRestorePoint = VisualRestorePointSummary & {
  snapshot: BackupFile
}

const restorePoints: StoredVisualRestorePoint[] = []

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

export async function hydrateCampaignExtras() {
  const [boardDoc, secretDoc, filterDoc, rulesDoc, backupMetaDoc, restorePointsDoc] = await Promise.all([
    loadDocument<BoardCard[]>('campaign-board'),
    loadDocument<TableSecret[]>('mesa-secrets'),
    loadDocument<Record<string, SavedFilter>>('player-filters'),
    loadDocument<CampaignRules>('campaign-rules'),
    loadDocument<BackupMetadataEntry[]>('backup-metadata'),
    loadDocument<StoredVisualRestorePoint[]>('visual-restore-points'),
  ])
  if (boardDoc && Array.isArray(boardDoc.body)) {
    board.splice(0, board.length, ...boardDoc.body)
  }
  if (secretDoc && Array.isArray(secretDoc.body)) {
    secrets.splice(0, secrets.length, ...secretDoc.body)
  }
  filters.clear()
  if (filterDoc && filterDoc.body) {
    for (const [email, value] of Object.entries(filterDoc.body)) filters.set(email, value)
  }
  if (rulesDoc?.body?.maxLevel) {
    writeRules({
      ...readRules(),
      ...rulesDoc.body,
      maxLevel: Math.min(MAX_CHARACTER_LEVEL, rulesDoc.body.maxLevel),
      subclassLevel: Math.min(MAX_CHARACTER_LEVEL, rulesDoc.body.subclassLevel),
      secondarySubclassLevel: Math.min(
        MAX_CHARACTER_LEVEL,
        rulesDoc.body.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL,
      ),
      startingXp: rulesDoc.body.startingXp ?? 0,
      shopBudgetCopper: rulesDoc.body.shopBudgetCopper ?? 0,
    })
  }
  if (backupMetaDoc && documentWeight(backupMetaDoc.body) > 0) {
    backupMetadata.splice(0, backupMetadata.length, ...backupMetaDoc.body.slice(-100))
  }
  if (restorePointsDoc && Array.isArray(restorePointsDoc.body)) {
    restorePoints.splice(0, restorePoints.length, ...restorePointsDoc.body.slice(0, 15))
  }
}

export function resetCampaignExtrasForTests() {
  board.length = 0
  secrets.length = 0
  filters.clear()
  backupMetadata.length = 0
  restorePoints.length = 0
}

export function listBoard() {
  return [...board]
}

export async function syncBoardIfStale() {
  const remoteRev = await checkRemoteDocumentRevision('campaign-board')
  if (remoteRev > getLoadedDocumentRevision('campaign-board')) {
    const doc = await loadDocument<BoardCard[]>('campaign-board')
    if (doc && Array.isArray(doc.body)) board.splice(0, board.length, ...doc.body)
  }
}

export async function syncSecretsIfStale() {
  const remoteRev = await checkRemoteDocumentRevision('mesa-secrets')
  if (remoteRev > getLoadedDocumentRevision('mesa-secrets')) {
    const doc = await loadDocument<TableSecret[]>('mesa-secrets')
    if (doc && Array.isArray(doc.body)) secrets.splice(0, secrets.length, ...doc.body)
  }
}

export async function syncRulesIfStale(opts?: { fresh?: boolean }) {
  const remoteRev = await checkRemoteDocumentRevision('campaign-rules', opts)
  if (remoteRev > getLoadedDocumentRevision('campaign-rules')) {
    const doc = await loadDocument<CampaignRules>('campaign-rules')
    if (doc?.body?.maxLevel) {
      writeRules({
        ...readRules(),
        ...doc.body,
        maxLevel: Math.min(MAX_CHARACTER_LEVEL, doc.body.maxLevel),
        subclassLevel: Math.min(MAX_CHARACTER_LEVEL, doc.body.subclassLevel),
        secondarySubclassLevel: Math.min(
          MAX_CHARACTER_LEVEL,
          doc.body.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL,
        ),
        startingXp: doc.body.startingXp ?? 0,
        shopBudgetCopper: doc.body.shopBudgetCopper ?? 0,
      })
    }
  }
}

export async function syncFiltersIfStale() {
  const remoteRev = await checkRemoteDocumentRevision('player-filters')
  if (remoteRev > getLoadedDocumentRevision('player-filters')) {
    const doc = await loadDocument<Record<string, SavedFilter>>('player-filters')
    if (doc && doc.body) {
      filters.clear()
      for (const [email, value] of Object.entries(doc.body)) filters.set(email, value)
    }
  }
}

export async function syncBackupMetaIfStale(opts?: { fresh?: boolean }) {
  const remoteRev = await checkRemoteDocumentRevision('backup-metadata', opts)
  if (remoteRev > getLoadedDocumentRevision('backup-metadata')) {
    const doc = await loadDocument<BackupMetadataEntry[]>('backup-metadata')
    if (doc && Array.isArray(doc.body)) {
      backupMetadata.splice(0, backupMetadata.length, ...doc.body.slice(-100))
    }
  }
}

export async function addBoardCard(card: Omit<BoardCard, 'id'>) {
  return runExclusive('store:board', async () => {
    await syncBoardIfStale()
    const row = { ...card, id: randomUUID() }
    const backup = [...board]
    board.unshift(row)
    try {
      await commitDocument('campaign-board', board)
      return row
    } catch (err) {
      board.splice(0, board.length, ...backup)
      throw err
    }
  })
}

export async function removeBoardCard(id: string) {
  return runExclusive('store:board', async () => {
    await syncBoardIfStale()
    const index = board.findIndex((card) => card.id === id)
    if (index < 0) return false
    const backup = [...board]
    board.splice(index, 1)
    try {
      await commitDocument('campaign-board', board)
      return true
    } catch (err) {
      board.splice(0, board.length, ...backup)
      throw err
    }
  })
}

export async function proposeRules(
  next: Pick<CampaignRules, 'maxLevel' | 'subclassLevel' | 'startingXp' | 'shopBudgetCopper'> & {
    expectedVersion?: number
    secondarySubclassLevel?: number
    era?: CampaignRules['era']
    allowEpochDependent?: boolean
    allowLevelZero?: boolean
    initiativeRule?: CampaignRules['initiativeRule']
    combatTurnOrderMode?: CampaignRules['combatTurnOrderMode']
    defaultTimeZone?: string
    clanWeaponLinks?: CampaignRules['clanWeaponLinks']
    enabledOptionalGroups?: string[]
  },
  decision: 'keep-existing' | 'mark-review',
) {
  return runExclusive('store:rules', async () => {
    await syncRulesIfStale({ fresh: true })
    const prevRules = readRules()
    if (
      typeof next.expectedVersion === 'number' &&
      Number.isFinite(next.expectedVersion) &&
      prevRules.version !== next.expectedVersion
    ) {
      throw new ConflictError(
        `As regras da campanha mudaram para a versão ${prevRules.version} enquanto você editava a versão ${next.expectedVersion}. Revise as diferenças antes de gravar.`,
        {
          expectedVersion: next.expectedVersion,
          currentVersion: prevRules.version,
          currentRules: prevRules,
        },
      )
    }
    const maxLevel = Math.min(MAX_CHARACTER_LEVEL, Math.max(1, next.maxLevel))
    const subclassLevel = Math.min(maxLevel, Math.max(1, next.subclassLevel))
    const secondarySubclassLevel = Math.min(
      maxLevel,
      Math.max(subclassLevel, next.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL),
    )
    const affected = charactersOutsideRules(maxLevel, subclassLevel, secondarySubclassLevel)
    const saved: CampaignRules = {
      version: prevRules.version + 1,
      maxLevel,
      subclassLevel,
      secondarySubclassLevel,
      startingXp: Math.max(0, Math.floor(next.startingXp ?? prevRules.startingXp ?? 0)),
      shopBudgetCopper: Math.max(0, Math.floor(next.shopBudgetCopper ?? prevRules.shopBudgetCopper ?? 0)),
      era: next.era ?? prevRules.era ?? 'fantasia_medieval',
      allowEpochDependent: next.allowEpochDependent ?? prevRules.allowEpochDependent ?? false,
      allowLevelZero: next.allowLevelZero ?? prevRules.allowLevelZero ?? false,
      initiativeRule: next.initiativeRule ?? prevRules.initiativeRule ?? 'by_class',
      combatTurnOrderMode: next.combatTurnOrderMode ?? prevRules.combatTurnOrderMode ?? 'alternate_1_1',
      defaultTimeZone: next.defaultTimeZone?.trim() || prevRules.defaultTimeZone || 'America/Sao_Paulo',
      clanWeaponLinks: next.clanWeaponLinks ?? prevRules.clanWeaponLinks ?? [],
      enabledOptionalGroups: next.enabledOptionalGroups ?? prevRules.enabledOptionalGroups ?? [],
      updatedAt: new Date().toISOString(),
    }
    writeRules(saved)
    try {
      await commitDocument('campaign-rules', saved)
    } catch (err) {
      writeRules(prevRules)
      throw err
    }
    if (decision === 'mark-review') {
      const grouped = new Map<string, { email: string; characterId: string; reasons: string[] }>()
      for (const row of affected) {
        const key = `${row.email.toLowerCase()}::${row.characterId}`
        const cur = grouped.get(key) ?? { email: row.email, characterId: row.characterId, reasons: [] }
        cur.reasons.push(row.reason)
        grouped.set(key, cur)
      }
      for (const row of grouped.values()) {
        await noteRuleChange(
          row.email,
          row.characterId,
          `A regra mudou para a versão ${saved.version}. ${row.reasons.join(' ')}`,
        )
      }
    }
    return { rules: saved, decision, affected }
  })
}

export function listSecrets(sessionId?: string) {
  return secrets.filter((row) => !sessionId || row.sessionId === sessionId)
}

export async function addSecret(input: Omit<TableSecret, 'id' | 'createdAt'>) {
  return runExclusive('store:secrets', async () => {
    await syncSecretsIfStale()
    const row: TableSecret = { ...input, id: randomUUID(), createdAt: new Date().toISOString() }
    const backup = [...secrets]
    secrets.unshift(row)
    try {
      await commitDocument('mesa-secrets', secrets)
      return row
    } catch (err) {
      secrets.splice(0, secrets.length, ...backup)
      throw err
    }
  })
}

export async function removeSecret(id: string) {
  return runExclusive('store:secrets', async () => {
    await syncSecretsIfStale()
    const index = secrets.findIndex((row) => row.id === id)
    if (index < 0) return false
    const backup = [...secrets]
    secrets.splice(index, 1)
    try {
      await commitDocument('mesa-secrets', secrets)
      return true
    } catch (err) {
      secrets.splice(0, secrets.length, ...backup)
      throw err
    }
  })
}

export async function forgetSecretsForSession(sessionId: string) {
  return runExclusive('store:secrets', async () => {
    await syncSecretsIfStale()
    const next = secrets.filter((row) => row.sessionId !== sessionId)
    if (next.length === secrets.length) return
    const backup = [...secrets]
    secrets.splice(0, secrets.length, ...next)
    try {
      await commitDocument('mesa-secrets', secrets)
    } catch (err) {
      secrets.splice(0, secrets.length, ...backup)
      throw err
    }
  })
}

export function withTableSecrets<T extends { id: string }>(rows: T[], email?: string) {
  return rows.map((row) => {
    const { narratorNotes: _notes, sceneTrigger: _trigger, ...rest } = row as T & {
      narratorNotes?: string
      sceneTrigger?: string
    }
    const revealed = email ? secretsFor(row.id, email) : []
    return { ...rest, revealed }
  })
}

function secretsFor(entityId: string, email: string) {
  const sessions = new Set(seatedSessionIds(email))
  const key = email.trim().toLowerCase()
  return secrets
    .filter(
      (row) =>
        row.entityId === entityId &&
        sessions.has(row.sessionId) &&
        (!row.audienceEmail || row.audienceEmail.trim().toLowerCase() === key),
    )
    .map((row) => row.text)
}

export function readSavedFilters(email: string) {
  return filters.get(email.trim().toLowerCase()) ?? {}
}

export async function writeSavedFilters(email: string, patch: SavedFilter) {
  return runExclusive('store:filters', async () => {
    await syncFiltersIfStale()
    const key = email.trim().toLowerCase()
    const prev = filters.get(key)
    const next = { ...prev, ...patch }
    filters.set(key, next)
    try {
      await commitDocument('player-filters', Object.fromEntries(filters))
      return next
    } catch (err) {
      if (prev) filters.set(key, prev)
      else filters.delete(key)
      throw err
    }
  })
}

export async function deleteSavedFiltersForUser(email: string) {
  return runExclusive('store:filters', async () => {
    await syncFiltersIfStale()
    const key = email.trim().toLowerCase()
    if (!filters.has(key)) return
    const prev = filters.get(key)
    filters.delete(key)
    try {
      await commitDocument('player-filters', Object.fromEntries(filters))
    } catch (err) {
      if (prev) filters.set(key, prev)
      throw err
    }
  })
}

export function collectStorageManifest() {
  const urls = new Set<string>()
  const note = (value?: string | null) => {
    const trimmed = value?.trim()
    if (trimmed) urls.add(trimmed)
  }
  for (const profile of listProfiles()) {
    note(profile.avatarUrl)
    note(profile.bannerUrl)
    for (const character of profile.characters) note(character.portraitUrl)
  }
  for (const entity of listEntities()) {
    note(entity.imageUrl)
    note(entity.fileUrl)
  }
  return [...urls]
}

export function validateStorageManifest(paths: string[]) {
  const missing: string[] = []
  const ok: string[] = []
  for (const path of paths) {
    const trimmed = path.trim()
    if (!trimmed) continue
    if (trimmed.startsWith('data:') || trimmed.startsWith('http')) {
      ok.push(trimmed)
      continue
    }
    missing.push(trimmed)
  }
  return {
    total: paths.length,
    reachable: ok.length,
    needsManualCheck: missing.length,
    missing,
    note: 'URLs públicas e data URLs contam como referência. Arquivos privados no Storage exigem cópia externa separada.',
  }
}

const backupProfileSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1),
  characters: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      species: z.string().min(1),
      level: z.number().int().min(0).max(20),
      hp: z.object({ current: z.number(), max: z.number() }),
    }).passthrough(),
  ),
}).passthrough()

const backupSessionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  scheduledAt: z.string().min(1),
  status: z.enum(['scheduled', 'open', 'closed']).optional(),
}).passthrough()

const backupWalletSchema = z.object({
  gold: z.number().int().min(0),
  silver: z.number().int().min(0),
  copper: z.number().int().min(0),
})

const backupPayloadSchema = z
  .object({
    schemaVersion: z.string().optional(),
    exportedAt: z.string().optional(),
    profiles: z.array(backupProfileSchema).optional(),
    sessions: z.array(backupSessionSchema).optional(),
    handouts: z.array(z.object({ id: z.string().min(1) }).passthrough()).optional(),
    wallets: z.record(z.string(), backupWalletSchema).optional(),
    rules: z.record(z.string(), z.unknown()).optional(),
    board: z.array(z.object({ id: z.string().min(1), title: z.string().min(1) }).passthrough()).optional(),
    shop: z.record(z.string(), z.unknown()).optional(),
    workshopOrders: z.array(z.object({ id: z.string().min(1) }).passthrough()).optional(),
  })
  .refine(
    (obj) =>
      Boolean(
        obj.profiles !== undefined ||
        obj.sessions !== undefined ||
        obj.handouts !== undefined ||
        obj.wallets !== undefined ||
        obj.rules !== undefined ||
        obj.board !== undefined ||
        obj.shop !== undefined ||
        obj.workshopOrders !== undefined,
      ),
    { message: 'Arquivo de backup vazio ou sem seções reconhecidas.' },
  )

export function validateBackupPayload(raw: unknown): BackupFile {
  const parsed = backupPayloadSchema.safeParse(raw)
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? 'Estrutura de backup inválida.',
      parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    )
  }
  const file = parsed.data as BackupFile
  const seenEmails = new Set<string>()
  const seenChars = new Set<string>()
  for (const p of file.profiles ?? []) {
    const email = p.email.trim().toLowerCase()
    if (seenEmails.has(email)) throw new ValidationError(`E-mail duplicado no backup: ${email}`)
    seenEmails.add(email)
    for (const c of p.characters ?? []) {
      if (seenChars.has(c.id)) throw new ValidationError(`ID de personagem duplicado no backup: ${c.id}`)
      seenChars.add(c.id)
    }
  }
  const seenSessions = new Set<string>()
  for (const s of file.sessions ?? []) {
    if (seenSessions.has(s.id)) throw new ValidationError(`ID de sessão duplicado no backup: ${s.id}`)
    seenSessions.add(s.id)
  }
  return file
}

export function drillBackup(raw: unknown) {
  const file = validateBackupPayload(raw)
  const profiles = file.profiles ?? []
  const characters = profiles.reduce((sum, profile) => sum + (profile.characters?.length ?? 0), 0)
  const items = profiles.reduce(
    (sum, profile) =>
      sum + profile.characters.reduce((inner, character) => inner + (character.inventory?.length ?? 0), 0),
    0,
  )
  const wallets = Object.values(file.wallets ?? {})
  const images = profiles.reduce((sum, profile) => {
    const portraits = profile.characters.filter((character) => character.portraitUrl).length
    return sum + portraits + (profile.avatarUrl ? 1 : 0) + (profile.bannerUrl ? 1 : 0)
  }, 0)
  const manifestUrls = new Set<string>()
  for (const profile of profiles) {
    if (profile.avatarUrl?.trim()) manifestUrls.add(profile.avatarUrl.trim())
    if (profile.bannerUrl?.trim()) manifestUrls.add(profile.bannerUrl.trim())
    for (const character of profile.characters ?? []) {
      if (character.portraitUrl?.trim()) manifestUrls.add(character.portraitUrl.trim())
    }
  }
  return {
    wrote: false,
    schemaVersion: file.schemaVersion ?? 'legacy',
    profiles: profiles.length,
    characters,
    inventoryItems: items,
    sessions: file.sessions?.length ?? 0,
    handouts: file.handouts?.length ?? 0,
    wallets: wallets.length,
    gold: wallets.reduce((sum, wallet) => sum + (wallet.gold ?? 0), 0),
    silver: wallets.reduce((sum, wallet) => sum + (wallet.silver ?? 0), 0),
    copper: wallets.reduce((sum, wallet) => sum + (wallet.copper ?? 0), 0),
    imageReferences: images,
    storageManifest: [...manifestUrls],
    storageNote: 'A cópia guarda referências. Os arquivos binários do Storage devem ter cópia externa separada.',
  }
}

export async function recordBackupMetadata(input: Omit<BackupMetadataEntry, 'id' | 'createdAt'>) {
  return runExclusive('store:backup-meta', async () => {
    await syncBackupMetaIfStale({ fresh: true })
    const row: BackupMetadataEntry = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    }
    const prev = [...backupMetadata]
    backupMetadata.push(row)
    if (backupMetadata.length > 100) backupMetadata.splice(0, backupMetadata.length - 100)
    try {
      await commitDocument('backup-metadata', backupMetadata)
    } catch (err) {
      backupMetadata.splice(0, backupMetadata.length, ...prev)
      throw err
    }
    const sb = getSupabaseAdmin()
    if (sb && (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')) {
      const { error } = await sb.from('MetadadosBackup').insert({
        id: row.id,
        created_at: row.createdAt,
        scope: row.scope,
        schema_version: row.schemaVersion,
        status: row.status,
        record_counts: row.recordCounts,
        checksum_sha256: row.checksumSha256,
        external_ref: row.externalRef,
        verified_at: row.verifiedAt,
        operator_email: row.operatorEmail,
        notes: row.notes,
      })
      if (error && !/MetadadosBackup|schema cache|does not exist/i.test(error.message)) {
        console.warn('[backup] Falha ao gravar MetadadosBackup:', error.message)
      }
    }
    return row
  })
}

export function listBackupMetadata() {
  return [...backupMetadata].reverse()
}

/** Restaura backup com validação prévia, confirmação e rollback atômico (T19). */
export async function restoreBackup(raw: unknown, operatorEmail = 'system') {
  return runExclusive('store:restore', async () => {
    await Promise.all([
      syncProfilesIfStale({ fresh: true }),
      syncSessionsIfStale({ fresh: true }),
      syncCourtIfStale({ fresh: true }),
      syncShopIfStale({ fresh: true }),
      syncWorkshopOrdersIfStale({ fresh: true }),
      syncRulesIfStale({ fresh: true }),
      syncBoardIfStale(),
    ])
    const file = validateBackupPayload(raw)
    const report = drillBackup(file)
    const prevProfiles = clone(listProfiles())
    const prevSessions = clone(listScheduledSessions())
    const prevHandouts = clone(listHandouts(true))
    const prevWallets = clone(listWalletSnapshot())
    const prevShop = clone(snapshotShopState())
    const prevWorkshopOrders = clone(snapshotWorkshopOrders())
    const prevRules = clone(readRules())
    const prevBoard = clone(board)

    try {
      if (file.profiles) await replaceProfiles(file.profiles)
      if (file.sessions !== undefined || file.handouts !== undefined) {
        await replaceSessionBundle(file.sessions, file.handouts)
      }
      if (file.wallets) await replaceWalletMap(file.wallets)
      if (file.shop) await restoreShopSnapshotDurable(file.shop)
      if (Array.isArray(file.workshopOrders)) {
        await restoreWorkshopOrdersDurable(file.workshopOrders)
      }
      if (file.rules && typeof file.rules === 'object') {
        const nextRules: CampaignRules = {
          ...readRules(),
          ...(file.rules as Partial<CampaignRules>),
        }
        writeRules(nextRules)
        await commitDocument('campaign-rules', nextRules)
      }
      if (Array.isArray(file.board)) {
        board.splice(0, board.length, ...(file.board as BoardCard[]))
        await commitDocument('campaign-board', board)
      }

      const checksum = createHash('sha256').update(JSON.stringify(file)).digest('hex')
      await recordBackupMetadata({
        scope: 'logical_restore',
        schemaVersion: file.schemaVersion ?? SCHEMA_VERSION,
        status: 'verified',
        recordCounts: {
          profiles: report.profiles,
          characters: report.characters,
          sessions: report.sessions,
          wallets: report.wallets,
          workshopOrders: Array.isArray(file.workshopOrders) ? file.workshopOrders.length : 0,
        },
        checksumSha256: checksum,
        externalRef: null,
        verifiedAt: new Date().toISOString(),
        operatorEmail,
        notes: 'Restauração lógica validada.',
      }).catch((err) => {
        console.warn('[backup] Falha ao registrar metadados de restauração:', err instanceof Error ? err.message : err)
      })
      await recordOperation({
        email: operatorEmail,
        actorEmail: operatorEmail,
        kind: 'restore',
        summary: `Backup restaurado (${report.characters} fichas, ${report.sessions} mesas)`,
      })
      return {
        ...report,
        workshopOrders: Array.isArray(file.workshopOrders) ? file.workshopOrders.length : 0,
        shopRestored: Boolean(file.shop),
        wrote: true,
        current: campaignSnapshot(),
      }
    } catch (err) {
      await replaceProfiles(prevProfiles).catch(() => undefined)
      await replaceSessionBundle(prevSessions, prevHandouts).catch(() => undefined)
      await replaceWalletMap(prevWallets).catch(() => undefined)
      await restoreShopSnapshotDurable(prevShop).catch(() => undefined)
      await restoreWorkshopOrdersDurable(prevWorkshopOrders).catch(() => undefined)
      writeRules(prevRules)
      await commitDocument('campaign-rules', prevRules).catch(() => undefined)
      board.splice(0, board.length, ...prevBoard)
      await commitDocument('campaign-board', board).catch(() => undefined)
      throw err
    }
  })
}

export function campaignSnapshot(user?: { email: string; role: string }) {
  const allProfiles = listProfiles()
  const allSessions = listScheduledSessions()
  const allHandouts = listHandouts(true)
  const scopedSessions =
    user && user.role !== 'admin'
      ? allSessions.filter((s) => s.narratorEmail && s.narratorEmail.toLowerCase() === user.email.toLowerCase())
      : allSessions
  const scopedSessionIds = new Set(scopedSessions.map((s) => s.id))
  const scopedHandouts =
    user && user.role !== 'admin'
      ? allHandouts.filter((h) => h.scheduledSessionId && scopedSessionIds.has(h.scheduledSessionId))
      : allHandouts

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    rules: readRules(),
    board: listBoard(),
    profiles: user && user.role !== 'admin' ? [] : allProfiles,
    sessions: scopedSessions,
    handouts: scopedHandouts,
    wallets: user && user.role !== 'admin' ? {} : listWalletSnapshot(),
    shop: user && user.role !== 'admin' ? undefined : snapshotShopState(),
    workshopOrders: user && user.role !== 'admin' ? [] : snapshotWorkshopOrders(),
    storageManifest: collectStorageManifest(),
    backupHistory: listBackupMetadata().slice(0, 10),
    openSeats: scopedSessions
      .filter((session) => session.status === 'open')
      .map((session) => ({ id: session.id, title: session.title, seats: openSeats(session.id).length })),
  }
}

export async function syncVisualRestorePointsIfStale() {
  const remoteRev = await checkRemoteDocumentRevision('visual-restore-points')
  if (remoteRev > getLoadedDocumentRevision('visual-restore-points')) {
    const doc = await loadDocument<StoredVisualRestorePoint[]>('visual-restore-points')
    if (doc && Array.isArray(doc.body)) {
      restorePoints.splice(0, restorePoints.length, ...doc.body.slice(0, 15))
    }
  }
}

/** Lista apenas metadados visuais (sem jamais expor código JSON bruto ao usuário). */
export function listVisualRestorePoints(): VisualRestorePointSummary[] {
  return restorePoints.map(({ snapshot, ...summary }) => {
    const economicCoherent = Boolean(snapshot?.shop !== undefined && Array.isArray(snapshot?.workshopOrders))
    return {
      ...summary,
      schemaVersion: summary.schemaVersion ?? snapshot?.schemaVersion ?? 'legacy',
      economicCoherent,
      coverage: {
        included: economicCoherent
          ? RESTORE_POINT_COVERAGE_INCLUDED
          : [
              'Perfis, fichas, inventários, mesas, materiais, carteiras, regras e quadro (ponto legado sem estoque da loja nem pedidos da oficina)',
            ],
        excluded: RESTORE_POINT_COVERAGE_EXCLUDED,
      },
    }
  })
}

export async function createVisualRestorePoint(
  name: string,
  operatorEmail: string,
): Promise<VisualRestorePointSummary> {
  const cleanName = name.trim().slice(0, 140)
  if (!cleanName) throw new ValidationError('Informe um nome para o ponto de restauração.')
  return runExclusive('store:restore-points', async () => {
    await Promise.all([
      syncVisualRestorePointsIfStale(),
      syncProfilesIfStale({ fresh: true }),
      syncSessionsIfStale({ fresh: true }),
      syncCourtIfStale({ fresh: true }),
      syncShopIfStale({ fresh: true }),
      syncWorkshopOrdersIfStale({ fresh: true }),
      syncRulesIfStale({ fresh: true }),
      syncBoardIfStale(),
    ])
    const snap = campaignSnapshot()
    const profiles = clone(snap.profiles)
    const shopSnap = clone(snapshotShopState())
    const workshopSnap = clone(snapshotWorkshopOrders())
    const characters = profiles.reduce((acc, p) => acc + (p.characters?.length ?? 0), 0)
    const shopSoldUnits = Object.values(shopSnap.soldCounts ?? {}).reduce((sum, n) => sum + Math.max(0, Number(n) || 0), 0)
    const entry: StoredVisualRestorePoint = {
      id: randomUUID(),
      name: cleanName,
      createdAt: new Date().toISOString(),
      operatorEmail,
      schemaVersion: SCHEMA_VERSION,
      economicCoherent: true,
      counts: {
        profiles: profiles.length,
        characters,
        sessions: snap.sessions.length,
        wallets: Object.keys(snap.wallets ?? {}).length,
        shopSoldUnits,
        workshopOrders: workshopSnap.length,
      },
      coverage: {
        included: RESTORE_POINT_COVERAGE_INCLUDED,
        excluded: RESTORE_POINT_COVERAGE_EXCLUDED,
      },
      snapshot: {
        schemaVersion: SCHEMA_VERSION,
        exportedAt: snap.exportedAt,
        profiles,
        sessions: clone(snap.sessions),
        handouts: clone(snap.handouts),
        wallets: clone(snap.wallets),
        shop: shopSnap,
        workshopOrders: workshopSnap,
        rules: clone(snap.rules),
        board: clone(snap.board),
      },
    }
    const backup = [...restorePoints]
    restorePoints.unshift(entry)
    if (restorePoints.length > 15) restorePoints.length = 15
    try {
      await commitDocument('visual-restore-points', restorePoints)
      await recordOperation({
        email: operatorEmail,
        actorEmail: operatorEmail,
        kind: 'backup',
        summary: `Ponto de restauração criado: ${cleanName}`,
      })
      const { snapshot: _s, ...summary } = entry
      return summary
    } catch (err) {
      restorePoints.splice(0, restorePoints.length, ...backup)
      throw err
    }
  })
}

export async function restoreVisualRestorePoint(id: string, operatorEmail: string) {
  await syncVisualRestorePointsIfStale()
  const target = restorePoints.find((rp) => rp.id === id)
  if (!target) throw new ValidationError('Ponto de restauração não encontrado.')
  // R06: impedir restauração econômica parcial a partir de pontos legados sem estoque/pedidos
  if (target.snapshot.shop === undefined || !Array.isArray(target.snapshot.workshopOrders)) {
    throw new ValidationError(
      'Este ponto de restauração é de uma versão anterior e não contém o estoque da loja nem os pedidos da oficina. Crie um novo ponto completo ou use a recuperação de desastre em linha de comando para evitar divergência entre saldo, bolsa e estoque.',
    )
  }
  const report = await restoreBackup(target.snapshot, operatorEmail)
  return {
    id: target.id,
    name: target.name,
    profiles: report.profiles,
    characters: report.characters,
    sessions: report.sessions,
    wallets: report.wallets,
    workshopOrders: report.workshopOrders,
    shopRestored: report.shopRestored,
  }
}

export async function deleteVisualRestorePoint(id: string): Promise<boolean> {
  return runExclusive('store:restore-points', async () => {
    await syncVisualRestorePointsIfStale()
    const idx = restorePoints.findIndex((rp) => rp.id === id)
    if (idx < 0) return false
    const backup = [...restorePoints]
    restorePoints.splice(idx, 1)
    try {
      await commitDocument('visual-restore-points', restorePoints)
      return true
    } catch (err) {
      restorePoints.splice(0, restorePoints.length, ...backup)
      throw err
    }
  })
}
