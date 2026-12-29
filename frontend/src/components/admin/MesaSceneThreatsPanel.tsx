import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ChronicleEntity, SceneThreat, SessionHandout } from '../../types/sessionsAndCatalog'
import { StatBar } from '../domain/StatBar'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { CreatureCombatSheetModal } from './CreatureCombatSheetModal'
import { isConditionHidden, shouldAlertPhase2 } from '../../lib/rpgRulesEngine'
import { useToast } from '../ui/useToast'

type Props = {
 sessionId: string
 live: boolean
 threats: SceneThreat[]
}

export function MesaSceneThreatsPanel({ sessionId, live, threats }: Props) {
 const qc = useQueryClient()
 const { push } = useToast()
 const [pickId, setPickId] = useState('')
 const [hpDeltaByThreat, setHpDeltaByThreat] = useState<Record<string, string>>({})
 const [manaDeltaByThreat, setManaDeltaByThreat] = useState<Record<string, string>>({})
 const [actionError, setActionError] = useState<string | null>(null)
 const [inspectEntity, setInspectEntity] = useState<ChronicleEntity | null>(null)

 const { data: monsters = [] } = useQuery({
 queryKey: adminQueryKeys.entities('monster'),
 queryFn: () => api.adminListEntities('monster'),
 })

 const publishedMonsters = monsters.filter((m) => m.visibility === 'published')

 const invalidate = (handout: SessionHandout) => {
 setActionError(null)
 qc.setQueryData(adminQueryKeys.mesaHandout(sessionId), handout)
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.sceneThreats(sessionId) })
 void qc.invalidateQueries({ queryKey: ['session-scene-threats', sessionId] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
 }

 const addThreat = useMutation({
 mutationFn: () => api.adminAddSceneThreat(sessionId, pickId),
 onSuccess: invalidate,
 onError: (e: Error) => setActionError(e.message),
 })

 const applyDelta = useMutation({
 mutationFn: (threatId: string) => {
 const hpRaw = (hpDeltaByThreat[threatId] ?? '-5').trim()
 const manaRaw = (manaDeltaByThreat[threatId] ?? '0').trim()
 const hpParsed = hpRaw === '' ? undefined : Number(hpRaw)
 const manaParsed = manaRaw === '' ? undefined : Number(manaRaw)
 if ((hpParsed !== undefined && !Number.isFinite(hpParsed)) || (manaParsed !== undefined && !Number.isFinite(manaParsed))) {
 throw new Error('Informe valores numéricos válidos para Δ HP e Δ Mana.')
 }
 return api.adminApplySceneThreatDelta(sessionId, threatId, {
 hpDelta: hpParsed,
 manaDelta: manaParsed,
 })
 },
 onSuccess: invalidate,
 onError: (e: Error) => setActionError(e.message),
 })

 const removeThreat = useMutation({
 mutationFn: (threatId: string) => api.adminRemoveSceneThreat(sessionId, threatId),
 onSuccess: invalidate,
 onError: (e: Error) => setActionError(e.message),
 })

 const activatePhase2 = useMutation({
 mutationFn: (threatId: string) => api.adminActivateThreatPhase2(sessionId, threatId),
 onSuccess: (res) => {
 invalidate(res.handout)
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
 push(`Fase 2 ativada: ${res.threat.phase2Name || res.threat.name}`, 'success')
 },
 onError: (e: Error) => setActionError(e.message),
 })

 return (
 <div className="space-y-4">
 {live ? (
 <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
 <label className="min-w-0 flex-1 text-xs uppercase text-on-surface-variant">
 Monstros publicados do acervo
 <select
 className="input-feudal mt-1 w-full py-2 text-sm normal-case"
 value={pickId}
 onChange={(e) => setPickId(e.target.value)}
 >
 <option value="">Selecionar monstro…</option>
 {publishedMonsters.map((m) => (
 <option key={m.id} value={m.id}>
 {m.name}
 {m.lifeStatus === 'dead' ? ' · Morto' : ''}
 </option>
 ))}
 </select>
 </label>
 <button
 type="button"
 className="btn-primary shrink-0 text-xs"
 disabled={!pickId || addThreat.isPending}
 onClick={() => addThreat.mutate()}
 >
 Colocar em cena
 </button>
 </div>
 ) : null}

 {actionError ? <p className="text-xs text-primary">{actionError}</p> : null}

 {threats.length === 0 ? (
 <p className="text-sm text-on-surface-variant">Nenhuma ameaça ativa na cena.</p>
 ) : (
 <ul className="space-y-4">
 {threats.map((t) => {
 const fullEntity = monsters.find((m) => m.id === t.entityId) ?? null
 const alertPhase2 = shouldAlertPhase2(t)
 const isPhase2Active = (t.activePhase ?? 1) >= 2
 return (
 <li key={t.id} className="rounded border border-outline-variant/40 bg-surface-container-lowest/40 p-3">
 <div className="flex flex-wrap items-start justify-between gap-2">
 <div className="flex flex-wrap items-center gap-2">
 <p className="font-serif text-lg text-on-surface">
 {isPhase2Active && t.phase2Name ? t.phase2Name : t.name}
 </p>
 {isPhase2Active ? (
 <span className="rounded border border-primary/60 bg-primary/15 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
 Fase 2 Ativa
 </span>
 ) : t.hasPhase2 ? (
 <span className="rounded border border-secondary/45 bg-secondary/10 px-2 py-0.5 text-[10px] uppercase text-secondary">
 2 Fases · Fase 1
 </span>
 ) : null}
 </div>
 <div className="flex flex-wrap items-center gap-2">
 {live && t.hasPhase2 && !isPhase2Active ? (
 <button
 type="button"
 className={`text-xs ${alertPhase2 ? 'btn-primary' : 'btn-secondary border-secondary/60 text-secondary'}`}
 disabled={activatePhase2.isPending}
 onClick={() => activatePhase2.mutate(t.id)}
 >
 {activatePhase2.isPending ? 'Ativando…' : 'Ativar Fase 2'}
 </button>
 ) : null}
 {fullEntity ? (
 <button
 type="button"
 className="btn-secondary"
 onClick={() => setInspectEntity(fullEntity)}
 >
 Ficha de dados
 </button>
 ) : null}
 {live ? (
 <button
 type="button"
 className="text-xs text-on-surface-variant hover:text-primary"
 disabled={removeThreat.isPending}
 onClick={() => removeThreat.mutate(t.id)}
 >
 Remover
 </button>
 ) : null}
 </div>
 </div>
 {alertPhase2 ? (
 <p className="mt-1.5 rounded border border-primary/50 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
 Alerta de Boss: HP da Fase 1 atingiu 50% ou 0 — pronto para ativar Fase 2.
 </p>
 ) : null}
 {isPhase2Active && (t.phase2Resistances || (t.phase2Abilities && t.phase2Abilities.length > 0)) ? (
 <div className="mt-2 rounded border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-[11px] text-on-surface-variant">
 {t.phase2Resistances ? (
 <p>
 <strong className="text-on-surface">Resistências — Fase 2:</strong> {t.phase2Resistances}
 </p>
 ) : null}
 {t.phase2Abilities && t.phase2Abilities.length > 0 ? (
 <p className="mt-0.5">
 <strong className="text-on-surface">Habilidades — Fase 2:</strong>{' '}
 {t.phase2Abilities.join(' · ')}
 </p>
 ) : null}
 </div>
 ) : null}
 <StatBar label="HP" current={t.hpCurrent} max={t.hpMax} />
 <StatBar label="Mana ou reserva" current={t.manaCurrent} max={Math.max(t.manaMax, 1)} variant="will" />
 {t.conditions && t.conditions.length > 0 ? (
 <div className="mt-2 flex flex-wrap gap-1">
 {t.conditions.map((cond) => (
 <span
 key={cond.id}
 title={cond.effectText || cond.name}
 className={`rounded-full border px-2 py-0.5 text-[10px] ${
 isConditionHidden(cond.visibility)
 ? 'border-secondary/50 bg-secondary/10 text-secondary'
 : 'border-primary/40 bg-primary/10 text-primary'
 }`}
 >
 {cond.name}
 {cond.remainingTurns != null ? ` · ${cond.remainingTurns}t` : ''}
 {cond.rollModifier ? ` · ${cond.rollModifier > 0 ? `+${cond.rollModifier}` : cond.rollModifier}` : ''}
 {cond.recurringDamage ? ` · ${cond.recurringDamage} dano por turno` : ''}
 {isConditionHidden(cond.visibility) ? ' · secreta' : ''}
 </span>
 ))}
 </div>
 ) : null}
 {live ? (
 <div className="mt-3 inline-form-row border-t border-outline-variant/30 pt-3 sm:items-end">
 <label className="text-[10px] uppercase text-on-surface-variant">
 Δ HP · ex.: -5, -140
 <input
 className="input-feudal mt-1 w-full py-1 pl-2 text-sm sm:w-24"
 value={hpDeltaByThreat[t.id] ?? '-5'}
 onChange={(e) => setHpDeltaByThreat((prev) => ({ ...prev, [t.id]: e.target.value }))}
 />
 </label>
 <label className="text-[10px] uppercase text-on-surface-variant">
 Δ Mana
 <input
 className="input-feudal mt-1 w-full py-1 pl-2 text-sm sm:w-20"
 value={manaDeltaByThreat[t.id] ?? '0'}
 onChange={(e) => setManaDeltaByThreat((prev) => ({ ...prev, [t.id]: e.target.value }))}
 />
 </label>
 <button
 type="button"
 className="btn-secondary shrink-0 whitespace-nowrap text-xs sm:self-end"
 disabled={applyDelta.isPending}
 onClick={() => applyDelta.mutate(t.id)}
 >
 Aplicar dano
 </button>
 </div>
 ) : null}
 </li>
 )
 })}
 </ul>
 )}
 <CreatureCombatSheetModal entity={inspectEntity} onClose={() => setInspectEntity(null)} />
 </div>
 )
}
