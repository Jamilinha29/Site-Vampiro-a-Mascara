import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AdminAchievementsPanel } from '../../components/admin/AdminAchievementsPanel'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { formatScheduledDateTime, mesaDisplayName } from '../../lib/mesaSession'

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
 </header>

 <div className="grid auto-rows-fr gap-4 lg:grid-cols-12 lg:items-stretch">
 <div className="lg:col-span-7">
 <AdminAchievementsPanel />
 </div>

 <section className="admin-form-panel flex h-full flex-col lg:col-span-5">
 <p className="font-label-sm text-xs text-secondary uppercase">Mesas ativas para XP e espólios</p>
 {isLoading ? <p className="mt-2 text-sm text-on-surface-variant">Carregando mesas…</p> : null}
 {!isLoading && activeMesas.length === 0 ? (
 <div className="mt-3 space-y-3">
 <p className="text-sm text-on-surface-variant">Nenhuma mesa ativa ou agendada no momento.</p>
 <Link to="/admin/sessions" className="btn-secondary inline-flex text-xs">
 Agendar sessão
 </Link>
 </div>
 ) : (
 <ul className="mt-3 space-y-2.5 text-sm">
 {activeMesas.map((s) => (
 <li
 key={s.id}
 className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/40 bg-surface-container-lowest/40 px-3 py-2.5"
 >
 <div className="min-w-0">
 <p className="truncate font-serif text-on-surface">{mesaDisplayName(s)}</p>
 <p className="text-xs text-on-surface-variant">
 {formatScheduledDateTime(s.scheduledAt)} · {s.status === 'open' ? 'Ao vivo' : 'Agendada'}
 </p>
 </div>
 <Link to={`/admin/mesa/${s.id}`} className="btn-primary shrink-0 text-xs">
 Abrir mesa
 </Link>
 </li>
 ))}
 </ul>
 )}
 </section>
 </div>
 </div>
 )
}
