import { beforeEach, describe, expect, it, vi } from 'vitest'

const { item } = vi.hoisted(() => ({
  item: {
    id: 'item-teste-compra',
    kind: 'equipment' as const,
    name: 'Adaga de teste',
    description: 'teste',
    visibility: 'published' as const,
    shopCategory: 'gear' as const,
    rarity: 'comum' as const,
    priceGold: 0,
    priceSilver: 2,
    priceCopper: 0,
    stockTotal: 1,
    createdAt: '2026-11-18T00:00:00.000Z',
    updatedAt: '2026-11-18T00:00:00.000Z',
  },
}))

vi.mock('../../backend/src/services/sessionsAndCatalogStore.js', async () => {
  const actual = await vi.importActual<typeof import('../../backend/src/services/sessionsAndCatalogStore.js')>(
    '../../backend/src/services/sessionsAndCatalogStore.js',
  )
  return {
    ...actual,
    getEntity: (id: string) => (id === item.id ? item : actual.getEntity(id)),
  }
})

import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import {
  createScheduledSession,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import {
  getCharacter,
  getProfile,
  resetProfilesForTests,
  restoreSingleProfile,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import {
  buyAtTable,
  listPendingRefunds,
  resetPendingRefundsForTests,
  retryPendingRefund,
  type PendingRefundRecord,
} from '../../backend/src/services/shopPurchase.js'
import {
  consumeOwnedItem,
  getPurchaseCount,
  remainingStock,
  resetShopForTests,
} from '../../backend/src/services/shopStore.js'

const email = 'comprador.etapa4@ci.local'

describe('compra na mesa', () => {
  beforeEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetIdempotencyStoreForTests()
    resetOperationsForTests()
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetShopForTests()
    resetPendingRefundsForTests()
  })
  it('cobra uma vez, entrega no personagem sentado e devolve a mesma resposta se a chave se repete', async () => {
    const character = await upsertCharacter(email, {
      name: 'Comprador',
      species: 'Vampiro',
      level: 1,
      isPrimary: true,
      hp: { current: 10, max: 10 },
    })
    await upsertCharacter(email, {
      id: 'outro-personagem',
      name: 'Outro',
      species: 'Vampiro',
      level: 1,
      isPrimary: false,
      hp: { current: 10, max: 10 },
    })
    const session = await createScheduledSession({
      title: 'Mesa de teste',
      scheduledAt: '2026-11-18T22:00:00.000Z',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email,
          displayName: 'Comprador',
          characterId: character.id,
          characterName: character.name,
          joinedAt: '2026-11-18T22:00:00.000Z',
        },
      ],
    })
    await creditCoins(email, 'silver', 5, 'Teste')

    const wrong = await buyAtTable({
      email,
      entityId: item.id,
      quantity: 1,
      sessionId: session.id,
      characterId: 'outro-personagem',
      operationId: 'op-personagem-errado',
    })
    expect(wrong.status).toBe(403)

    const first = await buyAtTable({
      email,
      entityId: item.id,
      quantity: 1,
      sessionId: session.id,
      characterId: character.id,
      operationId: 'op-compra-unica',
    })
    const again = await buyAtTable({
      email,
      entityId: item.id,
      quantity: 1,
      sessionId: session.id,
      characterId: character.id,
      operationId: 'op-compra-unica',
    })

    expect(first.status).toBe(200)
    expect(again.body).toMatchObject({ itemName: 'Adaga de teste', replayed: true })
    expect(getCourtWallet(email).silver).toBe(3)
    expect(getCharacter(email, character.id)?.inventory?.filter((row) => row.name === 'Adaga de teste')).toHaveLength(1)
  })

  it('consome item sem reabastecer estoque limitado e bloqueia quantidade inválida', async () => {
    const character = await upsertCharacter(email, {
      name: 'Comprador Estoque',
      species: 'Vampiro',
      level: 1,
      isPrimary: true,
      hp: { current: 10, max: 10 },
    })
    const session = await createScheduledSession({
      title: 'Mesa Estoque',
      scheduledAt: '2026-11-18T22:00:00.000Z',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email,
          displayName: 'Comprador Estoque',
          characterId: character.id,
          characterName: character.name,
          joinedAt: '2026-11-18T22:00:00.000Z',
        },
      ],
    })
    await creditCoins(email, 'silver', 10, 'Teste')

    const bought = await buyAtTable({
      email,
      entityId: item.id,
      quantity: 1,
      sessionId: session.id,
      characterId: character.id,
      operationId: 'op-estoque-1',
    })
    expect(bought.status).toBe(200)
    expect(remainingStock(item.id)).toBe(0)
    expect(getPurchaseCount(email, item.id)).toBe(1)

    await expect(consumeOwnedItem(email, item.id, -3)).resolves.toMatchObject({ ok: false })
    await expect(consumeOwnedItem(email, item.id, Number.NaN)).resolves.toMatchObject({ ok: false })

    const consumed = await consumeOwnedItem(email, item.id, 1)
    expect(consumed.ok).toBe(true)
    expect(getPurchaseCount(email, item.id)).toBe(0)
    expect(remainingStock(item.id)).toBe(0)

    const retry = await buyAtTable({
      email,
      entityId: item.id,
      quantity: 1,
      sessionId: session.id,
      characterId: character.id,
      operationId: 'op-estoque-2',
    })
    expect(retry.status).toBe(409)
  })

  it('restoreSingleProfile restaura apenas o jogador alvo sem apagar perfis de terceiros', async () => {
    const c1 = await upsertCharacter('alvo@ci.local', {
      name: 'Alvo',
      species: 'Vampiro',
      level: 1,
      isPrimary: true,
      hp: { current: 10, max: 10 },
    })
    const c2 = await upsertCharacter('terceiro@ci.local', {
      name: 'Terceiro Inocente',
      species: 'Mortal',
      level: 2,
      isPrimary: true,
      hp: { current: 15, max: 15 },
    })
    const snapshot = structuredClone(getProfile('alvo@ci.local')!)

    await upsertCharacter('alvo@ci.local', {
      name: 'Ficha Temporária',
      species: 'Vampiro',
      level: 1,
      isPrimary: false,
      hp: { current: 8, max: 8 },
    })
    expect(getProfile('alvo@ci.local')?.characters).toHaveLength(2)

    await restoreSingleProfile(snapshot)
    expect(getProfile('alvo@ci.local')?.characters).toHaveLength(1)
    expect(getProfile('alvo@ci.local')?.characters[0]?.id).toBe(c1.id)
    expect(getProfile('terceiro@ci.local')?.characters).toHaveLength(1)
    expect(getProfile('terceiro@ci.local')?.characters[0]?.id).toBe(c2.id)
  })

  it('grantEntityToCharacter atribui categoria e slot corporal corretos para armaduras, elmos, anéis e armas', async () => {
    const { grantEntityToCharacter } = await import('../../backend/src/services/itemGrant.js')
    const ch = await upsertCharacter(email, {
      name: 'Armeiro',
      species: 'Vampiro',
      level: 2,
      isPrimary: true,
      hp: { current: 20, max: 20 },
    })

    const baseEntity = {
      visibility: 'published' as const,
      rarity: 'raro' as const,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    }

    await grantEntityToCharacter(email, ch.id, {
      ...baseEntity,
      id: 'e-armor',
      kind: 'equipment',
      shopCategory: 'gear',
      name: 'Cota de Malha Negra',
      description: 'Protege o torso.',
      equipmentType: 'Armadura',
      attributeMods: [{ attr: 'defesa', value: 3 }],
    })
    await grantEntityToCharacter(email, ch.id, {
      ...baseEntity,
      id: 'e-helm',
      kind: 'equipment',
      shopCategory: 'gear',
      name: 'Elmo do Guardião',
      description: 'Protege a cabeça.',
      equipmentType: 'Elmo',
    })
    await grantEntityToCharacter(email, ch.id, {
      ...baseEntity,
      id: 'e-ring',
      kind: 'equipment',
      shopCategory: 'gear',
      classification: 'relic',
      relicAmuletType: 'Anel ancestral',
      name: 'Anel de Rubi',
      description: 'Relíquia.',
    })
    await grantEntityToCharacter(email, ch.id, {
      ...baseEntity,
      id: 'e-sword',
      kind: 'equipment',
      shopCategory: 'gear',
      name: 'Espada Longa',
      description: 'Arma.',
      equipmentType: 'Espada longa',
    })

    const inv = getCharacter(email, ch.id)?.inventory ?? []
    expect(inv.find((i) => i.name === 'Cota de Malha Negra')).toMatchObject({ category: 'armor', slot: 'torso' })
    expect(inv.find((i) => i.name === 'Elmo do Guardião')).toMatchObject({ category: 'armor', slot: 'head' })
    expect(inv.find((i) => i.name === 'Anel de Rubi')).toMatchObject({ category: 'trinket', slot: 'rings' })
    expect(inv.find((i) => i.name === 'Espada Longa')).toMatchObject({ category: 'weapon', slot: 'hands' })
  })

  it('R07: registra pending-refunds durável quando compra falha pós-débito e estorno imediato falha, e reconcilia via retryPendingRefund', async () => {
    const character = await upsertCharacter(email, {
      name: 'Comprador Estorno Pendente',
      species: 'Vampiro',
      level: 1,
      isPrimary: true,
      hp: { current: 10, max: 10 },
    })
    const session = await createScheduledSession({
      title: 'Mesa Estorno Pendente',
      scheduledAt: '2026-11-18T22:00:00.000Z',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email,
          displayName: 'Comprador Estorno Pendente',
          characterId: character.id,
          characterName: character.name,
          joinedAt: '2026-11-18T22:00:00.000Z',
        },
      ],
    })
    await creditCoins(email, 'silver', 10, 'Saldo inicial R07', { characterId: character.id })
    expect(getCourtWallet(email, character.id).silver).toBe(10)

    const savedDocs = new Map<string, { revision: number; body: unknown }>()
    let failShopSave = true
    let failNextCourtRefundSave = false

    setRemoteDocumentBackendForTests({
      load: async (id) => {
        const stored = savedDocs.get(id)
        return stored ? { updatedAt: '2026-12-22T00:00:00.000Z', revision: stored.revision, body: structuredClone(stored.body) } : null
      },
      loadRevision: async (id) => savedDocs.get(id)?.revision ?? 0,
      save: async (id, envelope) => {
        if (id === 'shop' && failShopSave) {
          failNextCourtRefundSave = true
          throw new Error('Falha simulada de persistência ao baixar estoque')
        }
        if (id === 'court' && failNextCourtRefundSave) {
          failNextCourtRefundSave = false
          throw new Error('Falha simulada ao estornar moedas na carteira')
        }
        const nextRev = (savedDocs.get(id)?.revision ?? 0) + 1
        savedDocs.set(id, { revision: nextRev, body: structuredClone(envelope.body) })
        return { ...envelope, revision: nextRev }
      },
    })

    const res = await buyAtTable({
      email,
      entityId: item.id,
      quantity: 1,
      sessionId: session.id,
      characterId: character.id,
      operationId: 'op-r07-pending-refund',
    })

    expect(res.status).toBe(500)
    expect('error' in res.body && res.body.error.code).toBe('REFUND_PENDING')
    const details = 'error' in res.body ? res.body.error.details : undefined
    expect(details?.refundPending).toBe(true)
    const pendingRefundId = String(details?.pendingRefundId ?? '')
    expect(pendingRefundId).toBeTruthy()

    // Estorno pendente está em memória E foi persistido duravelmente no documento 'pending-refunds'
    const pendingList = listPendingRefunds()
    expect(pendingList).toHaveLength(1)
    expect(pendingList[0]).toMatchObject({
      id: pendingRefundId,
      email,
      characterId: character.id,
      sessionId: session.id,
      entityId: item.id,
      itemName: item.name,
      status: 'pending',
      parts: [{ coin: 'silver', amount: 2 }],
    })
    const persistedDoc = savedDocs.get('pending-refunds')?.body as PendingRefundRecord[] | undefined
    expect(Array.isArray(persistedDoc)).toBe(true)
    expect(persistedDoc?.some((r) => r.id === pendingRefundId && r.status === 'pending')).toBe(true)
    // Saldo foi debitado (10 -> 8) antes da falha de estoque + falha do estorno imediato
    expect(getCourtWallet(email, character.id).silver).toBe(8)

    // Após recuperação do banco, retryPendingRefund credita as moedas de volta e marca como reconciliado
    failShopSave = false
    const reconciled = await retryPendingRefund(pendingRefundId, 'admin@ci.local')
    expect(reconciled.ok).toBe(true)
    expect(reconciled.record?.status).toBe('reconciled')
    expect(reconciled.record?.parts).toEqual([])
    expect(getCourtWallet(email, character.id).silver).toBe(10)
    const persistedAfter = savedDocs.get('pending-refunds')?.body as PendingRefundRecord[] | undefined
    expect(persistedAfter?.find((r) => r.id === pendingRefundId)?.status).toBe('reconciled')
  })
})
