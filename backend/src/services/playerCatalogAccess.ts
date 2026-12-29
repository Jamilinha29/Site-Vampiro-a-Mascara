import type { ReferenceEntry, ReferenceKind } from './compendiumCatalogStore.js'

/** Campos que nunca saem na resposta de jogador, busca, prévia ou cache. */
export const NARRATOR_SECRET_KEYS = new Set([
  'notas_secretas_do_narrador',
  'notasSecretasDoNarrador',
  'notasSecretas',
  'secret',
  'secretNote',
  'narratorNotes',
  'narratorWhisper',
  'hiddenAffiliation',
  'organization',
  'sceneTrigger',
  'signs',
  'weaknesses',
  'resistances',
  'phase2Posture',
  'phase2Abilities',
  'phase2Resistances',
  'phase2TriggerText',
  'ownerEmail',
  'publishToPlayers',
  'publicar_para_jogadores',
  'publishDecision',
  'publishRevoked',
])

export type PublishDecision = 'sim' | 'nao' | 'review'

export function foldPublishDecision(raw: unknown): PublishDecision {
  const text = String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (!text) return 'review'
  if (text === 'sim' || text === 'yes' || text === 'true' || text === 'published' || text === 'publicado' || text === '1') {
    return 'sim'
  }
  if (text === 'nao' || text === 'no' || text === 'false' || text === 'draft' || text === '0') return 'nao'
  return 'review'
}

export function isStaffRole(role?: string | null): boolean {
  return role === 'narrator' || role === 'admin'
}

export function scrubForPlayer<T>(value: T): T {
  return scrubValue(value) as T
}

function scrubValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => scrubValue(item))
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (NARRATOR_SECRET_KEYS.has(key)) continue
    out[key] = scrubValue(nested)
  }
  return out
}

const PUBLISH_COLUMN_KINDS = new Set<ReferenceKind>([
  'monster_type',
  'equipment_type',
  'material',
  'magic',
  'relic',
  'grimoire',
  'npc',
])

function publishRawOf(row: { metadata?: Record<string, unknown> }): unknown {
  const meta = row.metadata
  if (!meta) return undefined
  if (Object.prototype.hasOwnProperty.call(meta, 'publishToPlayers')) return meta.publishToPlayers
  if (Object.prototype.hasOwnProperty.call(meta, 'publicar_para_jogadores')) return meta.publicar_para_jogadores
  return undefined
}

/** “Não” e valor ambíguo ficam fora do jogador. Coluna ausente preserva o que já está publicado. */
export function referenceVisibleToPlayer(row: ReferenceEntry): boolean {
  const status = row.status ?? 'approved'
  if (status === 'proposed' || status === 'candidate') return false
  const raw = publishRawOf(row)
  if (raw === undefined) return true
  if (!PUBLISH_COLUMN_KINDS.has(row.kind) && String(raw).trim() === '') return true
  return foldPublishDecision(raw) === 'sim'
}

export function projectReferenceForViewer(rows: ReferenceEntry[], staff: boolean): ReferenceEntry[] {
  if (staff) return rows
  return rows.filter(referenceVisibleToPlayer).map((row) => scrubForPlayer(row))
}

export function entityHiddenByPublishDecision(extra?: Record<string, string> | null): boolean {
  const decision = extra?.publishDecision
  if (!decision) return false
  return decision !== 'sim'
}
