import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PresencialResultsModal } from '../../components/admin/PresencialResultsModal'
import { SessionActInlinePanel } from '../../components/session/SessionActInlinePanel'
import { api } from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import {
 evaluateClientLiveGate,
 formatScheduledDateTime,
 formatScheduledDateTimeLong,
 isScheduledTimeReached,
} from '../../lib/sessionScheduleGate'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { useAuthStore } from '../../stores/authStore'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui/useToast'
import type { ScheduledSession } from '../../types/sessionsAndCatalog'

type PanelState = { sessionId: string; mode: 'summary' | 'canon' } | null
type ConfirmModalState = {
 sessionId: string
 title: string
 scheduledAt?: string
 listing: 'public' | 'private'
 code: string
} | null

function formatDuration(ms: number) {
 const totalMin = Math.floor(ms / 60000)
 const h = Math.floor(totalMin / 60)
 const m = totalMin % 60
 if (h <= 0) return `${m} min`
 return `${h}h ${m}min`
}

function statusLabel(
 s: Pick<ScheduledSession, 'status' | 'scheduledAt' | 'hasConfirmedPresence' | 'myPresenceConfirmed' | 'presence' | 'modalidade' | 'needsModalityChoice'>,
 userEmail: string | undefined,
 nowMs: number,
) {
 if (s.status === 'closed') return s.modalidade === 'presencial' ? 'Encerrada · Presencial' : 'Encerrada'
 if (s.modalidade === 'presencial') return 'Presencial · Sem sala virtual'
 const gate = evaluateClientLiveGate(s, userEmail, nowMs)
 if (gate.canEnterLive) return 'Ao vivo'
 if (gate.confirmed && !gate.timeReached) return 'Confirmada · Aguardando horário'
 if (gate.confirmed && s.status !== 'open') return 'Confirmada · Aguardando o mestre'
 if (!gate.confirmed && s.status === 'open' && gate.timeReached) return 'Confirme para entrar ao vivo'
 return 'Agendada'
}

export default function SessionsPage() {
 const [panel, setPanel] = useState<PanelState>(null)
 const [confirmModal, setConfirmModal] = useState<ConfirmModalState>(null)
 const [joinSessionId, setJoinSessionId] = useState<string | null>(null)
 const [presencialModalSession, setPresencialModalSession] = useState<ScheduledSession | null>(null)
 const [publicJoin, setPublicJoin] = useState(false)
 const [boardQuery, setBoardQuery] = useState('')
 const [boardSearch, setBoardSearch] = useState('')
 const [privateCode, setPrivateCode] = useState('')
 const [findingRoom, setFindingRoom] = useState(false)
 const [accessCode, setAccessCode] = useState('')
 const [characterId, setCharacterId] = useState('')
 const [nowMs, setNowMs] = useState(() => Date.now())
 const confirmDialogRef = useRef<HTMLDivElement | null>(null)
 const joinDialogRef = useRef<HTMLDivElement | null>(null)
 const auth = useAuthStore((s) => s.session)
 const canConfirmPresence = Boolean(auth)
 const qc = useQueryClient()
 const navigate = useNavigate()
 const location = useLocation()
 const { push } = useToast()

 useAccessibleDialog(Boolean(confirmModal), () => setConfirmModal(null), confirmDialogRef)
 useAccessibleDialog(Boolean(joinSessionId), () => setJoinSessionId(null), joinDialogRef)

 useEffect(() => {
 const id = window.setInterval(() => setNowMs(Date.now()), 15_000)
 return () => window.clearInterval(id)
 }, [])

 const { data: scheduled = [], isLoading } = useQuery({
 queryKey: playerQueryKeys.scheduledSessions,
 queryFn: () => api.getScheduledSessions(),
 refetchInterval: 20_000,
 })
 const { data: profile } = useQuery({
 queryKey: playerQueryKeys.profile,
 queryFn: () => api.getMeProfile(),
 })
 const { data: board } = useQuery({
 queryKey: ['session-board', boardSearch],
 queryFn: () => api.getSessionBoard(boardSearch),
 enabled: boardSearch.trim().length > 0,
 })

 const characters = (profile?.characters ?? []).filter((c) => !c.deceased)

 const confirm = useMutation({
 mutationFn: ({ sessionId, code }: { sessionId: string; code?: string }) =>
 api.confirmSessionPresence(sessionId, code),
 onSuccess: (updated) => {
 const gate = evaluateClientLiveGate(updated, auth?.email, Date.now())
 if (gate.canEnterLive) {
 push('Participação confirmada! A mesa já está liberada ao vivo para você.', 'success')
 } else if (!gate.timeReached) {
 push(
 `Participação confirmada! A mesa abrirá ao vivo em ${formatScheduledDateTime(updated.scheduledAt)}.`,
 'success',
 )
 } else {
 push('Participação confirmada para o narrador.', 'success')
 }
 setConfirmModal(null)
 void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: ['session-board'] })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
 },
 onError: (e: Error) => push(e.message, 'error'),
 })

 const join = useMutation({
 mutationFn: () =>
 api.joinSessionWithCode(joinSessionId!, { accessCode: publicJoin ? '' : accessCode, characterId }),
 onSuccess: () => {
 push('Entrou na mesa.', 'success')
 const id = joinSessionId
 setJoinSessionId(null)
 setPublicJoin(false)
 setAccessCode('')
 void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
 void qc.invalidateQueries({ queryKey: ['session-board'] })
 if (id) navigate(`/user/sessions/${id}/table`)
 },
 onError: (e: Error) => push(e.message, 'error'),
 })

 const sorted = useMemo(
 () =>
 [...scheduled].sort((a, b) => {
 const rank = (s: ScheduledSession) => {
 if (s.status === 'closed') return 3
 const gate = evaluateClientLiveGate(s, auth?.email, nowMs)
 if (gate.canEnterLive) return 0
 if (gate.confirmed) return 1
 return 2
 }
 const diff = rank(a) - rank(b)
 if (diff !== 0) return diff
 return a.status === 'closed'
 ? b.scheduledAt.localeCompare(a.scheduledAt)
 : a.scheduledAt.localeCompare(b.scheduledAt)
 }),
 [scheduled, auth?.email, nowMs],
 )
 const next =
 sorted.find((s) => evaluateClientLiveGate(s, auth?.email, nowMs).canEnterLive) ??
 sorted.find((s) => s.status !== 'closed' && new Date(s.scheduledAt).getTime() >= nowMs) ??
 sorted.find((s) => s.status !== 'closed') ??
 null
  const history = sorted.filter((s) => s.id !== next?.id)
  const nextGate = next ? evaluateClientLiveGate(next, auth?.email, nowMs) : null

  const hashTargetId = location.hash.replace(/^#/, '').replace(/^session-/, '').trim()
  const hashMatchedSession = hashTargetId ? scheduled.find((s) => s.id === hashTargetId) ?? null : null
  const effectivePanel =
    panel ?? (hashMatchedSession ? { sessionId: hashMatchedSession.id, mode: 'summary' as const } : null)
  const highlightedSessionId = hashMatchedSession?.id ?? null

  // R31: Deep-link por âncora (#<sessionId> ou #session-<sessionId>) foca e rola até o ato correspondente
  useEffect(() => {
    if (!hashMatchedSession) return
    const timer = window.setTimeout(() => {
      const el =
        document.getElementById(`session-${hashMatchedSession.id}`) ??
        document.getElementById(hashMatchedSession.id)
      if (el) {
        el.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
        el.focus?.()
      }
    }, 60)
    return () => window.clearTimeout(timer)
  }, [hashMatchedSession])

 function togglePanel(sessionId: string, mode: 'summary' | 'canon') {
 setPanel((prev) => (prev?.sessionId === sessionId && prev.mode === mode ? null : { sessionId, mode }))
 }

 function requestConfirm(target: {
 id: string
 title: string
 scheduledAt?: string
 listing?: 'public' | 'private'
 hasUnlockedCode?: boolean
 }) {
 if ((target.listing ?? 'private') === 'private' && !target.hasUnlockedCode) {
 setConfirmModal({
 sessionId: target.id,
 title: target.title,
 scheduledAt: target.scheduledAt,
 listing: 'private',
 code: '',
 })
 return
 }
 confirm.mutate({ sessionId: target.id })
 }

 function enterLiveSession(target: {
 id: string
 listing?: 'public' | 'private'
 hasUnlockedCode?: boolean
 mySeat?: { characterId: string } | null
 }) {
 if (target.mySeat) {
 navigate(`/user/sessions/${target.id}/table`)
 return
 }
 setPublicJoin((target.listing ?? 'private') === 'public' || Boolean(target.hasUnlockedCode))
 setAccessCode('')
 setJoinSessionId(target.id)
 setCharacterId(characters.find((c) => c.isPrimary)?.id ?? characters[0]?.id ?? '')
 }

 return (
 <div className="space-y-4 pb-4">
 <header>
 <h1 className="font-headline-lg text-2xl text-on-surface">Central de sessões</h1>
 <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">
 Confirme participação para liberar a mesa ao vivo no horário marcado.
 </p>
 </header>

 <section className="mesa-panel space-y-3 p-3.5 sm:p-4">
 <h2 className="font-headline-sm text-base">Procurar sessão</h2>
 <form
 className="flex flex-wrap items-center gap-2"
 onSubmit={(e) => {
 e.preventDefault()
 setBoardSearch(boardQuery.trim())
 }}
 >
 <div className="relative min-w-[14rem] flex-1">
 <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-text-muted" aria-hidden="true">
 search
 </span>
 <input
 aria-label="Procurar sessão por crônica, narrador ou amigo"
 className="input-feudal input-feudal--icon w-full"
 value={boardQuery}
 onChange={(e) => setBoardQuery(e.target.value)}
 placeholder="Nome da crônica, narrador ou amigo"
 />
 </div>
 <button type="submit" className="btn-primary shrink-0 text-xs">
 <span className="material-symbols-outlined text-sm" aria-hidden="true">search</span>
 Procurar
 </button>
 </form>
 <form
 className="flex flex-wrap items-end gap-2"
 onSubmit={(e) => {
 e.preventDefault()
 const code = privateCode.trim()
 if (!code || findingRoom) return
 setFindingRoom(true)
 void api
 .joinSessionByCode(code)
 .then(
 (found) => {
 const timeReached = isScheduledTimeReached(found.scheduledAt, Date.now())
 if (!found.hasConfirmedPresence) {
 setConfirmModal({
 sessionId: found.sessionId,
 title: found.title ?? 'Mesa privada',
 scheduledAt: found.scheduledAt,
 listing: found.listing ?? 'private',
 code,
 })
 return
 }
 if (found.modalidade === 'presencial') {
 push(
 'Participação confirmada em sessão presencial! Ela ocorre fora do aplicativo — após o encerramento pelo narrador, registre os resultados pela Central de Sessões.',
 'info',
 )
 void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
 void qc.invalidateQueries({ queryKey: ['session-board'] })
 return
 }
 if (found.status === 'open' && timeReached && found.canEnterLive !== false) {
 void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
 void qc.invalidateQueries({ queryKey: ['session-board'] })
 if (found.mySeat) {
 navigate(`/user/sessions/${found.sessionId}/table`)
 return
 }
 setPublicJoin(true)
 setAccessCode(code)
 setJoinSessionId(found.sessionId)
 setCharacterId(characters.find((c) => c.isPrimary)?.id ?? characters[0]?.id ?? '')
 return
 }
 if (!timeReached && found.scheduledAt) {
 push(
 `Participação já confirmada! A mesa abre ao vivo em ${formatScheduledDateTime(found.scheduledAt)}.`,
 'info',
 )
 } else {
 push('Participação confirmada! Aguardando o narrador abrir a mesa ao vivo.', 'info')
 }
 void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
 void qc.invalidateQueries({ queryKey: ['session-board'] })
 },
 (err: Error) => push(err.message, 'error'),
 )
 .finally(() => setFindingRoom(false))
 }}
 >
 <label className="min-w-[14rem] flex-1 sm:max-w-xs">
 <span className="block text-xs font-semibold uppercase text-on-surface-variant">Mesa privada · código</span>
 <div className="relative mt-1">
 <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-text-muted" aria-hidden="true">
 key
 </span>
 <input
 className="input-feudal input-feudal--icon w-full uppercase tracking-widest"
 value={privateCode}
 onChange={(e) => setPrivateCode(e.target.value)}
 placeholder="Código de sala"
 />
 </div>
 </label>
 <button type="submit" className="btn-secondary shrink-0 text-xs" disabled={findingRoom || !privateCode.trim()}>
 <span className="material-symbols-outlined text-sm" aria-hidden="true">vpn_key</span>
 {findingRoom ? 'Buscando…' : 'Achar sala'}
 </button>
 </form>
 {boardSearch.trim().length > 0 ? (
 <div className="space-y-2 border-t border-outline-variant/30 pt-3">
 <p className="text-xs font-semibold uppercase text-secondary">
 Resultados para “{boardSearch.trim()}”
 </p>
 {[...(board?.publicTables ?? []), ...(board?.friendTables ?? [])].length === 0 ? (
 <EmptyState
 compact
 icon="search_off"
 title="Nenhuma mesa encontrada"
 description="Tente buscar por outro nome de crônica, narrador ou aliado."
 />
 ) : (
 <ul className="grid gap-2 md:grid-cols-2">
 {[...(board?.publicTables ?? []), ...(board?.friendTables ?? [])].map((table) => {
 const isPublic = table.listing === 'public'
 const isPresencial = table.modalidade === 'presencial'
 const gate = evaluateClientLiveGate(
 {
 status: table.status,
 scheduledAt: table.scheduledAt,
 modalidade: table.modalidade,
 hasConfirmedPresence: table.hasConfirmedPresence,
 presence: [],
 },
 auth?.email,
 nowMs,
 )
 const canEnterBoardLive = gate.canEnterLive && !isPresencial && table.canEnterLive !== false
 return (
 <li key={table.id} className="rounded border border-outline-variant/30 px-3 py-2 text-sm">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <p className="font-serif text-on-surface">{table.title}</p>
 <div className="flex flex-wrap items-center gap-1.5">
 {isPresencial ? (
 <span className="rounded-full border border-amber-500/45 bg-amber-950/30 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
 Presencial
 </span>
 ) : null}
 <span
 className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
 isPublic
 ? 'border-secondary/45 bg-secondary/10 text-secondary'
 : 'border-primary/45 bg-primary-container/20 text-primary'
 }`}
 >
 {isPublic ? 'Pública' : table.hasUnlockedCode ? 'Privada · Liberada' : 'Privada'}
 </span>
 </div>
 </div>
 <p className="text-xs text-on-surface-variant">
 {table.narratorName} · {formatScheduledDateTime(table.scheduledAt)} ·{' '}
 {isPresencial ? 'Presencial' : canEnterBoardLive ? 'Ao vivo' : gate.confirmed ? 'Confirmada' : 'Agendada'}
 </p>
 <div className="mt-2 flex flex-wrap items-center gap-2">
 {!gate.confirmed && canConfirmPresence ? (
 <button
 type="button"
 className="btn-secondary"
 disabled={confirm.isPending}
 onClick={() =>
 isPublic || table.hasUnlockedCode
 ? confirm.mutate({ sessionId: table.id })
 : setConfirmModal({
 sessionId: table.id,
 title: table.title,
 scheduledAt: table.scheduledAt,
 listing: 'private',
 code: '',
 })
 }
 >
 Confirmar participação
 </button>
 ) : null}
 {canEnterBoardLive ? (
 <button
 type="button"
 className="btn-primary"
 onClick={() => enterLiveSession(table)}
 >
 {table.mySeat
 ? 'Voltar à mesa'
 : isPublic || table.hasUnlockedCode
 ? 'Entrar na mesa'
 : 'Entrar com código'}
 </button>
 ) : null}
 </div>
 </li>
 )
 })}
 </ul>
 )}
 </div>
 ) : null}
 </section>

 {next && nextGate ? (
 <section
 id={`session-${next.id}`}
 tabIndex={-1}
 className={`mesa-panel overflow-hidden ${highlightedSessionId === next.id ? 'ring-2 ring-secondary' : ''}`}
 >
 <div className="bg-gradient-to-r from-primary-container/40 to-surface-container-high px-4 py-4 sm:px-5">
 <div className="flex flex-wrap items-center gap-2">
 <span className="font-label-sm text-[0.65rem] text-secondary uppercase">Próxima sessão</span>
 <span
 className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${
 next.modalidade === 'presencial'
 ? 'border-amber-500/45 bg-amber-500/10 text-amber-300'
 : 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300'
 }`}
 >
 {next.modalidade === 'presencial' ? 'Presencial' : 'Online'}
 </span>
 <span
 className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${
 (next.listing ?? 'private') === 'public'
 ? 'border-secondary/45 bg-secondary/10 text-secondary'
 : 'border-primary/45 bg-primary-container/20 text-primary'
 }`}
 >
 {(next.listing ?? 'private') === 'public' ? 'Pública' : 'Privada'}
 </span>
 <span className="font-label-sm text-[0.65rem] text-secondary uppercase">
 · {statusLabel(next, auth?.email, nowMs)}
 </span>
 </div>
 <h2 className="font-headline-lg mt-1 text-lg text-on-surface sm:text-xl">
 {next.chronicleName ?? next.title}
 </h2>
 <p className="mt-2 text-sm text-on-surface-variant">
 {formatScheduledDateTimeLong(next.scheduledAt)}
 </p>
 {next.modalidade === 'presencial' ? (
 <p className="mt-2 rounded border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-200">
 Sessão presencial: jogada fora do aplicativo com ficha impressa/papel. Não abre sala virtual; ao término, você poderá enviar suas anotações para confirmação do narrador.
 </p>
 ) : null}
 {next.startedAt ? (
 <p className="mt-1 text-xs text-on-surface-variant">
 Início registrado: {formatScheduledDateTime(next.startedAt)}
 {next.endedAt ? ` · Término: ${formatScheduledDateTime(next.endedAt)}` : ''}
 {next.activeDurationMs ? ` · Ativa: ${formatDuration(next.activeDurationMs)}` : ''}
 </p>
 ) : null}
 <div className="mt-5 flex flex-wrap items-center gap-3">
 {canConfirmPresence && !nextGate.confirmed && next.status !== 'closed' ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={confirm.isPending}
 onClick={() =>
 requestConfirm({
 id: next.id,
 title: next.chronicleName ?? next.title,
 scheduledAt: next.scheduledAt,
 listing: next.listing,
 hasUnlockedCode: next.hasUnlockedCode,
 })
 }
 >
 Confirmar participação
 </button>
 ) : null}
 {nextGate.confirmed && next.status !== 'closed' ? (
 <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
 <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
 Participação confirmada
 </span>
 ) : null}
 {next.modalidade === 'presencial' ? null : nextGate.canEnterLive ? (
 <button
 type="button"
 className="btn-primary text-xs"
 onClick={() => enterLiveSession(next)}
 >
 {next.mySeat
 ? 'Voltar à mesa'
 : (next.listing ?? 'private') === 'public' || next.hasUnlockedCode
 ? 'Entrar na mesa'
 : 'Entrar ao vivo com código'}
 </button>
 ) : (
 <button type="button" className="btn-primary text-xs" disabled>
 {!nextGate.confirmed
 ? 'Confirme participação para entrar ao vivo'
 : !nextGate.timeReached
 ? `Abre ao vivo em ${formatScheduledDateTime(next.scheduledAt)}`
 : 'Aguardando o mestre abrir a mesa'}
 </button>
 )}
 </div>
 {next.presence?.length ? (
 <p className="mt-3 text-xs text-on-surface-variant">
 Presenças confirmadas: {next.presence.map((p) => p.displayName).join(', ')}
 </p>
 ) : null}
 </div>
 </section>
 ) : (
 <section className="mesa-panel p-4">
 {isLoading ? (
 <p className="py-4 text-center text-sm text-on-surface-variant">Carregando agenda…</p>
 ) : (
 <EmptyState
 compact
 icon="event_busy"
 title="Nenhuma sessão agendada"
 description="Assim que o narrador agendar a próxima mesa, ela aparecerá aqui."
 />
 )}
 </section>
 )}

 <section>
 <h2 className="font-headline-sm mb-4 text-lg">Todas as mesas</h2>
 <div className="mesa-paineis-independentes grid gap-3 md:grid-cols-2">
 {history.map((s, i) => {
 const gate = evaluateClientLiveGate(s, auth?.email, nowMs)
 const isPresencial = s.modalidade === 'presencial'
 return (
 <article
 key={s.id}
 id={`session-${s.id}`}
 tabIndex={-1}
 className={`mesa-panel flex flex-col justify-between p-4 ${highlightedSessionId === s.id ? 'ring-2 ring-secondary' : ''}`}
 >
 <div>
 <div className="flex flex-wrap items-center gap-2">
 <p className="text-xs text-secondary uppercase">
 {statusLabel(s, auth?.email, nowMs)} · Capítulo {String(i + 1).padStart(2, '0')}
 </p>
 <span
 className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
 isPresencial
 ? 'border-amber-500/45 bg-amber-500/10 text-amber-300'
 : 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300'
 }`}
 >
 {isPresencial ? 'Presencial' : 'Online'}
 </span>
 </div>
 <h3 className="mt-1 font-serif text-lg text-on-surface">{s.chronicleName ?? s.title}</h3>
 <p className="mt-2 text-sm text-on-surface-variant">
 {formatScheduledDateTime(s.scheduledAt)}
 {s.startedAt ? ` · Início ${new Date(s.startedAt).toLocaleDateString('pt-BR')}` : ''}
 {s.endedAt ? ` · Fim ${new Date(s.endedAt).toLocaleDateString('pt-BR')}` : ''}
 {s.activeDurationMs ? ` · ${formatDuration(s.activeDurationMs)}` : ''}
 </p>
 {gate.confirmed && s.status !== 'closed' ? (
 <p className="mt-1 text-xs text-emerald-300">
 Participação confirmada
 {!gate.timeReached ? ` · Libera em ${formatScheduledDateTime(s.scheduledAt)}` : ''}
 </p>
 ) : null}
 </div>
 <div className="mt-4 flex flex-wrap gap-2">
 {!isPresencial && gate.canEnterLive ? (
 <button
 type="button"
 className="btn-primary text-xs"
 onClick={() => enterLiveSession(s)}
 >
 {s.mySeat
 ? 'Voltar à mesa'
 : (s.listing ?? 'private') === 'public' || s.hasUnlockedCode
 ? 'Entrar na mesa'
 : 'Entrar com código'}
 </button>
 ) : null}
 {isPresencial && s.status === 'closed' ? (
 <button
 type="button"
 className="btn-primary text-xs"
 onClick={() => setPresencialModalSession(s)}
 >
 Anotações / Recibo presencial
 </button>
 ) : null}
 {canConfirmPresence && !gate.confirmed && s.status !== 'closed' ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={confirm.isPending}
 onClick={() =>
 requestConfirm({
 id: s.id,
 title: s.chronicleName ?? s.title,
 scheduledAt: s.scheduledAt,
 listing: s.listing,
 hasUnlockedCode: s.hasUnlockedCode,
 })
 }
 >
 Confirmar participação
 </button>
 ) : null}
 <button
 type="button"
 className={`btn-secondary text-xs ${effectivePanel?.sessionId === s.id && effectivePanel.mode === 'summary' ? 'border-secondary text-secondary' : ''}`}
 onClick={() => togglePanel(s.id, 'summary')}
 >
 Ver resumo
 </button>
 <button
 type="button"
 className={`btn-secondary text-xs ${effectivePanel?.sessionId === s.id && effectivePanel.mode === 'canon' ? 'border-secondary text-secondary' : ''}`}
 onClick={() => togglePanel(s.id, 'canon')}
 >
 Crônica canônica
 </button>
 </div>
 {effectivePanel?.sessionId === s.id ? <SessionActInlinePanel sessionId={s.id} mode={effectivePanel.mode} /> : null}
 </article>
 )
 })}
 {!isLoading && history.length === 0 ? (
 <div className="md:col-span-2">
 <EmptyState
 compact
 icon="history_edu"
 title="Nenhum registro de sessão ainda"
 description="Participe de atos para registrar memórias da mesa."
 />
 </div>
 ) : null}
 </div>
 </section>

 {confirmModal ? (
 <div
 className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
 role="dialog"
 aria-modal="true"
 aria-label="Confirmar participação"
 onClick={() => setConfirmModal(null)}
 >
 <div
 ref={confirmDialogRef}
 className="card-surface w-full max-w-md space-y-4 p-6"
 onClick={(e) => e.stopPropagation()}
 >
 <h2 className="font-headline-sm text-lg text-on-surface">Confirmar participação</h2>
 <p className="text-xs text-on-surface-variant">
 <strong className="text-on-surface">{confirmModal.title}</strong>
 {confirmModal.scheduledAt ? ` · ${formatScheduledDateTime(confirmModal.scheduledAt)}` : ''}
 </p>
 <p className="text-xs text-on-surface-variant">
 A mesa abrirá ao vivo para você somente após confirmar participação e a partir da data e horário marcados.
 </p>
 {confirmModal.listing === 'private' ? (
 <label className="block text-xs uppercase text-on-surface-variant">
 Código da sala privada
 <input
 className="input-feudal mt-1 uppercase tracking-widest"
 value={confirmModal.code}
 onChange={(e) => setConfirmModal((prev) => (prev ? { ...prev, code: e.target.value } : null))}
 placeholder="Ex: A7K2QM"
 />
 </label>
 ) : null}
 <div className="flex justify-end gap-2">
 <button type="button" className="btn-secondary text-xs" onClick={() => setConfirmModal(null)}>
 Cancelar
 </button>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={(confirmModal.listing === 'private' && !confirmModal.code.trim()) || confirm.isPending}
 onClick={() =>
 confirm.mutate({
 sessionId: confirmModal.sessionId,
 code: confirmModal.listing === 'private' ? confirmModal.code.trim() : undefined,
 })
 }
 >
 {confirm.isPending ? 'Confirmando…' : 'Confirmar participação'}
 </button>
 </div>
 </div>
 </div>
 ) : null}

 {joinSessionId ? (
 <div
 className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
 role="dialog"
 aria-modal="true"
 aria-label="Entrar na mesa"
 onClick={() => setJoinSessionId(null)}
 >
 <div
 ref={joinDialogRef}
 className="card-surface w-full max-w-md space-y-4 p-6"
 onClick={(e) => e.stopPropagation()}
 >
 <h2 className="font-headline-sm text-lg text-on-surface">Entrar na mesa</h2>
 <p className="text-xs text-on-surface-variant">
 {publicJoin
 ? 'Escolha o personagem para sentar na mesa.'
 : 'Informe o código da sala privada para liberar o acesso.'}
 </p>
 {publicJoin ? null : (
 <label className="block text-xs uppercase text-on-surface-variant">
 Código ou senha
 <input
 className="input-feudal mt-1 uppercase tracking-widest"
 value={accessCode}
 onChange={(e) => setAccessCode(e.target.value)}
 placeholder="Ex: A7K2QM"
 />
 </label>
 )}
 <label className="block text-xs uppercase text-on-surface-variant">
 Personagem na sessão
 <select
 className="input-feudal mt-1 normal-case"
 value={characterId}
 onChange={(e) => setCharacterId(e.target.value)}
 >
 <option value="">Selecionar…</option>
 {characters.map((c) => (
 <option key={c.id} value={c.id}>
 {c.name}
 </option>
 ))}
 </select>
 </label>
 <div className="flex justify-end gap-2">
 <button type="button" className="btn-secondary text-xs" onClick={() => setJoinSessionId(null)}>
 Cancelar
 </button>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={(!publicJoin && !accessCode.trim()) || !characterId || join.isPending}
 onClick={() => join.mutate()}
 >
 Entrar
 </button>
 </div>
 </div>
 </div>
 ) : null}
 <PresencialResultsModal
 open={Boolean(presencialModalSession)}
 mode="player"
 session={presencialModalSession}
 onClose={() => setPresencialModalSession(null)}
 />
 </div>
 )
}
