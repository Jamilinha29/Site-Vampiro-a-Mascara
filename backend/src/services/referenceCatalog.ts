import { randomUUID } from 'crypto'
import { commitDocument, loadDocument } from './campaignDocuments.js'
import { COMPENDIUM_SCREENS, COMPENDIUM_SEED_ENTRIES } from './compendiumSeed.js'
import { PersistenceError } from './errors.js'
import { readJsonFile, writeJsonFile } from './localJson.js'
import { getSupabaseAdmin, isSharedDeploymentEnvironment } from './supabaseClient.js'

export const LEGACY_REFERENCE_KINDS = [
  'faith',
  'mortal_order',
  'monster_type',
  'equipment_type',
  'magic',
  'relic',
  'subclass',
] as const

export const COMPENDIUM_KINDS = [
  'attribute',
  'ability',
  'craft',
  'resource',
  'condition',
] as const

export const REFERENCE_KINDS = [...LEGACY_REFERENCE_KINDS, ...COMPENDIUM_KINDS] as const

export type CompendiumKind = (typeof COMPENDIUM_KINDS)[number]
export type ReferenceKind = (typeof REFERENCE_KINDS)[number]
export type ReferenceStatus = 'approved' | 'specialty' | 'candidate' | 'partial' | 'proposed'
export type ReferenceEra = 'medieval' | 'fantasia' | 'moderna' | 'depende_epoca'

export type ReferenceEntry = {
  id: string
  kind: ReferenceKind
  name: string
  description: string
  className: string
  faithPath: '' | 'luz' | 'trevas'
  itemKey?: string
  groupName?: string
  status?: ReferenceStatus
  parentKey?: string
  era?: ReferenceEra
  metadata?: Record<string, unknown>
  sortOrder: number
  updatedAt: string
}

export type ReferenceRejection = {
  line: number
  key?: string
  name?: string
  message: string
}

const FILE = 'reference-catalog.json'
const REFRESH_TTL_MS = 10_000
const entries = new Map<string, ReferenceEntry>()
const deletedSeedKeys = new Set<string>()
let lastRefreshedAt = 0
let dbHasSyncedRows = false
let extendedColumnsSupported = true
let refreshInFlight: Promise<void> | null = null

export function isCompendiumKind(value: string): value is CompendiumKind {
  return (COMPENDIUM_KINDS as readonly string[]).includes(value)
}

function isKind(value: string): value is ReferenceKind {
  return (REFERENCE_KINDS as readonly string[]).includes(value)
}

const KIND_FROM_SHEET: Record<string, ReferenceKind> = {
  magic_type: 'magic',
  relic_amulet_type: 'relic',
  relic_type: 'relic',
  atributos: 'attribute',
  atributo: 'attribute',
  habilidades: 'ability',
  habilidade: 'ability',
  oficios: 'craft',
  'ofícios': 'craft',
  oficio: 'craft',
  'ofício': 'craft',
  recursos: 'resource',
  recurso: 'resource',
  condicoes: 'condition',
  'condições': 'condition',
  condicao: 'condition',
  'condição': 'condition',
}

export function kindFromSheet(value: string): ReferenceKind | null {
  const clean = value.trim().toLowerCase()
  if (isKind(clean)) return clean
  return KIND_FROM_SHEET[clean] ?? null
}

const GROUP_SINGULAR_MAP: Record<string, string> = {
  físicos: 'Físico',
  fisicos: 'Físico',
  físico: 'Físico',
  fisico: 'Físico',
  sociais: 'Social',
  social: 'Social',
  mentais: 'Mental',
  mental: 'Mental',
  talentos: 'Talento',
  talento: 'Talento',
  perícias: 'Perícia',
  pericias: 'Perícia',
  perícia: 'Perícia',
  pericia: 'Perícia',
  conhecimentos: 'Conhecimento',
  conhecimento: 'Conhecimento',
}

export function normalizeGroupSingleWord(raw?: string): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return ''
  const mapped = GROUP_SINGULAR_MAP[trimmed.toLowerCase()]
  if (mapped) return mapped
  return trimmed.split(/\s+/)[0] ?? trimmed
}

export function normalizeItemKey(raw?: string, fallbackName?: string): string {
  const trimmed = (raw ?? '').trim()
  if (trimmed) return trimmed.replace(/\s+/g, '_')
  if (!fallbackName) return ''
  return fallbackName
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export function normalizeReferenceStatus(raw?: string): ReferenceStatus {
  const s = (raw ?? '').trim().toLowerCase()
  if (s === 'approved' || s === 'existe' || s === 'aprovado') return 'approved'
  if (s === 'specialty' || s.includes('especialidade')) return 'specialty'
  if (s === 'candidate' || s.includes('candidata')) return 'candidate'
  if (s === 'partial' || s === 'parcial') return 'partial'
  if (s === 'proposed' || s === 'proposto') return 'proposed'
  return 'approved'
}

export function normalizeReferenceEra(raw?: string): ReferenceEra {
  const s = (raw ?? '').trim().toLowerCase()
  if (s === 'moderna' || s.includes('modern')) return 'moderna'
  if (s === 'depende_epoca' || s.includes('depende')) return 'depende_epoca'
  if (s === 'fantasia' || s.includes('fantas') || s.includes('fantást')) return 'fantasia'
  return 'medieval'
}

function snapshot() {
  writeJsonFile(FILE, [...entries.values()])
}

export function listReference(kind?: ReferenceKind) {
  return [...entries.values()]
    .filter((row) => (kind ? row.kind === kind : true))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'))
}

/**
 * Retorna os itens salvos e, para as 5 abas do Compêndio (attribute, ability, craft, resource, condition),
 * mescla com o seed oficial dos 411 registros caso ainda não tenham sido persistidos no banco/memória,
 * respeitando edições e exclusões feitas pela narradora.
 */
export function listEffectiveReference(
  kind: ReferenceKind,
  filters?: {
    era?: 'medieval' | 'fantasia_medieval' | 'moderna' | 'todas'
    allowEpochDependent?: boolean
    status?: ReferenceStatus[]
    group?: string
    includeProposed?: boolean
  },
): ReferenceEntry[] {
  const saved = listReference(kind)
  let base: ReferenceEntry[]
  if (!isCompendiumKind(kind)) {
    base = saved
  } else {
    const byKey = new Map<string, ReferenceEntry>()
    for (const seedRow of COMPENDIUM_SEED_ENTRIES) {
      if (seedRow.kind !== kind) continue
      const seedId = `${seedRow.kind}:${(seedRow.itemKey ?? seedRow.name).toLowerCase()}`
      if (deletedSeedKeys.has(seedId)) continue
      byKey.set(seedId, seedRow)
    }
    for (const row of saved) {
      const k = `${row.kind}:${(row.itemKey || row.name).toLowerCase()}`
      byKey.set(k, row)
    }
    base = [...byKey.values()].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'),
    )
  }

  if (!filters) return base

  return base.filter((row) => {
    if (filters.group && sameText(row.groupName ?? '', filters.group) === false) {
      return false
    }
    if (filters.status && filters.status.length > 0) {
      const st = row.status ?? 'approved'
      if (!filters.status.includes(st)) return false
    } else if (filters.includeProposed === false) {
      const st = row.status ?? 'approved'
      if (st === 'proposed' || st === 'candidate') return false
    }
    if (filters.era && filters.era !== 'todas') {
      const itemEra = row.era ?? 'medieval'
      if (itemEra === 'depende_epoca' && !filters.allowEpochDependent) return false
      if (filters.era === 'medieval' && itemEra !== 'medieval' && itemEra !== 'depende_epoca') return false
      if (
        filters.era === 'fantasia_medieval' &&
        itemEra !== 'medieval' &&
        itemEra !== 'fantasia' &&
        itemEra !== 'depende_epoca'
      ) {
        return false
      }
    }
    return true
  })
}

export function listCompendiumScreens() {
  return COMPENDIUM_SCREENS
}

function sameText(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

function findSameEntry(
  pool: Iterable<ReferenceEntry>,
  kind: ReferenceKind,
  name: string,
  className: string,
  itemKey?: string,
) {
  const cleanKey = (itemKey ?? '').trim().toLowerCase()
  for (const row of pool) {
    if (row.kind !== kind) continue
    if (cleanKey && row.itemKey && row.itemKey.trim().toLowerCase() === cleanKey) {
      return row
    }
    if (sameText(row.name, name) && sameText(row.className, className)) {
      return row
    }
  }
  return undefined
}

function sameMetadata(a?: Record<string, unknown>, b?: Record<string, unknown>) {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {})
}

export type ReferenceRowInput = Partial<ReferenceEntry> & { name?: string }

function prepareMergePlan(kind: ReferenceKind, rows: ReferenceRowInput[]) {
  const now = new Date().toISOString()
  const added: ReferenceEntry[] = []
  const updated: ReferenceEntry[] = []
  const rejections: ReferenceRejection[] = []
  let skipped = 0
  const seenKeysInBatch = new Set<string>()
  const baseCount = listReference(kind).length

  rows.forEach((row, idx) => {
    const line = idx + 1
    const name = (row.name ?? '').trim()
    if (!name) {
      rejections.push({ line, key: row.itemKey, message: 'Nome obrigatório ausente.' })
      return
    }
    const className = kind === 'subclass' ? row.className?.trim() ?? '' : ''
    if (kind === 'subclass' && !className) {
      rejections.push({ line, name, message: 'Subclasse exige class_name / Classe.' })
      return
    }
    const faithPath =
      kind === 'faith' && (row.faithPath === 'luz' || row.faithPath === 'trevas') ? row.faithPath : ''
    const itemKey = isCompendiumKind(kind)
      ? normalizeItemKey(row.itemKey, name)
      : (row.itemKey ?? '').trim()

    if (isCompendiumKind(kind) && !itemKey) {
      rejections.push({ line, name, message: 'Chave estável inválida.' })
      return
    }

    const batchDedupeKey = itemKey
      ? `${kind}:key:${itemKey.toLowerCase()}`
      : `${kind}:name:${className.toLowerCase()}:${name.toLowerCase()}`
    if (seenKeysInBatch.has(batchDedupeKey)) {
      skipped += 1
      return
    }
    seenKeysInBatch.add(batchDedupeKey)

    const description = row.description?.trim() ?? ''
    const groupName = isCompendiumKind(kind)
      ? normalizeGroupSingleWord(row.groupName)
      : (row.groupName ?? '').trim()
    const status = isCompendiumKind(kind)
      ? normalizeReferenceStatus(row.status)
      : row.status
    const parentKey = (row.parentKey ?? '').trim()
    const era = isCompendiumKind(kind) ? normalizeReferenceEra(row.era) : row.era
    const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : undefined

    const existing =
      findSameEntry(entries.values(), kind, name, className, itemKey) ??
      findSameEntry(added, kind, name, className, itemKey) ??
      findSameEntry(updated, kind, name, className, itemKey)

    if (existing) {
      const unchanged =
        sameText(existing.name, name) &&
        sameText(existing.description, description) &&
        existing.faithPath === faithPath &&
        (existing.itemKey ?? '') === itemKey &&
        (existing.groupName ?? '') === groupName &&
        (existing.status ?? 'approved') === (status ?? 'approved') &&
        (existing.parentKey ?? '') === parentKey &&
        (existing.era ?? 'medieval') === (era ?? 'medieval') &&
        sameMetadata(existing.metadata, metadata ?? existing.metadata)

      if (unchanged) {
        skipped += 1
        return
      }

      const next: ReferenceEntry = {
        ...existing,
        name: name || existing.name,
        description: description || existing.description,
        faithPath: faithPath || existing.faithPath,
        ...(itemKey ? { itemKey } : {}),
        ...(groupName ? { groupName } : {}),
        ...(status ? { status } : {}),
        ...(parentKey || existing.parentKey ? { parentKey: parentKey || existing.parentKey } : {}),
        ...(era ? { era } : {}),
        ...(metadata || existing.metadata ? { metadata: { ...(existing.metadata ?? {}), ...(metadata ?? {}) } } : {}),
        updatedAt: now,
      }
      const addedIndex = added.findIndex((item) => item.id === existing.id)
      if (addedIndex >= 0) {
        added[addedIndex] = next
        return
      }
      const updatedIndex = updated.findIndex((item) => item.id === existing.id)
      if (updatedIndex >= 0) updated[updatedIndex] = next
      else updated.push(next)
      return
    }

    added.push({
      id: row.id && /^[0-9a-f-]{36}$/i.test(row.id) ? row.id : randomUUID(),
      kind,
      name,
      description,
      className,
      faithPath,
      ...(itemKey ? { itemKey } : {}),
      ...(groupName ? { groupName } : {}),
      ...(status ? { status } : {}),
      ...(parentKey ? { parentKey } : {}),
      ...(era ? { era } : {}),
      ...(metadata ? { metadata } : {}),
      sortOrder: row.sortOrder ?? baseCount + added.length,
      updatedAt: now,
    })
  })

  return { added, updated, skipped, rejections }
}

export function previewReferenceKind(kind: ReferenceKind, rows: ReferenceRowInput[]) {
  const plan = prepareMergePlan(kind, rows)
  return {
    preview: true as const,
    kind,
    added: plan.added.length,
    updated: plan.updated.length,
    skipped: plan.skipped,
    rejected: plan.rejections.length,
    rejections: plan.rejections,
  }
}

/** Acrescenta linhas novas. Nome/chave igual com os mesmos dados é duplicata e fica de fora. */
export async function mergeReferenceKind(
  kind: ReferenceKind,
  rows: Array<Partial<ReferenceEntry> & { name: string }>,
) {
  const { added, updated, skipped, rejections } = prepareMergePlan(kind, rows)
  await upsertReferenceRows([...added, ...updated])
  for (const row of [...added, ...updated]) {
    entries.set(row.id, row)
    if (isCompendiumKind(row.kind)) {
      deletedSeedKeys.delete(`${row.kind}:${(row.itemKey || row.name).toLowerCase()}`)
    }
  }
  snapshot()
  return {
    added: added.length,
    updated: updated.length,
    skipped,
    rejected: rejections.length,
    rejections,
    items: isCompendiumKind(kind) ? listEffectiveReference(kind) : listReference(kind),
  }
}

export async function seedCompendiumDefaults() {
  let totalAdded = 0
  let totalUpdated = 0
  let totalSkipped = 0
  const byKind: Record<string, { added: number; updated: number; skipped: number }> = {}
  for (const kind of COMPENDIUM_KINDS) {
    const seedRows = COMPENDIUM_SEED_ENTRIES.filter((r) => r.kind === kind) as Array<
      Partial<ReferenceEntry> & { name: string }
    >
    const res = await mergeReferenceKind(kind, seedRows)
    byKind[kind] = { added: res.added, updated: res.updated, skipped: res.skipped }
    totalAdded += res.added
    totalUpdated += res.updated
    totalSkipped += res.skipped
  }
  return { total: COMPENDIUM_SEED_ENTRIES.length, added: totalAdded, updated: totalUpdated, skipped: totalSkipped, byKind }
}

export async function upsertReference(input: Partial<ReferenceEntry> & { kind: ReferenceKind; name: string }) {
  const className = input.kind === 'subclass' ? input.className?.trim() ?? '' : ''
  const itemKey = isCompendiumKind(input.kind)
    ? normalizeItemKey(input.itemKey, input.name)
    : (input.itemKey ?? '').trim()
  const current =
    (input.id ? entries.get(input.id) : undefined) ??
    findSameEntry(entries.values(), input.kind, input.name, className, itemKey) ??
    (isCompendiumKind(input.kind)
      ? findSameEntry(COMPENDIUM_SEED_ENTRIES, input.kind, input.name, className, itemKey)
      : undefined)

  const groupName =
    input.groupName !== undefined
      ? isCompendiumKind(input.kind)
        ? normalizeGroupSingleWord(input.groupName)
        : input.groupName.trim()
      : current?.groupName
  const status =
    input.status !== undefined
      ? normalizeReferenceStatus(input.status)
      : current?.status ?? (isCompendiumKind(input.kind) ? 'approved' : undefined)
  const parentKey = input.parentKey !== undefined ? input.parentKey.trim() : current?.parentKey
  const era =
    input.era !== undefined
      ? normalizeReferenceEra(input.era)
      : current?.era ?? (isCompendiumKind(input.kind) ? 'medieval' : undefined)
  const metadata =
    input.metadata !== undefined || current?.metadata
      ? { ...(current?.metadata ?? {}), ...(input.metadata ?? {}) }
      : undefined

  const row: ReferenceEntry = {
    id: current?.id ?? input.id ?? randomUUID(),
    kind: input.kind,
    name: input.name.trim(),
    description: input.description?.trim() ?? current?.description ?? '',
    className: input.kind === 'subclass' ? className || current?.className || '' : '',
    faithPath:
      input.kind === 'faith' && (input.faithPath === 'luz' || input.faithPath === 'trevas')
        ? input.faithPath
        : input.kind === 'faith'
          ? current?.faithPath ?? ''
          : '',
    ...(itemKey ? { itemKey } : {}),
    ...(groupName ? { groupName } : {}),
    ...(status ? { status } : {}),
    ...(parentKey ? { parentKey } : {}),
    ...(era ? { era } : {}),
    ...(metadata ? { metadata } : {}),
    sortOrder: input.sortOrder ?? current?.sortOrder ?? listReference(input.kind).length,
    updatedAt: new Date().toISOString(),
  }
  await upsertReferenceRows([row])
  entries.set(row.id, row)
  if (isCompendiumKind(row.kind)) {
    const seedKey = `${row.kind}:${(row.itemKey || row.name).toLowerCase()}`
    if (deletedSeedKeys.delete(seedKey)) {
      await persistDeletedSeedKeys()
    }
  }
  snapshot()
  return row
}

const DELETED_SEEDS_DOC = 'reference-deleted-seeds'

async function persistDeletedSeedKeys() {
  if (process.env.NODE_ENV === 'test' && process.env.BELADONA_TEST_USE_ENV !== 'true') return
  await commitDocument(DELETED_SEEDS_DOC, [...deletedSeedKeys]).catch((err) => {
    console.warn('[catálogo] Falha ao persistir exclusões do compêndio:', err instanceof Error ? err.message : err)
  })
}

async function hydrateDeletedSeedKeys() {
  if (process.env.NODE_ENV === 'test' && process.env.BELADONA_TEST_USE_ENV !== 'true') return
  const doc = await loadDocument<string[]>(DELETED_SEEDS_DOC).catch(() => null)
  if (doc && Array.isArray(doc.body)) {
    deletedSeedKeys.clear()
    for (const key of doc.body) {
      if (typeof key === 'string' && key) deletedSeedKeys.add(key)
    }
  }
}

export async function deleteReference(id: string) {
  const row = entries.get(id) ?? COMPENDIUM_SEED_ENTRIES.find((item) => item.id === id)
  if (!row) return false
  const useEnvInTest = process.env.NODE_ENV === 'test' && process.env.BELADONA_TEST_USE_ENV === 'true'
  const sb = process.env.NODE_ENV === 'test' && !useEnvInTest ? null : getSupabaseAdmin()
  if (!sb && isSharedDeploymentEnvironment()) {
    throw new PersistenceError('Banco durável não configurado neste ambiente publicado.')
  }
  if (sb) {
    const { error } = await sb.from('CatalogoReferencia').delete().eq('id', id)
    if (error) {
      console.warn('[catálogo] Falha ao excluir:', error.message)
      throw new PersistenceError('Não foi possível excluir no banco. O item continua no catálogo.', error)
    }
  }
  entries.delete(id)
  if (isCompendiumKind(row.kind)) {
    deletedSeedKeys.add(`${row.kind}:${(row.itemKey || row.name).toLowerCase()}`)
    await persistDeletedSeedKeys()
  }
  lastRefreshedAt = Date.now()
  snapshot()
  return true
}

function legacyDbRecord(row: ReferenceEntry) {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    description: row.description,
    class_name: row.className,
    faith_path: row.faithPath,
    sort_order: row.sortOrder,
    updated_at: row.updatedAt,
  }
}

function dbRecord(row: ReferenceEntry) {
  if (!extendedColumnsSupported) return legacyDbRecord(row)
  return {
    ...legacyDbRecord(row),
    item_key: row.itemKey ?? '',
    group_name: row.groupName ?? '',
    status: row.status ?? 'approved',
    parent_key: row.parentKey ?? '',
    era: row.era ?? 'medieval',
    metadata: row.metadata ?? {},
  }
}

async function upsertReferenceRows(rows: ReferenceEntry[]) {
  lastRefreshedAt = Date.now()
  const useEnvInTest = process.env.NODE_ENV === 'test' && process.env.BELADONA_TEST_USE_ENV === 'true'
  if (process.env.NODE_ENV === 'test' && !useEnvInTest) return
  const sb = getSupabaseAdmin()
  if (!sb) {
    if (isSharedDeploymentEnvironment()) {
      throw new PersistenceError('Banco durável não configurado neste ambiente publicado.')
    }
    return
  }
  if (!rows.length) return
  let { error } = await sb.from('CatalogoReferencia').upsert(rows.map(dbRecord), { onConflict: 'id' })
  if (error && extendedColumnsSupported && /column .* does not exist|PGRST204/i.test(error.message)) {
    extendedColumnsSupported = false
    const fallbackRes = await sb.from('CatalogoReferencia').upsert(rows.map(legacyDbRecord), { onConflict: 'id' })
    error = fallbackRes.error
  }
  if (!error) return
  if (!/duplicate key/i.test(error.message)) {
    console.warn('[catálogo] Falha ao gravar:', error.message)
    throw new PersistenceError('Não foi possível gravar o catálogo no banco. A lista anterior continua valendo.', error)
  }
  for (const row of rows) {
    const record = dbRecord(row)
    const { id: _id, ...rest } = record
    const { data, error: updateError } = await sb
      .from('CatalogoReferencia')
      .update(rest)
      .eq('kind', row.kind)
      .eq('name', row.name)
      .eq('class_name', row.className)
      .select('id')
    if (updateError || !data?.length) {
      console.warn('[catálogo] Falha ao gravar:', updateError?.message ?? error.message)
      throw new PersistenceError(
        'Não foi possível gravar o catálogo no banco. A lista anterior continua valendo.',
        updateError ?? error,
      )
    }
  }
}

function applyRows(rows: ReferenceEntry[]) {
  entries.clear()
  for (const row of rows) {
    if (!isKind(row.kind) || !row.name) continue
    entries.set(row.id, row)
  }
}

export async function hydrateReferenceCatalog() {
  const local = readJsonFile<ReferenceEntry[]>(FILE)
  if (local?.length && !dbHasSyncedRows && entries.size === 0) applyRows(local)
  await hydrateDeletedSeedKeys()

  const useEnvInTest = process.env.NODE_ENV === 'test' && process.env.BELADONA_TEST_USE_ENV === 'true'
  const sb = process.env.NODE_ENV === 'test' && !useEnvInTest ? null : getSupabaseAdmin()
  if (!sb) {
    if (entries.size) console.log(`[catálogo] ${entries.size} item(ns) da cópia local`)
    return
  }
  const PAGE = 1000
  const loadPaged = async (columns: string): Promise<{ rows: Array<Record<string, unknown>>; error: { message: string } | null }> => {
    const acc: Array<Record<string, unknown>> = []
    for (let offset = 0; offset < 50_000; offset += PAGE) {
      const res = await sb
        .from('CatalogoReferencia')
        .select(columns)
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + PAGE - 1)
      if (res.error) return { rows: [], error: res.error }
      const chunk = (res.data as unknown as Array<Record<string, unknown>> | null) ?? []
      acc.push(...chunk)
      if (chunk.length < PAGE) break
    }
    return { rows: acc, error: null }
  }

  let data: Array<Record<string, unknown>> | null = null
  let error: { message: string } | null = null

  if (extendedColumnsSupported) {
    const res = await loadPaged(
      'id, kind, name, description, class_name, faith_path, item_key, group_name, status, parent_key, era, metadata, sort_order, updated_at',
    )
    if (res.error && /column .* does not exist|PGRST204/i.test(res.error.message)) {
      extendedColumnsSupported = false
    } else {
      data = res.rows
      error = res.error
    }
  }

  if (!extendedColumnsSupported) {
    const res = await loadPaged('id, kind, name, description, class_name, faith_path, sort_order, updated_at')
    data = res.rows
    error = res.error
  }

  if (error) {
    console.warn('[catálogo] Supabase indisponível, mantendo cópia local:', error.message)
    return
  }
  const nextRows: ReferenceEntry[] = []
  for (const raw of data ?? []) {
    const kind = kindFromSheet(String(raw.kind))
    if (!kind || !textName(raw.name)) continue
    const itemKey = typeof raw.item_key === 'string' && raw.item_key.trim() ? raw.item_key.trim() : undefined
    const groupName = typeof raw.group_name === 'string' && raw.group_name.trim() ? raw.group_name.trim() : undefined
    const status = typeof raw.status === 'string' && raw.status.trim() ? normalizeReferenceStatus(raw.status) : undefined
    const parentKey = typeof raw.parent_key === 'string' && raw.parent_key.trim() ? raw.parent_key.trim() : undefined
    const era = typeof raw.era === 'string' && raw.era.trim() ? normalizeReferenceEra(raw.era) : undefined
    const metadata =
      raw.metadata && typeof raw.metadata === 'object' && Object.keys(raw.metadata as object).length > 0
        ? (raw.metadata as Record<string, unknown>)
        : undefined
    nextRows.push({
      id: String(raw.id),
      kind,
      name: String(raw.name).trim(),
      description: String(raw.description ?? ''),
      className: String(raw.class_name ?? ''),
      faithPath: raw.faith_path === 'luz' || raw.faith_path === 'trevas' ? raw.faith_path : '',
      ...(itemKey ? { itemKey } : {}),
      ...(groupName ? { groupName } : {}),
      ...(status ? { status } : {}),
      ...(parentKey ? { parentKey } : {}),
      ...(era ? { era } : {}),
      ...(metadata ? { metadata } : {}),
      sortOrder: Number(raw.sort_order ?? 0),
      updatedAt: String(raw.updated_at ?? new Date().toISOString()),
    })
  }
  if (nextRows.length > 0) {
    dbHasSyncedRows = true
    applyRows(nextRows)
    snapshot()
    lastRefreshedAt = Date.now()
    console.log(`[catálogo] ${entries.size} item(ns) sincronizados do banco`)
    return
  }
  if (dbHasSyncedRows || isSharedDeploymentEnvironment()) {
    applyRows([])
    snapshot()
  }
  lastRefreshedAt = Date.now()
  if (entries.size) console.log(`[catálogo] banco vazio — ${entries.size} item(ns) da cópia local`)
}

function textName(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0
}

export async function refreshReferenceFromDatabase(force = false) {
  if (!force && Date.now() - lastRefreshedAt < REFRESH_TTL_MS) return
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = hydrateReferenceCatalog()
    .then(() => {
      lastRefreshedAt = Date.now()
    })
    .finally(() => {
      refreshInFlight = null
    })
  return refreshInFlight
}

/** Só para testes automatizados. */
export function resetReferenceCatalogForTests() {
  entries.clear()
  deletedSeedKeys.clear()
  lastRefreshedAt = 0
  dbHasSyncedRows = false
  extendedColumnsSupported = true
  refreshInFlight = null
}
