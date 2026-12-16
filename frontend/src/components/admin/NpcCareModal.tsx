import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { SPECIALIST_NPC_CARERS, isPersistentCondition } from '../../lib/valdombraRules'
import type { ActiveEffect } from '../../types/profile'
import { useToast } from '../ui/useToast'

export type SeatedConditionRow = {
  characterId: string
  characterName: string
  displayName: string
  effects: ActiveEffect[]
}

type Props = {
  open: boolean
  sessionId: string
  seatedRows: SeatedConditionRow[]
  onClose: () => void
}

export function NpcCareModal({ open, sessionId, seatedRows, onClose }: Props) {
  if (!open) return null
  return <NpcCareModalBody sessionId={sessionId} seatedRows={seatedRows} onClose={onClose} />
}

function NpcCareModalBody({
  sessionId,
  seatedRows,
  onClose,
}: Omit<Props, 'open'>) {
  const qc = useQueryClient()
  const { push } = useToast()
  const eligibleRows = seatedRows.filter((r) => r.effects.some((e) => isPersistentCondition(e)))
  const [characterId, setCharacterId] = useState(eligibleRows[0]?.characterId ?? seatedRows[0]?.characterId ?? '')
  const [selectedConditionIds, setSelectedConditionIds] = useState<string[]>(() => {
    const first = eligibleRows[0]
    if (!first) return []
    return first.effects.filter((e) => isPersistentCondition(e)).map((e) => e.id)
  })
  const [npcId, setNpcId] = useState<string>(SPECIALIST_NPC_CARERS[0].id)
  const [costCoin, setCostCoin] = useState<'copper' | 'silver' | 'gold'>('silver')
  const [costAmount, setCostAmount] = useState(0)
  const [busy, setBusy] = useState(false)

  const currentRow = seatedRows.find((r) => r.characterId === characterId)
  const persistentList = (currentRow?.effects ?? []).filter((e) => isPersistentCondition(e))
  const chosenNpc = SPECIALIST_NPC_CARERS.find((n) => n.id === npcId) ?? SPECIALIST_NPC_CARERS[0]

  function handleSelectCharacter(nextId: string) {
    setCharacterId(nextId)
    const row = seatedRows.find((r) => r.characterId === nextId)
    setSelectedConditionIds(
      (row?.effects ?? []).filter((e) => isPersistentCondition(e)).map((e) => e.id),
    )
  }

  function toggleCondition(id: string) {
    setSelectedConditionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  async function handleConfirm() {
    if (!characterId || selectedConditionIds.length === 0 || busy) return
    setBusy(true)
    try {
      const res = await api.adminApplyNpcCare(sessionId, {
        characterId,
        conditionIds: selectedConditionIds,
        npcName: chosenNpc.name,
        npcSpecialty: chosenNpc.specialty,
        ...(costAmount > 0 ? { costCoin, costAmount: Math.trunc(costAmount) } : {}),
      })
      void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', sessionId] })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
      push(
        `${chosenNpc.name} removeu ${res.removed.map((r) => r.name).join(', ')}${res.feeLabel ? ` (${res.feeLabel})` : ''}.`,
        'success',
      )
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha no atendimento por NPC.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="npc-care-title"
      onClick={onClose}
    >
      <div
        className="card-surface w-full max-w-lg space-y-4 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Condições Persistentes</p>
            <h2 id="npc-care-title" className="font-serif text-lg text-on-surface">
              Atendimento / Purificação por NPC
            </h2>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        <label className="block text-xs uppercase text-on-surface-variant">
          Personagem atendido
          <select
            className="input-feudal mt-1 w-full normal-case"
            value={characterId}
            onChange={(e) => handleSelectCharacter(e.target.value)}
          >
            {seatedRows.map((r) => (
              <option key={r.characterId} value={r.characterId}>
                {r.characterName} ({r.effects.filter((e) => isPersistentCondition(e)).length} persistentes)
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1.5">
          <p className="text-xs uppercase text-on-surface-variant">Condições persistentes a remover</p>
          {persistentList.length === 0 ? (
            <p className="text-xs text-on-surface-variant">
              Este personagem não possui condições persistentes ativas.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {persistentList.map((eff) => (
                <label
                  key={eff.id}
                  className="inline-flex items-center gap-1.5 rounded border border-outline-variant/40 bg-surface-container-low/50 px-2.5 py-1 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={selectedConditionIds.includes(eff.id)}
                    onChange={() => toggleCondition(eff.id)}
                  />
                  <span>{eff.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <label className="block text-xs uppercase text-on-surface-variant">
          NPC Especialista
          <select
            className="input-feudal mt-1 w-full normal-case"
            value={npcId}
            onChange={(e) => setNpcId(e.target.value)}
          >
            {SPECIALIST_NPC_CARERS.map((npc) => (
              <option key={npc.id} value={npc.id}>
                {npc.name} · {npc.specialty}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs uppercase text-on-surface-variant">
            Oferenda / Cobrança (0 = gratuito)
            <input
              type="number"
              min={0}
              step={1}
              className="input-feudal mt-1 w-full"
              value={costAmount}
              onChange={(e) => setCostAmount(Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
            />
          </label>
          <label className="block text-xs uppercase text-on-surface-variant">
            Moeda
            <select
              className="input-feudal mt-1 w-full normal-case"
              value={costCoin}
              onChange={(e) => setCostCoin(e.target.value as 'copper' | 'silver' | 'gold')}
            >
              <option value="copper">Bronze</option>
              <option value="silver">Prata</option>
              <option value="gold">Ouro</option>
            </select>
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={busy || !characterId || selectedConditionIds.length === 0}
            onClick={() => void handleConfirm()}
          >
            {busy ? 'Aplicando…' : 'Confirmar Atendimento'}
          </button>
        </div>
      </div>
    </div>
  )
}
