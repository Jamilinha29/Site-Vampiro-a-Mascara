import { useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ScheduledSession } from '../../types/sessionsAndCatalog'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { useToast } from '../ui/useToast'

type Props = {
  open: boolean
  session: ScheduledSession
  onClose: () => void
  onCompleted?: (summary: string) => void
}

export function TriggerRestModal(props: Props) {
  if (!props.open) return null
  return <TriggerRestModalBody {...props} />
}

function TriggerRestModalBody({ session, onClose, onCompleted }: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const opRef = useRef<string | null>(null)
  const seats = useMemo(() => (session.seats ?? []).filter((s) => !s.leftAt), [session.seats])

  const [mode, setMode] = useState<'short' | 'long' | 'between_acts'>('short')
  const [shortPercent, setShortPercent] = useState(25)
  const [consumeSupplies, setConsumeSupplies] = useState(true)
  const [creditCraftIncome, setCreditCraftIncome] = useState(true)
  const [selectedIds, setSelectedIds] = useState<string[]>(() => seats.map((s) => s.characterId))

  const restMutation = useMutation({
    mutationFn: () => {
      opRef.current ??= crypto.randomUUID()
      return api.adminTriggerSessionRest(session.id, {
        mode,
        shortRestPercent: shortPercent,
        consumeSupplies,
        creditCraftIncome: mode === 'between_acts' ? creditCraftIncome : false,
        characterIds: selectedIds,
        operationId: opRef.current,
      })
    },
    onSuccess: (res) => {
      opRef.current = null
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(session.id) })
      void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
      void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
      void qc.invalidateQueries({ queryKey: ['me-profile'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })

      const label =
        res.mode === 'short'
          ? 'Descanso Curto'
          : res.mode === 'long'
            ? 'Descanso Longo'
            : 'Descanso Entre Atos'
      const alertText =
        res.supplyAlerts.length > 0 ? ` · Alertas: ${res.supplyAlerts.join(' | ')}` : ''
      const summary = `${label} aplicado em ${res.results.length} personagem(ns)${alertText}`
      push(summary, res.supplyAlerts.length > 0 ? 'info' : 'success')
      onCompleted?.(summary)
      onClose()
    },
    onError: (err: Error) => {
      opRef.current = null
      push(err.message || 'Falha ao acionar descanso.', 'error')
    },
  })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trigger-rest-title"
    >
      <div className="mesa-panel max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-secondary">Recuperação de grupo</p>
            <h2 id="trigger-rest-title" className="font-serif text-xl text-on-surface">
              Acionar Descanso
            </h2>
          </div>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              ['short', 'Descanso Curto', 'Recupera parcela inteira de HP/Mana e limpa condições curtas.'],
              ['long', 'Descanso Longo', 'Consome Rações/Água/Combustível, recupera reservas cheias e limpa condições temporárias.'],
              ['between_acts', 'Entre Atos', 'Recuperação total + opção de creditar Renda de Ofício escalada.'],
            ] as const
          ).map(([id, title, desc]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`rounded-lg border p-3 text-left transition ${
                mode === id
                  ? 'border-secondary bg-secondary/15 text-on-surface'
                  : 'border-outline-variant/40 bg-surface-container-low/40 text-on-surface-variant hover:border-outline-variant'
              }`}
            >
              <p className="font-serif text-sm font-semibold text-on-surface">{title}</p>
              <p className="mt-1 text-[11px] leading-snug">{desc}</p>
            </button>
          ))}
        </div>

        {mode === 'short' ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Percentual de recuperação inteira — HP e Mana
            <select
              className="input-feudal mt-1 w-full text-xs normal-case"
              value={shortPercent}
              onChange={(e) => setShortPercent(Number(e.target.value) || 25)}
            >
              <option value={25}>25% do máximo · padrão</option>
              <option value={35}>35% do máximo</option>
              <option value={50}>50% do máximo</option>
            </select>
          </label>
        ) : null}

        {mode === 'long' ? (
          <label className="flex cursor-pointer items-center gap-2 rounded border border-outline-variant/35 bg-surface-container-low/40 p-3 text-xs text-on-surface">
            <input
              type="checkbox"
              checked={consumeSupplies}
              onChange={(e) => setConsumeSupplies(e.target.checked)}
            />
            <span>
              Verificar e consumir <strong>Rações</strong>, <strong>Água</strong> e{' '}
              <strong>Combustível</strong> do inventário (alerta quem estiver sem suprimentos)
            </span>
          </label>
        ) : null}

        {mode === 'between_acts' ? (
          <label className="flex cursor-pointer items-center gap-2 rounded border border-secondary/45 bg-secondary/10 p-3 text-xs text-on-surface">
            <input
              type="checkbox"
              checked={creditCraftIncome}
              onChange={(e) => setCreditCraftIncome(e.target.checked)}
            />
            <span>
              Creditar automaticamente a <strong>Renda de Ofício</strong> na carteira de cada personagem
              (escalada de forma inteira conforme o Nível da Especialidade principal)
            </span>
          </label>
        ) : null}

        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase text-on-surface-variant">
            Personagens sentados ({selectedIds.length})
          </p>
          {seats.length === 0 ? (
            <p className="text-xs text-on-surface-variant">Nenhum jogador sentado nesta mesa.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {seats.map((s) => {
                const checked = selectedIds.includes(s.characterId)
                return (
                  <label
                    key={s.characterId}
                    className={`flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs ${
                      checked
                        ? 'border-secondary/60 bg-secondary/10 text-on-surface'
                        : 'border-outline-variant/40 text-on-surface-variant'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(s.characterId)
                            ? prev.filter((id) => id !== s.characterId)
                            : [...prev, s.characterId],
                        )
                      }
                    />
                    <span>{s.characterName}</span>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-outline-variant/30 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={selectedIds.length === 0 || restMutation.isPending}
            onClick={() => restMutation.mutate()}
          >
            {restMutation.isPending ? 'Aplicando descanso…' : 'Confirmar descanso'}
          </button>
        </div>
      </div>
    </div>
  )
}
