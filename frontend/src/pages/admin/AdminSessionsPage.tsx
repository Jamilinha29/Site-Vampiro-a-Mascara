import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { AdminHandoutSummaryEditor } from '../../components/admin/AdminHandoutSummaryEditor'
import { PresencialResultsModal } from '../../components/admin/PresencialResultsModal'
import { SessionTableMetaForm } from '../../components/session/SessionTableInfoPanel'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui/useToast'
import { api } from '../../services/api'
import { adminQueryKeys, invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import { formatScheduledDateTime, isScheduledTimeReached, mesaDisplayName } from '../../lib/sessionScheduleGate'
import {
  DEFAULT_SESSION_RPG,
  newSessionTableMetaDefaults,
  suggestSessionLabel,
  syncCampaignFields,
  trimSessionTableMeta,
} from '../../lib/sessionTableMeta'
import type { ScheduledSession, SessionModality, SessionTableMeta } from '../../types/sessionsAndCatalog'

function defaultScheduledLocalValue() {
  const d = new Date()
  d.setHours(20, 0, 0, 0)
  if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function initialTableMetaFromStorage(): SessionTableMeta {
  const base = newSessionTableMetaDefaults()
  try {
    const raw = localStorage.getItem('beladona-admin-mesa-defaults')
    const parsed = raw ? (JSON.parse(raw) as { playerGroup?: string; defaultRpgTitle?: string }) : null
    if (!parsed) return base
    return syncCampaignFields({
      ...base,
      rpgTitle: parsed.defaultRpgTitle ?? base.rpgTitle ?? DEFAULT_SESSION_RPG,
      campaignName: parsed.defaultRpgTitle ?? base.campaignName ?? DEFAULT_SESSION_RPG,
      playerGroup: parsed.playerGroup ?? base.playerGroup,
    })
  } catch {
    return base
  }
}

export default function AdminSessionsPage() {
  const [searchParams] = useSearchParams()
  const actionParam = searchParams.get('action')
  const tabParam = searchParams.get('tab')
  const createSectionRef = useRef<HTMLElement | null>(null)
  const historySectionRef = useRef<HTMLElement | null>(null)
  const [expandedHandoutId, setExpandedHandoutId] = useState<string | null>(null)
  const [tableMeta, setTableMeta] = useState<SessionTableMeta>(initialTableMetaFromStorage)
  const [scheduledLocal, setScheduledLocal] = useState(defaultScheduledLocalValue)
  const [listing, setListing] = useState<'public' | 'private'>('private')
  const [modalidade, setModalidade] = useState<SessionModality>('online')
  const [pendingDelete, setPendingDelete] = useState<{ id: string; displayName: string } | null>(null)
  const [presencialModalSession, setPresencialModalSession] = useState<ScheduledSession | null>(null)
  const [showRetroPanel, setShowRetroPanel] = useState(false)
  const [retroCampaign, setRetroCampaign] = useState(() => initialTableMetaFromStorage().campaignName)
  const [retroTitle, setRetroTitle] = useState('')
  const [retroOccurredLocal, setRetroOccurredLocal] = useState(() => {
    const d = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T20:00`
  })
  const [retroSelectedIds, setRetroSelectedIds] = useState<string[]>([])
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { push } = useToast()

  useEffect(() => {
    if (actionParam === 'new') {
      createSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      const firstInput = createSectionRef.current?.querySelector<HTMLElement>('input, select')
      firstInput?.focus?.()
    } else if (tabParam === 'history') {
      historySectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
  }, [actionParam, tabParam])

  const { data: scheduled = [] } = useQuery({
    queryKey: adminQueryKeys.scheduledSessions,
    queryFn: () => api.adminListScheduledSessions(),
  })
  const { data: handouts = [] } = useQuery({
    queryKey: adminQueryKeys.handouts,
    queryFn: () => api.adminListHandouts(),
  })
  const { data: characterReviews = [] } = useQuery({
    queryKey: ['admin-character-reviews-for-sessions'],
    queryFn: () => api.adminListCharacterReviews(),
    enabled: showRetroPanel,
  })

  const createTable = useMutation({
    mutationFn: () => {
      const campaign = tableMeta.campaignName.trim()
      if (!campaign) throw new Error('Informe o nome da campanha.')
      const parsedDate = new Date(scheduledLocal)
      if (Number.isNaN(parsedDate.getTime())) throw new Error('Informe uma data e horário válidos.')
      const suggested = suggestSessionLabel(scheduled, campaign)
      const sessionLabel = tableMeta.sessionLabel.trim() || suggested.label
      const meta: SessionTableMeta = trimSessionTableMeta({
        ...tableMeta,
        campaignName: campaign,
        sessionLabel,
        sessionOrdinal: suggested.ordinal,
      })
      return api.adminCreateScheduledSession({
        title: sessionLabel,
        chronicleName: campaign,
        scheduledAt: parsedDate.toISOString(),
        tableMeta: meta,
        listing,
        modalidade,
      })
    },
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
      invalidatePlayerPublishedContent(qc)
      setTableMeta(initialTableMetaFromStorage())
      setScheduledLocal(defaultScheduledLocalValue())
      if (created.modalidade === 'presencial') {
        push('Sessão presencial criada. Ela não abre sala virtual; encerre-a para registrar os resultados pós-sessão.', 'success')
      } else {
        navigate(`/admin/mesa/${created.id}`)
      }
    },
  })

  const createRetroactivePresencial = useMutation({
    mutationFn: () => {
      const campaign = retroCampaign.trim()
      const title = retroTitle.trim()
      if (!campaign) throw new Error('Informe o nome da campanha.')
      if (!title) throw new Error('Informe o título da sessão realizada.')
      const occurred = new Date(retroOccurredLocal)
      if (Number.isNaN(occurred.getTime())) throw new Error('Informe uma data válida da sessão realizada.')
      const chosen = characterReviews.filter((c) => retroSelectedIds.includes(c.characterId) && c.email)
      if (chosen.length === 0) throw new Error('Selecione ao menos um personagem participante.')
      return api.adminCreateRetroactivePresencialSession({
        title,
        chronicleName: campaign,
        occurredAt: occurred.toISOString(),
        effectiveParticipants: chosen.map((c) => ({
          participantEmail: c.email!,
          participantId: c.playerId,
          displayName: c.displayName,
          characterId: c.characterId,
          characterName: c.name,
          role: 'player' as const,
          attended: true,
        })),
      })
    },
    onSuccess: (created) => {
      setShowRetroPanel(false)
      setRetroTitle('')
      setRetroSelectedIds([])
      push('Sessão presencial realizada registrada. Você já pode lançar e confirmar os resultados.', 'success')
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
      invalidatePlayerPublishedContent(qc)
      setPresencialModalSession(created)
    },
    onError: (e: Error) => push(e.message || 'Não foi possível registrar a sessão realizada.', 'error'),
  })

  const setModalityOn = useMutation({
    mutationFn: ({ id, next }: { id: string; next: SessionModality }) =>
      api.adminPatchScheduledSession(id, { modalidade: next }),
    onSuccess: () => {
      push('Modalidade da sessão atualizada.', 'success')
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => push(e.message || 'Não foi possível alterar a modalidade.', 'error'),
  })

  const openMesa = useMutation({
    mutationFn: (id: string) => api.adminOpenScheduledSession(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
      void qc.invalidateQueries({ queryKey: ['session-board'] })
      void qc.invalidateQueries({ queryKey: ['session-live-state'] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => push(e.message || 'Não foi possível abrir a mesa.', 'error'),
  })

  const closeMesa = useMutation({
    mutationFn: (id: string) => api.adminCloseScheduledSession(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
      void qc.invalidateQueries({ queryKey: ['session-board'] })
      void qc.invalidateQueries({ queryKey: ['session-live-state'] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => push(e.message || 'Não foi possível encerrar a mesa.', 'error'),
  })

  const setListingOn = useMutation({
    mutationFn: ({ id, next }: { id: string; next: 'public' | 'private' }) =>
      api.adminPatchScheduledSession(id, { listing: next }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
      void qc.invalidateQueries({ queryKey: ['session-board'] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => push(e.message || 'Não foi possível alterar a visibilidade.', 'error'),
  })

  const deleteMesa = useMutation({
    mutationFn: (id: string) => api.adminDeleteScheduledSession(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
      void qc.invalidateQueries({ queryKey: ['session-board'] })
      invalidatePlayerPublishedContent(qc)
      setPendingDelete(null)
    },
    onError: (e: Error) => {
      setPendingDelete(null)
      push(e.message || 'Não foi possível excluir a mesa.', 'error')
    },
  })

  const rescheduleMesa = useMutation({
    mutationFn: (id: string) => api.adminRescheduleScheduledSession(id),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: ['admin-live-mesas'] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.sessionLine })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaActivity })
      void qc.invalidateQueries({ queryKey: ['session-board'] })
      invalidatePlayerPublishedContent(qc)
      if (created.modalidade === 'presencial') {
        push('Sessão presencial remarcada. Ela não abre sala virtual; gerencie a confirmação e o registro pós-sessão aqui.', 'success')
      } else {
        navigate(`/admin/mesa/${created.id}`)
      }
    },
    onError: (e: Error) => push(e.message || 'Não foi possível remarcar a mesa.', 'error'),
  })

  function confirmDeleteMesa(s: { id: string; status: string }, displayName: string) {
    if (s.status === 'open') {
      push('Encerre a mesa ao vivo antes de excluí-la.', 'error')
      return
    }
    setPendingDelete({ id: s.id, displayName })
  }

 function formatDuration(ms: number) {
 const totalMin = Math.floor(ms / 60000)
 const h = Math.floor(totalMin / 60)
 const m = totalMin % 60
 if (h <= 0) return `${m} min`
 return `${h}h ${m}min`
 }

 const sortedHandouts = [...handouts].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
 const activeSessions = [...scheduled]
 .filter((s) => s.status !== 'closed')
 .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
 const closedSessions = [...scheduled]
 .filter((s) => s.status === 'closed')
 .sort((a, b) => (b.endedAt ?? b.scheduledAt).localeCompare(a.endedAt ?? a.scheduledAt))

 return (
 <div className="space-y-4 pb-4">
 <header>
 <h1 className="font-headline-lg text-2xl text-on-surface">Sessões</h1>
 <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">
 Crie mesas, acompanhe a agenda e publique resumos narrativos para os jogadores.
 </p>
 </header>

 <section
 ref={createSectionRef}
 className={`admin-form-panel ${actionParam === 'new' ? 'ring-1 ring-secondary/50' : ''}`}
 >
 <div className="flex flex-wrap items-center justify-between gap-2">
 <p className="font-label-sm text-xs text-secondary uppercase">Criar outra mesa</p>
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => setShowRetroPanel((v) => !v)}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">edit_calendar</span>
 {showRetroPanel ? 'Fechar registro realizado' : 'Registrar sessão realizada (Presencial)'}
 </button>
 </div>
 <SessionTableMetaForm columns="row" value={tableMeta} onChange={setTableMeta} />
 <div className="mt-2 grid gap-2 sm:grid-cols-3">
 <label className="block text-xs uppercase text-on-surface-variant">
 Data e horário
 <input
 type="datetime-local"
 style={{ colorScheme: 'dark' }}
 className="input-feudal mt-1 normal-case"
 value={scheduledLocal}
 onChange={(e) => setScheduledLocal(e.target.value)}
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Modalidade
 <select
 className="input-feudal mt-1 normal-case"
 value={modalidade}
 onChange={(e) => setModalidade(e.target.value as SessionModality)}
 >
 <option value="online">Online — mesa ao vivo virtual</option>
 <option value="presencial">Presencial — papel + registro pós-sessão</option>
 </select>
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Acesso
 <select
 className="input-feudal mt-1 normal-case"
 value={listing}
 onChange={(e) => setListing(e.target.value as 'public' | 'private')}
 >
 <option value="private">Privada — só com código de sala</option>
 <option value="public">Aberta ao público</option>
 </select>
 </label>
 </div>
 {modalidade === 'presencial' ? (
 <p className="mt-2 rounded border border-secondary/35 bg-secondary/10 px-3 py-2 text-xs text-secondary">
 Sessão Presencial: não abre sala virtual nem compras no mercado; após o encontro, encerre a sessão para registrar e confirmar os resultados na ficha oficial.
 </p>
 ) : null}
 <div className="pt-2">
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={createTable.isPending || !tableMeta.campaignName.trim()}
 onClick={() => createTable.mutate()}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">add_circle</span>
 {createTable.isPending ? 'Criando…' : 'Criar mesa'}
 </button>
 </div>
 {createTable.isError ? (
 <p className="mt-2 text-xs text-primary">{(createTable.error as Error).message}</p>
 ) : null}
 </section>

 {showRetroPanel ? (
 <section className="mesa-panel space-y-3 border-secondary/45 p-4 sm:p-5">
 <div>
 <p className="font-label-sm text-xs text-secondary uppercase">Fluxo retroativo presencial</p>
 <h2 className="font-headline-sm text-base text-on-surface">Registrar sessão realizada</h2>
 <p className="mt-1 text-xs text-on-surface-variant">
 Para encontros presenciais que aconteceram sem agendamento prévio. Cria a sessão já encerrada (sem abrir sala virtual) e libera o registro oficial de resultados.
 </p>
 </div>
 <div className="grid gap-2 sm:grid-cols-3">
 <label className="block text-xs uppercase text-on-surface-variant">
 Campanha
 <input
 className="input-feudal mt-1 normal-case"
 value={retroCampaign}
 onChange={(e) => setRetroCampaign(e.target.value)}
 placeholder="Ex.: Valdombra 1242"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Título da sessão
 <input
 className="input-feudal mt-1 normal-case"
 value={retroTitle}
 onChange={(e) => setRetroTitle(e.target.value)}
 placeholder="Ex.: O Sino da Abadia"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Data e hora em que ocorreu
 <input
 type="datetime-local"
 style={{ colorScheme: 'dark' }}
 className="input-feudal mt-1 normal-case"
 value={retroOccurredLocal}
 onChange={(e) => setRetroOccurredLocal(e.target.value)}
 />
 </label>
 </div>
 <div>
 <p className="text-xs font-semibold uppercase text-on-surface-variant">
 Participantes efetivos ({retroSelectedIds.length} selecionado(s))
 </p>
 <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
 {characterReviews
 .filter((c) => !c.deceased && c.email)
 .map((c) => {
 const checked = retroSelectedIds.includes(c.characterId)
 return (
 <label
 key={c.characterId}
 className={`flex cursor-pointer items-center gap-2 rounded border px-2.5 py-2 text-xs ${
 checked
 ? 'border-secondary bg-secondary/10 text-on-surface'
 : 'border-outline-variant/40 text-on-surface-variant'
 }`}
 >
 <input
 type="checkbox"
 checked={checked}
 onChange={() =>
 setRetroSelectedIds((prev) =>
 checked ? prev.filter((id) => id !== c.characterId) : [...prev, c.characterId],
 )
 }
 />
 <span className="truncate">
 <strong>{c.name}</strong> · {c.displayName} (Nv.{c.level})
 </span>
 </label>
 )
 })}
 </div>
 </div>
 <div className="flex flex-wrap justify-end gap-2">
 <button type="button" className="btn-secondary text-xs" onClick={() => setShowRetroPanel(false)}>
 Cancelar
 </button>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={createRetroactivePresencial.isPending || !retroTitle.trim() || retroSelectedIds.length === 0}
 onClick={() => createRetroactivePresencial.mutate()}
 >
 {createRetroactivePresencial.isPending ? 'Registrando…' : 'Registrar sessão e lançar resultados'}
 </button>
 </div>
 </section>
 ) : null}

 <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
 <section className="mesa-panel flex flex-col p-4 sm:p-5">
 <h2 className="font-headline-sm text-base sm:text-lg">Mesas em andamento</h2>
 <ul className="mt-3 space-y-3 text-sm">
 {activeSessions.map((s) => {
 const isPresencial = s.modalidade === 'presencial'
 return (
 <li
 key={s.id}
 className="flex flex-col justify-between rounded border border-outline-variant/40 px-3 py-2.5"
 >
 <div className="flex flex-wrap items-start justify-between gap-2">
 <div>
 <div className="flex flex-wrap items-center gap-1.5">
 <p className="font-serif text-on-surface">{mesaDisplayName(s)}</p>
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
 <p className="mt-1 text-xs text-on-surface-variant">
 {isPresencial
 ? s.status === 'open'
 ? 'Em andamento (presencial)'
 : 'Agendada (presencial)'
 : s.status === 'open'
 ? isScheduledTimeReached(s.scheduledAt)
 ? 'Ao vivo'
 : 'Liberada · aguarda horário'
 : 'Agendada'}{' '}
 · {formatScheduledDateTime(s.scheduledAt)}
 </p>
 <p className="mt-1 text-xs text-secondary">
 {(s.listing ?? 'private') === 'public' ? 'Pública' : 'Privada'} · Código da mesa:{' '}
 <strong className="tracking-widest">{s.accessCode}</strong>
 </p>
 {s.needsModalityChoice ? (
 <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded border border-amber-500/40 bg-amber-950/30 px-2 py-1 text-[11px] text-amber-200">
 <span>Sessão legada: escolha a modalidade antes de iniciar</span>
 <button
 type="button"
 className="underline"
 disabled={setModalityOn.isPending}
 onClick={() => setModalityOn.mutate({ id: s.id, next: 'online' })}
 >
 Definir Online
 </button>
 <button
 type="button"
 className="underline"
 disabled={setModalityOn.isPending}
 onClick={() => setModalityOn.mutate({ id: s.id, next: 'presencial' })}
 >
 Definir Presencial
 </button>
 </div>
 ) : null}
 {(s.startedAt || s.endedAt || s.activeDurationMs) && (
 <p className="mt-1 text-xs text-on-surface-variant">
 {s.startedAt ? `Início ${new Date(s.startedAt).toLocaleString('pt-BR')}` : ''}
 {s.endedAt ? ` · Fim ${new Date(s.endedAt).toLocaleString('pt-BR')}` : ''}
 {s.activeDurationMs ? ` · Ativa ${formatDuration(s.activeDurationMs)}` : ''}
 </p>
 )}
 {s.presence?.length ? (
 <p className="mt-1 text-xs text-on-surface-variant">
 Confirmados · {s.presence.length}: {s.presence.map((p) => p.displayName).join(', ')}
 </p>
 ) : (
 <p className="mt-1 text-xs text-outline">Nenhuma participação confirmada ainda.</p>
 )}
 </div>
 <div className="flex flex-wrap gap-2">
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={setListingOn.isPending}
 onClick={() =>
 setListingOn.mutate({
 id: s.id,
 next: (s.listing ?? 'private') === 'public' ? 'private' : 'public',
 })
 }
 >
 {(s.listing ?? 'private') === 'public' ? 'Tornar privada' : 'Tornar pública'}
 </button>
 {!isPresencial && s.status !== 'open' ? (
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={openMesa.isPending || Boolean(s.needsModalityChoice)}
 onClick={() => openMesa.mutate(s.id)}
 >
 Abrir ao vivo
 </button>
 ) : null}
 {isPresencial ? (
 <>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={closeMesa.isPending}
 onClick={() => closeMesa.mutate(s.id)}
 >
 Encerrar e liberar resultados
 </button>
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => setPresencialModalSession(s)}
 >
 Participantes / Rascunho
 </button>
 </>
 ) : (
 <>
 {s.status === 'open' ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={closeMesa.isPending}
 onClick={() => closeMesa.mutate(s.id)}
 >
 Encerrar mesa
 </button>
 ) : null}
 <Link to={`/admin/mesa/${s.id}`} className="btn-secondary text-xs">
 Painel da mesa
 </Link>
 </>
 )}
 <button
 type="button"
 className="btn-secondary border-primary/40 text-xs text-primary"
 disabled={deleteMesa.isPending || s.status === 'open'}
 title={s.status === 'open' ? 'Encerre a mesa antes de excluir' : 'Excluir mesa'}
 onClick={() => confirmDeleteMesa(s, mesaDisplayName(s))}
 >
 Excluir
 </button>
 </div>
 </div>
 </li>
 )
 })}
 {activeSessions.length === 0 ? (
 <li>
 <EmptyState
 compact
 icon="table_restaurant"
 title="Nenhuma mesa em andamento"
 description="Use o formulário acima para agendar ou abrir a próxima mesa."
 />
 </li>
 ) : null}
 </ul>
 </section>

 <section className="mesa-panel flex flex-col p-4 sm:p-5">
 <h2 className="font-headline-sm text-base sm:text-lg">Mesas encerradas</h2>
 <ul className="mt-3 space-y-3 text-sm">
 {closedSessions.map((s) => {
 const isPresencial = s.modalidade === 'presencial'
 return (
 <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/40 px-3 py-3">
 <div>
 <div className="flex flex-wrap items-center gap-1.5">
 <p className="font-serif text-on-surface">{mesaDisplayName(s)}</p>
 <span
 className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
 isPresencial
 ? 'border-amber-500/45 bg-amber-500/10 text-amber-300'
 : 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300'
 }`}
 >
 {isPresencial ? 'Presencial' : 'Online'}
 </span>
 {s.retroactivePresencial ? (
 <span className="rounded-full border border-secondary/40 px-2 py-0.5 text-[10px] text-secondary uppercase">
 Realizada
 </span>
 ) : null}
 </div>
 <p className="mt-1 text-xs text-on-surface-variant">
 Encerrada
 {s.endedAt ? ` · ${new Date(s.endedAt).toLocaleString('pt-BR')}` : ''}
 </p>
 </div>
 <div className="flex flex-wrap gap-2">
 {isPresencial ? (
 <button
 type="button"
 className="btn-primary text-xs"
 onClick={() => setPresencialModalSession(s)}
 >
 Registrar resultados / Recibos
 </button>
 ) : null}
 <button
 type="button"
 className={isPresencial ? 'btn-secondary text-xs' : 'btn-primary text-xs'}
 disabled={rescheduleMesa.isPending}
 onClick={() => rescheduleMesa.mutate(s.id)}
 >
 Remarcar nova sessão nesta mesa
 </button>
 <button
 type="button"
 className="btn-secondary border-primary/40 text-xs text-primary"
 disabled={deleteMesa.isPending}
 onClick={() => confirmDeleteMesa(s, mesaDisplayName(s))}
 >
 Excluir
 </button>
 </div>
 </li>
 )
 })}
 {closedSessions.length === 0 ? (
 <li>
 <EmptyState
 compact
 icon="history"
 title="Nenhuma mesa encerrada"
 description="As sessões concluídas aparecerão aqui para consulta ou reagendamento."
 />
 </li>
 ) : null}
 </ul>
 </section>
 </div>

 <section
 ref={historySectionRef}
 className={`mesa-panel p-5 ${tabParam === 'history' ? 'ring-1 ring-secondary/50' : ''}`}
 >
 <h2 className="font-headline-sm text-lg">Resumos dos atos</h2>
 <p className="mt-1 text-sm text-on-surface-variant">
 Clique em ver resumo para ler e editar. Jogadores só veem após encerrar a mesa e publicar.
 </p>
 <ul className="mt-4 space-y-3">
 {sortedHandouts.map((h) => {
 const open = expandedHandoutId === h.id
 return (
 <li key={h.id} className="rounded border border-outline-variant/40 px-3 py-3">
 <div className="flex flex-wrap items-start justify-between gap-2">
 <div>
 <p className="font-serif text-on-surface">{h.chronicleName ?? h.title}</p>
 <p className="mt-1 text-xs text-on-surface-variant">
 {h.status === 'pending_close' ? 'Em andamento' : 'Encerrada'}
 {h.round ? ` · Rodada ${h.round}` : ''}
 {h.publishedToPlayers ? ' · publicada' : ' · rascunho oculto'}
 {h.closedAt ? ` · ${new Date(h.closedAt).toLocaleDateString('pt-BR')}` : ''}
 </p>
 {h.status === 'closed' ? (
 <p className="mt-0.5 text-[11px] text-outline">
 Condições de cena encerradas; efeitos por minutos pausados e ato gravado no histórico das fichas.
 </p>
 ) : null}
 </div>
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => setExpandedHandoutId(open ? null : h.id)}
 >
 {open ? 'Fechar' : 'Ver resumo'}
 </button>
 </div>
 {open ? (
 <>
 {h.narrativeSummary.trim() ? (
 <p className="mt-3 whitespace-pre-wrap font-serif text-sm text-on-surface-variant">
 {h.narrativeSummary}
 </p>
 ) : (
 <p className="mt-3 text-sm text-on-surface-variant">Sem resumo registrado ainda.</p>
 )}
 <AdminHandoutSummaryEditor handout={h} />
 </>
 ) : null}
 </li>
 )
 })}
 {sortedHandouts.length === 0 ? (
 <li>
 <EmptyState
 compact
 icon="menu_book"
 title="Nenhum ato registrado"
 description="Os resumos narrativos das sessões concluídas aparecerão aqui."
 />
 </li>
 ) : null}
 </ul>
 </section>
  <ConfirmDialog
 open={Boolean(pendingDelete)}
 title="Excluir mesa"
 description={
 pendingDelete
 ? `Excluir de vez a mesa “${pendingDelete.displayName}”?\n\nSome a mesa, o ato, as rolagens e os segredos desta sessão. Não dá para desfazer.`
 : ''
 }
 confirmLabel="Excluir mesa"
 busy={deleteMesa.isPending}
 onCancel={() => setPendingDelete(null)}
 onConfirm={() => {
 if (pendingDelete) deleteMesa.mutate(pendingDelete.id)
 }}
 />
 <PresencialResultsModal
 open={Boolean(presencialModalSession)}
 mode="admin"
 session={presencialModalSession}
 onClose={() => setPresencialModalSession(null)}
 />
 </div>
 )
}
