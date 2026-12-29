import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { ChronicleAmbience, ScheduledSession } from '../../types/sessionsAndCatalog'
import { useMesaHandout } from '../../hooks/useMesaHandout'
import { useCompendium } from '../../hooks/useCompendium'
import { useSessionRealtime } from '../../hooks/useSessionRealtime'
import { useAuthStore } from '../../stores/authStore'
import { StatBar } from '../domain/StatBar'
import { formatScheduledDateTime, isScheduledTimeReached, mesaDisplayName } from '../../lib/sessionScheduleGate'
import { MesaAuctionDesk } from './MesaAuctionDesk'
import { MesaCoinGrant } from './MesaCoinGrant'
import { MesaSceneThreatsPanel } from './MesaSceneThreatsPanel'
import { MesaSceneNpcsPanel } from './MesaSceneNpcsPanel'
import { CloseEncounterModal } from './CloseEncounterModal'
import { TriggerRestModal } from './TriggerRestModal'
import { MentorTrainingModal } from './MentorTrainingModal'
import { PhasedCombatNarratorPanel } from './PhasedCombatNarratorPanel'
import { NpcCareModal } from './NpcCareModal'
import { ScheduleNextSessionModal, type ScheduleNextSessionPayload } from './ScheduleNextSessionModal'
import { MesaFogOfWarPanel } from './MesaFogOfWarPanel'
import { AdminMesaWorkshopAndStudiesPanel } from './AdminMesaWorkshopAndStudiesPanel'
import { GroupJournalPanel } from '../session/GroupJournalPanel'
import { PartyTreasuryPanel } from '../session/PartyTreasuryPanel'
import {
  COMBAT_TURN_ORDER_MODES,
  DEFAULT_TURN_ECONOMY,
  evaluateConditionDomainForTarget,
  formatInitiativeDisplay,
  inferConditionMechanics,
  isConditionHidden,
  normalizeActorEconomyKey,
  type CombatTurnOrderMode,
  type ConditionTickTrigger,
} from '../../lib/rpgRulesEngine'
import {
 AMBIENCE_FIELD_LABELS,
 CHRONICLE_AMBIENCE_OPTIONS,
 DEFAULT_CHRONICLE_AMBIENCE,
} from '../../lib/sceneAmbience'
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
import type { SessionTableMeta } from '../../types/sessionsAndCatalog'

const PRIORITY_LABEL = { baixa: 'Secundária', media: 'Principal', alta: 'Urgente' } as const

type Props = {
 session: ScheduledSession
 actNumber: number
 liveCount?: number
}

export function AdminMesaWorkbench({ session, actNumber, liveCount = 0 }: Props) {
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
 const realtime = useSessionRealtime(session.id, session.status === 'open')
 const { compendium } = useCompendium({ includeProposed: true })
 const round = mesa.handout?.round ?? 1
 const activeTurnIdx = mesa.handout?.activeTurnIndex ?? 0
 const [condTarget, setCondTarget] = useState('')
 const [condGroup, setCondGroup] = useState('todas')
 const [condSearch, setCondSearch] = useState('')
 const [condKey, setCondKey] = useState('')
 const [condTurns, setCondTurns] = useState('3')
 const [condMinutes, setCondMinutes] = useState('')
 const [condVisibility, setCondVisibility] = useState<'public' | 'hidden_gm'>('public')
 const [condTrigger, setCondTrigger] = useState<ConditionTickTrigger>('none')
 const [condRollMod, setCondRollMod] = useState('')
 const [condRecurringDmg, setCondRecurringDmg] = useState('')
 const [closeEncounterOpen, setCloseEncounterOpen] = useState(false)
 const [restModalOpen, setRestModalOpen] = useState(false)
 const [mentorModalOpen, setMentorModalOpen] = useState(false)
 const [npcCareOpen, setNpcCareOpen] = useState(false)
 const [scheduleModalOpen, setScheduleModalOpen] = useState(false)
 const [scheduleDefaultIso, setScheduleDefaultIso] = useState(() => new Date(Date.now() + 7 * 86_400_000).toISOString())
 const [statTargetId, setStatTargetId] = useState('')
 const [statKey, setStatKey] = useState('coragem')
 const [statValue, setStatValue] = useState('2')
 const [statReason, setStatReason] = useState('')
 const [theaterDraftState, setTheaterDraftState] = useState<{ sessionId: string; draft: string; priv: string } | null>(null)
 const theaterDraftText =
 theaterDraftState?.sessionId === session.id
 ? theaterDraftState.draft
 : (mesa.handout?.theaterDraftText ?? mesa.handout?.theaterPublishedText ?? mesa.handout?.narrativeSummary ?? '')
 const theaterPrivateText =
 theaterDraftState?.sessionId === session.id
 ? theaterDraftState.priv
 : (mesa.handout?.theaterPrivateNotes ?? '')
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
 const [rolledInitiativeDetails, setRolledInitiativeDetails] = useState<
 Array<{
 label: string
 total: number
 roll?: number
 attributeLabel?: string
 attributeValue?: number
 classBonus?: number
 conditionMod?: number
 formula: string
 raciocinio: number
 destreza: number
 }>
 >([])
 const craftIncomeOpRef = useRef<string | null>(null)
 const initiativeMode = compendium.rules.initiativeRule ?? 'by_class'
 const turnOrderMode: CombatTurnOrderMode =
 mesa.handout?.initiativeRound?.turnOrderMode ?? compendium.rules.combatTurnOrderMode ?? 'alternate_1_1'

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
 mutationFn: (payload: ScheduleNextSessionPayload) => {
 const meta = resolveSessionTableMeta(session)
 return api.adminCreateScheduledSession({
 title: payload.title,
 chronicleName: payload.campaignName,
 scheduledAt: payload.scheduledAt,
 timeZone: payload.timeZone,
 listing: session.listing,
 operationId: payload.operationId,
 validateFutureAndConflict: true,
 tableMeta: syncCampaignFields({
 ...meta,
 campaignName: payload.campaignName,
 sessionLabel: payload.title,
 sessionOrdinal: payload.sessionOrdinal,
 }),
 })
 },
 onSuccess: (created) => {
 setScheduleModalOpen(false)
 void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
 invalidatePlayerPublishedContent(qc)
 logAudit(`Próxima sessão marcada · ${created.title} (${new Date(created.scheduledAt).toLocaleString('pt-BR')})`)
 push(`Próxima sessão marcada: ${created.title}. A mesa atual continua aberta.`, 'success')
 },
 onError: (err: Error) => {
 logAudit(`Falha ao marcar próxima sessão · ${err.message}`)
 push(err.message || 'Falha ao marcar próxima sessão.', 'error')
 },
 })

 const publishTheaterMutation = useMutation({
 mutationFn: (publish: boolean) =>
 api.adminPublishTheater(session.id, {
 draftText: theaterDraftText,
 privateNotes: theaterPrivateText,
 publish,
 }),
 onSuccess: (res) => {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 logAudit(res.published ? 'Cena publicada no Teatro da mente' : 'Rascunho e notas privadas salvos')
 push(res.published ? 'Cena publicada aos jogadores.' : 'Rascunho privado salvo.', 'success')
 },
 onError: (err: Error) => push(err.message || 'Falha ao salvar Teatro da mente.', 'error'),
 })

 const adjustStatsMutation = useMutation({
 mutationFn: () =>
 api.adminAdjustCharacterStats(session.id, {
 characterId: statTargetId,
 changes: { [statKey]: Math.max(0, Math.min(10, Math.floor(Number(statValue) || 0))) },
 reason: statReason.trim(),
 }),
 onSuccess: (res) => {
 setStatReason('')
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
 void qc.invalidateQueries({ queryKey: adminQueryKeys.playerCharacters })
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 logAudit(res.summary)
 push(res.summary, 'success')
 },
 onError: (err: Error) => push(err.message || 'Falha ao ajustar ficha do personagem.', 'error'),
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
 mutationFn: (payload: {
 nextIdx: number
 wrapped: boolean
 actorLabel: string
 enteringActorLabel?: string
 }) =>
 api.adminAdvanceTurn(session.id, {
 activeTurnIndex: payload.nextIdx,
 advanceRound: payload.wrapped,
 actorLabel: payload.actorLabel,
 leavingActorLabel: payload.actorLabel,
 enteringActorLabel: payload.enteringActorLabel,
 }),
 onSuccess: (res, vars) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 const dmgNotes = (res.tickEvents ?? [])
 .filter((ev) => ev.action === 'damage' && ev.damageApplied)
 .map((ev) => `${ev.targetName} -${ev.damageApplied} HP (${ev.damageType || ev.conditionName})`)
 const expNotes = (res.tickEvents ?? [])
 .filter((ev) => ev.action === 'expired')
 .map((ev) => `${ev.conditionName} expirou em ${ev.targetName}`)
 if (dmgNotes.length > 0 || expNotes.length > 0) {
 push([...dmgNotes, ...expNotes].join(' · '), 'info')
 }
 logAudit(
 vars.wrapped
 ? `Rodada ${res.round} iniciada após turno de ${vars.actorLabel} (economia de turno resetada)`
 : `Turno passado por ${vars.actorLabel}`,
 )
 },
 onError: (err: Error) => {
 logAudit(`Passar turno falhou · ${err.message}`)
 },
 })

 const turnEconomyMutation = useMutation({
 mutationFn: (payload: { actorLabel: string; acao?: boolean; reacao?: boolean; movimento?: boolean }) =>
 api.adminSetTurnEconomy(session.id, payload),
 onSuccess: (res) => {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 },
 onError: (err: Error) => push(err.message || 'Falha ao atualizar economia de turno.', 'error'),
 })

 const rollInitiativeMutation = useMutation({
 mutationFn: () =>
 api.adminRollEnemiesInitiative(session.id, {
 mode: initiativeMode,
 turnOrderMode,
 }),
 onSuccess: (res) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 setRolledInitiativeDetails(res.entries)
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 const summary = res.entries.map((e, idx) => `${idx + 1}º ${e.label} (Iniciativa ${e.total})`).join(' · ')
 logAudit(`Adversários rolaram iniciativa (${res.turnOrderMode}): ${summary || 'sem combatentes'}`)
 push(
 res.entries.length > 0
 ? `Iniciativa ordenada: ${summary}`
 : 'Nenhum adversário vivo ou NPC combatente em cena.',
 res.entries.length > 0 ? 'success' : 'info',
 )
 },
 onError: (err: Error) => push(err.message || 'Falha ao rolar iniciativa dos adversários.', 'error'),
 })

 const turnOrderModeMutation = useMutation({
 mutationFn: (nextMode: CombatTurnOrderMode) => api.adminSetCombatTurnOrderMode(session.id, nextMode),
 onSuccess: (res) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 setRolledInitiativeDetails(res.initiativeRound.entries)
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 logAudit(`Modo de ordem de turnos alterado para ${res.turnOrderMode}`)
 },
 onError: (err: Error) => push(err.message || 'Falha ao alterar modo de turnos.', 'error'),
 })

 const grantCraftIncomeMutation = useMutation({
 mutationFn: () => {
 craftIncomeOpRef.current ??= crypto.randomUUID()
 return api.adminGrantCraftIncome(session.id, { operationId: craftIncomeOpRef.current })
 },
 onSuccess: (res) => {
 craftIncomeOpRef.current = null
 void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(session.id) })
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
 void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 if (res.credited.length > 0) {
 const msg = res.credited.map((c) => `${c.characterName}: +${c.amount} ${c.coin === 'silver' ? 'prata' : 'bronze'}`).join(' · ')
 logAudit(`Renda de Ofício creditada · ${msg}`)
 push(`Renda de Ofício creditada: ${msg}`, 'success')
 } else {
 push('Nenhum personagem sentado possui ofício principal elegível para renda.', 'info')
 }
 },
 onError: (err: Error) => {
 craftIncomeOpRef.current = null
 push(err.message || 'Falha ao creditar renda de ofício.', 'error')
 },
 })

 const seatedConditions = useQuery({
 queryKey: ['admin-seated-conditions', session.id],
 queryFn: () => api.adminListSeatedConditions(session.id),
 refetchInterval: session.status === 'open' ? 10_000 : false,
 refetchIntervalInBackground: false,
 })

 const undoStackQuery = useQuery({
 queryKey: ['admin-undo-stack', session.id],
 queryFn: () => api.adminListUndoStack(session.id),
 refetchInterval: session.status === 'open' ? 10_000 : false,
 refetchIntervalInBackground: false,
 })

 const undoMutation = useMutation({
 mutationFn: () => api.adminUndoLastMesaAction(session.id),
 onSuccess: (res) => {
 if (res.handout) {
 qc.setQueryData(adminQueryKeys.mesaHandout(session.id), res.handout)
 }
 void qc.invalidateQueries({ queryKey: ['admin-undo-stack', session.id] })
 void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', session.id] })
 void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
 if (res.undone) {
 logAudit(`Desfeito: ${res.undone.label}`)
 push(`Ação desfeita: ${res.undone.label}`, 'success')
 } else {
 push('Não há ações recentes para desfazer.', 'info')
 }
 },
 onError: (err: Error) => push(err.message || 'Falha ao desfazer ação.', 'error'),
 })

 const applyConditionMutation = useMutation({
 mutationFn: () => {
 const [targetType, targetId] = condTarget.split(':') as ['character' | 'threat' | 'npc', string]
 if (!targetType || !targetId || !condKey) {
 throw new Error('Selecione o alvo e a condição.')
 }
 const parsedTurns = condTurns.trim() ? Number(condTurns) : null
 const parsedMinutes = condMinutes.trim() ? Number(condMinutes) : null
 const parsedRollMod = condRollMod.trim() ? Number(condRollMod) : null
 const parsedRecurringDmg = condRecurringDmg.trim() ? Number(condRecurringDmg) : null
 const durationVal =
 parsedTurns && Number.isFinite(parsedTurns) && parsedTurns > 0 ? Math.floor(parsedTurns) : null
 return api.adminApplySceneCondition(session.id, {
 targetType,
 targetId,
 conditionKey: condKey,
 visibility: condVisibility,
 tickTrigger: condTrigger,
 rollModifier:
 parsedRollMod != null && Number.isFinite(parsedRollMod) && parsedRollMod !== 0
 ? Math.trunc(parsedRollMod)
 : null,
 recurringDamage:
 parsedRecurringDmg != null && Number.isFinite(parsedRecurringDmg) && parsedRecurringDmg > 0
 ? Math.floor(parsedRecurringDmg)
 : null,
 remainingTurns: durationVal,
 durationRounds: durationVal,
 durationMinutes:
 targetType === 'character' && parsedMinutes && Number.isFinite(parsedMinutes) && parsedMinutes > 0
 ? Math.floor(parsedMinutes)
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
 {realtime.status === 'reconnecting' ? (
 <div
 role="status"
 aria-live="polite"
 className="rounded-lg border border-amber-500/45 bg-amber-950/40 px-4 py-2 text-xs text-amber-200"
 >
 Reconectando sincronização em tempo real com os jogadores… Os dados continuam atualizando automaticamente.
 </div>
 ) : null}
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
 title="Pausa combate, compras e ações de turno sem aplicar cura automática"
 onClick={toggleRestMode}
 >
 {restMode ? 'Retomar mesa (Sair do descanso)' : 'Pausar mesa (Modo descanso)'}
 </button>
 <button
 type="button"
 className="btn-secondary border-secondary/50 text-xs text-secondary"
 disabled={!live}
 title="Aplica a recuperação de descanso curto, longo ou entre atos (HP/Mana/Vontade/condições)"
 onClick={() => setRestModalOpen(true)}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">hotel</span>
 Aplicar Descanso (Recuperação)
 </button>
 <button
 type="button"
 className="btn-secondary border-secondary/50 text-xs text-secondary"
 disabled={!live}
 onClick={() => setMentorModalOpen(true)}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">school</span>
 Registrar Treino com Mentor
 </button>
 <button
 type="button"
 className="btn-secondary border-secondary/50 text-xs text-secondary"
 disabled={!live}
 onClick={() => setNpcCareOpen(true)}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">healing</span>
 Atendimento e Purificação por NPC
 </button>
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={!live || undoMutation.isPending || (undoStackQuery.data?.length ?? 0) === 0}
 title={
 undoStackQuery.data?.[0]
 ? `Desfazer: ${undoStackQuery.data[0].label}`
 : 'Nenhuma ação crítica recente para desfazer'
 }
 onClick={() => undoMutation.mutate()}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">undo</span>
 {undoMutation.isPending
 ? 'Desfazendo…'
 : `Desfazer${(undoStackQuery.data?.length ?? 0) > 0 ? ` (${undoStackQuery.data!.length})` : ''}`}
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
 <div className="flex flex-wrap items-center justify-between gap-2 border-t border-secondary/30 bg-secondary/10 px-4 py-2 text-xs text-secondary sm:px-6">
 <span>Descanso ativo — mesa pausada para intervalo entre atos; jogadores veem aviso na sala.</span>
 <button
 type="button"
 className="btn-primary px-3 py-1 text-xs"
 disabled={!live || grantCraftIncomeMutation.isPending}
 onClick={() => grantCraftIncomeMutation.mutate()}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">payments</span>
 {grantCraftIncomeMutation.isPending ? 'Creditando renda…' : 'Creditar Renda de Ofício'}
 </button>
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

 <PhasedCombatNarratorPanel
 sessionId={session.id}
 phasedCombat={handout.phasedCombat}
 threats={threats}
 seats={session.seats}
 />

 <section className="mesa-panel p-3.5 sm:p-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Governança da crônica</h2>
 <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
 {(Object.keys(CHRONICLE_AMBIENCE_OPTIONS) as Array<keyof ChronicleAmbience>).map((field) => (
 <label key={field} className="text-[0.65rem] uppercase text-on-surface-variant">
 {AMBIENCE_FIELD_LABELS[field]}
 <select
 className="input-feudal mt-1 w-full normal-case"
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

 <div className="mesa-paineis-independentes grid gap-3 md:grid-cols-2">
 <section className="mesa-panel flex flex-col p-3.5 sm:p-4">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Ameaças em cena</h2>
 {live ? (
 <button
 type="button"
 className="btn-secondary border-secondary/50 px-2.5 py-1 text-xs text-secondary"
 disabled={threats.length === 0}
 onClick={() => setCloseEncounterOpen(true)}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">emoji_events</span>
 Encerrar Encontro
 </button>
 ) : null}
 </div>
 <div className="mt-3">
 <MesaSceneThreatsPanel sessionId={session.id} live={live} threats={threats} />
 </div>
 </section>
 <section className="mesa-panel flex flex-col p-3.5 sm:p-4">
 <MesaSceneNpcsPanel
 sessionId={session.id}
 live={live}
 npcs={sceneNpcs}
 npcMissions={handout.npcMissions ?? []}
 layout="standalone"
 />
 </section>
 </div>

 {(() => {
 const validCharacterConditions = compendium.conditions.filter(
 (c) =>
 evaluateConditionDomainForTarget({
 targetType: 'character',
 conditionKey: c.itemKey || c.id,
 conditionName: c.name,
 groupName: c.groupName,
 description: c.description,
 metadata: c.metadata,
 }).allowed,
 )
 const selectedCondMeta = validCharacterConditions.find((c) => (c.itemKey || c.id) === condKey) ?? null
 const selectedCondDomain = selectedCondMeta
 ? evaluateConditionDomainForTarget({
 targetType: 'character',
 conditionKey: selectedCondMeta.itemKey || selectedCondMeta.id,
 conditionName: selectedCondMeta.name,
 groupName: selectedCondMeta.groupName,
 description: selectedCondMeta.description,
 metadata: selectedCondMeta.metadata,
 })
 : null
 const showDamageField = Boolean(selectedCondDomain?.dealsDamage)
 return (
 <section className="mesa-panel space-y-3 p-3.5 sm:p-4">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <h2 className="font-label-sm text-xs text-secondary uppercase">Condições em cena — Personagens</h2>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 Acompanhe e aplique estados válidos nos personagens sentados. Estados de equipamento e atitudes de NPC ficam nos respectivos painéis.
 </p>
 </div>
 <span className="text-[11px] text-on-surface-variant">
 {validCharacterConditions.length} condições compatíveis com PJs
 </span>
 </div>

 {live ? (
 <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
 <label className="text-[0.65rem] uppercase text-on-surface-variant lg:col-span-2">
 Personagem sentado
 <select
 aria-label="Personagem sentado"
 className="input-feudal mt-1 w-full text-xs normal-case"
 value={condTarget}
 onChange={(e) => setCondTarget(e.target.value)}
 >
 <option value="">Selecionar personagem…</option>
 {(seatedConditions.data ?? []).map((s) => (
 <option key={`character:${s.characterId}`} value={`character:${s.characterId}`}>
 {s.characterName} — {s.displayName}
 </option>
 ))}
 </select>
 </label>

 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Grupo
 <select
 className="input-feudal mt-1 w-full text-xs normal-case"
 value={condGroup}
 onChange={(e) => {
 setCondGroup(e.target.value)
 setCondKey('')
 }}
 >
 <option value="todas">Todos os grupos</option>
 {Array.from(new Set(validCharacterConditions.map((c) => c.groupName || 'geral')))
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
 <input
 aria-label="Buscar condição"
 className="input-feudal mt-1 mb-1.5 w-full py-1 pl-2 text-xs normal-case"
 placeholder="Filtrar condições válidas · ex: Sangrando, Envenenado…"
 value={condSearch}
 onChange={(e) => setCondSearch(e.target.value)}
 />
 <select
 aria-label="Condição compatível"
 className="input-feudal w-full text-xs normal-case"
 value={condKey}
 onChange={(e) => {
 const nextKey = e.target.value
 setCondKey(nextKey)
 const found = validCharacterConditions.find((c) => (c.itemKey || c.id) === nextKey)
 if (found) {
 const inferred = inferConditionMechanics({
 itemKey: found.itemKey || found.id,
 name: found.name,
 description: found.description,
 metadata: found.metadata,
 })
 const dom = evaluateConditionDomainForTarget({
 targetType: 'character',
 conditionKey: found.itemKey || found.id,
 conditionName: found.name,
 groupName: found.groupName,
 description: found.description,
 metadata: found.metadata,
 })
 setCondTrigger(inferred.tickTrigger)
 setCondRollMod(inferred.rollModifier != null ? String(inferred.rollModifier) : '')
 setCondRecurringDmg(dom.dealsDamage && inferred.recurringDamage != null ? String(inferred.recurringDamage) : '')
 }
 }}
 >
 <option value="">Selecionar condição…</option>
 {validCharacterConditions
 .filter((c) => condGroup === 'todas' || (c.groupName || 'geral') === condGroup)
 .filter((c) => {
 const q = condSearch.trim().toLowerCase()
 if (!q) return true
 return (
 c.name.toLowerCase().includes(q) ||
 (c.description ?? '').toLowerCase().includes(q) ||
 (c.groupName ?? '').toLowerCase().includes(q)
 )
 })
 .map((c) => (
 <option key={c.itemKey || c.id} value={c.itemKey || c.id}>
 {c.name} ({c.groupName || 'geral'})
 </option>
 ))}
 </select>
 </label>

 <div className="grid grid-cols-2 gap-2">
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Rodadas (vazio = indefinida)
 <input
 type="number"
 min={1}
 max={99}
 placeholder="Indef."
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
 onChange={(e) => setCondVisibility(e.target.value as 'public' | 'hidden_gm')}
 >
 <option value="public">Pública</option>
 <option value="hidden_gm">Secreta · Narrador</option>
 </select>
 </label>
 </div>
 </div>
 ) : null}

 {live ? (
 <div className={`grid gap-2.5 ${showDamageField ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Disparo automático — tick
 <select
 className="input-feudal mt-1 w-full text-xs normal-case"
 value={condTrigger}
 onChange={(e) => setCondTrigger(e.target.value as ConditionTickTrigger)}
 >
 <option value="none">Fim da rodada · padrão</option>
 <option value="start_of_turn">Início do turno do alvo</option>
 <option value="end_of_turn">Fim do turno do alvo</option>
 </select>
 </label>
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Modificador de rolagem inteiro
 <input
 type="number"
 step={1}
 min={-20}
 max={20}
 placeholder="Ex: -2 ou +1"
 className="input-feudal mt-1 w-full pl-2 text-xs normal-case"
 value={condRollMod}
 onChange={(e) => setCondRollMod(e.target.value)}
 />
 </label>
 {showDamageField ? (
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Dano recorrente por turno inteiro
 <input
 type="number"
 step={1}
 min={0}
 max={200}
 placeholder="Ex: 2 · Sangrando"
 className="input-feudal mt-1 w-full pl-2 text-xs normal-case"
 value={condRecurringDmg}
 onChange={(e) => setCondRecurringDmg(e.target.value)}
 />
 </label>
 ) : null}
 </div>
 ) : null}

 {live ? (
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="flex flex-wrap items-center gap-2">
 {condTarget.startsWith('character:') ? (
 <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant">
 <span>Minutos reais opcionais · pausa fora de sessão:</span>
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
 {selectedCondMeta ? (
 <span className="text-xs text-on-surface-variant">{selectedCondMeta.description}</span>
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
 {s.characterName} <span className="text-[11px] text-on-surface-variant">· {s.displayName}</span>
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
 {eff.remainingTurns != null ? ` · ${eff.remainingTurns}t` : ''}
 {eff.rollModifier ? ` · ${eff.rollModifier > 0 ? `+${eff.rollModifier}` : eff.rollModifier}` : ''}
 {eff.recurringDamage ? ` · ${eff.recurringDamage} dano por turno` : ''}
 {isConditionHidden(eff.visibility) ? ' · secreta' : ''}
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
 </div>
 </section>
 )
 })()}

 {live && (seatedConditions.data?.length ?? 0) > 0 ? (
 <section className="mesa-panel space-y-2.5 p-3.5 sm:p-4">
 <div>
 <h2 className="font-label-sm text-xs text-secondary uppercase">
 Ajuste de Virtudes, Humanidade e Antecedentes (Narrador)
 </h2>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 Altera valores travados da ficha do personagem sentado com motivo registrado no histórico e na Crônica.
 </p>
 </div>
 <form
 className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5"
 onSubmit={(e) => {
 e.preventDefault()
 if (!statTargetId || statReason.trim().length < 3 || adjustStatsMutation.isPending) return
 adjustStatsMutation.mutate()
 }}
 >
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Personagem
 <select
 aria-label="Personagem para ajuste de virtudes"
 className="input-feudal mt-1 w-full text-xs normal-case"
 value={statTargetId}
 onChange={(e) => setStatTargetId(e.target.value)}
 >
 <option value="">Selecionar…</option>
 {(seatedConditions.data ?? []).map((s) => (
 <option key={s.characterId} value={s.characterId}>
 {s.characterName}
 </option>
 ))}
 </select>
 </label>
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Campo
 <select
 aria-label="Campo para ajuste do narrador"
 className="input-feudal mt-1 w-full text-xs normal-case"
 value={statKey}
 onChange={(e) => setStatKey(e.target.value)}
 >
 <option value="consciencia">Consciência / Convicção</option>
 <option value="autocontrole">Autocontrole / Instinto</option>
 <option value="coragem">Coragem</option>
 <option value="humanidade">Humanidade</option>
 <option value="recursos">Antecedente · Recursos</option>
 <option value="refugio">Antecedente · Refúgio</option>
 <option value="dominio">Antecedente · Domínio</option>
 <option value="aliados">Antecedente · Aliados</option>
 <option value="contatos">Antecedente · Contatos</option>
 <option value="influencia">Antecedente · Influência</option>
 <option value="reputacao">Antecedente · Reputação</option>
 <option value="mentor">Antecedente · Mentor</option>
 <option value="criados">Antecedente · Séquito</option>
 </select>
 </label>
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Novo valor
 <input
 type="number"
 min={0}
 max={10}
 className="input-feudal mt-1 w-full text-xs"
 value={statValue}
 onChange={(e) => setStatValue(e.target.value)}
 />
 </label>
 <label className="text-[0.65rem] uppercase text-on-surface-variant">
 Motivo obrigatório
 <input
 className="input-feudal mt-1 w-full text-xs normal-case"
 placeholder="Ex: Provação moral na cena"
 value={statReason}
 onChange={(e) => setStatReason(e.target.value)}
 />
 </label>
 <div className="flex items-end">
 <button
 type="submit"
 className="btn-secondary w-full text-xs"
 disabled={!statTargetId || statReason.trim().length < 3 || adjustStatsMutation.isPending}
 >
 {adjustStatsMutation.isPending ? 'Aplicando…' : 'Aplicar ajuste'}
 </button>
 </div>
 </form>
 </section>
 ) : null}

 <div className="mesa-paineis-independentes grid gap-3 lg:grid-cols-2">
 <section className="mesa-panel flex flex-col p-3.5 sm:p-4">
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
 className="input-feudal mt-2 min-h-[6rem] flex-1 w-full text-sm normal-case lg:min-h-[7rem]"
 placeholder="Notas secretas, corrupção interna, gatilhos…"
 value={whisper}
 onChange={(e) => setWhisper(e.target.value)}
 />
 </div>
 </section>

 <section className="mesa-panel flex flex-col p-3.5 sm:p-4">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <h2 className="font-label-sm text-xs text-secondary uppercase">Ordem de turnos</h2>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 Rodada {round} · {initiativeMode === 'uniform' ? 'Iniciativa: Regra Única' : 'Iniciativa: Por Classe'}
 </p>
 </div>
 <div className="inline-form-row">
 <select
 aria-label="Modo de ordem de turnos"
 className="input-feudal w-full py-1 pl-2 text-xs normal-case sm:w-auto"
 value={turnOrderMode}
 disabled={!live || turnOrderModeMutation.isPending}
 onChange={(e) => turnOrderModeMutation.mutate(e.target.value as CombatTurnOrderMode)}
 >
 {COMBAT_TURN_ORDER_MODES.map((m) => (
 <option key={m.key} value={m.key}>
 {m.label}
 </option>
 ))}
 </select>
 <button
 type="button"
 className="btn-secondary shrink-0 whitespace-nowrap px-2.5 py-1 text-xs"
 disabled={!live || rollInitiativeMutation.isPending}
 title="Rola iniciativa apenas para monstros vivos e NPCs combatentes, preservando as rolagens dos jogadores"
 onClick={() => rollInitiativeMutation.mutate()}
 >
 <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">casino</span>
 {rollInitiativeMutation.isPending ? 'Rolando…' : 'Rolar adversários'}
 </button>
 </div>
 </div>
 <div className="mt-3 flex min-h-[6rem] flex-1 gap-2.5 overflow-x-auto pb-1.5 lg:min-h-[7rem]">
 {(() => {
 const participantByName = new Map(
 handout.participants.map((p) => [p.characterName.trim().toLowerCase(), p]),
 )
 const threatByName = new Map(
 threats.map((t) => [t.name.trim().toLowerCase(), t]),
 )
 const sourceDetails = handout.initiativeRound?.entries ?? rolledInitiativeDetails
 const detailByName = new Map(
 sourceDetails.map((d) => [d.label.trim().toLowerCase(), d]),
 )
 const formatDetailText = (d?: (typeof sourceDetails)[number]) => {
 if (!d) return undefined
 if (d.roll != null && d.attributeLabel != null && d.attributeValue != null && d.classBonus != null) {
 const formatted = formatInitiativeDisplay({
 roll: d.roll,
 attributeLabel: d.attributeLabel,
 attributeValue: d.attributeValue,
 classBonus: d.classBonus,
 conditionMod: d.conditionMod ?? 0,
 total: d.total,
 })
 return formatted.breakdown ? `${formatted.badge} (${formatted.breakdown})` : formatted.badge
 }
 return `Iniciativa ${d.total}`
 }
 const orderedActors: Array<{
 key: string
 name: string
 subtitle: string
 hp?: number
 hpMax?: number
 detail?: string
 }> = []
 const seen = new Set<string>()
 const serverOrder = handout.initiativeOrder ?? []
 for (const rawLabel of serverOrder) {
 const k = rawLabel.trim().toLowerCase()
 if (!k || seen.has(k)) continue
 seen.add(k)
 const p = participantByName.get(k)
 const t = threatByName.get(k)
 const d = detailByName.get(k)
 orderedActors.push({
 key: t ? t.id : (p?.characterName ?? rawLabel),
 name: t ? t.name : (p?.characterName ?? rawLabel),
 subtitle: t ? 'Monstro' : (p?.displayName ?? 'Participante'),
 hp: t?.hpCurrent,
 hpMax: t?.hpMax,
 detail: formatDetailText(d),
 })
 }
 for (const p of handout.participants) {
 const k = p.characterName.trim().toLowerCase()
 if (seen.has(k)) continue
 seen.add(k)
 const d = detailByName.get(k)
 orderedActors.push({
 key: p.characterName,
 name: p.characterName,
 subtitle: p.displayName,
 detail: formatDetailText(d),
 })
 }
 for (const t of threats) {
 const k = t.name.trim().toLowerCase()
 if (seen.has(k)) continue
 seen.add(k)
 const d = detailByName.get(k)
 orderedActors.push({
 key: t.id,
 name: t.name,
 subtitle: 'Monstro',
 hp: t.hpCurrent,
 hpMax: t.hpMax,
 detail: formatDetailText(d),
 })
 }
 if (orderedActors.length === 0) {
 return (
 <p className="text-sm text-on-surface-variant">
 Adicione jogadores ao registro e ameaças na mesa.
 </p>
 )
 }
 return orderedActors.map((actor, idx) => {
 const ecoKey = normalizeActorEconomyKey(actor.name)
 const eco = handout.turnEconomy?.[ecoKey] ?? DEFAULT_TURN_ECONOMY
 return (
 <InitiativeCard
 key={actor.key}
 order={idx + 1}
 name={actor.name}
 subtitle={actor.detail ? `${actor.subtitle} · ${actor.detail}` : actor.subtitle}
 hp={actor.hp}
 hpMax={actor.hpMax}
 active={activeTurnIdx === idx}
 disabled={!live || passTurnMutation.isPending}
 economy={eco}
 economyBusy={!live || turnEconomyMutation.isPending}
 onToggleEconomy={(field) =>
 turnEconomyMutation.mutate({
 actorLabel: actor.name,
 [field]: !eco[field],
 })
 }
 onAdvance={() => {
 const total = Math.max(1, orderedActors.length)
 const nextIdx = (idx + 1) % total
 const entering = orderedActors[nextIdx]?.name
 passTurnMutation.mutate({
 nextIdx,
 wrapped: nextIdx === 0 && total > 0,
 actorLabel: actor.name,
 enteringActorLabel: entering,
 })
 }}
 />
 )
 })
 })()}
 </div>
 </section>
 </div>

 <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
 <section className="mesa-panel flex flex-col p-4">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Concessão rápida</h2>
 <label className="mt-3 block text-xs uppercase text-on-surface-variant">
 Jogador na mesa
 <select
 className="input-feudal mt-1 w-full py-2 text-sm normal-case"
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
 <div className="mt-3 inline-form-row sm:items-end">
 <label className="text-xs uppercase text-on-surface-variant">
 XP
 <input
 type="number"
 min={1}
 max={250}
 className="input-feudal mt-1 block w-full py-1 pl-2 text-sm normal-case sm:w-24"
 value={grantXp}
 onChange={(e) => setGrantXp(Number(e.target.value) || 1)}
 />
 </label>
 <button
 type="button"
 className="btn-primary shrink-0 whitespace-nowrap text-xs sm:self-end"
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

 <section className="mesa-panel flex flex-col p-4">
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
 className="mt-3 inline-form-row border-t border-outline-variant/25 pt-3"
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
 className="input-feudal mt-1 normal-case"
 value={missionTitle}
 onChange={(e) => setMissionTitle(e.target.value)}
 placeholder="Ex: Descobrir o traidor"
 />
 </label>
 <label className="w-full sm:w-32 shrink-0 text-[0.65rem] uppercase text-on-surface-variant">
 Prioridade
 <select
 className="input-feudal mt-1 normal-case"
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
 className="btn-secondary shrink-0 whitespace-nowrap text-xs sm:self-end"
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

 <MesaFogOfWarPanel sessionId={session.id} live={live} handout={handout} />

 <AdminMesaWorkshopAndStudiesPanel
 sessionId={session.id}
 live={live}
 onAudit={(summary) => logAudit(summary)}
 />

 <div className="space-y-4">
 <section className="mesa-panel flex flex-col p-4">
 <GroupJournalPanel entries={handout.groupJournal ?? []} />
 </section>
 <section className="mesa-panel flex flex-col p-4">
 <PartyTreasuryPanel
 sessionId={session.id}
 treasury={handout.partyTreasury}
 seats={session.seats ?? []}
 mode="admin"
 live={live}
 />
 </section>
 </div>

 <section className="mesa-panel space-y-3 p-4 sm:p-5">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <h2 className="font-label-sm text-xs text-secondary uppercase">Teatro da mente</h2>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 Separe o rascunho da cena pública, as notas privadas do narrador e o texto efetivamente publicado aos jogadores.
 </p>
 </div>
 {handout.theaterPublishedAt ? (
 <span className="text-[11px] text-secondary">
 Última publicação: {new Date(handout.theaterPublishedAt).toLocaleTimeString('pt-BR')}
 </span>
 ) : null}
 </div>
 <div className="grid gap-3 lg:grid-cols-2">
 <label className="block text-xs uppercase text-on-surface-variant">
 Texto público da cena (rascunho)
 <textarea
 aria-label="Texto do Teatro da mente"
 className="input-feudal mt-1 min-h-24 w-full font-serif text-sm normal-case"
 placeholder="A catedral respira incenso e pó; sombras colossais deslizam entre as colunas…"
 value={theaterDraftText}
 disabled={!live}
 onChange={(e) => {
 const nextDraft = e.target.value
 setTheaterDraftState({ sessionId: session.id, draft: nextDraft, priv: theaterPrivateText })
 mesa.setNarrativeSummary(nextDraft)
 }}
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Notas privadas do narrador (nunca exibidas aos jogadores)
 <textarea
 aria-label="Notas privadas do Teatro da mente"
 className="input-feudal mt-1 min-h-24 w-full text-sm normal-case"
 placeholder="Segredos de bastidor, emboscadas planejadas, gatilhos ocultos…"
 value={theaterPrivateText}
 disabled={!live}
 onChange={(e) =>
 setTheaterDraftState({ sessionId: session.id, draft: theaterDraftText, priv: e.target.value })
 }
 />
 </label>
 </div>
 <div className="rounded border border-secondary/35 bg-surface-container-lowest/40 p-3 text-xs">
 <p className="font-semibold uppercase tracking-wider text-secondary text-[10px]">
 Prévia do que os jogadores veem agora
 </p>
 <p className="mt-1 font-serif text-sm whitespace-pre-wrap text-on-surface">
 {handout.theaterPublishedText?.trim() ||
 'Nenhuma cena publicada ainda — salve o rascunho e clique em Publicar cena quando quiser exibir ao grupo.'}
 </p>
 </div>
 <div className="flex flex-wrap gap-2">
 {live ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={publishTheaterMutation.isPending}
 onClick={() => publishTheaterMutation.mutate(false)}
 >
 {publishTheaterMutation.isPending ? 'Salvando…' : 'Salvar rascunho'}
 </button>
 ) : null}
 {live ? (
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={publishTheaterMutation.isPending || !theaterDraftText.trim()}
 onClick={() => publishTheaterMutation.mutate(true)}
 >
 Publicar cena
 </button>
 ) : null}
 {live ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={!mesa.dirty || mesa.saveNarrative.isPending}
 onClick={() => {
 mesa.saveNarrative.mutate(undefined, {
 onSuccess: () => logAudit('Resumo de encerramento salvo'),
 })
 }}
 >
 Salvar resumo de encerramento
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
 const nextDate = new Date(session.scheduledAt)
 if (Number.isNaN(nextDate.getTime()) || nextDate.getTime() < Date.now()) {
 nextDate.setTime(Date.now() + 7 * 86_400_000)
 } else {
 nextDate.setDate(nextDate.getDate() + 7)
 }
 setScheduleDefaultIso(nextDate.toISOString())
 setScheduleModalOpen(true)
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
 (a) => `- [${new Date(a.createdAt).toLocaleTimeString('pt-BR')}] ${a.actorName || a.characterName || 'Sistema'}: ${a.summary}`,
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
 {new Date(act.createdAt).toLocaleTimeString('pt-BR')} — {act.actorName || act.characterName || 'Sistema'}: {act.summary}
 </li>
 ))}
 {audit.map((line, i) => (
 <li key={`${line}-${i}`}>{line}</li>
 ))}
 </ul>
 </section>
 <CloseEncounterModal
 open={closeEncounterOpen}
 session={session}
 threats={threats}
 settledThreatIds={handout?.settledThreatIds ?? []}
 onClose={() => setCloseEncounterOpen(false)}
 onClosed={(summary) => logAudit(summary)}
 />
 <TriggerRestModal
 open={restModalOpen}
 session={session}
 onClose={() => setRestModalOpen(false)}
 onCompleted={(summary) => logAudit(summary)}
 />
 <MentorTrainingModal
 open={mentorModalOpen}
 session={session}
 onClose={() => setMentorModalOpen(false)}
 onTrained={(summary) => logAudit(summary)}
 />
 <NpcCareModal
 open={npcCareOpen}
 sessionId={session.id}
 seatedRows={seatedConditions.data ?? []}
 onClose={() => setNpcCareOpen(false)}
 />
 {(() => {
 const meta = resolveSessionTableMeta(session)
 const campaign = meta.campaignName || session.chronicleName || chronicle
 const suggested = suggestSessionLabel(
 qc.getQueryData<ScheduledSession[]>(adminQueryKeys.scheduledSessions) ?? [],
 campaign,
 )
 return (
 <ScheduleNextSessionModal
 key={scheduleModalOpen ? scheduleDefaultIso : 'closed'}
 open={scheduleModalOpen}
 defaultTitle={suggested.label}
 defaultCampaign={campaign}
 defaultOrdinal={suggested.ordinal}
 defaultDateIso={scheduleDefaultIso}
 defaultTimeZone={session.timeZone || compendium.rules.defaultTimeZone || 'America/Sao_Paulo'}
 busy={markNextSession.isPending}
 error={markNextSession.isError ? (markNextSession.error as Error).message : null}
 onClose={() => setScheduleModalOpen(false)}
 onConfirm={(payload) => markNextSession.mutate(payload)}
 />
 )
 })()}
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
 economy,
 economyBusy,
 onToggleEconomy,
 onAdvance,
}: {
 order: number
 name: string
 subtitle: string
 active?: boolean
 disabled?: boolean
 hp?: number
 hpMax?: number
 economy?: { acao: boolean; reacao: boolean; movimento: boolean }
 economyBusy?: boolean
 onToggleEconomy?: (field: 'acao' | 'reacao' | 'movimento') => void
 onAdvance?: () => void
}) {
 const eco = economy ?? DEFAULT_TURN_ECONOMY
 return (
 <div
 className={`min-w-[11.5rem] shrink-0 rounded border p-3 ${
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
 <div className="mt-2 flex flex-wrap gap-1" aria-label={`Economia de turno de ${name}`}>
 {(
 [
 ['acao', 'Ação'],
 ['reacao', 'Reação'],
 ['movimento', 'Mov.'],
 ] as const
 ).map(([key, label]) => (
 <button
 key={key}
 type="button"
 disabled={economyBusy}
 aria-pressed={eco[key]}
 title={`${label}: ${eco[key] ? 'gasta nesta rodada (clique para restaurar)' : 'disponível (clique para marcar)'}`}
 className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
 eco[key]
 ? 'border-primary/50 bg-primary/20 text-primary line-through'
 : 'border-secondary/40 bg-surface text-secondary hover:bg-secondary/10'
 }`}
 onClick={() => onToggleEconomy?.(key)}
 >
 {label}
 </button>
 ))}
 </div>
 <button type="button" className="btn-secondary mt-2 w-full" disabled={disabled} onClick={onAdvance}>
 Passar vez
 </button>
 </div>
 )
}
