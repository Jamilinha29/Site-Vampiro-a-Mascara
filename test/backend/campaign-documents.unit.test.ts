import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  checkRemoteDocumentRevision,
  chooseDocument,
  documentWeight,
  resetDocumentRevisionsForTests,
  saveCampaignDocumentWithClient,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { requestFriend, resetCourtForTests } from '../../backend/src/services/courtStore.js'
import { ConflictError } from '../../backend/src/services/errors.js'
import { ensureProfile, publicPlayerId, resetProfilesForTests } from '../../backend/src/services/profileStore.js'

afterEach(() => {
  setRemoteDocumentBackendForTests(null)
  resetDocumentRevisionsForTests()
  resetCourtForTests()
  resetProfilesForTests()
})

describe('chooseDocument', () => {
  it('keeps the copy that has records when the other is empty', () => {
    const local = { updatedAt: '2026-11-18T00:00:00.000Z', revision: 1, body: [{ email: 'a@b.c' }] }
    const remote = { updatedAt: '2026-11-18T01:00:00.000Z', revision: 2, body: [] }
    expect(chooseDocument(local, remote)).toBe(local)
    expect(documentWeight(remote.body)).toBe(0)
  })

  it('keeps the newer copy when both have records', () => {
    const local = { updatedAt: '2026-11-18T00:00:00.000Z', revision: 1, body: [{ id: 'old' }] }
    const remote = { updatedAt: '2026-11-18T02:00:00.000Z', revision: 2, body: [{ id: 'new' }] }
    expect(chooseDocument(local, remote)?.body).toEqual([{ id: 'new' }])
  })

  it('uses lightweight loadRevision instead of downloading full payload during sync checks', async () => {
    const load = vi.fn(async () => null)
    const loadRevision = vi.fn(async () => 42)
    setRemoteDocumentBackendForTests({
      load,
      loadRevision,
      save: async (_id, env) => env,
    })
    const rev = await checkRemoteDocumentRevision('sessions')
    expect(rev).toBe(42)
    expect(loadRevision).toHaveBeenCalledWith('sessions')
    expect(load).not.toHaveBeenCalled()
    setRemoteDocumentBackendForTests(null)
  })

  it('falls back cleanly to direct DocumentosCampanha insert when RPC fails with PostgreSQL 42702 ambiguous id', async () => {
    const insertSelect = vi.fn(async () => ({ data: [{ revision: 1 }], error: null }))
    const insert = vi.fn(() => ({ select: insertSelect }))
    const fakeSupabase = {
      rpc: vi.fn(async () => ({
        data: null,
        error: { code: '42702', message: 'column reference "id" is ambiguous' },
      })),
      from: vi.fn(() => ({ insert })),
    }

    const envelope = {
      updatedAt: '2026-12-16T03:00:00.000Z',
      revision: 1,
      body: { friends: [{ id: 'f1' }] },
    }
    const saved = await saveCampaignDocumentWithClient(fakeSupabase as never, 'court', envelope, null)
    expect(saved.revision).toBe(1)
    expect(fakeSupabase.from).toHaveBeenCalledWith('DocumentosCampanha')
    expect(insert).toHaveBeenCalledTimes(1)
  })

  it('retries court friend request automatically when first commit hits a CAS ConflictError', async () => {
    await ensureProfile('alice@ci.local', 'Alice', 'player')
    await ensureProfile('victor@ci.local', 'Victor Lancaster', 'player')
    const victorId = publicPlayerId('victor@ci.local')

    let remoteRev = 1
    let remoteBody: Record<string, unknown> = {
      achievements: [],
      unlocks: [],
      friends: [],
      wallets: {},
      ledger: [],
      auctions: [],
      itemLevels: {},
    }
    let saveCalls = 0

    setRemoteDocumentBackendForTests({
      load: async (id) =>
        id === 'court'
          ? { updatedAt: '2026-12-16T03:00:00.000Z', revision: remoteRev, body: structuredClone(remoteBody) }
          : null,
      loadRevision: async (id) => (id === 'court' ? remoteRev : 0),
      save: async (id, env, expectedRev) => {
        if (id !== 'court') return env
        saveCalls += 1
        if (saveCalls === 1) {
          remoteRev = 2
          throw new ConflictError('Estado concorrente detectado ao salvar court.')
        }
        expect(expectedRev).toBe(2)
        remoteRev = 3
        remoteBody = env.body as Record<string, unknown>
        return { ...env, revision: remoteRev }
      },
    })

    const res = await requestFriend('alice@ci.local', victorId)
    expect(res.ok).toBe(true)
    expect(saveCalls).toBe(2)
  })

  it('fixes ambiguous id in beladona_upsert_campaign_document migration', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261216120000_fix_upsert_ambiguous_id.sql'),
      'utf8',
    )
    const sqlNoComments = sql.replace(/--.*$/gm, '')
    expect(sql).toMatch(/#variable_conflict use_column/i)
    expect(sqlNoComments).toMatch(/on conflict do nothing/i)
    expect(sqlNoComments).not.toMatch(/on conflict\s*\(\s*id\s*\)/i)
    expect(sql).toMatch(/errcode\s*=\s*'PT409'/i)
    expect(sql).toMatch(/grant execute on function public\.beladona_upsert_campaign_document/i)
  })
})
