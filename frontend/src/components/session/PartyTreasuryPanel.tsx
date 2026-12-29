import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { PartyTreasuryState, SessionSeat } from '../../types/sessionsAndCatalog'
import type { CharacterWallet } from '../../types/profile'
import { api } from '../../services/api'
import { adminQueryKeys, playerQueryKeys } from '../../lib/queryKeys'
import { TREASURY_CURRENCY_LABELS, type TreasuryCurrencyKey } from '../../lib/rpgRulesEngine'
import { useToast } from '../ui/useToast'

const DEFAULT_TREASURY: PartyTreasuryState = {
  gold: 0,
  silver: 0,
  copper: 0,
  bloodCoins: 0,
  sealedContracts: 0,
  items: [],
  contracts: [],
}

type Props = {
  sessionId: string
  treasury?: PartyTreasuryState | null
  seats: SessionSeat[]
  mode: 'admin' | 'player'
  myCharacterId?: string
  personalWallet?: CharacterWallet
  live: boolean
}

export function PartyTreasuryPanel({
  sessionId,
  treasury,
  seats,
  mode,
  myCharacterId,
  personalWallet,
  live,
}: Props) {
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
  const [contractAmount, setContractAmount] = useState(1)
  const [contractCharacterId, setContractCharacterId] = useState(openSeats[0]?.characterId ?? '')
  const [npcName, setNpcName] = useState('')
  const [npcType, setNpcType] = useState('')
  const [contractType, setContractType] = useState('')
  const [contractDescription, setContractDescription] = useState('')

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(sessionId) })
    void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
    void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
    void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
    void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
    void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
  }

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

  const adminTreasuryMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.adminAdjustPartyTreasury>[1]) =>
      api.adminAdjustPartyTreasury(sessionId, payload),
    onSuccess: (res) => {
      invalidateAll()
      push(res.summary, 'success')
    },
    onError: (err: Error) => push(err.message || 'Ação do Tesouro recusada.', 'error'),
  })

  const effectiveContractCharacterId = openSeats.some(
    (seat) => seat.characterId === contractCharacterId,
  )
    ? contractCharacterId
    : (openSeats[0]?.characterId ?? '')

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-label-sm text-xs tracking-wider text-secondary uppercase">
          Tesouro do Grupo & Transferências
        </p>
        {vault.items.length > 0 ? (
          <span className="text-[11px] text-on-surface-variant">
            {vault.items.length} item(ns) antigo(s) a redistribuir
          </span>
        ) : null}
      </div>

      {mode === 'player' && personalWallet ? (
        <p className="rounded border border-outline-variant/30 bg-surface-container-low/35 px-3 py-2 text-[11px] text-on-surface-variant">
          Saldo pessoal para contribuir: {personalWallet.gold} ouro · {personalWallet.silver} prata ·{' '}
          {personalWallet.bronze} bronze · {personalWallet.bloodCoins} moedas de sangue ·{' '}
          {personalWallet.sealedContracts} contratos selados
        </p>
      ) : null}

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
          </div>
        ))}
      </div>

      {live ? (
        <div className="inline-form-row rounded border border-outline-variant/35 bg-surface-container-lowest/40 p-3">
          <select
            aria-label="Direção da transferência"
            className="input-feudal w-full py-1.5 pl-2 text-xs normal-case sm:w-auto sm:min-w-[12.5rem] lg:flex-1"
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
              className="input-feudal w-full py-1.5 pl-2 text-xs normal-case sm:w-auto sm:min-w-[9.5rem] lg:flex-1"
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
              className="input-feudal w-full py-1.5 pl-2 text-xs normal-case sm:w-auto sm:min-w-[9.5rem] lg:flex-1"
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
            className="input-feudal w-full py-1.5 pl-2 text-xs normal-case sm:w-auto sm:min-w-[8.5rem]"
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
            className="input-feudal w-full py-1.5 pl-2 text-xs normal-case sm:w-20 shrink-0"
            value={amount}
            onChange={(e) => setAmount(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
          />

          <button
            type="button"
            className="btn-primary shrink-0 whitespace-nowrap text-xs"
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

      {(vault.contracts?.length ?? 0) > 0 ? (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
            Contratos registrados
          </h3>
          <ul className="space-y-2">
            {vault.contracts?.map((contract) => (
              <li
                key={contract.id}
                className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-3 text-xs"
              >
                <p className="font-semibold text-on-surface">
                  {contract.contractType} · {contract.characterName}
                </p>
                <p className="mt-0.5 text-on-surface-variant">
                  NPC: {contract.npcName} · {contract.npcType}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-on-surface">{contract.description}</p>
                <p className="mt-1 text-[10px] text-on-surface-variant">
                  Registrado por {contract.createdBy} · {new Date(contract.createdAt).toLocaleString('pt-BR')}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {mode === 'admin' && live ? (
        <section className="space-y-3 rounded border border-secondary/30 bg-surface-container-lowest/40 p-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary">
            Ações do narrador
          </h3>
          <div className="inline-form-row">
            <label className="flex-1 text-[11px] text-on-surface-variant">
              Personagem que recebe contratos selados
              <select
                aria-label="Personagem que recebe contratos selados"
                className="input-feudal mt-1 w-full py-1.5 pl-2 text-xs normal-case"
                value={effectiveContractCharacterId}
                onChange={(event) => setContractCharacterId(event.target.value)}
              >
                <option value="">Selecione personagem</option>
                {openSeats.map((seat) => (
                  <option key={seat.characterId} value={seat.characterId}>
                    {seat.characterName}
                  </option>
                ))}
              </select>
            </label>
            <label className="w-full text-[11px] text-on-surface-variant sm:w-28 shrink-0">
              Quantidade
              <input
                aria-label="Quantidade de contratos selados"
                type="number"
                min={1}
                max={999}
                step={1}
                className="input-feudal mt-1 w-full py-1.5 pl-2 text-xs normal-case"
                value={contractAmount}
                onChange={(event) =>
                  setContractAmount(Math.max(1, Math.min(999, Math.floor(Number(event.target.value) || 1))))
                }
              />
            </label>
            <button
              type="button"
              className="btn-primary shrink-0 whitespace-nowrap text-xs sm:self-end"
              disabled={adminTreasuryMutation.isPending || !effectiveContractCharacterId}
              onClick={() =>
                adminTreasuryMutation.mutate({
                  issueSealedContracts: {
                    toCharacterId: effectiveContractCharacterId,
                    amount: contractAmount,
                  },
                })
              }
            >
              Conceder selados
            </button>
          </div>

          <div className="grid gap-2 border-t border-outline-variant/25 pt-3 sm:grid-cols-2">
            <label className="text-[11px] text-on-surface-variant">
              Personagem do contrato
              <select
                aria-label="Personagem do contrato de NPC"
                className="input-feudal mt-1 w-full py-1.5 pl-2 text-xs normal-case"
                value={effectiveContractCharacterId}
                onChange={(event) => setContractCharacterId(event.target.value)}
              >
                <option value="">Selecione personagem</option>
                {openSeats.map((seat) => (
                  <option key={seat.characterId} value={seat.characterId}>
                    {seat.characterName}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] text-on-surface-variant">
              Nome do NPC
              <input
                aria-label="Nome do NPC do contrato"
                className="input-feudal mt-1 w-full py-1.5 pl-2 text-xs normal-case"
                maxLength={120}
                value={npcName}
                onChange={(event) => setNpcName(event.target.value)}
              />
            </label>
            <label className="text-[11px] text-on-surface-variant">
              Tipo de NPC
              <input
                aria-label="Tipo de NPC do contrato"
                className="input-feudal mt-1 w-full py-1.5 pl-2 text-xs normal-case"
                maxLength={120}
                value={npcType}
                onChange={(event) => setNpcType(event.target.value)}
              />
            </label>
            <label className="text-[11px] text-on-surface-variant">
              Tipo de contrato
              <input
                aria-label="Tipo de contrato do NPC"
                className="input-feudal mt-1 w-full py-1.5 pl-2 text-xs normal-case"
                maxLength={120}
                value={contractType}
                onChange={(event) => setContractType(event.target.value)}
              />
            </label>
            <label className="text-[11px] text-on-surface-variant sm:col-span-2">
              Descrição / serviço acordado
              <textarea
                aria-label="Descrição do contrato de NPC"
                className="input-feudal mt-1 min-h-20 w-full py-1.5 pl-2 text-xs normal-case"
                maxLength={1000}
                value={contractDescription}
                onChange={(event) => setContractDescription(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn-secondary text-xs sm:col-span-2"
              disabled={
                adminTreasuryMutation.isPending ||
                !effectiveContractCharacterId ||
                !npcName.trim() ||
                !npcType.trim() ||
                !contractType.trim() ||
                !contractDescription.trim()
              }
              onClick={() =>
                adminTreasuryMutation.mutate({
                  createContract: {
                    characterId: effectiveContractCharacterId,
                    npcName,
                    npcType,
                    contractType,
                    description: contractDescription,
                  },
                })
              }
            >
              Registrar contrato do NPC
            </button>
          </div>
        </section>
      ) : null}

      {vault.items.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
            Itens antigos · redistribuição do cofre
          </h3>
          <ul className="space-y-1.5">
            {vault.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/30 bg-surface-container-low/40 px-2.5 py-1.5 text-xs"
              >
                <span>
                  <strong className="text-on-surface">{item.label}</strong>
                  {item.quantity > 1 ? ` (×${item.quantity})` : ''}
                  {item.source ? (
                    <span className="ml-1.5 text-[10px] text-on-surface-variant">· {item.source}</span>
                  ) : null}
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
        </section>
      )}
    </div>
  )
}
