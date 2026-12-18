import { randomUUID } from 'node:crypto'
import {
  canManageMesa,
  ensureHandoutForScheduledSession,
  openSeats,
  recordSessionAction,
  requireSessionManager,
  updateSessionPartyTreasury,
  type PartyTreasuryItem,
  type PartyTreasuryState,
} from './chronicleStore.js'
import { creditCoins, debitCoins, type Coin } from './courtStore.js'
import { ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import { addItemToCharacterInventory, debitCharacterTrackedBalance, removeItemFromCharacterInventory } from './profileStore.js'
import { TREASURY_CURRENCY_LABELS, type TreasuryCurrencyKey } from './valdombraRules.js'

const WALLET_COINS = new Set<string>(['gold', 'silver', 'copper'])

export async function adjustPartyTreasury(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    currencyDeltas?: Partial<Record<TreasuryCurrencyKey, number>>
    addItem?: {
      label: string
      quantity?: number
      category?: PartyTreasuryItem['category']
      rarity?: PartyTreasuryItem['rarity']
      source?: string
    }
    removeItemId?: string
    note?: string
  },
) {
  requireSessionManager(sessionId, user)
  const minted = Object.values(input.currencyDeltas ?? {}).some((value) => typeof value === 'number' && value > 0)
  if (minted || input.addItem) {
    throw new ValidationError('O Tesouro não cria saldo, pista ou espólio sem uma origem já existente.')
  }
  const { handout, treasury } = await updateSessionPartyTreasury(sessionId, (cur) => {
    const next: PartyTreasuryState = {
      gold: Math.floor(cur.gold ?? 0),
      silver: Math.floor(cur.silver ?? 0),
      copper: Math.floor(cur.copper ?? 0),
      bloodCoins: Math.floor(cur.bloodCoins ?? 0),
      sealedContracts: Math.floor(cur.sealedContracts ?? 0),
      items: [...(cur.items ?? [])],
    }

    if (input.currencyDeltas) {
      for (const key of ['gold', 'silver', 'copper', 'bloodCoins', 'sealedContracts'] as const) {
        const raw = input.currencyDeltas[key]
        if (typeof raw === 'number' && Number.isFinite(raw) && raw !== 0) {
          const updatedVal = next[key] + Math.trunc(raw)
          if (updatedVal < 0) {
            throw new ValidationError(
              `Saldo insuficiente no Tesouro do Grupo em ${TREASURY_CURRENCY_LABELS[key]}.`,
            )
          }
          next[key] = updatedVal
        }
      }
    }

    if (input.addItem?.label?.trim()) {
      next.items.unshift({
        id: randomUUID(),
        label: input.addItem.label.trim().slice(0, 200),
        quantity: Math.max(1, Math.floor(input.addItem.quantity ?? 1)),
        category: input.addItem.category ?? 'trinket',
        rarity: input.addItem.rarity ?? 'comum',
        source: input.addItem.source?.trim() || 'Narrador',
        addedAt: new Date().toISOString(),
      })
    }

    if (input.removeItemId) {
      next.items = next.items.filter((i) => i.id !== input.removeItemId)
    }

    return next
  })

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: user.displayName || 'Narrador',
    kind: 'system',
    summary: input.note?.trim() || 'Tesouro do Grupo atualizado',
  }).catch(() => undefined)

  return { treasury, handout }
}

export async function transferTreasuryOrPlayer(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    direction: 'treasury_to_player' | 'player_to_treasury' | 'player_to_player'
    fromCharacterId?: string
    toCharacterId?: string
    coin?: TreasuryCurrencyKey
    amount?: number
    itemId?: string
    note?: string
  },
) {
  const isManager = canManageMesa(sessionId, user).ok
  const seats = openSeats(sessionId)
  const mySeat = seats.find((s) => s.email.toLowerCase() === user.email.toLowerCase())
  const handout = await ensureHandoutForScheduledSession(sessionId)
  if (!handout) throw new NotFoundError('Handout da mesa não encontrado.')

  if (!isManager && !mySeat) {
    throw new ForbiddenError('Você precisa estar sentado nesta mesa para transferir recursos.')
  }

  const fromSeat = input.fromCharacterId
    ? seats.find((s) => s.characterId === input.fromCharacterId)
    : input.direction === 'player_to_treasury' || input.direction === 'player_to_player'
      ? mySeat
      : undefined
  const toSeat = input.toCharacterId
    ? seats.find((s) => s.characterId === input.toCharacterId)
    : input.direction === 'treasury_to_player'
      ? mySeat
      : undefined

  if (!isManager) {
    if (
      (input.direction === 'player_to_treasury' || input.direction === 'player_to_player') &&
      fromSeat?.characterId !== mySeat?.characterId
    ) {
      throw new ForbiddenError('Você só pode transferir moedas ou itens do seu próprio personagem.')
    }
    if (input.direction === 'treasury_to_player' && handout.allowPlayerTreasuryTransfer !== true) {
      throw new ForbiddenError('A retirada do Tesouro não está liberada para jogadores nesta sessão.')
    }
  }
  if (
    isManager &&
    (input.direction === 'player_to_player' || input.direction === 'player_to_treasury') &&
    fromSeat &&
    fromSeat.email.trim().toLowerCase() !== user.email.trim().toLowerCase()
  ) {
    throw new ForbiddenError('O narrador não transfere o saldo de um jogador. O dono envia o próprio recurso.')
  }

  // Transferência de MOEDAS (estritamente inteiras, sem saldos negativos, conservando soma total)
  if (input.coin) {
    const amount = Math.floor(input.amount ?? 0)
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new ValidationError('Informe uma quantidade inteira positiva para transferir.')
    }
    const coinLabel = TREASURY_CURRENCY_LABELS[input.coin]

    if (input.direction === 'player_to_player') {
      if (!fromSeat || !toSeat) throw new NotFoundError('Selecione os dois personagens sentados.')
      if (fromSeat.characterId === toSeat.characterId) {
        throw new ValidationError('Origem e destino precisam ser personagens diferentes.')
      }
      if (!WALLET_COINS.has(input.coin)) {
        throw new ValidationError(`${coinLabel} é gerenciado apenas pelo Tesouro do Grupo ou itens de bolsa.`)
      }
      const coinKey = input.coin as Coin
      const debitLabel = `Transferência para ${toSeat.characterName}: -${amount} ${coinLabel}${input.note ? ` — ${input.note}` : ''}`
      const debitRes = await debitCoins(fromSeat.email, coinKey, amount, debitLabel, {
        actorEmail: user.email,
        sessionId,
        characterId: fromSeat.characterId,
      })
      if (!debitRes.ok) {
        throw new ValidationError(debitRes.error || `Saldo insuficiente de ${coinLabel}.`)
      }
      const creditLabel = `Recebido de ${fromSeat.characterName}: +${amount} ${coinLabel}${input.note ? ` — ${input.note}` : ''}`
      await creditCoins(toSeat.email, coinKey, amount, creditLabel, {
        actorEmail: user.email,
        sessionId,
        characterId: toSeat.characterId,
      })
      const summary = `${fromSeat.characterName} transferiu ${amount} ${coinLabel} para ${toSeat.characterName}`
      await recordSessionAction({
        sessionId,
        actorEmail: user.email,
        characterName: fromSeat.characterName,
        kind: 'declaration',
        summary,
      }).catch(() => undefined)
      return { summary, treasury: handout.partyTreasury }
    }

    if (input.direction === 'player_to_treasury') {
      if (!fromSeat) throw new NotFoundError('Personagem de origem não encontrado na mesa.')
      if (input.coin === 'bloodCoins' || input.coin === 'sealedContracts') {
        await debitCharacterTrackedBalance(fromSeat.email, fromSeat.characterId, input.coin, amount)
      } else if (WALLET_COINS.has(input.coin)) {
        const coinKey = input.coin as Coin
        const debitRes = await debitCoins(
          fromSeat.email,
          coinKey,
          amount,
          `Depósito no Tesouro do Grupo: -${amount} ${coinLabel}`,
          { actorEmail: user.email, sessionId, characterId: fromSeat.characterId },
        )
        if (!debitRes.ok) {
          throw new ValidationError(debitRes.error || `Saldo insuficiente de ${coinLabel}.`)
        }
      }
      const { treasury } = await updateSessionPartyTreasury(sessionId, (cur) => ({
        ...cur,
        [input.coin!]: Math.floor(cur[input.coin!] ?? 0) + amount,
      }))
      const summary = `${fromSeat.characterName} depositou ${amount} ${coinLabel} no Tesouro do Grupo`
      await recordSessionAction({
        sessionId,
        actorEmail: user.email,
        characterName: fromSeat.characterName,
        kind: 'declaration',
        summary,
      }).catch(() => undefined)
      return { summary, treasury }
    }

    // treasury_to_player
    if (!toSeat) throw new NotFoundError('Personagem de destino não encontrado na mesa.')
    const { treasury } = await updateSessionPartyTreasury(sessionId, (cur) => {
      const avail = Math.floor(cur[input.coin!] ?? 0)
      if (avail < amount) {
        throw new ValidationError(`Tesouro do Grupo não possui ${amount} ${coinLabel} — disponível: ${avail}.`)
      }
      return { ...cur, [input.coin!]: avail - amount }
    })
    if (WALLET_COINS.has(input.coin)) {
      await creditCoins(
        toSeat.email,
        input.coin as Coin,
        amount,
        `Retirada do Tesouro do Grupo: +${amount} ${coinLabel}`,
        { actorEmail: user.email, sessionId, characterId: toSeat.characterId },
      )
    } else {
      await addItemToCharacterInventory({
        email: toSeat.email,
        characterId: toSeat.characterId,
        item: {
          name: `${coinLabel} × ${amount}`,
          description: 'Recurso especial retirado do Tesouro do Grupo.',
          category: 'trinket',
          rarity: 'raro',
          weightKg: 0.1,
          quantity: amount,
        },
        actorEmail: user.email,
        reason: `Recebeu ${amount} ${coinLabel} do Tesouro do Grupo`,
        sessionId,
      })
    }
    const summary = `Tesouro do Grupo transferiu ${amount} ${coinLabel} para ${toSeat.characterName}`
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: toSeat.characterName,
      kind: 'declaration',
      summary,
    }).catch(() => undefined)
    return { summary, treasury }
  }

  // Transferência de ITENS
  if (!input.itemId) {
    throw new ValidationError('Informe uma moeda ou um item para transferir.')
  }

  if (input.direction === 'treasury_to_player') {
    if (!toSeat) throw new NotFoundError('Personagem de destino não encontrado na mesa.')
    let movedItem: PartyTreasuryItem | null = null
    const { treasury } = await updateSessionPartyTreasury(sessionId, (cur) => {
      const idx = (cur.items ?? []).findIndex((i) => i.id === input.itemId)
      if (idx < 0) throw new NotFoundError('Item não encontrado no Tesouro do Grupo.')
      movedItem = cur.items[idx]!
      const nextItems = [...cur.items]
      if (movedItem.quantity > 1) {
        nextItems[idx] = { ...movedItem, quantity: Math.floor(movedItem.quantity) - 1 }
      } else {
        nextItems.splice(idx, 1)
      }
      return { ...cur, items: nextItems }
    })
    const item = movedItem! as PartyTreasuryItem
    await addItemToCharacterInventory({
      email: toSeat.email,
      characterId: toSeat.characterId,
      item: {
        name: item.label,
        description: item.source ? `Origem: ${item.source} (Tesouro do Grupo).` : 'Retirado do Tesouro do Grupo.',
        category: item.category ?? 'trinket',
        rarity: item.rarity ?? 'comum',
        weightKg: 0.2,
        quantity: 1,
      },
      actorEmail: user.email,
      reason: `Recebeu ${item.label} do Tesouro do Grupo`,
      sessionId,
    })
    const summary = `Tesouro do Grupo entregou "${item.label}" para ${toSeat.characterName}`
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: toSeat.characterName,
      kind: 'declaration',
      summary,
    }).catch(() => undefined)
    return { summary, treasury }
  }

  if (input.direction === 'player_to_treasury') {
    if (!fromSeat) throw new NotFoundError('Personagem de origem não encontrado na mesa.')
    const removed = await removeItemFromCharacterInventory({
      email: fromSeat.email,
      characterId: fromSeat.characterId,
      itemId: input.itemId,
      reason: 'Guardou item no Tesouro do Grupo',
      sessionId,
    })
    const { treasury } = await updateSessionPartyTreasury(sessionId, (cur) => ({
      ...cur,
      items: [
        {
          id: randomUUID(),
          label: removed.item.name,
          quantity: 1,
          category: removed.item.category,
          rarity: removed.item.rarity,
          source: fromSeat.characterName,
          addedAt: new Date().toISOString(),
        },
        ...(cur.items ?? []),
      ],
    }))
    const summary = `${fromSeat.characterName} guardou "${removed.item.name}" no Tesouro do Grupo`
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: fromSeat.characterName,
      kind: 'declaration',
      summary,
    }).catch(() => undefined)
    return { summary, treasury }
  }

  // player_to_player item transfer
  if (!fromSeat || !toSeat) throw new NotFoundError('Selecione os dois personagens sentados.')
  if (fromSeat.characterId === toSeat.characterId) {
    throw new ValidationError('Origem e destino precisam ser personagens diferentes.')
  }
  const removed = await removeItemFromCharacterInventory({
    email: fromSeat.email,
    characterId: fromSeat.characterId,
    itemId: input.itemId,
    reason: `Transferiu item para ${toSeat.characterName}`,
    sessionId,
  })
  await addItemToCharacterInventory({
    email: toSeat.email,
    characterId: toSeat.characterId,
    item: { ...removed.item, id: undefined },
    actorEmail: user.email,
    reason: `Recebeu ${removed.item.name} de ${fromSeat.characterName}`,
    sessionId,
  })
  const summary = `${fromSeat.characterName} entregou "${removed.item.name}" para ${toSeat.characterName}`
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: fromSeat.characterName,
    kind: 'declaration',
    summary,
  }).catch(() => undefined)
  return { summary, treasury: handout.partyTreasury }
}
