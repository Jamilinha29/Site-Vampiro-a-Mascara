import { describe, expect, it } from 'vitest'
import {
  TABLE_ORDER_COLUMNS,
  buildLogicalRestoreBundle,
  decryptPayload,
  encryptPayload,
  fetchAllRows,
} from '../../scripts/backup-disaster.mjs'

describe('backup-disaster script integrity (BK-01, BK-02)', () => {
  it('defines profile_id ordering for Carteiras so backup never fails on missing id column', () => {
    expect(TABLE_ORDER_COLUMNS.Carteiras).toEqual(['profile_id'])
  })

  it('encrypts and decrypts BLD2 payloads with AES-256-GCM and rejects wrong keys', () => {
    const sample = JSON.stringify({ schema: 'beladona-disaster-backup/v1', tables: { Carteiras: [{ profile_id: 'u1', gold: 5 }] } })
    const key = 'chave-teste-muito-forte-beladona-2026'
    const enc = encryptPayload(sample, key)
    expect(enc.subarray(0, 4).toString('ascii')).toBe('BLD2')
    expect(decryptPayload(enc, key).toString('utf8')).toBe(sample)
    expect(() => decryptPayload(enc, 'chave-errada-qualquer-000000000000')).toThrow()
  })

  it('fails loudly on missing column errors while still tolerating absent optional tables', async () => {
    const missingTableClient = {
      from: () => ({
        select: () => ({
          order: () => ({
            range: async () => ({ data: null, error: { message: 'relation "public.TabelaInexistente" does not exist' } }),
          }),
        }),
      }),
    }
    const missingTableRes = await fetchAllRows(missingTableClient, 'TabelaInexistente')
    expect(missingTableRes).toEqual([])

    const missingColClient = {
      from: () => ({
        select: () => ({
          order: () => ({
            range: async () => ({ data: null, error: { message: 'column Carteiras.id does not exist' } }),
          }),
        }),
      }),
    }
    await expect(fetchAllRows(missingColClient, 'Carteiras')).rejects.toThrow(/column Carteiras\.id does not exist/)
  })

  it('extracts campaign-rules and campaign-board (with fallback to legacy rules/board) in logical restore bundle', () => {
    const bundle = buildLogicalRestoreBundle(
      {
        DocumentosCampanha: [
          { id: 'profiles', payload: { body: [{ email: 'a@test.local' }] } },
          { id: 'campaign-rules', payload: { body: { version: 3, maxLevel: 10, subclassLevel: 5 } } },
          { id: 'campaign-board', payload: { body: [{ id: 'c1', title: 'Pista' }] } },
        ],
      },
      '2026-12-11T12:00:00.000Z',
    )
    expect(bundle.profiles).toHaveLength(1)
    expect(bundle.rules).toEqual({ version: 3, maxLevel: 10, subclassLevel: 5 })
    expect(bundle.board).toEqual([{ id: 'c1', title: 'Pista' }])

    const legacyBundle = buildLogicalRestoreBundle(
      {
        DocumentosCampanha: [
          { id: 'rules', payload: { body: { version: 1, maxLevel: 10, subclassLevel: 5 } } },
          { id: 'board', payload: { body: [{ id: 'c2', title: 'Legado' }] } },
        ],
      },
      '2026-12-11T12:00:00.000Z',
    )
    expect(legacyBundle.rules).toEqual({ version: 1, maxLevel: 10, subclassLevel: 5 })
    expect(legacyBundle.board).toEqual([{ id: 'c2', title: 'Legado' }])
  })
})
