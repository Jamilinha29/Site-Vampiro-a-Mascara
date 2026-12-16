import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { PartyTreasuryState, SessionSeat } from '../../types/chronicle'
import { api } from '../../services/api'
import { adminQueryKeys, playerQueryKeys } from '../../lib/queryKeys'
import { TREASURY_CURRENCY_LABELS, type TreasuryCurrencyKey } from '../../lib/valdombraRules'
import { useToast } from '../ui/useToast'

const DEFAULT_TREASURY: PartyTreasuryState = {
  gold: 0,
  silver: 0,
  copper: 0,
  bloodCoins: 0,
  sealedContracts: 0,
  items: [],
}

type Props = {
  sessionId: string
  treasury?: PartyTreasuryState | null
  seats: SessionSeat[]
  mode: 'admin' | 'player'
  myCharacterId?: string
  live: boolean
}

export function PartyTreasuryPanel({ sessionId, treasury, seats, mode, myCharacterId, live }: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const vault = treasury ?? DEFAULT_TREASURY
  const openSeats = seats.filter((s) => !s.leftAt)

  const [direction, setDirection] = useState<'treasury_to_player' | 'player_to_treasury' | 'player_to_player'>(
    mode === 'admin' ? 'treasury_to_player' : 'player_to_treasury',
  )
  const [fromCharId, setFromCharId] = useState(myCharacterId ?? openSeats[0]?.characterId ?? '')
  const [toCharId, setToCharId] = useState(openSeats[0]?.characterId ?? '')
  const [coin, setCoin] = useState<TreasuryCurrencyKey>('copper')
  const [amount, setAmount] = useState(5)
  const [newItemLabel, setNewItemLabel] = useState('')

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(sessionId) })
    void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
    void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
    void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
    void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
    void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
  }

  const adjustMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.adminAdjustPartyTreasury>[1]) =>
      api.adminAdjustPartyTreasury(sessionId, payload),
    onSuccess: (res) => {
      qc.setQueryData(adminQueryKeys.mesaHandout(sessionId), res.handout)
      invalidateAll()
      setNewItemLabel('')
      push('Tesouro do Grupo atualizado.', 'success')
    },
    onError: (err: Error) => push(err.message || 'Falha ao ajustar Tesouro.', 'error'),
  })

  const transferMutation = useMutation({
    mutationFn: (payload: {
      direction: 'treasury_to_player' | 'player_to_treasury' | 'player_to_player'
      fromCharacterId?: string
      toCharacterId?: string
      coin?: TreasuryCurrencyKey
      amount?: number
      itemId?: string
    }) =>
      mode === 'admin'
        ? api.adminTransferTreasury(sessionId, payload)
        : api.playerTransferTreasury(sessionId, payload),
    onSuccess: (res) => {
      invalidateAll()
      push(res.summary, 'success')
    },
    onError: (err: Error) => push(err.message || 'Transferência recusada.', 'error'),
  })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-label-sm text-xs tracking-wider text-secondary uppercase">
          Tesouro do Grupo & Transferências
        </p>
        <span className="text-[11px] text-on-surface-variant">
          {vault.items.length} espólio(s) / pista(s)
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(
          ['gold', 'silver', 'copper', 'bloodCoins', 'sealedContracts'] as const
        ).map((key) => (
          <div
            key={key}
            className="rounded border border-outline-variant/35 bg-surface-container-low/45 px-2.5 py-2 text-center"
          >
            <p className="text-[10px] uppercase text-on-surface-variant">{TREASURY_CURRENCY_LABELS[key]}</p>
            <p className="mt-0.5 font-serif text-base font-semibold text-secondary">{vault[key] ?? 0}</p>
            {mode === 'admin' && live ? (
              <div className="mt-1 flex justify-center gap-1">
                <button
                  type="button"
                  className="rounded border border-outline-variant/40 px-1.5 text-[10px] hover:border-secondary"
                  disabled={adjustMutation.isPending}
                  onClick={() => adjustMutation.mutate({ currencyDeltas: { [key]: 1 } })}
                >
                  +1
                </button>
                <button
                  type="button"
                  className="rounded border border-outline-variant/40 px-1.5 text-[10px] hover:border-secondary"
                  disabled={adjustMutation.isPending}
                  onClick={() => adjustMutation.mutate({ currencyDeltas: { [key]: 10 } })}
                >
                  +10
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {live ? (
        <div className="grid gap-2 rounded border border-outline-variant/35 bg-surface-container-lowest/40 p-3 sm:grid-cols-12">
          <select
            aria-label="Direção da transferência"
            className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-4"
            value={direction}
            onChange={(e) =>
              setDirection(e.target.value as 'treasury_to_player' | 'player_to_treasury' | 'player_to_player')
            }
          >
            <option value="treasury_to_player">Tesouro → Personagem</option>
            <option value="player_to_treasury">Personagem → Tesouro</option>
            <option value="player_to_player">Personagem → Personagem</option>
          </select>

          {direction !== 'treasury_to_player' ? (
            <select
              aria-label="Personagem de origem"
              className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-4"
              value={mode === 'player' && myCharacterId ? myCharacterId : fromCharId}
              disabled={mode === 'player'}
              onChange={(e) => setFromCharId(e.target.value)}
            >
              <option value="">Origem…</option>
              {openSeats.map((s) => (
                <option key={s.characterId} value={s.characterId}>
                  De: {s.characterName}
                </option>
              ))}
            </select>
          ) : null}

          {direction !== 'player_to_treasury' ? (
            <select
              aria-label="Personagem de destino"
              className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-4"
              value={toCharId}
              onChange={(e) => setToCharId(e.target.value)}
            >
              <option value="">Destino…</option>
              {openSeats.map((s) => (
                <option key={s.characterId} value={s.characterId}>
                  Para: {s.characterName}
                </option>
              ))}
            </select>
          ) : null}

          <select
            aria-label="Moeda da transferência"
            className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-4"
            value={coin}
            onChange={(e) => setCoin(e.target.value as TreasuryCurrencyKey)}
          >
            <option value="copper">Bronze</option>
            <option value="silver">Prata</option>
            <option value="gold">Ouro</option>
            {direction !== 'player_to_player' ? (
              <>
                <option value="bloodCoins">Moeda de Sangue</option>
                <option value="sealedContracts">Contrato Selado</option>
              </>
            ) : null}
          </select>

          <input
            type="number"
            min={1}
            step={1}
            aria-label="Quantidade inteira de moedas"
            className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-3"
            value={amount}
            onChange={(e) => setAmount(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
          />

          <button
            type="button"
            className="btn-primary text-xs sm:col-span-5"
            disabled={transferMutation.isPending}
            onClick={() =>
              transferMutation.mutate({
                direction,
                fromCharacterId:
                  direction !== 'treasury_to_player'
                    ? (mode === 'player' && myCharacterId ? myCharacterId : fromCharId)
                    : undefined,
                toCharacterId: direction !== 'player_to_treasury' ? toCharId : undefined,
                coin,
                amount: Math.max(1, Math.floor(amount)),
              })
            }
          >
            {transferMutation.isPending ? 'Transferindo…' : 'Transferir moedas'}
          </button>
        </div>
      ) : null}

      {vault.items.length > 0 ? (
        <ul className="space-y-1.5">
          {vault.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/30 bg-surface-container-low/40 px-2.5 py-1.5 text-xs"
            >
              <span>
                <strong className="text-on-surface">{item.label}</strong>
                {item.quantity > 1 ? ` (×${item.quantity})` : ''}
                {item.source ? <span className="ml-1.5 text-[10px] text-on-surface-variant">· {item.source}</span> : null}
              </span>
              {live && openSeats.length > 0 ? (
                <button
                  type="button"
                  className="btn-secondary px-2 py-0.5 text-[10px]"
                  disabled={transferMutation.isPending}
                  onClick={() =>
                    transferMutation.mutate({
                      direction: 'treasury_to_player',
                      toCharacterId:
                        mode === 'player' && myCharacterId
                          ? myCharacterId
                          : toCharId || openSeats[0]?.characterId,
                      itemId: item.id,
                    })
                  }
                >
                  {mode === 'player' ? 'Pegar para bolsa' : 'Entregar ao destino'}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-on-surface-variant">Nenhum espólio ou pista guardado no cofre ainda.</p>
      )}

      {mode === 'admin' && live ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!newItemLabel.trim()) return
            adjustMutation.mutate({ addItem: { label: newItemLabel.trim(), quantity: 1 } })
          }}
        >
          <input
            aria-label="Adicionar espólio ou pista ao Tesouro"
            className="input-feudal flex-1 py-1.5 pl-2 text-xs normal-case"
            placeholder="Adicionar espólio, chave ou pista ao Tesouro do Grupo…"
            value={newItemLabel}
            onChange={(e) => setNewItemLabel(e.target.value)}
          />
          <button
            type="submit"
            className="btn-secondary text-xs"
            disabled={!newItemLabel.trim() || adjustMutation.isPending}
          >
            Guardar no cofre
          </button>
        </form>
      ) : null}
    </div>
  )
}
