import { useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { SceneThreat, ScheduledSession, SessionHandout } from '../../types/sessionsAndCatalog'
import {
  ENCOUNTER_XP_MULTIPLIERS,
  computeEncounterXp,
  defaultBaseXpForThreatLevel,
  type EncounterMultiplierKey,
} from '../../lib/rpgRulesEngine'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { useToast } from '../ui/useToast'

type Props = {
  open: boolean
  session: ScheduledSession
  threats: SceneThreat[]
  settledThreatIds?: string[]
  onClose: () => void
  onClosed?: (summary: string) => void
}

export function CloseEncounterModal(props: Props) {
  if (!props.open) return null
  return <CloseEncounterModalBody {...props} />
}

function CloseEncounterModalBody({ session, threats, settledThreatIds = [], onClose, onClosed }: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const opRef = useRef<string | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(true, onClose, dialogRef)
  const settledSet = useMemo(() => new Set(settledThreatIds), [settledThreatIds])

  const openSeats = useMemo(
    () => (session.seats ?? []).filter((s) => !s.leftAt && s.mode !== 'spectator'),
    [session.seats],
  )

  const isEligibleDefeat = (t: SceneThreat) =>
    t.hpCurrent <= 0 && !(t.hasPhase2 && (t.activePhase ?? 1) < 2) && !settledSet.has(t.id)

  const [selectedThreats, setSelectedThreats] = useState<string[]>(() =>
    threats.filter(isEligibleDefeat).map((t) => t.id),
  )
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>(() =>
    openSeats.map((s) => s.characterId),
  )
  const [multiplierKey, setMultiplierKey] = useState<EncounterMultiplierKey>('padrao')
  const [lootTargets, setLootTargets] = useState<Record<string, string>>(() => {
    const defaults: Record<string, string> = {}
    for (const t of threats) {
      for (const item of t.lootItems ?? []) {
        defaults[`${t.id}::${item}`] = openSeats[0]?.characterId ?? ''
      }
    }
    return defaults
  })
  const [clearDefeated, setClearDefeated] = useState(true)
  const [closeWithoutXp, setCloseWithoutXp] = useState(false)

  const chosenThreats = useMemo(
    () => threats.filter((t) => selectedThreats.includes(t.id)),
    [threats, selectedThreats],
  )

  const xpPreview = useMemo(
    () =>
      computeEncounterXp({
        threats: chosenThreats.map((t) => ({ baseXp: t.baseXp, threatLevel: t.threatLevel })),
        multiplierKey,
        playerCount: selectedPlayers.length,
      }),
    [chosenThreats, multiplierKey, selectedPlayers.length],
  )

  const lootRows = useMemo(
    () =>
      chosenThreats.flatMap((t) =>
        (t.lootItems ?? []).map((label, idx) => ({
          key: `${t.id}::${label}::${idx}`,
          defaultKey: `${t.id}::${label}`,
          label,
          source: t.name,
        })),
      ),
    [chosenThreats],
  )

  const closeMutation = useMutation({
    mutationFn: () => {
      opRef.current ??= crypto.randomUUID()
      const lootAssignments = lootRows.map((row) => ({
        label: row.label,
        target: lootTargets[row.key] ?? lootTargets[row.defaultKey] ?? openSeats[0]?.characterId ?? '',
      }))
      return api.adminCloseEncounter(session.id, {
        threatIds: selectedThreats,
        multiplierKey,
        playerCharacterIds: selectedPlayers,
        lootAssignments,
        clearDefeatedThreats: clearDefeated,
        closeWithoutXp: closeWithoutXp || selectedPlayers.length === 0,
        operationId: opRef.current,
      })
    },
    onSuccess: (res) => {
      opRef.current = null
      qc.setQueryData<SessionHandout>(adminQueryKeys.mesaHandout(session.id), res.handout)
      void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.sceneThreats(session.id) })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.playerCharacters })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
      void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
      void qc.invalidateQueries({ queryKey: ['me-profile'] })
      const levelUps = res.awardedPlayers.filter((p) => p.leveledUp)
      const levelMsg =
        levelUps.length > 0
          ? ` · Subiram de nível: ${levelUps.map((p) => `${p.characterName} (Nv. ${p.newLevel})`).join(', ')}`
          : ''
      const summary = `Encontro encerrado: ${res.xp.xpTotal} XP (${res.xp.xpPerPlayer} XP/jogador)${levelMsg}`
      push(summary, 'success')
      onClosed?.(summary)
      onClose()
    },
    onError: (err: Error) => {
      opRef.current = null
      push(err.message || 'Falha ao encerrar encontro.', 'error')
    },
  })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-encounter-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="mesa-panel max-h-[90dvh] w-full max-w-2xl overflow-y-auto p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-secondary">Fechamento automático de encontro</p>
            <h2 id="close-encounter-title" className="font-serif text-xl text-on-surface">
              Encerrar Encontro · XP e Ganhos
            </h2>
          </div>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase text-on-surface-variant">Inimigos derrotados</p>
          {threats.length === 0 ? (
            <p className="text-xs text-on-surface-variant">Nenhuma ameaça em cena.</p>
          ) : (
            <div className="space-y-1.5">
              {threats.map((t) => {
                const settled = settledSet.has(t.id)
                const awaitingPhase2 = Boolean(t.hasPhase2 && (t.activePhase ?? 1) < 2)
                const alive = t.hpCurrent > 0
                const disabled = settled || alive || awaitingPhase2
                const checked = !disabled && selectedThreats.includes(t.id)
                const baseXp = t.baseXp ?? defaultBaseXpForThreatLevel(t.threatLevel)
                return (
                  <label
                    key={t.id}
                    className={`flex items-center justify-between gap-2 rounded border border-outline-variant/35 bg-surface-container-low/40 px-3 py-2 text-xs ${
                      disabled ? 'cursor-not-allowed opacity-65' : 'cursor-pointer'
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => {
                          if (disabled) return
                          setSelectedThreats((prev) =>
                            prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                          )
                        }}
                      />
                      <span className="font-serif text-sm text-on-surface">{t.name}</span>
                      {settled ? (
                        <span className="rounded bg-surface-container-high px-1.5 py-0.5 text-[10px] text-on-surface-variant">
                          Já contabilizado
                        </span>
                      ) : awaitingPhase2 ? (
                        <span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">
                          Aguardando Fase 2
                        </span>
                      ) : alive ? (
                        <span className="text-[10px] text-on-surface-variant">
                          Vivo · HP {t.hpCurrent}/{t.hpMax}
                        </span>
                      ) : (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">0 HP</span>
                      )}
                    </span>
                    <span className="font-semibold text-secondary">+{baseXp} XP base</span>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs uppercase text-on-surface-variant">
            Multiplicador oficial do encontro
            <select
              className="input-feudal mt-1 w-full text-xs normal-case"
              value={multiplierKey}
              onChange={(e) => setMultiplierKey(e.target.value as EncounterMultiplierKey)}
            >
              {ENCOUNTER_XP_MULTIPLIERS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <div className="rounded border border-secondary/35 bg-secondary/5 p-3 text-xs">
            <p className="text-[10px] uppercase text-secondary">Cálculo estritamente inteiro</p>
            <p className="mt-1 text-on-surface">
              XP base: <strong>{xpPreview.xpBase}</strong> · Bônus:{' '}
              <strong>+{xpPreview.bonusPercent}%</strong>
            </p>
            <p className="text-on-surface">
              XP total: <strong>{xpPreview.xpTotal}</strong> ÷ {selectedPlayers.length} jogador(es) ={' '}
              <strong className="text-secondary">{xpPreview.xpPerPlayer} XP / jogador</strong>
            </p>
            {chosenThreats.length >= 10 && multiplierKey !== 'horda_grande' ? (
              <p className="mt-1 text-[11px] text-secondary">
                10+ criaturas derrotadas — considere <strong>Horda grande (+35%)</strong>.
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase text-on-surface-variant">
            Jogadores que recebem XP ({selectedPlayers.length})
          </p>
          {openSeats.length === 0 ? (
            <p className="text-xs text-on-surface-variant">Nenhum jogador sentado nesta mesa.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {openSeats.map((s) => {
                const checked = selectedPlayers.includes(s.characterId)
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
                        setSelectedPlayers((prev) =>
                          prev.includes(s.characterId)
                            ? prev.filter((id) => id !== s.characterId)
                            : [...prev, s.characterId],
                        )
                      }
                    />
                    <span>
                      {s.characterName} ({s.displayName})
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        {lootRows.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase text-on-surface-variant">
              Ganhos e espólios dos monstros derrotados · {lootRows.length}
            </p>
              {openSeats.length === 0 ? (
                <p className="text-xs text-warning">Sente um personagem à mesa para poder atribuir os espólios.</p>
              ) : null}
            <ul className="space-y-1.5">
              {lootRows.map((row) => (
                <li
                  key={row.key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/35 bg-surface-container-low/40 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-on-surface">{row.label}</span>
                    <span className="ml-2 text-[10px] text-on-surface-variant">— {row.source}</span>
                  </div>
                  <select
                    aria-label={`Destino do espólio ${row.label}`}
                    className="input-feudal w-48 py-1 pl-2 text-xs normal-case"
                    value={lootTargets[row.key] ?? lootTargets[row.defaultKey] ?? openSeats[0]?.characterId ?? ''}
                    onChange={(e) =>
                      setLootTargets((prev) => ({
                        ...prev,
                        [row.key]: e.target.value,
                      }))
                    }
                  >
                    <option value="">Selecione personagem</option>
                    {openSeats.map((s) => (
                      <option key={s.characterId} value={s.characterId}>
                        Inventário · {s.characterName}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <label className="flex items-center gap-2 text-xs text-on-surface-variant">
          <input
            type="checkbox"
            checked={clearDefeated}
            onChange={(e) => setClearDefeated(e.target.checked)}
          />
          Remover inimigos derrotados da cena ao encerrar encontro
        </label>
        <label className="flex items-center gap-2 text-xs text-on-surface-variant">
          <input
            type="checkbox"
            checked={closeWithoutXp}
            onChange={(e) => setCloseWithoutXp(e.target.checked)}
          />
          Encerrar sem conceder XP
        </label>

        <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant/30 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={
              closeMutation.isPending ||
              (selectedPlayers.length === 0 && !closeWithoutXp) ||
              lootRows.some(
                (row) =>
                  !(lootTargets[row.key] ?? lootTargets[row.defaultKey] ?? openSeats[0]?.characterId),
              )
            }
            onClick={() => closeMutation.mutate()}
          >
            {closeMutation.isPending
              ? 'Distribuindo XP e espólios…'
              : `Confirmar fechamento (${xpPreview.xpPerPlayer} XP/jogador)`}
          </button>
        </div>
      </div>
    </div>
  )
}
