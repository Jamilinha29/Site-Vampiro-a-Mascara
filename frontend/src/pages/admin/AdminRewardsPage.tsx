import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AdminAchievementsPanel } from '../../components/admin/AdminAchievementsPanel'
import { EmptyState } from '../../components/ui/EmptyState'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { formatScheduledDateTime, mesaDisplayName } from '../../lib/sessionScheduleGate'

export default function AdminRewardsPage() {
 const { data: scheduled = [], isLoading } = useQuery({
 queryKey: adminQueryKeys.scheduledSessions,
 queryFn: () => api.adminListScheduledSessions(),
 })

 const activeMesas = scheduled.filter((s) => s.status !== 'closed')

 return (
 <div className="space-y-6 pb-8">
 <header>
 <h1 className="font-headline-lg text-2xl text-on-surface">Recompensas</h1>
 <p className="mt-1 text-sm text-on-surface-variant">
 Crie conquistas da crônica e acesse mesas ativas para distribuir XP e espólios.
 </p>
 </header>

 <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-12">
 <div className="lg:col-span-7">
 <AdminAchievementsPanel />
 </div>

 <section className="admin-form-panel flex flex-col lg:col-span-5">
 <p className="font-label-sm text-xs text-secondary uppercase">Mesas ativas para XP e espólios</p>
 {isLoading ? <p className="mt-2 text-sm text-on-surface-variant">Carregando mesas…</p> : null}
 {!isLoading && activeMesas.length === 0 ? (
 <EmptyState
 icon="event_upcoming"
 title="Nenhuma mesa ativa ou agendada"
 description="Agende uma sessão para distribuir XP e moedas diretamente na mesa."
 action={
 <Link to="/admin/sessions" className="btn-secondary inline-flex text-xs">
 Agendar sessão
 </Link>
 }
 className="mt-3"
 />
 ) : (
 <ul className="mt-3 space-y-2.5 text-sm">
 {activeMesas.map((s) => {
 const isPresencial = s.modalidade === 'presencial'
 return (
 <li
 key={s.id}
 className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/40 bg-surface-container-lowest/40 px-3 py-2.5"
 >
 <div className="min-w-0">
 <div className="flex flex-wrap items-center gap-1.5">
 <p className="truncate font-serif text-on-surface">{mesaDisplayName(s)}</p>
 {isPresencial ? (
 <span className="rounded-full border border-amber-500/45 bg-amber-950/30 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
 Presencial
 </span>
 ) : null}
 </div>
 <p className="text-xs text-on-surface-variant">
 {formatScheduledDateTime(s.scheduledAt)} ·{' '}
 {isPresencial ? 'Presencial' : s.status === 'open' ? 'Ao vivo' : 'Agendada'}
 </p>
 </div>
 {isPresencial ? (
 <Link to="/admin/sessions" className="btn-secondary shrink-0 text-xs">
 Gerenciar em Sessões
 </Link>
 ) : (
 <Link to={`/admin/mesa/${s.id}`} className="btn-primary shrink-0 text-xs">
 Abrir mesa
 </Link>
 )}
 </li>
 )
 })}
 </ul>
 )}
 </section>
 </div>
 </div>
 )
}
