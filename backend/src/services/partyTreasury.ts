import { randomUUID } from 'node:crypto'
import {
  canManageMesa,
  ensureHandoutForScheduledSession,
  openSeats,
  recordSessionAction,
  requireSessionManager,
  updateSessionPartyTreasury,
  type PartyTreasuryItem,
  type PartyTreasuryContractRecord,
  type PartyTreasuryState,
} from './sessionsAndCatalogStore.js'
import { creditCoins, debitCoins, type Coin } from './alliancesWalletsAndAuctionsStore.js'
import { ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import {
  addItemToCharacterInventory,
  creditCharacterTrackedBalance,
  debitCharacterTrackedBalance,
  removeItemFromCharacterInventory,
} from './profileStore.js'
import { TREASURY_CURRENCY_LABELS, type TreasuryCurrencyKey } from './rpgRulesEngine.js'

const WALLET_COINS = new Set<string>(['gold', 'silver', 'copper'])

export async function adjustPartyTreasury(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    currencyDeltas?: Partial<Record<TreasuryCurrencyKey, number>>
    issueSealedContracts?: {
      toCharacterId: string
      amount: number
    }
    createContract?: {
      characterId: string
      npcName: string
      npcType: string
      contractType: string
      description: string
    }
    note?: string
  },
) {
  requireSessionManager(sessionId, user)
  const minted = Object.values(input.currencyDeltas ?? {}).some((value) => typeof value === 'number' && value > 0)
  if (minted) {
    throw new ValidationError('O Tesouro não cria saldo de moedas sem uma origem já existente.')
  }
  if (input.issueSealedContracts && input.createContract) {
    throw new ValidationError('Escolha conceder contratos selados ou registrar um contrato de NPC.')
  }
  if (
    (input.issueSealedContracts || input.createContract) &&
    Object.values(input.currencyDeltas ?? {}).some((value) => typeof value === 'number' && value !== 0)
  ) {
    throw new ValidationError('Execute a ação de contrato separadamente dos ajustes de saldo do Tesouro.')
  }
  if (input.issueSealedContracts) {
    const { toCharacterId, amount } = input.issueSealedContracts
    const qty = Math.floor(amount)
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new ValidationError('Informe uma quantidade inteira positiva de contratos selados.')
    }
    const seat = openSeats(sessionId).find((row) => row.characterId === toCharacterId)
    if (!seat) throw new NotFoundError('O personagem destinatário precisa estar sentado na sessão.')
    await creditCharacterTrackedBalance(
      seat.email,
      seat.characterId,
      'sealedContracts',
      qty,
      'Contrato selado concedido pelo narrador',
    )
    const handout = await ensureHandoutForScheduledSession(sessionId)
    if (!handout) throw new NotFoundError('Handout da mesa não encontrado.')
    const summary = `Narrador concedeu ${qty} contrato(s) selado(s) para ${seat.characterName}`
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: user.displayName || 'Narrador',
      kind: 'system',
      summary,
    })
    return { treasury: handout.partyTreasury, handout, summary }
  }
  if (input.createContract) {
    const data = input.createContract
    const seat = openSeats(sessionId).find((row) => row.characterId === data.characterId)
    if (!seat) throw new NotFoundError('O personagem do contrato precisa estar sentado na sessão.')
    const values = {
      npcName: data.npcName.trim(),
      npcType: data.npcType.trim(),
      contractType: data.contractType.trim(),
      description: data.description.trim(),
    }
    if (Object.values(values).some((value) => !value)) {
      throw new ValidationError('Preencha NPC, tipo de NPC, tipo de contrato e descrição.')
    }
    const contract: PartyTreasuryContractRecord = {
      id: randomUUID(),
      characterId: seat.characterId,
      characterName: seat.characterName,
      ...values,
      createdAt: new Date().toISOString(),
      createdBy: user.displayName?.trim() || user.email,
    }
    const { handout, treasury } = await updateSessionPartyTreasury(sessionId, (cur) => ({
      ...cur,
      contracts: [contract, ...(cur.contracts ?? [])],
    }))
    const summary = `Contrato ${contract.contractType} registrado para ${contract.characterName}, firmado com ${contract.npcName}`
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: user.displayName || 'Narrador',
      kind: 'system',
      summary,
    })
    return { treasury, handout, summary }
  }
  const { handout, treasury } = await updateSessionPartyTreasury(sessionId, (cur) => {
    const next: PartyTreasuryState = {
      gold: Math.floor(cur.gold ?? 0),
      silver: Math.floor(cur.silver ?? 0),
      copper: Math.floor(cur.copper ?? 0),
      bloodCoins: Math.floor(cur.bloodCoins ?? 0),
      sealedContracts: Math.floor(cur.sealedContracts ?? 0),
      items: [...(cur.items ?? [])],
      contracts: [...(cur.contracts ?? [])],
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

    return next
  })

  const summary = input.note?.trim() || 'Tesouro do Grupo atualizado'
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: user.displayName || 'Narrador',
    kind: 'system',
    summary,
  })

  return { treasury, handout, summary }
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
        await debitCharacterTrackedBalance(
          fromSeat.email,
          fromSeat.characterId,
          input.coin,
          amount,
          `Depósito no Tesouro do Grupo: -${amount} ${coinLabel}`,
        )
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
    } else if (input.coin === 'bloodCoins' || input.coin === 'sealedContracts') {
      await creditCharacterTrackedBalance(
        toSeat.email,
        toSeat.characterId,
        input.coin,
        amount,
        `Retirada do Tesouro do Grupo: +${amount} ${coinLabel}`,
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
    throw new ValidationError('Novos itens não podem ser depositados no Tesouro; redistribua os itens antigos já guardados.')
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
