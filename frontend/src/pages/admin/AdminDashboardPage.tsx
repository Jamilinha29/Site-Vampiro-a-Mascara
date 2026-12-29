import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AdminCharacterPieChart } from '../../components/admin/AdminCharacterPieChart'
import { AdminLineChart } from '../../components/admin/AdminLineChart'
import { AdminSessionCalendar } from '../../components/admin/AdminSessionCalendar'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { findTodayMesaSession, formatScheduledDateTime, mesaDisplayName } from '../../lib/sessionScheduleGate'

export default function AdminDashboardPage() {
 const { data: scheduled = [] } = useQuery({
 queryKey: adminQueryKeys.scheduledSessions,
 queryFn: () => api.adminListScheduledSessions(),
 })
 const { data: handouts = [] } = useQuery({
 queryKey: adminQueryKeys.handouts,
 queryFn: () => api.adminListHandouts(),
 })
 const { data: lineSeries = [] } = useQuery({
 queryKey: adminQueryKeys.sessionLine,
 queryFn: () => api.adminSessionLineSeries(),
 })
 const { data: playerCharacterSeries = [] } = useQuery({
 queryKey: adminQueryKeys.playerCharacters,
 queryFn: () => api.adminPlayerCharacterSeries(),
 })
 const { data: activity } = useQuery({
 queryKey: adminQueryKeys.mesaActivity,
 queryFn: () => api.adminMesaActivityStats(),
 })

 const todayMesa = findTodayMesaSession(scheduled)
 const upcomingScheduled = [...scheduled]
 .filter((s) => s.status !== 'closed')
 .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
 const nextAgendaMesa = todayMesa ?? upcomingScheduled[0] ?? null
 const openMesas = handouts.filter((h) => h.status === 'pending_close')

 return (
 <div className="min-w-0 space-y-4">
 <header className="flex flex-wrap items-end justify-between gap-3">
 <div className="min-w-0">
 <h1 className="font-headline-lg text-2xl text-on-surface">Início</h1>
 <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">
 Mesa do narrador: mesas abertas, próxima agenda, resumos de atos e estatísticas.
 </p>
 </div>
 <Link to="/admin/sessions?action=new" className="btn-primary inline-flex text-xs">
 <span className="material-symbols-outlined text-sm" aria-hidden="true">add_circle</span>
 Agendar mesa
 </Link>
 </header>

 {activity ? (
 <section className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
 <StatCard label="Mesas abertas agora" value={String(activity.openMesas)} hint="Não encerradas" />
 <StatCard
 label="Horas ativas · hoje"
 value={`${activity.day.hoursActive}h`}
 hint={`${activity.day.sessionsMarked} sessões · ${activity.day.actsClosed} atos fechados`}
 />
 <StatCard
 label="Horas · semana"
 value={`${activity.week.hoursActive}h`}
 hint={`${activity.week.sessionsMarked} marcadas · ${activity.week.actsClosed} encerrados`}
 />
 <StatCard
 label="Horas · mês"
 value={`${activity.month.hoursActive}h`}
 hint={`${activity.month.sessionsMarked} marcadas · ${activity.month.actsClosed} encerrados`}
 />
 </section>
 ) : null}

 <div className="grid auto-rows-fr grid-cols-1 gap-3 md:grid-cols-2">
 <section className="card-surface flex h-full flex-col justify-between border-secondary/35 p-4">
 {nextAgendaMesa ? (
 <>
 <div>
 <p className="font-label-sm text-xs text-secondary uppercase">
 {todayMesa ? 'Mesa de hoje' : 'Próxima sessão agendada'}
 </p>
 <p className="mt-1 font-serif text-lg text-on-surface">{mesaDisplayName(nextAgendaMesa)}</p>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 {formatScheduledDateTime(nextAgendaMesa.scheduledAt)}
 </p>
 </div>
 <div className="mt-3 flex flex-wrap gap-2">
 <Link to={`/admin/mesa/${nextAgendaMesa.id}`} className="btn-primary inline-flex text-xs">
 {nextAgendaMesa.status === 'open' ? 'Abrir mesa' : 'Ver agendamento'}
 </Link>
 </div>
 </>
 ) : (
 <div>
 <p className="font-label-sm text-xs text-secondary uppercase">Agenda da campanha</p>
 <p className="mt-1 text-sm text-on-surface-variant">
 Nenhuma sessão futura ou aberta encontrada. Use <strong className="text-on-surface">Agendar mesa</strong> acima para marcar a próxima data.
 </p>
 </div>
 )}
 </section>

 <section className="card-surface flex h-full flex-col justify-between p-4">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <h2 className="font-headline-sm text-base sm:text-lg">Mesas não encerradas</h2>
 <Link to="/admin/sessions?tab=history" className="btn-secondary text-xs">
 Resumos
 </Link>
 </div>
 {openMesas.length === 0 ? (
 <p className="mt-2.5 text-sm text-on-surface-variant">Nenhuma mesa em andamento.</p>
 ) : (
 <ul className="mt-2.5 space-y-2">
 {openMesas.map((h) => (
 <li
 key={h.id}
 className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/40 px-3 py-2 text-sm"
 >
 <span className="font-serif text-on-surface">{h.chronicleName ?? h.title}</span>
 {h.scheduledSessionId ? (
 <Link to={`/admin/mesa/${h.scheduledSessionId}`} className="btn-secondary text-xs">
 Continuar mesa
 </Link>
 ) : null}
 </li>
 ))}
 </ul>
 )}
 </section>
 </div>

 <section className="card-surface p-4">
 <h2 className="font-headline-sm text-base sm:text-lg">Calendário e indicadores</h2>
 <p className="mt-1 text-xs text-on-surface-variant sm:text-sm">
 Mesma fonte de agenda para calendário e lista, atividade recente e distribuição de personagens.
 </p>
 <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
 <AdminSessionCalendar sessions={scheduled} />
 <AdminLineChart series={lineSeries} />
 <div className="lg:col-span-2">
 <AdminCharacterPieChart series={playerCharacterSeries} />
 </div>
 </div>
 </section>

 </div>
 )
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
 return (
 <div className="card-surface flex h-full flex-col justify-between p-3.5">
 <p className="text-[0.65rem] uppercase tracking-wider text-on-surface-variant">{label}</p>
 <p className="mt-1 font-serif text-xl text-on-surface">{value}</p>
 <p className="mt-1 text-xs text-secondary">{hint}</p>
 </div>
 )
}
