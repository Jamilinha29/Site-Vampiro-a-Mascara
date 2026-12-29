import { randomUUID } from 'node:crypto'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import { ConflictError } from './errors.js'
import { syncRulesIfStale } from './campaignBackupsAndSecrets.js'
import {
  ensureHandoutForScheduledSession,
  entityMatchesCatalogScope,
  getEntity,
  getScheduledSession,
  listScheduledSessions,
  refreshEntitiesFromDatabase,
  resolveCatalogScopeForViewer,
  syncSessionsIfStale,
} from './sessionsAndCatalogStore.js'
import {
  applyDebitPartsInMemory,
  commitCourtState,
  creditCoins,
  entityPriceParts,
  hasWallet,
  restoreCourtSnapshot,
  shopLevelOf,
  snapshotCourtState,
  syncCourtIfStale,
} from './alliancesWalletsAndAuctionsStore.js'
import { runIdempotent } from './idempotencyStore.js'
import { grantEntityToCharacter } from './itemGrant.js'
import { recordOperation } from './operationLog.js'
import {
  commitProfileIfExists,
  getCharacter,
  getProfile,
  restoreSingleProfile,
  syncProfilesIfStale,
} from './profileStore.js'
import { readRules } from './campaignRulesConfig.js'
import {
  purchaseItem,
  remainingStock,
  restoreShopSnapshot,
  revertPurchaseDelta,
  snapshotShopState,
  syncShopIfStale,
} from './shopStore.js'
import {
  COIN_CONVERSION,
  computeQuotedTotalPriceParts,
  matchCharacterCraftForShopItem,
  totalBronzeFromCoins,
} from './rpgRulesEngine.js'

export function countOwnedEntityCopies(
  character:
    | {
        inventory?: Array<{
          sourceEntityId?: string | null
          quantity?: number
          itemState?: string
        }>
      }
    | null
    | undefined,
  entityId: string,
): number {
  if (!character?.inventory?.length || !entityId) return 0
  return character.inventory.reduce((sum, item) => {
    if (item.sourceEntityId !== entityId) return sum
    return sum + Math.max(1, Math.floor(item.quantity ?? 1))
  }, 0)
}

export type PurchaseBody = {
  remaining: number | null
  ownedByYou: number
  accountPurchasedTotal?: number
  itemName: string
  replayed?: boolean
  discountPercent?: number
  discountCraftName?: string | null
  discountSourceNpcName?: string | null
  discountBasePercent?: number
  discountAffinityBonus?: number
  discountMasteryBonus?: number
  chargedGold?: number
  chargedSilver?: number
  chargedCopper?: number
}

export type ErrorBody = { error: { code: string; message: string; details?: Record<string, unknown> } }

export type PendingRefundRecord = {
  id: string
  createdAt: string
  email: string
  characterId: string
  sessionId: string
  entityId: string
  itemName: string
  reason: string
  parts: Array<{ coin: 'gold' | 'silver' | 'copper'; amount: number }>
  status: 'pending' | 'reconciled'
  reconciledAt?: string | null
  lastError?: string | null
}

const PENDING_REFUNDS_DOC = 'pending-refunds'
const pendingRefunds: PendingRefundRecord[] = []

export async function hydratePendingRefunds(): Promise<void> {
  const doc = await loadDocument<PendingRefundRecord[]>(PENDING_REFUNDS_DOC)
  if (doc && Array.isArray(doc.body)) {
    pendingRefunds.splice(0, pendingRefunds.length, ...doc.body.slice(0, 200))
  }
}

async function syncPendingRefundsIfStale(opts?: { fresh?: boolean }) {
  const rev = await checkRemoteDocumentRevision(PENDING_REFUNDS_DOC, opts)
  if (rev > getLoadedDocumentRevision(PENDING_REFUNDS_DOC)) {
    await hydratePendingRefunds()
  }
}

async function commitPendingRefundsWithMerge(priorityEntry?: PendingRefundRecord): Promise<void> {
  try {
    await commitDocument(PENDING_REFUNDS_DOC, pendingRefunds)
  } catch (err) {
    if (err instanceof ConflictError) {
      const remoteDoc = await loadDocument<PendingRefundRecord[]>(PENDING_REFUNDS_DOC).catch(() => null)
      if (remoteDoc && Array.isArray(remoteDoc.body)) {
        const merged = new Map<string, PendingRefundRecord>()
        for (const row of remoteDoc.body) {
          if (row?.id) merged.set(row.id, row)
        }
        for (const row of pendingRefunds) {
          if (row?.id) merged.set(row.id, row)
        }
        if (priorityEntry) merged.set(priorityEntry.id, priorityEntry)
        const ordered = [...merged.values()]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 200)
        pendingRefunds.splice(0, pendingRefunds.length, ...ordered)
        await commitDocument(PENDING_REFUNDS_DOC, pendingRefunds)
        return
      }
    }
    throw err
  }
}

export function listPendingRefunds(): PendingRefundRecord[] {
  return [...pendingRefunds]
}

export function resetPendingRefundsForTests() {
  pendingRefunds.length = 0
}

async function recordPendingRefund(input: Omit<PendingRefundRecord, 'id' | 'createdAt' | 'status'>): Promise<PendingRefundRecord> {
  return runExclusive('store:pending-refunds', async () => {
    await syncPendingRefundsIfStale({ fresh: true }).catch(() => undefined)
    const entry: PendingRefundRecord = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      status: 'pending',
    }
    pendingRefunds.unshift(entry)
    if (pendingRefunds.length > 200) pendingRefunds.length = 200
    await commitPendingRefundsWithMerge(entry).catch((err) => {
      console.error('[shop] Falha ao persistir pendência de estorno:', err instanceof Error ? err.message : err)
    })
    return entry
  })
}

export async function retryPendingRefund(id: string, actorEmail: string): Promise<{ ok: boolean; record?: PendingRefundRecord; error?: string }> {
  return runExclusive('store:pending-refunds', async () => {
    await syncPendingRefundsIfStale({ fresh: true }).catch(() => undefined)
    const record = pendingRefunds.find((r) => r.id === id)
    if (!record) return { ok: false, error: 'Pendência de estorno não encontrada.' }
    if (record.status === 'reconciled') return { ok: true, record }
    const remaining: PendingRefundRecord['parts'] = []
    let lastError: string | null = null
    for (const part of record.parts) {
      try {
        await creditCoins(record.email, part.coin, part.amount, `Estorno reconciliado · ${record.itemName}`, {
          actorEmail,
          sessionId: record.sessionId,
          characterId: record.characterId,
        })
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err)
        remaining.push(part)
      }
    }
    if (remaining.length === 0) {
      record.parts = []
      record.status = 'reconciled'
      record.reconciledAt = new Date().toISOString()
      record.lastError = null
    } else {
      record.parts = remaining
      record.lastError = lastError
    }
    await commitPendingRefundsWithMerge(record).catch(() => undefined)
    return { ok: remaining.length === 0, record, ...(lastError ? { error: lastError } : {}) }
  })
}

async function refundPartsReliably(params: {
  email: string
  sessionId: string
  characterId: string
  entityId: string
  itemName: string
  reason: string
  parts: Array<{ coin: 'gold' | 'silver' | 'copper'; amount: number }>
}): Promise<{ allRefunded: boolean; pendingRefundId?: string; failedParts: Array<{ coin: 'gold' | 'silver' | 'copper'; amount: number }> }> {
  const failedParts: Array<{ coin: 'gold' | 'silver' | 'copper'; amount: number }> = []
  let lastError: string | null = null
  for (const part of params.parts) {
    if (part.amount <= 0) continue
    try {
      await creditCoins(params.email, part.coin, part.amount, `Estorno · ${params.itemName}`, {
        actorEmail: params.email,
        sessionId: params.sessionId,
        characterId: params.characterId,
      })
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
      failedParts.push(part)
    }
  }
  if (failedParts.length === 0) {
    return { allRefunded: true, failedParts: [] }
  }
  const pending = await recordPendingRefund({
    email: params.email,
    characterId: params.characterId,
    sessionId: params.sessionId,
    entityId: params.entityId,
    itemName: params.itemName,
    reason: params.reason,
    parts: failedParts,
    lastError,
  })
  await recordOperation({
    email: params.email,
    actorEmail: params.email,
    kind: 'adjustment',
    summary: `Estorno pendente (${pending.id}) · ${params.itemName} — ${params.reason}`,
    sessionId: params.sessionId,
    characterId: params.characterId,
    entityId: params.entityId,
  })
  return { allRefunded: false, pendingRefundId: pending.id, failedParts }
}

export function openSeatsFor(email: string) {
  const key = email.trim().toLowerCase()
  const found: { sessionId: string; characterId: string }[] = []
  for (const session of listScheduledSessions()) {
    if (session.status !== 'open') continue
    // R43: compras exigem sessão online aberta (nunca presencial ou legada sem modalidade)
    if (session.modalidade === 'presencial' || session.needsModalityChoice) continue
    const seat = (session.seats ?? []).find(
      (item) => item.email.toLowerCase() === key && !item.leftAt && item.mode !== 'spectator',
    )
    if (seat?.characterId) found.push({ sessionId: session.id, characterId: seat.characterId })
  }
  return found
}

function fail(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): { status: number; body: ErrorBody } {
  return { status, body: { error: { code, message, ...(details ? { details } : {}) } } }
}

const COIN_TO_COPPER = {
  gold: COIN_CONVERSION.bronzePerGold,
  silver: COIN_CONVERSION.bronzePerSilver,
  copper: 1,
} as const

async function executeAtomicBuy(input: {
  email: string
  entityId: string
  quantity: number
  sessionId?: string
  characterId?: string
}): Promise<{ status: number; body: PurchaseBody | ErrorBody }> {
  const email = input.email.trim()
  const quantity = Math.floor(input.quantity)
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
    return fail(400, 'VALIDATION_ERROR', 'Quantidade inválida.')
  }

  await Promise.all([
    syncCourtIfStale({ fresh: true }),
    syncShopIfStale({ fresh: true }),
    syncSessionsIfStale({ fresh: true }),
    syncProfilesIfStale({ fresh: true }),
    syncRulesIfStale(),
    refreshEntitiesFromDatabase(),
  ])

  if (input.sessionId) {
    const requestedSession = getScheduledSession(input.sessionId)
    if (requestedSession?.modalidade === 'presencial') {
      return fail(
        403,
        'PRESENCIAL_NO_COMMERCE',
        'Compras, lances e encomendas pagas são exclusivos de sessão online aberta. Em sessões presenciais a vitrine fica apenas para consulta.',
      )
    }
    if (requestedSession?.needsModalityChoice) {
      return fail(
        409,
        'MODALITY_REQUIRED',
        'A narradora precisa confirmar se esta sessão é Online ou Presencial antes de liberar compras.',
      )
    }
  }

  const seats = openSeatsFor(email.toLowerCase())
  const seat = input.sessionId
    ? seats.find((item) => item.sessionId === input.sessionId)
    : seats.length === 1
      ? seats[0]
      : undefined

  if (!seat) {
    if (!input.sessionId && seats.length > 1) {
      return fail(409, 'AMBIGUOUS_SESSION', 'Há mais de uma mesa online aberta. Escolha a sessão para concluir a compra.')
    }
    return fail(403, 'NOT_SEATED', 'A compra só vale com uma sessão online aberta, você sentado como jogador e sua ficha ativa.')
  }
  if (input.characterId && input.characterId !== seat.characterId) {
    return fail(403, 'WRONG_CHARACTER', 'O item entra só no personagem sentado nesta mesa.')
  }

  const handout = await ensureHandoutForScheduledSession(seat.sessionId)
  if (handout?.restMode) {
    return fail(409, 'REST_MODE_ACTIVE', 'Mesa em modo descanso — feira restrita.')
  }

  const character = getCharacter(email, seat.characterId)
  if (!character) return fail(404, 'NOT_FOUND', 'O personagem sentado não está nesta conta.')

  const entity = getEntity(input.entityId)
  if (!entity || entity.visibility !== 'published' || (entity.kind !== 'equipment' && entity.kind !== 'consumable')) {
    return fail(404, 'ITEM_UNAVAILABLE', 'Item indisponível')
  }

  const contexts = resolveCatalogScopeForViewer(email, seat.sessionId)
  if (!entityMatchesCatalogScope(entity, contexts)) {
    return fail(403, 'ITEM_WRONG_TABLE', 'Este item só está disponível na mesa ativa correspondente.')
  }

  const required = shopLevelOf(entity)
  if ((character.level ?? 0) < required) {
    return fail(403, 'LEVEL_TOO_LOW', `Nível ${required} necessário para comprar este item`)
  }

  if (entity.consultationOnly) {
    return fail(
      400,
      'CONSULTATION_ONLY',
      `Oferta sob consulta (${entity.priceText || 'negociação em mesa'}). O débito automático está desabilitado.`,
    )
  }

  const stock = remainingStock(input.entityId)
  if (stock != null && stock < quantity) {
    return fail(409, 'OUT_OF_STOCK', 'Estoque esgotado nesta loja')
  }

  const unitParts = entityPriceParts(entity)
  if (unitParts.length === 0 && entity.priceText?.trim()) {
    return fail(
      400,
      'CONSULTATION_ONLY',
      `Oferta sob consulta (${entity.priceText}). Negocie com o narrador em mesa.`,
    )
  }
  const discountMatch = matchCharacterCraftForShopItem(character, entity)
  const quote = computeQuotedTotalPriceParts(unitParts, quantity, discountMatch?.discountPercent ?? 0)
  const parts = quote.finalParts
  const totalCopper = parts.reduce((sum, p) => sum + p.amount * COIN_TO_COPPER[p.coin], 0)
  const purchaseLabel = discountMatch
    ? `Compra · ${entity.name} (-${discountMatch.discountPercent}% ${discountMatch.matchedCraftName})`
    : `Compra · ${entity.name}`

  const rules = readRules()
  if (rules.shopBudgetCopper > 0 && totalCopper > rules.shopBudgetCopper) {
    return fail(400, 'OVER_BUDGET', 'Valor acima do teto financeiro configurado pela crônica.')
  }

  // Regra financeira (C05 / T11): se o item tem preço > 0, exige carteira existente e saldo suficiente antes de mutar qualquer dado.
  if (totalCopper > 0) {
    const charHasWallet = totalBronzeFromCoins(character.wallet) > 0 || (character.walletLedger?.length ?? 0) > 0
    if (!hasWallet(email) && !charHasWallet) {
      return fail(409, 'WALLET_REQUIRED', 'Carteira ainda não iniciada para esta conta nesta crônica.')
    }
  }

  const shopBackup = snapshotShopState()
  const profileBackup = getProfile(email) ? (JSON.parse(JSON.stringify(getProfile(email))) as NonNullable<ReturnType<typeof getProfile>>) : null
  let shopCommitted = false
  let profileDelivered = false
  let courtCommitted = false

  try {
    // 1) Debita moedas sob lock exclusivo de 'store:court' antes de reservar e entregar (com troco automático 100/500)
    if (totalCopper > 0) {
      const debitResult = await runExclusive('store:court', async () => {
        await syncCourtIfStale({ fresh: true })
        const courtBackup = snapshotCourtState()
        const paid = applyDebitPartsInMemory(email, parts, purchaseLabel, seat.characterId)
        if (!paid.ok) {
          restoreCourtSnapshot(courtBackup)
          if (profileBackup) await restoreSingleProfile(profileBackup).catch(() => undefined)
          return { ok: false as const, error: paid.error }
        }
        let courtDocCommitted = false
        try {
          await commitCourtState()
          courtDocCommitted = true
          await commitProfileIfExists(email)
          return { ok: true as const }
        } catch (err) {
          restoreCourtSnapshot(courtBackup)
          if (courtDocCommitted) {
            const reverted = await commitCourtState()
              .then(() => true)
              .catch(() => false)
            if (!reverted) {
              courtCommitted = true
            }
          }
          if (profileBackup) await restoreSingleProfile(profileBackup).catch(() => undefined)
          throw err
        }
      })
      if (!debitResult.ok) {
        return fail(400, 'INSUFFICIENT_FUNDS', debitResult.error)
      }
      courtCommitted = true
    }

    // 2) Atualiza estoque e entrega item
    const result = await purchaseItem(email, input.entityId, quantity)
    if (!result.ok) {
      restoreShopSnapshot(shopBackup)
      if (courtCommitted) {
        const refund = await refundPartsReliably({
          email,
          sessionId: seat.sessionId,
          characterId: seat.characterId,
          entityId: entity.id,
          itemName: entity.name,
          reason: result.error,
          parts,
        })
        if (!refund.allRefunded) {
          return fail(
            500,
            'REFUND_PENDING',
            `${result.error} O débito ocorreu antes da baixa de estoque e o estorno automático falhou; o reembolso foi registrado como pendente (${refund.pendingRefundId}) para conferência no extrato.`,
            { pendingRefundId: refund.pendingRefundId, refundPending: true },
          )
        }
      }
      return fail(409, 'OUT_OF_STOCK', result.error)
    }
    shopCommitted = true

    const delivered = await grantEntityToCharacter(email, seat.characterId, result.entity, quantity)
    if (!delivered) {
      await revertPurchaseDelta(email, input.entityId, quantity).catch(() => undefined)
      if (courtCommitted) {
        const refund = await refundPartsReliably({
          email,
          sessionId: seat.sessionId,
          characterId: seat.characterId,
          entityId: entity.id,
          itemName: entity.name,
          reason: 'Falha ao entregar item comprado no inventário.',
          parts,
        })
        if (!refund.allRefunded) {
          return fail(
            500,
            'REFUND_PENDING',
            `Não foi possível entregar o item e o estorno automático falhou. O débito consta no extrato com pendência de reembolso registrada (${refund.pendingRefundId}).`,
            { pendingRefundId: refund.pendingRefundId, refundPending: true },
          )
        }
        return fail(
          500,
          'DELIVERY_FAILED',
          'Não foi possível entregar o item. O valor debitado foi estornado e consta no extrato.',
        )
      }
      return fail(500, 'DELIVERY_FAILED', 'Não foi possível entregar o item. Nada foi cobrado.')
    }
    profileDelivered = true

    // 3) Trilha de auditoria pós-commit
    await recordOperation({
      email,
      actorEmail: email,
      kind: 'purchase',
      summary: discountMatch
        ? `Compra · ${entity.name} × ${quantity} — -${discountMatch.discountPercent}% ${discountMatch.matchedCraftName}`
        : `Compra · ${entity.name} × ${quantity}`,
      sessionId: seat.sessionId,
      characterId: seat.characterId,
      entityId: entity.id,
      after: String(result.owned),
    })

    const updatedChar = getCharacter(email, seat.characterId)
    const ownedInInventory = countOwnedEntityCopies(updatedChar, entity.id)

    return {
      status: 200,
      body: {
        remaining: result.remaining,
        ownedByYou: ownedInInventory,
        accountPurchasedTotal: result.owned,
        itemName: result.entity.name,
        chargedGold: parts.find((p) => p.coin === 'gold')?.amount ?? 0,
        chargedSilver: parts.find((p) => p.coin === 'silver')?.amount ?? 0,
        chargedCopper: parts.find((p) => p.coin === 'copper')?.amount ?? 0,
        ...(discountMatch
          ? {
              discountPercent: discountMatch.discountPercent,
              discountCraftName: discountMatch.matchedCraftName,
              discountSourceNpcName: discountMatch.sourceNpcName ?? null,
              discountBasePercent: discountMatch.basePercent ?? 0,
              discountAffinityBonus: discountMatch.affinityBonus ?? 0,
              discountMasteryBonus: discountMatch.masteryBonus ?? 0,
            }
          : {}),
      },
    }
  } catch (err) {
    if (shopCommitted) {
      await revertPurchaseDelta(email, input.entityId, quantity).catch(() => undefined)
    }
    if (profileDelivered && profileBackup) {
      await restoreSingleProfile(profileBackup).catch(() => undefined)
    }
    if (courtCommitted) {
      const refund = await refundPartsReliably({
        email,
        sessionId: seat.sessionId,
        characterId: seat.characterId,
        entityId: entity.id,
        itemName: entity.name,
        reason: err instanceof Error ? err.message : 'Erro inesperado durante a entrega da compra.',
        parts,
      })
      if (!refund.allRefunded) {
        return fail(
          500,
          'REFUND_PENDING',
          `A compra foi interrompida e o estorno automático falhou. A pendência de reembolso (${refund.pendingRefundId}) foi registrada para conferência no extrato.`,
          { pendingRefundId: refund.pendingRefundId, refundPending: true },
        )
      }
      return fail(
        500,
        'DELIVERY_FAILED',
        'A compra foi interrompida antes da entrega. O valor debitado foi estornado no extrato.',
      )
    }
    throw err
  }
}

export async function buyAtTable(input: {
  email: string
  entityId: string
  quantity: number
  sessionId?: string
  characterId?: string
  operationId?: string
}): Promise<{ status: number; body: PurchaseBody | ErrorBody }> {
  return runExclusive('shop:transaction', () =>
    runIdempotent({
      actorEmail: input.email,
      operationId: input.operationId,
      kind: 'shop_buy',
      requestPayload: {
        entityId: input.entityId,
        quantity: input.quantity,
        sessionId: input.sessionId ?? null,
        characterId: input.characterId ?? null,
      },
      execute: () => executeAtomicBuy(input),
    }),
  )
}

export const buyAtTableQueued = buyAtTable
