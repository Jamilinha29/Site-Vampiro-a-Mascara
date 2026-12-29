import { randomUUID } from 'crypto'
import { commitDocument, loadDocument } from './campaignDocuments.js'
import { COMPENDIUM_SCREENS, COMPENDIUM_SEED_ENTRIES } from './compendiumSeed.js'
import { READY_SKILL_SEED_ENTRIES } from './readySkillSeed.js'
import { PersistenceError } from './errors.js'
import { readJsonFile, writeJsonFile } from './localJsonStorage.js'
import { getSupabaseAdmin, isSharedDeploymentEnvironment } from './supabaseClient.js'
import { normalizeCraftCompetenceKey, normalizeDieNotation } from './rpgRulesEngine.js'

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

export const EXTENDED_V13_KINDS = [
  'aptitude',
  'material',
  'npc',
  'race',
  'vampire_clan',
  'bloodline',
  'myth',
  'xp_rule',
  'ready_skill',
  'grimoire',
] as const

export const REFERENCE_KINDS = [
  ...LEGACY_REFERENCE_KINDS,
  ...COMPENDIUM_KINDS,
  ...EXTENDED_V13_KINDS,
] as const

export type CompendiumKind = (typeof COMPENDIUM_KINDS)[number]
export type ReferenceKind = (typeof REFERENCE_KINDS)[number]
export type ReferenceStatus = 'approved' | 'specialty' | 'candidate' | 'partial' | 'proposed'
export type ReferenceEra = 'medieval' | 'fantasia' | 'moderna' | 'depende_epoca'
export type ReferenceSyncMode = 'merge' | 'sync' | 'complement'

export type ReferenceRemovedItem = {
  id: string
  kind: ReferenceKind
  name: string
  className?: string
  itemKey?: string
  groupName?: string
  fromSeed?: boolean
}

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
  // Legados / compatibilidade
  magic_type: 'magic',
  magia: 'magic',
  relic_amulet_type: 'relic',
  relic_type: 'relic',
  reliquia: 'relic',
  reliquias: 'relic',
  // 18 abas oficiais v13
  fe: 'faith',
  religiao: 'faith',
  religioes: 'faith',
  religions: 'faith',
  catedrais: 'faith',
  cacador: 'mortal_order',
  cacadores: 'mortal_order',
  ordens: 'mortal_order',
  'ordens mortais': 'mortal_order',
  hunters: 'mortal_order',
  monstro: 'monster_type',
  monstros: 'monster_type',
  'tipos de monstro': 'monster_type',
  criaturas: 'monster_type',
  monsters: 'monster_type',
  equipamento: 'equipment_type',
  equipamentos: 'equipment_type',
  'tipos de equipamento': 'equipment_type',
  equipment: 'equipment_type',
  subclasse: 'subclass',
  subclasses: 'subclass',
  atributo: 'attribute',
  atributos: 'attribute',
  attributes: 'attribute',
  aptidao: 'aptitude',
  aptidoes: 'aptitude',
  aptitudes: 'aptitude',
  habilidade: 'ability',
  habilidades: 'ability',
  'habilidades e especialidades': 'ability',
  'habilidades prontas': 'ready_skill',
  'habilidade pronta': 'ready_skill',
  grimorio: 'grimoire',
  grimorios: 'grimoire',
  especialidades: 'ability',
  abilities: 'ability',
  oficio: 'craft',
  oficios: 'craft',
  profissao: 'craft',
  profissoes: 'craft',
  crafts: 'craft',
  recurso: 'resource',
  recursos: 'resource',
  resources: 'resource',
  condicao: 'condition',
  condicoes: 'condition',
  conditions: 'condition',
  material: 'material',
  materiais: 'material',
  materials: 'material',
  npc: 'npc',
  npcs: 'npc',
  raca: 'race',
  racas: 'race',
  especies: 'race',
  races: 'race',
  cla: 'vampire_clan',
  clas: 'vampire_clan',
  'clas vampiricos': 'vampire_clan',
  'vampire clans': 'vampire_clan',
  bloodline: 'bloodline',
  bloodlines: 'bloodline',
  linhagens: 'bloodline',
  'linhagens vampiricas': 'bloodline',
  mito: 'myth',
  mitos: 'myth',
  contos: 'myth',
  'contos e mitos': 'myth',
  myths: 'myth',
  xp: 'xp_rule',
  'regra de xp': 'xp_rule',
  'regras de xp': 'xp_rule',
  experiencia: 'xp_rule',
}

function normalizeSheetLookup(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^\d+[\s._-]+/, '')
    .replace(/\s+/g, ' ')
}

export function kindFromSheet(value: string): ReferenceKind | null {
  const raw = value.trim().toLowerCase()
  if (isKind(raw)) return raw
  const norm = normalizeSheetLookup(value)
  if (isKind(norm)) return norm
  return KIND_FROM_SHEET[norm] ?? KIND_FROM_SHEET[raw] ?? null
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

/**
 * Normaliza o grupo/família respeitando a regra da v13:
 * Ofícios (`craft`) e catálogos ricos preservam integralmente os nomes compostos
 * (como as 16 famílias de Ofícios: "Campo, Caça e Extração", "Metalurgia e Armamento", etc.).
 */
export function normalizeGroupForKind(kind: ReferenceKind, raw?: string): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return ''
  if (kind === 'attribute' || kind === 'ability') {
    return normalizeGroupSingleWord(trimmed)
  }
  return trimmed
}

function usesGeneratedItemKey(kind: ReferenceKind): boolean {
  return isCompendiumKind(kind) || kind === 'aptitude'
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

export function referenceCatalogStamp(): string {
  let max = ''
  for (const row of entries.values()) {
    if ((row.updatedAt ?? '') > max) max = row.updatedAt
  }
  return `${entries.size}:${max}`
}

/**
 * Retorna os itens salvos e, para as 5 abas do Compêndio (attribute, ability, craft, resource, condition),
 * mescla com o seed oficial dos 411 registros caso ainda não tenham sido persistidos no banco/memória,
 * respeitando edições e exclusões feitas pela narradora.
 */
function pickMetaStr(meta: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const val = meta[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
  }
  return ''
}

function normalizeEntryMetadataAndParent(
  kind: ReferenceKind,
  rawParentKey?: string,
  rawMetadata?: Record<string, unknown>,
): { parentKey: string; metadata?: Record<string, unknown> } {
  const baseMeta = rawMetadata && typeof rawMetadata === 'object' ? { ...rawMetadata } : undefined
  if (kind === 'craft') {
    const rawComp =
      (rawParentKey ?? '').trim() ||
      (baseMeta ? pickMetaStr(baseMeta, 'competenceKey', 'competencia', 'aptitudeName', 'aptidao', 'parent_key') : '')
    const normalizedComp = normalizeCraftCompetenceKey(rawComp)
    const nextMeta = baseMeta ? { ...baseMeta } : {}
    if (rawComp && normalizedComp && rawComp !== normalizedComp && !nextMeta.rawCompetence) {
      nextMeta.rawCompetence = rawComp
    }
    if (normalizedComp) {
      nextMeta.competenceKey = normalizedComp
    }
    return {
      parentKey: normalizedComp || (rawParentKey ?? '').trim(),
      metadata: Object.keys(nextMeta).length ? nextMeta : undefined,
    }
  }

  if (kind === 'subclass' && baseMeta) {
    const nextMeta = { ...baseMeta }
    const rawHpDie = pickMetaStr(nextMeta, 'hpDie', 'dado_hp', 'dadoHp', 'hp_die', 'Dado HP')
    const rawManaDie = pickMetaStr(nextMeta, 'manaDie', 'dado_mana', 'dadoMana', 'mana_die', 'Dado Mana')
    const rawCaDie = pickMetaStr(
      nextMeta,
      'caDie',
      'dado_ca',
      'dado_ca_base',
      'dadoCa',
      'ca_die',
      'Dado CA',
      'Dado CA Base',
    )
    const rawInitBase = pickMetaStr(
      nextMeta,
      'initiativeBase',
      'iniciativa_base',
      'iniciativaBase',
      'iniciativa_regra_unica',
      'Iniciativa Base',
    )
    const rawInitClass = pickMetaStr(
      nextMeta,
      'initiativeClass',
      'iniciativa_classe',
      'iniciativaClasse',
      'iniciativa_por_classe',
      'Iniciativa Classe',
    )
    if (rawHpDie) nextMeta.hpDie = normalizeDieNotation(rawHpDie) ?? rawHpDie
    if (rawManaDie) nextMeta.manaDie = normalizeDieNotation(rawManaDie) ?? rawManaDie
    if (rawCaDie) nextMeta.caDie = normalizeDieNotation(rawCaDie) ?? rawCaDie
    if (rawInitBase) nextMeta.initiativeBase = rawInitBase
    if (rawInitClass) nextMeta.initiativeClass = rawInitClass
    return {
      parentKey: (rawParentKey ?? '').trim(),
      metadata: Object.keys(nextMeta).length ? nextMeta : undefined,
    }
  }

  return {
    parentKey: (rawParentKey ?? '').trim(),
    metadata: baseMeta && Object.keys(baseMeta).length ? baseMeta : undefined,
  }
}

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
  if (kind === 'ready_skill') {
    const byKey = new Map<string, ReferenceEntry>()
    for (const seedRow of READY_SKILL_SEED_ENTRIES) {
      const k = `${seedRow.kind}:${(seedRow.itemKey || seedRow.name).toLowerCase()}`
      byKey.set(k, seedRow)
    }
    for (const row of saved) {
      const k = `${row.kind}:${(row.itemKey || row.name).toLowerCase()}`
      byKey.set(k, row)
    }
    base = [...byKey.values()].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'),
    )
  } else if (!isCompendiumKind(kind)) {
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

  if (kind === 'craft') {
    base = base.map((row) => {
      const normalized = normalizeEntryMetadataAndParent('craft', row.parentKey, row.metadata)
      if (
        normalized.parentKey === (row.parentKey ?? '') &&
        sameMetadata(normalized.metadata, row.metadata)
      ) {
        return row
      }
      return {
        ...row,
        ...(normalized.parentKey ? { parentKey: normalized.parentKey } : {}),
        ...(normalized.metadata ? { metadata: normalized.metadata } : {}),
      }
    })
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

function conditionKeysMatch(kind: string, stored: string, incoming: string) {
  const fold = (value: string) => value.trim().toLowerCase().replace(/\s+/g, '_')
  const left = fold(stored)
  const right = fold(incoming)
  if (left === right) return true
  if (kind !== 'condition') return false
  const aliases = new Set(['livre', 'pessoa_livre'])
  return aliases.has(left) && aliases.has(right)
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
    if (cleanKey && row.itemKey && conditionKeysMatch(kind, row.itemKey, cleanKey)) {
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

function seedKeyFor(kind: ReferenceKind, itemKey?: string, name?: string): string {
  return `${kind}:${(itemKey || name || '').trim().toLowerCase()}`
}

function findMatchingSeedEntry(
  kind: ReferenceKind,
  name: string,
  className: string,
  itemKey?: string,
): ReferenceEntry | undefined {
  if (!isCompendiumKind(kind)) return undefined
  const activeSeeds = COMPENDIUM_SEED_ENTRIES.filter(
    (seed) => seed.kind === kind && !deletedSeedKeys.has(seedKeyFor(seed.kind, seed.itemKey, seed.name)),
  )
  return findSameEntry(activeSeeds, kind, name, className, itemKey)
}

function prepareMergePlan(
  kind: ReferenceKind,
  rows: ReferenceRowInput[],
  syncMode: ReferenceSyncMode = 'merge',
) {
  const now = new Date().toISOString()
  const added: ReferenceEntry[] = []
  const updated: ReferenceEntry[] = []
  const rejections: ReferenceRejection[] = []
  let skipped = 0
  const seenKeysInBatch = new Set<string>()
  const seenNamesInBatch = new Set<string>()
  const matchedEntryIds = new Set<string>()
  const matchedSeedKeys = new Set<string>()
  const restoredSeedKeys = new Set<string>()
  const baseCount = listReference(kind).length

  rows.forEach((row, idx) => {
    const line = idx + 1
    let name = (row.name ?? '').trim()
    if (!name) {
      rejections.push({ line, key: row.itemKey, message: 'Nome obrigatório ausente.' })
      return
    }
    const className = kind === 'subclass' ? row.className?.trim() ?? '' : ''
    if (kind === 'subclass' && !className) {
      rejections.push({ line, name, message: 'Subclasse exige class_name ou Classe.' })
      return
    }
    const faithPath =
      kind === 'faith' && (row.faithPath === 'luz' || row.faithPath === 'trevas') ? row.faithPath : ''
    const normalizedLink = normalizeEntryMetadataAndParent(
      kind,
      row.parentKey,
      row.metadata && typeof row.metadata === 'object' ? row.metadata : undefined,
    )
    const parentKey = normalizedLink.parentKey
    let itemKey = usesGeneratedItemKey(kind)
      ? normalizeItemKey(row.itemKey, name)
      : (row.itemKey ?? '').trim()

    if (usesGeneratedItemKey(kind) && !itemKey) {
      rejections.push({ line, name, message: 'Chave estável inválida.' })
      return
    }

    // Se houver duas habilidades/especialidades com mesmo nome sob aptidões diferentes na mesma aba, desambigua
    const nameKey = `${kind}:${className.toLowerCase()}:${name.toLowerCase()}`
    if (seenNamesInBatch.has(nameKey) && parentKey && kind === 'ability') {
      const parentLabel =
        typeof row.metadata?.aptitudeName === 'string' && row.metadata.aptitudeName.trim()
          ? row.metadata.aptitudeName.trim()
          : parentKey
      const disambiguated = `${name} (${parentLabel})`
      const nextNameKey = `${kind}:${className.toLowerCase()}:${disambiguated.toLowerCase()}`
      if (!seenNamesInBatch.has(nextNameKey)) {
        name = disambiguated
        if (!row.itemKey?.trim()) {
          itemKey = normalizeItemKey('', `${name}`)
        }
      }
    }

    const batchDedupeKey = itemKey
      ? `${kind}:key:${itemKey.toLowerCase()}`
      : `${kind}:name:${className.toLowerCase()}:${name.toLowerCase()}`
    const finalNameKey = `${kind}:${className.toLowerCase()}:${name.toLowerCase()}`
    if (seenKeysInBatch.has(batchDedupeKey) || seenNamesInBatch.has(finalNameKey)) {
      skipped += 1
      return
    }
    seenKeysInBatch.add(batchDedupeKey)
    seenNamesInBatch.add(finalNameKey)

    const description = row.description?.trim() ?? ''
    const groupName = normalizeGroupForKind(kind, row.groupName)
    const status = isCompendiumKind(kind)
      ? normalizeReferenceStatus(row.status)
      : row.status
    const era = isCompendiumKind(kind) ? normalizeReferenceEra(row.era) : row.era
    const metadata = normalizedLink.metadata

    const existingInDb =
      findSameEntry(entries.values(), kind, name, className, itemKey) ??
      findSameEntry(added, kind, name, className, itemKey) ??
      findSameEntry(updated, kind, name, className, itemKey)

    const existingSeed = !existingInDb && syncMode === 'sync'
      ? findMatchingSeedEntry(kind, name, className, itemKey)
      : undefined
    const existing = existingInDb ?? existingSeed

    if (isCompendiumKind(kind)) {
      restoredSeedKeys.add(seedKeyFor(kind, itemKey, name))
      if (existing) {
        matchedSeedKeys.add(seedKeyFor(kind, existing.itemKey, existing.name))
      }
      const anySeedMatch = findSameEntry(COMPENDIUM_SEED_ENTRIES, kind, name, className, itemKey)
      if (anySeedMatch) {
        matchedSeedKeys.add(seedKeyFor(kind, anySeedMatch.itemKey, anySeedMatch.name))
        restoredSeedKeys.add(seedKeyFor(kind, anySeedMatch.itemKey, anySeedMatch.name))
      }
    }

    if (existing) {
      if (existingInDb) {
        matchedEntryIds.add(existingInDb.id)
      }
      const isComplement = syncMode === 'complement'
      const preferExistingStr = (curr: string | undefined, inc: string | undefined) =>
        isComplement ? ((curr ?? '').trim() || (inc ?? '').trim()) : ((inc ?? '').trim() || (curr ?? '').trim())

      const effectiveItemKey = preferExistingStr(existing.itemKey, itemKey)
      const mergeMeta = (
        currMeta: Record<string, unknown> | undefined,
        incMeta: Record<string, unknown> | undefined,
      ): Record<string, unknown> | undefined => {
        if (!currMeta && !incMeta) return undefined
        const out: Record<string, unknown> = { ...(currMeta ?? {}) }
        for (const [k, v] of Object.entries(incMeta ?? {})) {
          if (v === undefined || v === null) continue
          if (typeof v === 'string' && !v.trim()) continue
          if (Array.isArray(v) && v.length === 0) continue
          if (!isComplement) {
            out[k] = v
            continue
          }
          const cur = out[k]
          if (
            cur === undefined ||
            cur === null ||
            (typeof cur === 'string' && !cur.trim()) ||
            (Array.isArray(cur) && cur.length === 0)
          ) {
            out[k] = v
          }
        }
        return Object.keys(out).length ? out : undefined
      }
      const mergedMetadata = mergeMeta(existing.metadata, metadata)
      const effectiveName = preferExistingStr(existing.name, name)
      const effectiveDescription = preferExistingStr(existing.description, description)
      const effectiveFaithPath = (
        isComplement ? existing.faithPath || faithPath : faithPath || existing.faithPath
      ) as ReferenceEntry['faithPath']
      const effectiveGroupName = preferExistingStr(existing.groupName, groupName)
      const effectiveStatus = isComplement
        ? (existing.status ?? status ?? 'approved')
        : (status ?? existing.status ?? 'approved')
      const effectiveParentKey = preferExistingStr(existing.parentKey, parentKey)
      const effectiveEra = isComplement ? (existing.era ?? era ?? 'medieval') : (era ?? existing.era ?? 'medieval')

      const unchanged =
        sameText(existing.name, effectiveName) &&
        sameText(existing.description, effectiveDescription) &&
        existing.faithPath === effectiveFaithPath &&
        (existing.itemKey ?? '') === effectiveItemKey &&
        (existing.groupName ?? '') === effectiveGroupName &&
        (existing.status ?? 'approved') === effectiveStatus &&
        (existing.parentKey ?? '') === effectiveParentKey &&
        (existing.era ?? 'medieval') === effectiveEra &&
        sameMetadata(existing.metadata, mergedMetadata)

      if (unchanged) {
        skipped += 1
        return
      }

      const next: ReferenceEntry = {
        ...existing,
        name: effectiveName,
        description: effectiveDescription,
        faithPath: effectiveFaithPath,
        ...(effectiveItemKey ? { itemKey: effectiveItemKey } : {}),
        ...(effectiveGroupName ? { groupName: effectiveGroupName } : {}),
        ...(status || existing.status ? { status: effectiveStatus } : {}),
        ...(effectiveParentKey ? { parentKey: effectiveParentKey } : {}),
        ...(era || existing.era ? { era: effectiveEra } : {}),
        ...(mergedMetadata ? { metadata: mergedMetadata } : {}),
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

  // Modo 'sync': calcula itens existentes no banco ou seed ausentes na planilha recebida.
  // Segurança: nunca remove nada se a aba veio vazia ou sem nenhuma linha válida aceita.
  const removedEntries: ReferenceEntry[] = []
  const removedSeedKeys: string[] = []
  const removedItems: ReferenceRemovedItem[] = []
  const validIncomingCount = added.length + updated.length + skipped

  if (syncMode === 'sync' && rows.length > 0 && validIncomingCount > 0) {
    const removedKeyGuard = new Set<string>()

    for (const row of entries.values()) {
      if (row.kind !== kind) continue
      if (matchedEntryIds.has(row.id)) continue
      removedEntries.push(row)
      removedItems.push({
        id: row.id,
        kind: row.kind,
        name: row.name,
        ...(row.className ? { className: row.className } : {}),
        ...(row.itemKey ? { itemKey: row.itemKey } : {}),
        ...(row.groupName ? { groupName: row.groupName } : {}),
      })
      if (isCompendiumKind(kind)) {
        const sk = seedKeyFor(row.kind, row.itemKey, row.name)
        removedKeyGuard.add(sk)
        if (COMPENDIUM_SEED_ENTRIES.some((s) => s.kind === kind && seedKeyFor(s.kind, s.itemKey, s.name) === sk)) {
          removedSeedKeys.push(sk)
        }
      }
    }

    if (isCompendiumKind(kind)) {
      for (const seedRow of COMPENDIUM_SEED_ENTRIES) {
        if (seedRow.kind !== kind) continue
        const sk = seedKeyFor(seedRow.kind, seedRow.itemKey, seedRow.name)
        if (deletedSeedKeys.has(sk)) continue
        if (matchedSeedKeys.has(sk)) continue
        if (removedKeyGuard.has(sk)) continue
        // Verifica se já está coberto por algum item que permaneceu em DB (mesmo id ou mesmo nome)
        const coveredByKeptDb = [...matchedEntryIds].some((id) => {
          const kept = entries.get(id)
          return kept && kept.kind === kind && (sameText(kept.name, seedRow.name) || sameText(kept.itemKey ?? '', seedRow.itemKey ?? ''))
        })
        if (coveredByKeptDb) continue
        removedSeedKeys.push(sk)
        removedItems.push({
          id: seedRow.id,
          kind: seedRow.kind,
          name: seedRow.name,
          ...(seedRow.itemKey ? { itemKey: seedRow.itemKey } : {}),
          ...(seedRow.groupName ? { groupName: seedRow.groupName } : {}),
          fromSeed: true,
        })
      }
    }
  }

  return {
    added,
    completed: updated.length,
    updated,
    skipped,
    removed: removedItems.length,
    removedItems,
    removedEntries,
    removedSeedKeys,
    restoredSeedKeys,
    rejections,
  }
}

export function previewReferenceKind(
  kind: ReferenceKind,
  rows: ReferenceRowInput[],
  syncMode: ReferenceSyncMode = 'merge',
) {
  const plan = prepareMergePlan(kind, rows, syncMode)
  return {
    preview: true as const,
    kind,
    syncMode,
    added: plan.added.length,
    completed: plan.completed,
    updated: plan.updated.length,
    skipped: plan.skipped,
    removed: plan.removed,
    removedItems: plan.removedItems,
    rejected: plan.rejections.length,
    rejections: plan.rejections,
  }
}

/**
 * Acrescenta/atualiza linhas recebidas. Em `syncMode: 'sync'` (quando `rows.length > 0`),
 * remove itens antigos ausentes da nova planilha sem ressuscitar entradas de seed.
 */
export async function mergeReferenceKind(
  kind: ReferenceKind,
  rows: Array<Partial<ReferenceEntry> & { name: string }>,
  syncMode: ReferenceSyncMode = 'merge',
) {
  const {
    added,
    updated,
    skipped,
    removed,
    removedItems,
    removedEntries,
    removedSeedKeys,
    restoredSeedKeys,
    rejections,
  } = prepareMergePlan(kind, rows, syncMode)

  if (removedEntries.length > 0) {
    await deleteReferenceRows(removedEntries.map((r) => r.id))
    for (const row of removedEntries) {
      entries.delete(row.id)
    }
  }

  await upsertReferenceRows([...added, ...updated])
  for (const row of [...added, ...updated]) {
    entries.set(row.id, row)
  }

  let deletedSeedsChanged = false
  if (isCompendiumKind(kind)) {
    for (const sk of restoredSeedKeys) {
      if (deletedSeedKeys.delete(sk)) deletedSeedsChanged = true
    }
    for (const sk of removedSeedKeys) {
      if (!deletedSeedKeys.has(sk)) {
        deletedSeedKeys.add(sk)
        deletedSeedsChanged = true
      }
    }
  }
  if (deletedSeedsChanged) {
    await persistDeletedSeedKeys()
  }

  snapshot()
  return {
    syncMode,
    added: added.length,
    completed: updated.length,
    updated: updated.length,
    skipped,
    removed,
    removedItems,
    rejected: rejections.length,
    rejections,
    items:
      kind === 'ready_skill' || isCompendiumKind(kind)
        ? listEffectiveReference(kind)
        : listReference(kind),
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
  const itemKey = usesGeneratedItemKey(input.kind)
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
      ? normalizeGroupForKind(input.kind, input.groupName)
      : current?.groupName
  const status =
    input.status !== undefined
      ? normalizeReferenceStatus(input.status)
      : current?.status ?? (isCompendiumKind(input.kind) ? 'approved' : undefined)
  const rawParentKey = input.parentKey !== undefined ? input.parentKey.trim() : current?.parentKey
  const era =
    input.era !== undefined
      ? normalizeReferenceEra(input.era)
      : current?.era ?? (isCompendiumKind(input.kind) ? 'medieval' : undefined)
  const rawMetadata =
    input.metadata !== undefined || current?.metadata
      ? { ...(current?.metadata ?? {}), ...(input.metadata ?? {}) }
      : undefined
  const normalizedLink = normalizeEntryMetadataAndParent(input.kind, rawParentKey, rawMetadata)
  const parentKey = normalizedLink.parentKey || undefined
  const metadata = normalizedLink.metadata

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

async function deleteReferenceRows(ids: string[]) {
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
  if (!ids.length) return
  const CHUNK = 200
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK)
    const { error } = await sb.from('CatalogoReferencia').delete().in('id', slice)
    if (error) {
      console.warn('[catálogo] Falha ao remover itens ausentes na sincronização:', error.message)
      throw new PersistenceError(
        'Não foi possível remover itens antigos no banco durante a sincronização.',
        error,
      )
    }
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
  const CHUNK = 200
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK)
    let { error } = await sb.from('CatalogoReferencia').upsert(slice.map(dbRecord), { onConflict: 'id' })
    if (error && extendedColumnsSupported && /column .* does not exist|PGRST204/i.test(error.message)) {
      extendedColumnsSupported = false
      const fallbackRes = await sb.from('CatalogoReferencia').upsert(slice.map(legacyDbRecord), { onConflict: 'id' })
      error = fallbackRes.error
    }
    if (!error) continue
    if (!/duplicate key/i.test(error.message)) {
      console.warn('[catálogo] Falha ao gravar:', error.message)
      throw new PersistenceError('Não foi possível gravar o catálogo no banco. A lista anterior continua valendo.', error)
    }
    for (const row of slice) {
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
    try {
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
    } catch (err) {
      return {
        rows: [],
        error: { message: err instanceof Error ? err.message : String(err) },
      }
    }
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
