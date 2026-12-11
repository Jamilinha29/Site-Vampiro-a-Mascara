import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import type { ChronicleAmbience, ScheduledSession } from '../../types/chronicle'
import { useMesaHandout } from '../../hooks/useMesaHandout'
import { useCompendium } from '../../hooks/useCompendium'
import { useAuthStore } from '../../stores/authStore'
import { StatBar } from '../domain/StatBar'
import { formatScheduledDateTime, isScheduledTimeReached, mesaDisplayName } from '../../lib/mesaSession'
import { MesaAuctionDesk } from './MesaAuctionDesk'
import { MesaCoinGrant } from './MesaCoinGrant'
import { MesaSceneThreatsPanel } from './MesaSceneThreatsPanel'
import { MesaSceneNpcsPanel } from './MesaSceneNpcsPanel'
import {
 AMBIENCE_FIELD_LABELS,
 CHRONICLE_AMBIENCE_OPTIONS,
 DEFAULT_CHRONICLE_AMBIENCE,
} from '../../lib/chronicleAmbience'
import { api } from '../../services/api'
import { useToast } from '../ui/useToast'
import { adminQueryKeys, invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import { SessionTableInfoPanel, SessionTableMetaForm } from '../session/SessionTableInfoPanel'
import {
 isCampaignLocked,
 resolveSessionTableMeta,
 suggestSessionLabel,
 syncCampaignFields,
 trimSessionTableMeta,
} from '../../lib/sessionTableMeta'
import type { SessionTableMeta } from '../../types/chronicle'

const PRIORITY_LABEL = { baixa: 'Secundária', media: 'Principal', alta: 'Urgente' } as const

type Props = {
 session: ScheduledSession
 actNumber: number
 liveCount?: number
}

export function AdminMesaWorkbench({ session, actNumber, liveCount = 0 }: Props) {
 const navigate = useNavigate()
 const qc = useQueryClient()
 const { push } = useToast()
 const chronicle = mesaDisplayName(session)
 const narrator = useAuthStore((s) => s.session?.displayName ?? 'Mestre')
 const currentUserEmail = useAuthStore((s) => s.session?.email?.toLowerCase() ?? '')
 const currentUserRole = useAuthStore((s) => s.session?.role ?? 'narrator')
 const isPrimaryOwner =
 currentUserRole === 'admin' ||
 !session.narratorEmail ||
 session.narratorEmail.toLowerCase() === currentUserEmail
 const mesa = useMesaHandout(session.id)
 const { compendium } = useCompendium({ includeProposed: true })
 const round = mesa.handout?.round ?? 1
 const activeTurnIdx = mesa.handout?.activeTurnIndex ?? 0
 const [condTarget, setCondTarget] = useState('')
 const [condGroup, setCondGroup] = useState('todas')
 const [condKey, setCondKey] = useState('')
 const [condTurns, setCondTurns] = useState('3')
 const [condMinutes, setCondMinutes] = useState('')
 const [condVisibility, setCondVisibility] = useState<'public' | 'private'>('public')
 const [audit, setAudit] = useState<string[]>(() => [
 `${new Date().toLocaleTimeString('pt-BR')} — Mesa aberta · ${chronicle}`,
 ])
 const [whisperDraft, setWhisperDraft] = useState<{ sessionId: string; text: string } | null>(null)
 const whisper = whisperDraft?.sessionId === session.id ? whisperDraft.text : (mesa.handout?.narratorWhisper ?? '')
 const setWhisper = (text: string) => setWhisperDraft({ sessionId: session.id, text })
 const [grantParticipant, setGrantParticipant] = useState('')
 const [grantXp, setGrantXp] = useState(10)
 const xpOpRef = useRef<string | null>(null)
 const [editTableMeta, setEditTableMeta] = useState(false)
 const [tableMetaDraft, setTableMetaDraft] = useState<SessionTableMeta>(() => resolveSessionTableMeta(session))
 const [missionTitle, setMissionTitle] = useState('')
 const [missionPriority, setMissionPriority] = useState<'baixa' | 'media' | 'alta'>('media')

 const saveMissions = useMutation({
 mutationFn: (missions: Array<{ title: string; priority: 'baixa' | 'media' | 'alta' }>) => {
 if (!mesa.handout) throw new Error('Handout da mesa ainda não carregado.')
 return api.adminPatchHandout(mesa.handout.id, { missions })
 },
 onSuccess: () => {
 setMissionTitle('')
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(session.id) })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 },
 onError: (e: Error) => push(e.message, 'error'),
 })

 const sessionActions = useQuery({
 queryKey: ['admin-session-actions', session.id],
 queryFn: () => api.adminGetSessionActions(session.id),
 refetchInterval: session.status === 'open' ? 10_000 : false,
 refetchIntervalInBackground: false,
 })

 useEffect(() => {
 xpOpRef.current = null
 }, [session.id, grantParticipant, grantXp])

 const restModeMutation = useMutation({
 mutationFn: (restMode: boolean) => api.adminSetMesaRestMode(session.id, restMode),
 onSuccess: (handout) => {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), handout)
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 },
 onError: (e: Error) => push(e.message || 'Falha ao alternar modo descanso.', 'error'),
 })

 const listingMutation = useMutation({
 mutationFn: (next: 'public' | 'private') => api.adminPatchScheduledSession(session.id, { listing: next }),
 onSuccess: (_updated, next) => {
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 invalidatePlayerPublishedContent(qc)
 logAudit(next === 'public' ? 'Mesa alterada para pública' : 'Mesa alterada para privada')
 },
 onError: (e: Error) => push(e.message || 'Falha ao alterar visibilidade da mesa.', 'error'),
 })

 const coNarratorMutation = useMutation({
 mutationFn: (allowCoNarrator: boolean) => api.adminPatchScheduledSession(session.id, { allowCoNarrator }),
 onSuccess: (_updated, allow) => {
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 logAudit(allow ? 'Narrador secundário liberado nesta mesa' : 'Narrador secundário bloqueado nesta mesa')
 },
 onError: (e: Error) => push(e.message || 'Falha ao atualizar permissão de co-narrador.', 'error'),
 })

 const openSessionMutation = useMutation({
 mutationFn: () => api.adminOpenScheduledSession(session.id),
 onSuccess: () => {
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 invalidatePlayerPublishedContent(qc)
 logAudit('Mesa liberada pelo narrador')
 },
 onError: (e: Error) => push(e.message || 'Falha ao abrir a sessão.', 'error'),
 })

 const closeSessionMutation = useMutation({
 mutationFn: () => api.adminCloseScheduledSession(session.id),
 onSuccess: () => {
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(session.id) })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 invalidatePlayerPublishedContent(qc)
 logAudit('Sessão encerrada')
 },
 onError: (e: Error) => push(e.message || 'Falha ao encerrar a sessão.', 'error'),
 })

 const ambienceMutation = useMutation({
 mutationFn: (patch: Partial<ChronicleAmbience>) => api.adminPatchMesaAmbience(session.id, patch),
 onSuccess: (handout) => {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), handout)
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 },
 onError: (e: Error) => push(e.message || 'Falha ao atualizar atmosfera da cena.', 'error'),
 })

 const whisperMutation = useMutation({
 mutationFn: (text: string) => api.adminPatchMesaWhisper(session.id, text),
 onSuccess: (handout) => {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), handout)
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 setAudit((prev) => [`${new Date().toLocaleTimeString('pt-BR')} — Sussurro do narrador salvo`, ...prev].slice(0, 20))
 },
 onError: (e: Error) => push(e.message || 'Falha ao salvar sussurro do narrador.', 'error'),
 })

 const rotateCodeMutation = useMutation({
 mutationFn: () => api.adminRotateSessionCode(session.id),
 onSuccess: () => {
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 setAudit((prev) => [`${new Date().toLocaleTimeString('pt-BR')} — Código de acesso rotacionado`, ...prev].slice(0, 20))
 },
 onError: (e: Error) => push(e.message || 'Falha ao rotacionar o código da sala.', 'error'),
 })

 const patchTableMeta = useMutation({
 mutationFn: (meta: SessionTableMeta) =>
 api.adminPatchScheduledSession(session.id, {
 chronicleName: meta.campaignName.trim() || chronicle,
 title: meta.sessionLabel.trim() || session.title,
 tableMeta: meta,
 }),
 onSuccess: () => {
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
 invalidatePlayerPublishedContent(qc)
 setEditTableMeta(false)
 logAudit('Ficha da mesa atualizada')
 },
 onError: (e: Error) => push(e.message || 'Falha ao atualizar ficha da mesa.', 'error'),
 })

 const markNextSession = useMutation({
 mutationFn: () => {
 const next = new Date(session.scheduledAt)
 next.setDate(next.getDate() + 7)
 const meta = resolveSessionTableMeta(session)
 const campaign = meta.campaignName || session.chronicleName || chronicle
 const suggested = suggestSessionLabel(
 qc.getQueryData<ScheduledSession[]>(adminQueryKeys.scheduledSessions) ?? [],
 campaign,
 )
 return api.adminCreateScheduledSession({
 title: suggested.label,
 chronicleName: campaign,
 scheduledAt: next.toISOString(),
 tableMeta: syncCampaignFields({
 ...meta,
 campaignName: campaign,
 sessionLabel: suggested.label,
 sessionOrdinal: suggested.ordinal,
 }),
 })
 },
 onSuccess: () => {
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
 invalidatePlayerPublishedContent(qc)
 },
 onError: (err: Error) => {
 logAudit(`Falha ao marcar próxima sessão · ${err.message}`)
 push(err.message || 'Falha ao marcar próxima sessão.', 'error')
 },
 })

 const awardXpMutation = useMutation({
 mutationFn: () => {
 const amount = Math.min(250, Math.max(1, Math.round(grantXp)))
 xpOpRef.current ??= crypto.randomUUID()
 return api.adminAwardCharacterXp({
 sessionId: session.id,
 participantDisplayName: grantParticipant,
 amount,
 operationId: xpOpRef.current,
 })
 },
 onSuccess: () => {
 const amount = Math.min(250, Math.max(1, Math.round(grantXp)))
 xpOpRef.current = null
 logAudit(`Concedido +${amount} XP para ${grantParticipant} — aplicado na ficha`)
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(session.id) })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.playerCharacters })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 },
 onError: (err: Error) => {
 const status = 'status' in err ? Number((err as { status?: number }).status) : 0
 if (status >= 400 && status < 500) xpOpRef.current = null
 logAudit(`XP falhou · ${err.message}`)
 push(err.message || 'Falha ao conceder XP.', 'error')
 },
 })

 const advanceRoundMutation = useMutation({
 mutationFn: () => api.adminAdvanceTurn(session.id, { advanceRound: true }),
 onSuccess: (res) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 logAudit(`Rodada ${res.round} iniciada`)
 },
 onError: (err: Error) => {
 logAudit(`Avançar rodada falhou · ${err.message}`)
 },
 })

 const passTurnMutation = useMutation({
 mutationFn: (payload: { nextIdx: number; wrapped: boolean; actorLabel: string }) =>
 api.adminAdvanceTurn(session.id, {
 activeTurnIndex: payload.nextIdx,
 advanceRound: payload.wrapped,
 actorLabel: payload.actorLabel,
 }),
 onSuccess: (res, vars) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 logAudit(
 vars.wrapped
 ? `Rodada ${res.round} iniciada após turno de ${vars.actorLabel}`
 : `Turno passado por ${vars.actorLabel}`,
 )
 },
 onError: (err: Error) => {
 logAudit(`Passar turno falhou · ${err.message}`)
 },
 })

 const seatedConditions = useQuery({
 queryKey: ['admin-seated-conditions', session.id],
 queryFn: () => api.adminListSeatedConditions(session.id),
 refetchInterval: session.status === 'open' ? 10_000 : false,
 refetchIntervalInBackground: false,
 })

 const applyConditionMutation = useMutation({
 mutationFn: () => {
 const [targetType, targetId] = condTarget.split(':') as ['character' | 'threat' | 'npc', string]
 if (!targetType || !targetId || !condKey) {
 throw new Error('Selecione o alvo e a condição.')
 }
 const parsedTurns = condTurns.trim() ? Number(condTurns) : null
 const parsedMinutes = condMinutes.trim() ? Number(condMinutes) : null
 return api.adminApplySceneCondition(session.id, {
 targetType,
 targetId,
 conditionKey: condKey,
 visibility: condVisibility,
 remainingTurns: parsedTurns && Number.isFinite(parsedTurns) && parsedTurns > 0 ? Math.round(parsedTurns) : null,
 durationMinutes:
 targetType === 'character' && parsedMinutes && Number.isFinite(parsedMinutes) && parsedMinutes > 0
 ? Math.round(parsedMinutes)
 : null,
 })
 },
 onSuccess: (res) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 logAudit(`Condição ${res.effect.name} aplicada`)
 },
 onError: (e: Error) => push(e.message, 'error'),
 })

 const removeConditionMutation = useMutation({
 mutationFn: (payload: { effectId: string; targetType: 'character' | 'threat' | 'npc'; targetId: string }) =>
 api.adminRemoveSceneCondition(session.id, payload.effectId, payload.targetType, payload.targetId),
 onSuccess: (res) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 logAudit('Condição encerrada em cena')
 },
 onError: (e: Error) => push(e.message, 'error'),
 })

 if (mesa.isLoading) {
 return <p className="text-sm text-on-surface-variant">Sincronizando comando da mesa…</p>
 }

 if (mesa.isError || !mesa.handout) {
 const message = (mesa.error as Error)?.message ?? 'Não foi possível carregar a mesa.'
 return (
 <div className="mesa-panel space-y-2 p-6 text-sm text-primary">
 <p>{message}</p>
 </div>
 )
 }

 const { handout } = mesa
 const live = handout.status === 'pending_close'
 const threats = handout.sceneThreats ?? []
 const sceneNpcs = handout.sceneNpcs ?? []
 const ambience = handout.chronicleAmbience ?? DEFAULT_CHRONICLE_AMBIENCE
 const restMode = handout.restMode ?? false

 function logAudit(line: string) {
 setAudit((prev) => [`${new Date().toLocaleTimeString('pt-BR')} — ${line}`, ...prev].slice(0, 20))
 }

 function toggleRestMode() {
 const next = !restMode
 restModeMutation.mutate(next, {
 onSuccess: () => logAudit(next ? 'Modo descanso ativado' : 'Modo descanso desligado'),
 })
 }

 function patchAmbienceField(field: keyof ChronicleAmbience, value: string) {
 ambienceMutation.mutate(
 { [field]: value },
 { onSuccess: () => logAudit(`Governança · ${AMBIENCE_FIELD_LABELS[field]}: ${value}`) },
 )
 }

 function grantXpToParticipant() {
 if (!grantParticipant || awardXpMutation.isPending) return
 awardXpMutation.mutate()
 }

 return (
 <div className="min-w-0 space-y-3 pb-4">
 <header className="mesa-panel overflow-hidden">
 <div className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-3 sm:px-4">
 <div>
 <p className="text-xs text-on-surface-variant uppercase tracking-wider">Centro de comando</p>
 <h1 className="font-headline-lg text-xl text-primary sm:text-2xl">
 Sessão #{String(actNumber).padStart(2, '0')}: {chronicle}
 </h1>
 <p className="mt-1 text-sm text-on-surface-variant">
 Narrador · <span className="text-secondary">{narrator}</span>
 </p>
 {session.accessCode ? (
 <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-on-surface-variant">
 <span>
 Código da mesa ·{' '}
 <span className="font-semibold tracking-widest text-secondary">{session.accessCode}</span>
 </span>
 <button
 type="button"
 className="btn-secondary px-2 py-0.5"
 disabled={rotateCodeMutation.isPending}
 onClick={() => rotateCodeMutation.mutate()}
 >
 {rotateCodeMutation.isPending ? 'Girando…' : 'Girar código'}
 </button>
 </div>
 ) : null}
 </div>
 <div className="flex flex-wrap gap-2">
 {session.status === 'scheduled' ? (
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={openSessionMutation.isPending}
 onClick={() => openSessionMutation.mutate()}
 >
 {openSessionMutation.isPending ? 'Abrindo…' : 'Abrir ao vivo'}
 </button>
 ) : null}
 <button
 type="button"
 className={`btn-secondary text-xs ${restMode ? 'border-secondary text-secondary' : ''}`}
 disabled={!live || restModeMutation.isPending}
 onClick={toggleRestMode}
 >
 Modo descanso
 </button>
 <button
 type="button"
 className={`btn-secondary text-xs ${
 (session.listing ?? 'private') === 'public' ? 'border-secondary text-secondary' : ''
 }`}
 disabled={session.status === 'closed' || listingMutation.isPending}
 onClick={() =>
 listingMutation.mutate((session.listing ?? 'private') === 'public' ? 'private' : 'public')
 }
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">
 {(session.listing ?? 'private') === 'public' ? 'public' : 'lock'}
 </span>
 {(session.listing ?? 'private') === 'public' ? 'Pública · Tornar privada' : 'Privada · Tornar pública'}
 </button>
 {isPrimaryOwner ? (
 <button
 type="button"
 className={`btn-secondary text-xs ${session.allowCoNarrator ? 'border-secondary text-secondary' : ''}`}
 disabled={session.status === 'closed' || coNarratorMutation.isPending}
 onClick={() => coNarratorMutation.mutate(!session.allowCoNarrator)}
 >
 {session.allowCoNarrator ? 'Co-narrador: Liberado' : 'Permitir co-narrador'}
 </button>
 ) : null}
 {liveCount > 1 ? (
 <Link to="/admin/mesa?select=1" className="btn-secondary text-xs">
 Trocar mesa · {liveCount}
 </Link>
 ) : null}
 <Link to="/admin" className="btn-secondary text-xs">
 Início
 </Link>
 </div>
 </div>
 {session.status === 'scheduled' ? (
 <div className="border-t border-outline-variant/30 bg-surface-container-low/60 px-4 py-2 text-xs text-on-surface-variant sm:px-6">
 Agendada para <strong className="text-on-surface">{formatScheduledDateTime(session.scheduledAt)}</strong> — clique em{' '}
 <strong className="text-secondary">Abrir ao vivo</strong> para liberar aos jogadores confirmados no horário marcado.
 </div>
 ) : session.status === 'open' && !isScheduledTimeReached(session.scheduledAt) ? (
 <div className="border-t border-secondary/30 bg-secondary/10 px-4 py-2 text-xs text-secondary sm:px-6">
 Mesa liberada pelo narrador — abrirá ao vivo para jogadores confirmados em{' '}
 <strong>{formatScheduledDateTime(session.scheduledAt)}</strong>.
 </div>
 ) : null}
 {restMode ? (
 <div className="border-t border-secondary/30 bg-secondary/10 px-4 py-2 text-xs text-secondary sm:px-6">
 Descanso ativo — mesa pausada para intervalo; jogadores veem aviso na sala.
 </div>
 ) : null}
 </header>

 <section className="mesa-panel overflow-hidden">
 <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/30 bg-surface-container-low/60 px-3.5 py-2.5 sm:px-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Ficha da mesa</h2>
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => {
 if (editTableMeta) {
 setEditTableMeta(false)
 setTableMetaDraft(resolveSessionTableMeta(session))
 } else {
 setTableMetaDraft(resolveSessionTableMeta(session))
 setEditTableMeta(true)
 }
 }}
 >
 {editTableMeta ? 'Cancelar' : 'Editar ficha'}
 </button>
 </div>
 <div className="space-y-2.5 p-3.5 sm:p-4">
 {editTableMeta ? (
 <>
 <SessionTableMetaForm
 value={tableMetaDraft}
 onChange={setTableMetaDraft}
 options={{
 campaignLocked: isCampaignLocked(session.tableMeta, session),
 sessionLabelReadOnly: true,
 }}
 />
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={patchTableMeta.isPending}
 onClick={() => patchTableMeta.mutate(trimSessionTableMeta(tableMetaDraft))}
 >
 {patchTableMeta.isPending ? 'Salvando…' : 'Salvar ficha'}
 </button>
 </>
 ) : (
 <SessionTableInfoPanel session={session} />
 )}
 </div>
 </section>

 <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
 <MetricCard label="Participantes" value={String(handout.participants.length || '—')} hint="Na mesa" />
 <MetricCard label="Personagens" value={String(handout.participants.length || '—')} hint="Registro do ato" />
 <MetricCard label="Sessão" value={`Sala ${String(actNumber).padStart(2, '0')}`} hint={live ? 'Em andamento' : 'Encerrada'} />
 <MetricCard label="Ameaças em cena" value={String(threats.length)} hint="Monstros ativos" />
 <MetricCard label="NPCs em cena" value={String(sceneNpcs.length)} hint="Missões / diálogo" />
 </div>

 <section className="mesa-panel p-3.5 sm:p-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Governança da crônica</h2>
 <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
 {(Object.keys(CHRONICLE_AMBIENCE_OPTIONS) as Array<keyof ChronicleAmbience>).map((field) => (
 <label key={field} className="text-[0.65rem] uppercase text-on-surface-variant">
 {AMBIENCE_FIELD_LABELS[field]}
 <select
 className="input-feudal mt-1 w-full pl-3 normal-case"
 value={ambience[field]}
 disabled={!live || ambienceMutation.isPending}
 onChange={(e) => patchAmbienceField(field, e.target.value)}
 >
 {CHRONICLE_AMBIENCE_OPTIONS[field].map((opt) => (
 <option key={opt} value={opt}>
 {opt}
 </option>
 ))}
 </select>
 </label>
 ))}
 </div>
 </section>

 <div className="grid gap-3 md:grid-cols-2 md:items-stretch">
 <section className="mesa-panel flex h-full flex-col p-3.5 sm:p-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Ameaças em cena</h2>
 <div className="mt-3">
 <MesaSceneThreatsPanel sessionId={session.id} live={live} threats={threats} />
 </div>
 </section>
 <section className="mesa-panel flex h-full flex-col p-3.5 sm:p-4">
 <MesaSceneNpcsPanel sessionId={session.id} live={live} npcs={sceneNpcs} layout="standalone" />
 </section>
 </div>

 <section className="mesa-panel space-y-3 p-3.5 sm:p-4">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <h2 className="font-label-sm text-xs text-secondary uppercase">Condições em cena (Compêndio)</h2>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 Aplique ou encerre estados de combate, físicos, mentais, sociais, sobrenaturais ou ambientais em PJs, ameaças e NPCs.
 </p>
 </div>
 <span className="text-[11px] text-on-surface-variant">
 {compendium.conditions.length} condições catalogadas
 </span>
 </div>

 {live ? (
 <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
 <label className="text-[0.65rem] uppercase text-on-surface-variant lg:col-span-2">
 Alvo em cena
 <select
 className="input-feudal mt-1 w-full pl-3 text-xs normal-case"
 value={condTarget}
 onChange={(e) => setCondTarget(e.target.value)}
 >
 <option value="">Selecionar alvo…</option>
 {(seatedConditions.data ?? []).map((s) => (
 <option key={`character:${s.characterId}`} value={`character:${s.characterId}`}>
 PJ · {s.characterName} ({s.displayName})
 </option>
 ))}
 {threats.map((t) => (
 <option key={`threat:${t.id}`} value={`threat:${t.id}`}>
 Ameaça · {t.name}
 </option>
 ))}
 {sceneNpcs.map((n) => (
 <option key={`npc:${n.id}`} value={`npc:${n.id}`}>
 NPC · {n.name}
 </option>
 ))}
 </select>
 </label>

 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Grupo
 <select
 className="input-feudal mt-1 w-full pl-3 text-xs normal-case"
 value={condGroup}
 onChange={(e) => {
 setCondGroup(e.target.value)
 setCondKey('')
 }}
 >
 <option value="todas">Todos os grupos</option>
 {Array.from(new Set(compendium.conditions.map((c) => c.groupName || 'geral')))
 .sort()
 .map((grp) => (
 <option key={grp} value={grp}>
 {grp}
 </option>
 ))}
 </select>
 </label>

 <label className="text-[0.65rem] uppercase text-on-surface-variant lg:col-span-2">
 Condição
 <select
 className="input-feudal mt-1 w-full pl-3 text-xs normal-case"
 value={condKey}
 onChange={(e) => setCondKey(e.target.value)}
 >
 <option value="">Selecionar condição…</option>
 {compendium.conditions
 .filter((c) => condGroup === 'todas' || (c.groupName || 'geral') === condGroup)
 .map((c) => (
 <option key={c.itemKey || c.id} value={c.itemKey || c.id}>
 {c.name} ({c.groupName || 'geral'})
 </option>
 ))}
 </select>
 </label>

 <div className="grid grid-cols-2 gap-2">
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Turnos
 <input
 type="number"
 min={1}
 max={99}
 placeholder="Cena"
 className="input-feudal mt-1 w-full pl-2 text-xs normal-case"
 value={condTurns}
 onChange={(e) => setCondTurns(e.target.value)}
 />
 </label>
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Visibilidade
 <select
 className="input-feudal mt-1 w-full pl-2 text-xs normal-case"
 value={condVisibility}
 onChange={(e) => setCondVisibility(e.target.value as 'public' | 'private')}
 >
 <option value="public">Pública</option>
 <option value="private">Secreta</option>
 </select>
 </label>
 </div>
 </div>
 ) : null}

 {live ? (
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="flex flex-wrap items-center gap-2">
 {condTarget.startsWith('character:') ? (
 <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant">
 <span>Minutos reais (opcional, pausa fora de sessão):</span>
 <input
 type="number"
 min={1}
 max={1440}
 placeholder="—"
 className="input-feudal w-20 py-1 pl-2 text-xs"
 value={condMinutes}
 onChange={(e) => setCondMinutes(e.target.value)}
 />
 </label>
 ) : null}
 {condKey ? (
 <span className="text-xs text-on-surface-variant">
 {compendium.conditions.find((c) => (c.itemKey || c.id) === condKey)?.description}
 </span>
 ) : null}
 </div>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={!condTarget || !condKey || applyConditionMutation.isPending}
 onClick={() => applyConditionMutation.mutate()}
 >
 {applyConditionMutation.isPending ? 'Aplicando…' : 'Aplicar condição'}
 </button>
 </div>
 ) : null}

 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
 {(seatedConditions.data ?? [])
 .filter((s) => s.effects.length > 0)
 .map((s) => (
 <div key={s.characterId} className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-2.5 text-xs">
 <p className="font-serif text-sm text-on-surface">
 {s.characterName} <span className="text-[11px] text-on-surface-variant">({s.displayName})</span>
 </p>
 <div className="mt-1.5 flex flex-wrap gap-1.5">
 {s.effects.map((eff) => (
 <span
 key={eff.id}
 title={eff.effectText || eff.name}
 className="inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] text-on-surface"
 >
 <span>
 {eff.name}
 {eff.remainingTurns != null ? ` (${eff.remainingTurns}t)` : ''}
 {eff.visibility === 'private' ? ' · secreta' : ''}
 </span>
 {live ? (
 <button
 type="button"
 aria-label={`Remover condição ${eff.name}`}
 disabled={removeConditionMutation.isPending}
 className="text-primary hover:underline disabled:opacity-40"
 onClick={() =>
 removeConditionMutation.mutate({
 effectId: eff.id,
 targetType: 'character',
 targetId: s.characterId,
 })
 }
 >
 ×
 </button>
 ) : null}
 </span>
 ))}
 </div>
 </div>
 ))}
 {threats
 .filter((t) => (t.conditions?.length ?? 0) > 0)
 .map((t) => (
 <div key={t.id} className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-2.5 text-xs">
 <p className="font-serif text-sm text-on-surface">
 {t.name} <span className="text-[11px] text-secondary">(Ameaça)</span>
 </p>
 <div className="mt-1.5 flex flex-wrap gap-1.5">
 {(t.conditions ?? []).map((cond) => (
 <span
 key={cond.id}
 title={cond.effectText || cond.name}
 className="inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] text-on-surface"
 >
 <span>
 {cond.name}
 {cond.remainingTurns != null ? ` (${cond.remainingTurns}t)` : ''}
 {cond.visibility === 'private' ? ' · secreta' : ''}
 </span>
 {live ? (
 <button
 type="button"
 aria-label={`Remover condição ${cond.name}`}
 disabled={removeConditionMutation.isPending}
 className="text-primary hover:underline disabled:opacity-40"
 onClick={() =>
 removeConditionMutation.mutate({
 effectId: cond.id,
 targetType: 'threat',
 targetId: t.id,
 })
 }
 >
 ×
 </button>
 ) : null}
 </span>
 ))}
 </div>
 </div>
 ))}
 {sceneNpcs
 .filter((n) => (n.conditions?.length ?? 0) > 0)
 .map((n) => (
 <div key={n.id} className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-2.5 text-xs">
 <p className="font-serif text-sm text-on-surface">
 {n.name} <span className="text-[11px] text-secondary">(NPC)</span>
 </p>
 <div className="mt-1.5 flex flex-wrap gap-1.5">
 {(n.conditions ?? []).map((cond) => (
 <span
 key={cond.id}
 title={cond.effectText || cond.name}
 className="inline-flex items-center gap-1 rounded border border-secondary/40 bg-secondary/10 px-2 py-0.5 text-[11px] text-on-surface"
 >
 <span>
 {cond.name}
 {cond.remainingTurns != null ? ` (${cond.remainingTurns}t)` : ''}
 {cond.visibility === 'private' ? ' · secreta' : ''}
 </span>
 {live ? (
 <button
 type="button"
 aria-label={`Remover condição ${cond.name}`}
 disabled={removeConditionMutation.isPending}
 className="text-primary hover:underline disabled:opacity-40"
 onClick={() =>
 removeConditionMutation.mutate({
 effectId: cond.id,
 targetType: 'npc',
 targetId: n.id,
 })
 }
 >
 ×
 </button>
 ) : null}
 </span>
 ))}
 </div>
 </div>
 ))}
 </div>
 </section>

 <div className="grid gap-3 lg:grid-cols-2 lg:items-stretch">
 <section className="mesa-panel flex h-full flex-col p-3.5 sm:p-4">
 <div className="flex min-h-0 flex-1 flex-col rounded border border-secondary/40 bg-secondary/5 p-2.5 text-xs">
 <div className="flex items-center justify-between gap-2">
 <span className="font-semibold text-secondary uppercase">Sussurro do narrador</span>
 <button
 type="button"
 className="btn-secondary"
 disabled={whisperMutation.isPending}
 onClick={() => whisperMutation.mutate(whisper)}
 >
 {whisperMutation.isPending ? 'Salvando…' : 'Salvar notas'}
 </button>
 </div>
 <textarea
 aria-label="Sussurro do narrador"
 className="input-feudal mt-2 min-h-[6rem] flex-1 w-full pl-3 text-sm normal-case lg:min-h-[7rem]"
 placeholder="Notas secretas, corrupção interna, gatilhos…"
 value={whisper}
 onChange={(e) => setWhisper(e.target.value)}
 />
 </div>
 </section>

 <section className="mesa-panel flex h-full flex-col p-3.5 sm:p-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Ordem de turnos</h2>
 <p className="mt-1 text-xs text-on-surface-variant">Rodada {round} · persistida na sessão</p>
 <div className="mt-3 flex min-h-[6rem] flex-1 gap-2.5 overflow-x-auto pb-1.5 lg:min-h-[7rem]">
 {handout.participants.map((p, i) => (
 <InitiativeCard
 key={p.characterName}
 order={i + 1}
 name={p.characterName}
 subtitle={p.displayName}
 active={activeTurnIdx === i}
 disabled={!live || passTurnMutation.isPending}
 onAdvance={() => {
 const total = Math.max(1, handout.participants.length + threats.length)
 const nextIdx = (i + 1) % total
 passTurnMutation.mutate({
 nextIdx,
 wrapped: nextIdx === 0 && total > 0,
 actorLabel: p.characterName,
 })
 }}
 />
 ))}
 {threats.map((t, i) => {
 const idx = handout.participants.length + i
 return (
 <InitiativeCard
 key={t.id}
 order={idx + 1}
 name={t.name}
 subtitle="Monstro"
 hp={t.hpCurrent}
 hpMax={t.hpMax}
 active={activeTurnIdx === idx}
 disabled={!live || passTurnMutation.isPending}
 onAdvance={() => {
 const total = Math.max(1, handout.participants.length + threats.length)
 const nextIdx = (idx + 1) % total
 passTurnMutation.mutate({
 nextIdx,
 wrapped: nextIdx === 0 && total > 0,
 actorLabel: t.name,
 })
 }}
 />
 )
 })}
 {handout.participants.length === 0 && threats.length === 0 ? (
 <p className="text-sm text-on-surface-variant">Adicione jogadores ao registro e ameaças na mesa.</p>
 ) : null}
 </div>
 </section>
 </div>

 <div className="grid auto-rows-fr gap-4 lg:grid-cols-2 lg:items-stretch">
 <section className="mesa-panel flex h-full flex-col p-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Concessão rápida</h2>
 <label className="mt-3 block text-xs uppercase text-on-surface-variant">
 Jogador na mesa
 <select
 className="input-feudal mt-1 w-full py-2 pl-3 text-sm normal-case"
 value={grantParticipant}
 onChange={(e) => setGrantParticipant(e.target.value)}
 >
 <option value="">Selecionar…</option>
 {(session.seats ?? [])
 .filter((s) => !s.leftAt)
 .map((s) => (
 <option key={`${s.email}-${s.characterId}`} value={s.displayName}>
 {s.displayName} · {s.characterName}
 </option>
 ))}
 {(session.seats ?? []).filter((s) => !s.leftAt).length === 0
 ? handout.participants.map((p) => (
 <option key={p.displayName} value={p.displayName}>
 {p.displayName} · {p.characterName}
 </option>
 ))
 : null}
 </select>
 </label>
 <div className="mt-3 flex flex-wrap items-end gap-2">
 <label className="text-xs uppercase text-on-surface-variant">
 XP
 <input
 type="number"
 min={1}
 max={250}
 className="input-feudal mt-1 block w-24 py-1 pl-2 text-sm normal-case"
 value={grantXp}
 onChange={(e) => setGrantXp(Number(e.target.value) || 1)}
 />
 </label>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={!grantParticipant || !live || awardXpMutation.isPending}
 onClick={grantXpToParticipant}
 >
 {awardXpMutation.isPending ? 'Concedendo…' : 'Conceder XP'}
 </button>
 </div>
 {awardXpMutation.isError ? (
 <p className="mt-1 text-xs text-primary">{(awardXpMutation.error as Error).message}</p>
 ) : null}
 <div className="mt-2 flex flex-wrap gap-2">
 {[1, 5, 10, 25, 50, 100, 250].map((n) => (
 <button
 key={n}
 type="button"
 className="btn-secondary"
 disabled={!grantParticipant || !live}
 onClick={() => {
 setGrantXp(n)
 }}
 >
 {n}
 </button>
 ))}
 </div>
 <MesaCoinGrant sessionId={session.id} participant={grantParticipant} live={live} />
 </section>

 <section className="mesa-panel flex h-full flex-col p-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Objetivos do ato</h2>
 {handout.missions.length === 0 ? (
 <p className="mt-2 text-xs text-on-surface-variant">Continuidade da crônica.</p>
 ) : (
 <ul className="mt-2 space-y-1.5 text-sm">
 {handout.missions.map((m, i) => (
 <li key={`${m.title}-${i}`} className="flex items-center justify-between gap-2">
 <span>
 {m.title}{' '}
 <span className="text-[0.65rem] text-secondary uppercase">{PRIORITY_LABEL[m.priority]}</span>
 </span>
 <button
 type="button"
 className="text-[11px] text-on-surface-variant underline hover:text-primary"
 disabled={saveMissions.isPending}
 onClick={() =>
 saveMissions.mutate(handout.missions.filter((_, idx) => idx !== i))
 }
 >
 Remover
 </button>
 </li>
 ))}
 </ul>
 )}
 <form
 className="mt-auto flex flex-wrap items-end gap-2 border-t border-outline-variant/25 pt-3"
 onSubmit={(e) => {
 e.preventDefault()
 const title = missionTitle.trim()
 if (!title) return
 saveMissions.mutate([...handout.missions, { title, priority: missionPriority }])
 }}
 >
 <label className="min-w-[10rem] flex-1 text-[0.65rem] uppercase text-on-surface-variant">
 Objetivo
 <input
 className="input-feudal mt-1 pl-3 normal-case"
 value={missionTitle}
 onChange={(e) => setMissionTitle(e.target.value)}
 placeholder="Ex: Descobrir o traidor"
 />
 </label>
 <label className="w-32 text-[0.65rem] uppercase text-on-surface-variant">
 Prioridade
 <select
 className="input-feudal mt-1 pl-3 normal-case"
 value={missionPriority}
 onChange={(e) => setMissionPriority(e.target.value as 'baixa' | 'media' | 'alta')}
 >
 <option value="baixa">Secundária</option>
 <option value="media">Principal</option>
 <option value="alta">Urgente</option>
 </select>
 </label>
 <button
 type="submit"
 className="btn-secondary text-xs"
 disabled={!missionTitle.trim() || saveMissions.isPending}
 >
 Adicionar
 </button>
 </form>
 </section>
 </div>

 <div className="grid gap-4 lg:grid-cols-12">
 <MesaAuctionDesk sessionId={session.id} live={live} />
 </div>

 <section className="mesa-panel p-4 sm:p-5">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Teatro da mente</h2>
 <textarea
 aria-label="Texto do Teatro da mente"
 className="input-feudal mt-3 min-h-28 w-full pl-4 font-serif text-sm"
 placeholder="A catedral respira incenso e pó; sombras colossais deslizam entre as colunas…"
 value={mesa.narrativeSummary}
 disabled={!live}
 onChange={(e) => mesa.setNarrativeSummary(e.target.value)}
 />
 <div className="mt-3 flex flex-wrap gap-2">
 {live ? (
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={!mesa.dirty || mesa.saveNarrative.isPending}
 onClick={() => {
 mesa.saveNarrative.mutate(undefined, {
 onSuccess: () => logAudit('Teatro da mente salvo'),
 })
 }}
 >
 Salvar resumo narrativo
 </button>
 ) : null}
 {live ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={closeSessionMutation.isPending}
 onClick={() => closeSessionMutation.mutate()}
 >
 {closeSessionMutation.isPending ? 'Encerrando…' : 'Encerrar sessão'}
 </button>
 ) : null}
 {live ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={markNextSession.isPending}
 onClick={() => {
 markNextSession.mutate(undefined, {
 onSuccess: (created) => {
 logAudit(`Próxima sessão marcada · ${new Date(created.scheduledAt).toLocaleString('pt-BR')}`)
 navigate(`/admin/mesa/${created.id}`)
 },
 })
 }}
 >
 Marcar próxima sessão
 </button>
 ) : null}
 {live ? (
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={advanceRoundMutation.isPending}
 onClick={() => advanceRoundMutation.mutate()}
 >
 {advanceRoundMutation.isPending ? 'Avançando…' : 'Concluir rodada'}
 </button>
 ) : null}
 {handout.status === 'closed' && !handout.publishedToPlayers ? (
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={mesa.patchHandout.isPending}
 onClick={() => mesa.patchHandout.mutate({ publishedToPlayers: true })}
 >
 Publicar handout
 </button>
 ) : null}
 </div>
 </section>

 <section className="mesa-panel p-4 sm:p-5">
 <div className="flex items-center justify-between gap-2">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Auditoria da crônica</h2>
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => {
 const actions = (sessionActions.data ?? []).map(
 (a) => `- [${new Date(a.createdAt).toLocaleTimeString('pt-BR')}] ${a.actorName}: ${a.summary}`,
 )
 const report = [
 `Crônica: ${chronicle}`,
 `Rodada atual: ${round}`,
 `Data da exportação: ${new Date().toLocaleString('pt-BR')}`,
 '',
 '--- Ações da mesa ---',
 ...(actions.length ? actions : ['Sem ações persistidas ainda.']),
 '',
 '--- Log do narrador ---',
 ...audit,
 ].join('\n')
 const blob = new Blob([report], { type: 'text/plain;charset=utf-8' })
 const url = URL.createObjectURL(blob)
 const link = document.createElement('a')
 link.href = url
 link.download = `mesa-${session.id}-rodada-${round}.txt`
 document.body.appendChild(link)
 link.click()
 link.remove()
 window.setTimeout(() => URL.revokeObjectURL(url), 1000)
 logAudit(`Turno da rodada ${round} exportado`)
 }}
 >
 Exportar turno
 </button>
 </div>
 <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-xs text-on-surface-variant">
 {(sessionActions.data ?? []).map((act) => (
 <li key={act.id} className="text-on-surface">
 {new Date(act.createdAt).toLocaleTimeString('pt-BR')} — {act.actorName}: {act.summary}
 </li>
 ))}
 {audit.map((line, i) => (
 <li key={`${line}-${i}`}>{line}</li>
 ))}
 </ul>
 </section>
 </div>
 )
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
 return (
 <div className="mesa-panel flex h-full flex-col justify-between p-4">
 <p className="text-[0.65rem] uppercase tracking-wider text-on-surface-variant">{label}</p>
 <p className="mt-1 font-serif text-2xl text-on-surface">{value}</p>
 <p className="mt-1 text-xs text-secondary">{hint}</p>
 </div>
 )
}

function InitiativeCard({
 order,
 name,
 subtitle,
 active,
 disabled,
 hp,
 hpMax,
 onAdvance,
}: {
 order: number
 name: string
 subtitle: string
 active?: boolean
 disabled?: boolean
 hp?: number
 hpMax?: number
 onAdvance?: () => void
}) {
 return (
 <div
 className={`min-w-[10rem] shrink-0 rounded border p-3 ${
 active ? 'border-primary/50 bg-primary/10' : 'border-outline-variant/40 bg-surface-container-low/50'
 }`}
 >
 <p className="text-[0.65rem] text-secondary">{order}º</p>
 <p className="font-serif text-sm text-on-surface">{name}</p>
 <p className="text-xs text-on-surface-variant">{subtitle}</p>
 {hp != null && hpMax != null ? (
 <div className="mt-2">
 <StatBar label="HP" current={hp} max={hpMax} />
 </div>
 ) : null}
 <button type="button" className="btn-secondary mt-2 w-full" disabled={disabled} onClick={onAdvance}>
 Passar vez
 </button>
 </div>
 )
}
