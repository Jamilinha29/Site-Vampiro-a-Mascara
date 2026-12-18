import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import type { ActiveEffect } from '../../types/profile'
import { useToast } from '../ui/useToast'

export type SeatedConditionRow = {
  characterId: string
  characterName: string
  displayName: string
  effects: ActiveEffect[]
  hp?: { current: number; max: number } | null
  species?: string
}

type CareType = 'baixa' | 'media' | 'completa' | 'gratis'
type Carer = {
  id: string
  name: string
  specialty: string
  churchName: string | null
  tariffs: Record<'baixa' | 'media' | 'completa', { coin: 'gold' | 'silver' | 'copper'; amount: number } | null>
}

type Quote = {
  quoteVersion: string
  hpBefore: number
  hpAfter: number
  coin: 'gold' | 'silver' | 'copper' | null
  amount: number
  churchName: string | null
  removed: Array<{ id: string; name: string }>
  kept: Array<{ id: string; name: string }>
  favorDifficulty: string | null
  level: number
}

const CARE_LABEL: Record<CareType, string> = {
  baixa: 'Baixa — até 2 HP',
  media: 'Média — até 5 HP',
  completa: 'Completa — HP que falta e condições escolhidas',
  gratis: 'Grátis — até 2 HP e um favor à igreja',
}

const COIN_LABEL = { gold: 'Ouro', silver: 'Prata', copper: 'Bronze' }

type Props = {
  open: boolean
  sessionId: string
  seatedRows: SeatedConditionRow[]
  onClose: () => void
  onDone?: () => void
}

export function NpcCareModal({ open, sessionId, seatedRows, onClose, onDone }: Props) {
  if (!open) return null
  return <NpcCareModalBody sessionId={sessionId} seatedRows={seatedRows} onClose={onClose} onDone={onDone} />
}

function NpcCareModalBody({ sessionId, seatedRows, onClose, onDone }: Omit<Props, 'open'>) {
  const qc = useQueryClient()
  const { push } = useToast()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(true, onClose, dialogRef)
  const [characterId, setCharacterId] = useState(seatedRows[0]?.characterId ?? '')
  const [careType, setCareType] = useState<CareType>('baixa')
  const [npcId, setNpcId] = useState('')
  const [carers, setCarers] = useState<Carer[]>([])
  const [selectedConditionIds, setSelectedConditionIds] = useState<string[]>([])
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteError, setQuoteError] = useState('')
  const [busy, setBusy] = useState(false)
  const currentRow = seatedRows.find((row) => row.characterId === characterId)
  const chosenNpc = carers.find((npc) => npc.id === npcId) ?? null

  useEffect(() => {
    let cancelled = false
    void api
      .adminNpcCareOptions(sessionId)
      .then((res) => {
        if (cancelled) return
        setCarers(res.carers)
        setNpcId((current) => current || res.carers[0]?.id || '')
      })
      .catch(() => {
        if (!cancelled) setCarers([])
      })
    return () => {
      cancelled = true
    }
  }, [sessionId])

  useEffect(() => {
    if (!characterId || !npcId) return
    let cancelled = false
    const conditionIds = careType === 'completa' ? selectedConditionIds : []
    void api
      .adminNpcCareOptions(sessionId, { characterId, npcId, careType, conditionIds })
      .then((res) => {
        if (cancelled) return
        setQuote(res.quote)
        setQuoteError(res.quote ? '' : 'Sem prévia para esta combinação.')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setQuote(null)
        setQuoteError(err instanceof Error ? err.message : 'Não foi possível cotar o atendimento.')
      })
    return () => {
      cancelled = true
    }
  }, [sessionId, characterId, npcId, careType, selectedConditionIds])

  function toggleCondition(id: string) {
    setSelectedConditionIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  async function handleConfirm() {
    if (!characterId || !npcId || !quote || busy) return
    setBusy(true)
    try {
      const res = await api.adminApplyNpcCare(sessionId, {
        characterId,
        npcId,
        careType,
        conditionIds: careType === 'completa' ? selectedConditionIds : [],
        quoteVersion: quote.quoteVersion,
        operationId: crypto.randomUUID(),
      })
      void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', sessionId] })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
      void qc.invalidateQueries({ queryKey: ['me-profile'] })
      const removed = res.removed.map((row) => row.name).join(', ')
      push(
        `${chosenNpc?.name ?? 'Curador'} deixou o HP em ${res.hpCurrent}/${res.hpMax}${removed ? ` e removeu ${removed}` : ''}${
          res.favor ? `. Favor aberto para ${res.favor.churchName}.` : ''
        }`,
        'success',
      )
      onDone?.()
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha no atendimento por NPC.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const tariff = chosenNpc?.tariffs[careType === 'gratis' ? 'baixa' : careType] ?? null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="npc-care-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="card-surface max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Sessão aberta</p>
            <h2 id="npc-care-title" className="font-serif text-lg text-on-surface">
              Atendimento e Purificação por NPC
            </h2>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        <label className="block text-xs uppercase text-on-surface-variant">
          Personagem atendido
          <select className="input-feudal mt-1 w-full normal-case" value={characterId} onChange={(e) => { setCharacterId(e.target.value); setSelectedConditionIds([]); setQuote(null) }}>
            {seatedRows.map((row) => (
              <option key={row.characterId} value={row.characterId}>
                {row.characterName}
                {row.hp ? ` · HP ${row.hp.current}/${row.hp.max}` : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs uppercase text-on-surface-variant">
          Curador habilitado
          <select className="input-feudal mt-1 w-full normal-case" value={npcId} onChange={(e) => { setNpcId(e.target.value); setQuote(null) }}>
            {carers.length === 0 ? <option value="">Nenhum curador habilitado nesta campanha</option> : null}
            {carers.map((npc) => (
              <option key={npc.id} value={npc.id}>
                {npc.name} · {npc.specialty}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs uppercase text-on-surface-variant">
          Tipo de cura
          <select className="input-feudal mt-1 w-full normal-case" value={careType} onChange={(e) => { setCareType(e.target.value as CareType); setSelectedConditionIds([]); setQuote(null) }}>
            {(Object.keys(CARE_LABEL) as CareType[]).map((key) => (
              <option key={key} value={key}>
                {CARE_LABEL[key]}
              </option>
            ))}
          </select>
        </label>

        {careType === 'completa' ? (
          <div className="space-y-1.5">
            <p className="text-xs uppercase text-on-surface-variant">Condições compatíveis — nenhuma vem marcada</p>
            {(currentRow?.effects ?? []).length === 0 ? (
              <p className="text-xs text-on-surface-variant">Este personagem não tem condições. A cura completa ainda recupera o HP que falta.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(currentRow?.effects ?? []).map((effect) => (
                  <label key={effect.id} className="inline-flex items-center gap-1.5 rounded border border-outline-variant/40 bg-surface-container-low/50 px-2.5 py-1 text-xs">
                    <input type="checkbox" checked={selectedConditionIds.includes(effect.id)} onChange={() => toggleCondition(effect.id)} />
                    <span>{effect.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-on-surface-variant">Esta cura mantém todas as condições.</p>
        )}

        <div className="rounded border border-outline-variant/40 p-3 text-xs text-on-surface space-y-1.5">
          {quote ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-[10px] uppercase text-on-surface-variant">Valor</span>
                  <strong className="font-numeric-stat text-sm text-on-surface">
                    {quote.amount > 0 ? quote.amount : 'Gratuito'}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-on-surface-variant">Moeda</span>
                  <strong className="text-sm text-secondary">
                    {quote.amount > 0 && quote.coin ? COIN_LABEL[quote.coin] : 'Sem débito'}
                  </strong>
                </div>
              </div>
              <p className="text-on-surface-variant">
                Recuperação prevista: <strong className="text-on-surface">HP {quote.hpBefore} para {quote.hpAfter}</strong>
              </p>
              {quote.removed.length ? <p>Remove: {quote.removed.map((row) => row.name).join(', ')}</p> : null}
              {quote.kept.length ? <p>Mantém: {quote.kept.map((row) => row.name).join(', ')}</p> : null}
              {careType === 'gratis' && quote.churchName ? (
                <p>
                  A igreja {quote.churchName} recebe um favor. Faixa {quote.level <= 4 ? 'iniciante' : 'avançado'}, dificuldade {quote.favorDifficulty}. O jogador acompanha em Pendências.
                </p>
              ) : null}
            </>
          ) : (
            <p>{quoteError || (tariff ? `Tarifa configurada: ${tariff.amount} ${COIN_LABEL[tariff.coin]}.` : 'Tarifa ausente bloqueia a cura paga.')}</p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary text-xs" disabled={busy || !quote || !npcId} onClick={() => void handleConfirm()}>
            {busy ? 'Aplicando…' : 'Confirmar Atendimento'}
          </button>
        </div>
      </div>
    </div>
  )
}
