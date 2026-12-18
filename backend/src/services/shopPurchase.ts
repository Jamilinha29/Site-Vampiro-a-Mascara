import { runExclusive } from './campaignDocuments.js'
import { syncRulesIfStale } from './campaignExtras.js'
import {
  ensureHandoutForScheduledSession,
  entityMatchesCatalogScope,
  getEntity,
  listScheduledSessions,
  refreshEntitiesFromDatabase,
  resolveCatalogScopeForViewer,
  syncSessionsIfStale,
} from './chronicleStore.js'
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
} from './courtStore.js'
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
import { readRules } from './rulesState.js'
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
} from './valdombraRules.js'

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
  chargedGold?: number
  chargedSilver?: number
  chargedCopper?: number
}

export type ErrorBody = { error: { code: string; message: string } }

export function openSeatsFor(email: string) {
  const key = email.trim().toLowerCase()
  const found: { sessionId: string; characterId: string }[] = []
  for (const session of listScheduledSessions()) {
    if (session.status !== 'open') continue
    const seat = (session.seats ?? []).find((item) => item.email.toLowerCase() === key && !item.leftAt)
    if (seat?.characterId) found.push({ sessionId: session.id, characterId: seat.characterId })
  }
  return found
}

function fail(status: number, code: string, message: string): { status: number; body: ErrorBody } {
  return { status, body: { error: { code, message } } }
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

  const seats = openSeatsFor(email.toLowerCase())
  const seat = input.sessionId
    ? seats.find((item) => item.sessionId === input.sessionId)
    : seats.length === 1
      ? seats[0]
      : undefined

  if (!seat) {
    if (!input.sessionId && seats.length > 1) {
      return fail(409, 'AMBIGUOUS_SESSION', 'Há mais de uma mesa aberta. Compre pelo ferreiro da mesa.')
    }
    return fail(403, 'NOT_SEATED', 'A compra só vale com a mesa aberta e você sentado.')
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
        try {
          await commitCourtState()
          await commitProfileIfExists(email)
          return { ok: true as const }
        } catch (err) {
          restoreCourtSnapshot(courtBackup)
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
      if (courtCommitted) {
        for (const part of parts) {
          await creditCoins(email, part.coin, part.amount, `Estorno · ${entity.name}`, {
            actorEmail: email,
            sessionId: seat.sessionId,
            characterId: seat.characterId,
          }).catch(() => undefined)
        }
      }
      restoreShopSnapshot(shopBackup)
      return fail(409, 'OUT_OF_STOCK', result.error)
    }
    shopCommitted = true

    const delivered = await grantEntityToCharacter(email, seat.characterId, result.entity, quantity)
    if (!delivered) {
      await revertPurchaseDelta(email, input.entityId, quantity).catch(() => undefined)
      if (courtCommitted) {
        for (const part of parts) {
          await creditCoins(email, part.coin, part.amount, `Estorno · ${entity.name}`, {
            actorEmail: email,
            sessionId: seat.sessionId,
            characterId: seat.characterId,
          }).catch(() => undefined)
        }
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
      for (const part of parts) {
        await creditCoins(email, part.coin, part.amount, `Estorno · ${entity.name}`, {
          actorEmail: email,
          sessionId: seat.sessionId,
          characterId: seat.characterId,
        }).catch(() => undefined)
      }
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
