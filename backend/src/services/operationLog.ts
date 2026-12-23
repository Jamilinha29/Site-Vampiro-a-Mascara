import { randomUUID } from 'node:crypto'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  documentWeight,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import { ConflictError } from './errors.js'
import { getSupabaseAdmin } from './supabaseClient.js'

export type OperationEntry = {
  id: string
  at: string
  email: string
  actorEmail: string
  kind: 'credit' | 'debit' | 'adjustment' | 'xp' | 'approval' | 'roll' | 'purchase' | 'restore' | 'backup' | 'action'
  summary: string
  sessionId?: string
  characterId?: string
  entityId?: string
  operationId?: string
  before?: string
  after?: string
}

const entries: OperationEntry[] = []
const MAX_MEM_ENTRIES = 1000
const SCHEMA_RETRY_COOLDOWN_MS = 10 * 60_000
let auditTableUnavailableUntil = 0

export async function hydrateOperations() {
  const doc = await loadDocument<OperationEntry[]>('operations')
  if (!doc || documentWeight(doc.body) === 0) return
  entries.splice(0, entries.length, ...doc.body.slice(-MAX_MEM_ENTRIES))
}

export async function syncOperationsIfStale(opts?: { fresh?: boolean }) {
  const remoteRev = await checkRemoteDocumentRevision('operations', opts)
  if (remoteRev > getLoadedDocumentRevision('operations')) {
    await hydrateOperations()
  }
}

export function resetOperationsForTests() {
  entries.length = 0
  auditTableUnavailableUntil = 0
}

async function mirrorOperationToSql(entry: OperationEntry): Promise<void> {
  const sb = getSupabaseAdmin()
  if (
    sb &&
    Date.now() >= auditTableUnavailableUntil &&
    (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')
  ) {
    const { error } = await sb.from('AuditoriaOperacoes').insert({
      id: entry.id,
      created_at: entry.at,
      email: entry.email.trim().toLowerCase(),
      actor_email: entry.actorEmail.trim().toLowerCase(),
      kind: entry.kind,
      session_id: entry.sessionId ?? null,
      character_id: entry.characterId ?? null,
      entity_id: entry.entityId ?? null,
      operation_id: entry.operationId ?? null,
      summary: entry.summary,
      before_value: entry.before ?? null,
      after_value: entry.after ?? null,
      metadata: {},
    })
    if (error) {
      if (error.code === 'PGRST205' || /AuditoriaOperacoes|schema cache|does not exist/i.test(error.message)) {
        auditTableUnavailableUntil = Date.now() + SCHEMA_RETRY_COOLDOWN_MS
      } else {
        console.warn('[audit] Falha ao registrar em AuditoriaOperacoes:', error.message)
      }
    }
  }
}

export async function persistOperationsLog(entry: OperationEntry): Promise<void> {
  try {
    await commitDocument('operations', entries.slice(-MAX_MEM_ENTRIES))
  } catch (err) {
    if (err instanceof ConflictError) {
      const remoteDoc = await loadDocument<OperationEntry[]>('operations').catch(() => null)
      if (remoteDoc && Array.isArray(remoteDoc.body)) {
        const merged = [...remoteDoc.body.filter((row) => row?.id !== entry.id), entry].slice(-MAX_MEM_ENTRIES)
        entries.splice(0, entries.length, ...merged)
        await commitDocument('operations', entries.slice(-MAX_MEM_ENTRIES))
      } else {
        throw err
      }
    } else {
      throw err
    }
  }
  await mirrorOperationToSql(entry)
}

export function recordOperation(input: Omit<OperationEntry, 'id' | 'at'> & { at?: string }): Promise<void> {
  return recordOperationStrict(input)
    .then(() => undefined)
    .catch((err) => {
      console.warn('[audit] Erro ao persistir trilha:', err instanceof Error ? err.message : err)
    })
}

export async function recordOperationStrict(
  input: Omit<OperationEntry, 'id' | 'at'> & { at?: string },
): Promise<OperationEntry> {
  const row: OperationEntry = {
    id: randomUUID(),
    at: input.at ?? new Date().toISOString(),
    email: input.email,
    actorEmail: input.actorEmail,
    kind: input.kind,
    summary: input.summary,
    sessionId: input.sessionId,
    characterId: input.characterId,
    entityId: input.entityId,
    operationId: input.operationId,
    before: input.before,
    after: input.after,
  }
  return runExclusive('store:operations', async () => {
    await syncOperationsIfStale({ fresh: true })
    const previous = [...entries]
    entries.push(row)
    if (entries.length > MAX_MEM_ENTRIES) entries.splice(0, entries.length - MAX_MEM_ENTRIES)
    try {
      await persistOperationsLog(row)
      return row
    } catch (err) {
      entries.splice(0, entries.length, ...previous)
      throw err
    }
  })
}

export function listOperationsFor(
  email: string,
  viewer: { email: string; role?: string },
  options?: { limit?: number; offset?: number },
) {
  const own = email.trim().toLowerCase()
  const isStaff = viewer.role === 'narrator' || viewer.role === 'admin'
  if (!isStaff && viewer.email.trim().toLowerCase() !== own) return []
  const limit = Math.min(200, Math.max(1, options?.limit ?? 80))
  const offset = Math.max(0, options?.offset ?? 0)
  return entries
    .filter((row) => row.email.toLowerCase() === own)
    .slice()
    .reverse()
    .slice(offset, offset + limit)
    .map((row) => ({
      ...row,
      grantedByNarrator: row.actorEmail.trim().toLowerCase() !== row.email.trim().toLowerCase(),
    }))
}

export function listOperationsPageFor(
  email: string,
  viewer: { email: string; role?: string },
  options?: { limit?: number; offset?: number; all?: boolean },
) {
  const own = email.trim().toLowerCase()
  const isStaff = viewer.role === 'narrator' || viewer.role === 'admin'
  if (!isStaff && viewer.email.trim().toLowerCase() !== own) {
    return { items: [], total: 0, offset: 0, limit: 0, hasMore: false, nextOffset: null as number | null }
  }
  const ordered = entries
    .filter((row) => row.email.toLowerCase() === own)
    .slice()
    .reverse()
  const total = ordered.length
  const offset = Math.max(0, Math.floor(options?.offset ?? 0))
  const effectiveLimit = options?.all ? Math.max(total, 1) : Math.min(500, Math.max(1, Math.floor(options?.limit ?? 200)))
  const slice = ordered.slice(offset, offset + effectiveLimit).map((row) => ({
    ...row,
    grantedByNarrator: row.actorEmail.trim().toLowerCase() !== row.email.trim().toLowerCase(),
  }))
  const nextOffset = offset + slice.length < total ? offset + slice.length : null
  return {
    items: slice,
    total,
    offset,
    limit: effectiveLimit,
    hasMore: nextOffset !== null,
    nextOffset,
  }
}

export function listOperationsForSession(
  sessionId: string,
  options?: { limit?: number; offset?: number },
) {
  const key = sessionId.trim()
  const limit = Math.min(200, Math.max(1, options?.limit ?? 120))
  const offset = Math.max(0, options?.offset ?? 0)
  return entries
    .filter((row) => row.sessionId === key)
    .slice()
    .reverse()
    .slice(offset, offset + limit)
    .map((row) => ({
      ...row,
      grantedByNarrator: row.actorEmail.trim().toLowerCase() !== row.email.trim().toLowerCase(),
    }))
}
