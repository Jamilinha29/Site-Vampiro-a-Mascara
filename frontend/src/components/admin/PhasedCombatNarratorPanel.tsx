import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import type { PhasedCombatState, SceneThreat, SessionSeat } from '../../types/sessionsAndCatalog'
import { useToast } from '../ui/useToast'

type Props = {
  sessionId: string
  phasedCombat: PhasedCombatState | null | undefined
  threats: SceneThreat[]
  seats: SessionSeat[]
}

export function PhasedCombatNarratorPanel({
  sessionId,
  phasedCombat,
  threats,
  seats,
}: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [busy, setBusy] = useState(false)
  const [attackThreatId, setAttackThreatId] = useState('')
  const [attackMode, setAttackMode] = useState<'single' | 'area'>('single')
  const [selectedTargets, setSelectedTargets] = useState<string[]>([])
  const [attackLabel, setAttackLabel] = useState('Investida')
  const [attackRoll, setAttackRoll] = useState(14)
  const [damageBase, setDamageBase] = useState(6)
  const [reactionRoll, setReactionRoll] = useState(12)
  const [reactionBonus, setReactionBonus] = useState(2)
  const [counterDamage, setCounterDamage] = useState(4)

  const active = Boolean(phasedCombat?.active)
  const activeSeats = seats.filter((s) => !s.leftAt)
  const resolvedThreatId = attackThreatId || threats[0]?.id || ''
  const pendingAttack = phasedCombat?.pendingAttack ?? null

  function invalidate() {
    void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(sessionId) })
    void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
    void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', sessionId] })
  }

  async function handleStart() {
    setBusy(true)
    try {
      await api.adminStartPhasedCombat(sessionId, { initialPhase: 'threat_phase' })
      invalidate()
      push('Combate por Rounds em Fases iniciado (Round 1 — Fase da Ameaça).', 'success')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao iniciar combate por fases.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleStop() {
    setBusy(true)
    try {
      await api.adminStopPhasedCombat(sessionId)
      invalidate()
      push('Combate por fases encerrado.', 'info')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao encerrar combate.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleThreatAttack() {
    if (!resolvedThreatId || busy) return
    const targets =
      attackMode === 'area'
        ? selectedTargets.length > 0
          ? selectedTargets
          : activeSeats.map((s) => s.characterId)
        : selectedTargets.length > 0
          ? [selectedTargets[0]!]
          : activeSeats[0]
            ? [activeSeats[0].characterId]
            : []
    if (targets.length === 0) {
      push('Selecione ao menos um jogador alvo.', 'error')
      return
    }
    setBusy(true)
    try {
      const res = await api.adminThreatAttack(sessionId, {
        threatId: resolvedThreatId,
        mode: attackMode,
        targetCharacterIds: targets,
        attackLabel,
        attackRoll: Math.trunc(attackRoll),
        damageBase: Math.max(0, Math.trunc(damageBase)),
      })
      invalidate()
      const hits = res.batch.targets.filter((t) => t.hit).length
      push(`${res.batch.attackLabel} resolvido: ${hits}/${res.batch.targets.length} alvo(s) atingido(s).`, 'success')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao executar ataque da ameaça.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleEndThreatPhase() {
    setBusy(true)
    try {
      await api.adminEndThreatPhase(sessionId)
      invalidate()
      push('Fase da Ameaça encerrada — Fila dos jogadores liberada!', 'success')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao encerrar turno da ameaça.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleResolveReaction(decision: 'accept' | 'dodge' | 'defend' | 'counter') {
    setBusy(true)
    try {
      const res = await api.adminResolveEnemyReaction(sessionId, {
        decision,
        reactionRoll: Math.trunc(reactionRoll),
        reactionBonus: Math.trunc(reactionBonus),
        counterDamage: Math.max(1, Math.trunc(counterDamage)),
      })
      invalidate()
      push(res.pendingAttack.summary || 'Reação resolvida.', 'success')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao resolver reação.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function adjustReactions(threatId: string, delta: number) {
    const slot = phasedCombat?.threatReactions[threatId]
    if (!slot || busy) return
    setBusy(true)
    try {
      await api.adminAdjustThreatReactions(sessionId, {
        threatId,
        max: Math.max(0, slot.max + delta),
        current: Math.max(0, slot.current + delta),
      })
      invalidate()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao ajustar reações.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card-surface space-y-4 p-4" aria-label="Combate por Rounds em Fases">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/35 pb-2.5">
        <div>
          <p className="font-label-sm text-[10px] text-secondary uppercase">
            Combate por Rounds em Fases &amp; Reações
          </p>
          <p className="text-xs text-on-surface-variant">
            {active && phasedCombat
              ? `Round ${phasedCombat.round} • ${
                  phasedCombat.phase === 'threat_phase'
                    ? 'Fase da Ameaça (Monstro / NPC)'
                    : `Fase dos Jogadores (${phasedCombat.activePlayerIndex + 1}/${Math.max(1, phasedCombat.playerOrder.length)})`
                }`
              : 'Ative para orquestrar Turno da Ameaça (Alvo Único / Área), Fila dos Jogadores e Janela de Reações.'}
          </p>
        </div>
        <div className="flex gap-2">
          {!active ? (
            <button type="button" className="btn-primary text-xs" disabled={busy} onClick={() => void handleStart()}>
              Iniciar Combate por Fases
            </button>
          ) : (
            <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => void handleStop()}>
              Encerrar Combate por Fases
            </button>
          )}
        </div>
      </header>

      {active && phasedCombat ? (
        <div className="space-y-4">
          {threats.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {threats.map((t) => {
                const slot = phasedCombat.threatReactions[t.id] ?? { current: 1, max: 1, tier: 'common' }
                return (
                  <div
                    key={t.id}
                    className="flex items-center gap-2 rounded border border-outline-variant/40 bg-surface-container-low/50 px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-medium text-on-surface">{t.name}</span>
                    <span className="text-secondary">
                      Reações: {slot.current}/{slot.max}
                    </span>
                    <button
                      type="button"
                      className="rounded border border-outline-variant/40 px-1.5 text-[10px]"
                      onClick={() => void adjustReactions(t.id, -1)}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="rounded border border-outline-variant/40 px-1.5 text-[10px]"
                      onClick={() => void adjustReactions(t.id, 1)}
                    >
                      +
                    </button>
                  </div>
                )
              })}
            </div>
          ) : null}

          {pendingAttack?.status === 'awaiting_reaction' ? (
            <div className="space-y-3 rounded-lg border-2 border-primary/70 bg-primary/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-serif text-sm font-bold text-on-surface">
                  Ataque Recebido — {pendingAttack.attackerName} → {pendingAttack.targetThreatName}
                </p>
                <span className="rounded bg-primary px-2 py-0.5 text-[11px] font-bold text-white">
                  Acerto {pendingAttack.hitTotal} vs CA {pendingAttack.targetCa}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                Arma: {pendingAttack.weaponName} · Reações restantes de {pendingAttack.targetThreatName}:{' '}
                <strong>
                  {phasedCombat.threatReactions[pendingAttack.targetThreatId]?.current ?? 0}/
                  {phasedCombat.threatReactions[pendingAttack.targetThreatId]?.max ?? 1}
                </strong>
              </p>

              <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-[11px] text-on-surface-variant">
                  Dado Reação (1d20)
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className="input-feudal mt-1 text-xs"
                    value={reactionRoll}
                    onChange={(e) => setReactionRoll(Math.trunc(Number(e.target.value) || 1))}
                  />
                </label>
                <label className="text-[11px] text-on-surface-variant">
                  Bônus Reação
                  <input
                    type="number"
                    className="input-feudal mt-1 text-xs"
                    value={reactionBonus}
                    onChange={(e) => setReactionBonus(Math.trunc(Number(e.target.value) || 0))}
                  />
                </label>
                <label className="text-[11px] text-on-surface-variant">
                  Dano Contra-ataque (Rebater)
                  <input
                    type="number"
                    min={1}
                    className="input-feudal mt-1 text-xs"
                    value={counterDamage}
                    onChange={(e) => setCounterDamage(Math.max(1, Math.trunc(Number(e.target.value) || 1)))}
                  />
                </label>
              </div>

              {(() => {
                const rem = phasedCombat.threatReactions[pendingAttack.targetThreatId]?.current ?? 0
                return (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-secondary text-xs"
                      disabled={busy}
                      onClick={() => void handleResolveReaction('accept')}
                    >
                      Aceitar Golpe (0)
                    </button>
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      disabled={busy || rem <= 0}
                      onClick={() => void handleResolveReaction('dodge')}
                    >
                      Desviar (1 Reação)
                    </button>
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      disabled={busy || rem <= 0}
                      onClick={() => void handleResolveReaction('defend')}
                    >
                      Defender (1 Reação)
                    </button>
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      disabled={busy || rem <= 0}
                      onClick={() => void handleResolveReaction('counter')}
                    >
                      Rebater (1 Reação)
                    </button>
                  </div>
                )
              })()}
            </div>
          ) : null}

          {phasedCombat.phase === 'threat_phase' ? (
            <div className="space-y-3 rounded border border-secondary/35 bg-surface-container-low/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase text-secondary">Turno da Ameaça</p>
                <button
                  type="button"
                  className="btn-primary text-xs"
                  disabled={busy}
                  onClick={() => void handleEndThreatPhase()}
                >
                  Encerrar Turno do Monstro / NPC
                </button>
              </div>

              {threats.length > 0 && activeSeats.length > 0 ? (
                <>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-[11px] text-on-surface-variant">
                      Ameaça atacante
                      <select
                        className="input-feudal mt-1 text-xs normal-case"
                        value={resolvedThreatId}
                        onChange={(e) => setAttackThreatId(e.target.value)}
                      >
                        {threats.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] text-on-surface-variant">
                      Tipo de Ataque
                      <select
                        className="input-feudal mt-1 text-xs normal-case"
                        value={attackMode}
                        onChange={(e) => setAttackMode(e.target.value as 'single' | 'area')}
                      >
                        <option value="single">Ataque Alvo Único</option>
                        <option value="area">Ataque em Área</option>
                      </select>
                    </label>
                    <label className="text-[11px] text-on-surface-variant">
                      Acerto Total
                      <input
                        type="number"
                        className="input-feudal mt-1 text-xs"
                        value={attackRoll}
                        onChange={(e) => setAttackRoll(Math.trunc(Number(e.target.value) || 1))}
                      />
                    </label>
                    <label className="text-[11px] text-on-surface-variant">
                      Dano Inteiro
                      <input
                        type="number"
                        min={0}
                        className="input-feudal mt-1 text-xs"
                        value={damageBase}
                        onChange={(e) => setDamageBase(Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      className="input-feudal w-48 text-xs normal-case"
                      value={attackLabel}
                      onChange={(e) => setAttackLabel(e.target.value)}
                      placeholder="Nome do ataque"
                    />
                    {activeSeats.map((s) => {
                      const checked = selectedTargets.includes(s.characterId)
                      return (
                        <label
                          key={s.characterId}
                          className="inline-flex items-center gap-1.5 rounded border border-outline-variant/40 px-2 py-1 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (attackMode === 'single') {
                                setSelectedTargets(e.target.checked ? [s.characterId] : [])
                              } else {
                                setSelectedTargets((prev) =>
                                  e.target.checked
                                    ? [...prev, s.characterId]
                                    : prev.filter((id) => id !== s.characterId),
                                )
                              }
                            }}
                          />
                          <span>{s.characterName}</span>
                        </label>
                      )
                    })}
                    <button
                      type="button"
                      className="btn-secondary text-xs"
                      disabled={busy}
                      onClick={() => void handleThreatAttack()}
                    >
                      Executar {attackMode === 'area' ? 'Ataque em Área' : 'Ataque Alvo Único'}
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
