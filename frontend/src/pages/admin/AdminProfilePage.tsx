import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdminAchievementsPanel } from '../../components/admin/AdminAchievementsPanel'
import { AdminCharacterReviews } from '../../components/admin/AdminCharacterReviews'
import { AdminNoticesPanel } from '../../components/admin/AdminNoticesPanel'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { api } from '../../services/api'
import { useToast } from '../../components/ui/useToast'
import { useAuthStore } from '../../stores/authStore'
import { adminQueryKeys } from '../../lib/queryKeys'

function formatMemberSince(iso: string) {
 try {
 return new Date(iso).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
 } catch {
 return '—'
 }
}

export default function AdminProfilePage() {
 const session = useAuthStore((s) => s.session)
 const qc = useQueryClient()
 const { push } = useToast()
 const [validatingStorage, setValidatingStorage] = useState(false)
 const [restorePointName, setRestorePointName] = useState('')
 const [pendingRestoreTarget, setPendingRestoreTarget] = useState<{
 id: string
 name: string
 economicCoherent?: boolean
 coverage?: { included: readonly string[]; excluded: readonly string[] }
 counts?: {
 profiles: number
 characters: number
 sessions: number
 wallets: number
 shopSoldUnits?: number
 workshopOrders?: number
 }
 } | null>(null)
 const [migrationSummary, setMigrationSummary] = useState<{
  totalScanned: number
  updated: number
  draftsUpdated: number
  alreadyUpToDate: number
  errors: number
 } | null>(null)
 const migrateLegacyMutation = useMutation({
  mutationFn: () => api.adminMigrateLegacyCharacters(),
  onSuccess: (summary) => {
   setMigrationSummary(summary)
   void qc.invalidateQueries({ queryKey: ['admin-character-reviews'] })
   void qc.invalidateQueries({ queryKey: ['me-profile'] })
    const draftNote = summary.draftsUpdated > 0 ? ` — ${summary.draftsUpdated} em rascunho ou revisão` : ''
   push(
     summary.updated > 0
      ? `${summary.updated} fichas atualizadas com sucesso${draftNote}, ${summary.errors} erros.`
      : `Todas as ${summary.totalScanned} fichas da campanha já estavam atualizadas — ${summary.errors} erros.`,
    summary.errors > 0 ? 'error' : 'success',
   )
  },
  onError: (err: Error) => push(err.message || 'Falha ao atualizar fichas antigas.', 'error'),
 })
 const { data: profile, isLoading, isError, refetch } = useQuery({
 queryKey: ['me-profile'],
 queryFn: () => api.getMeProfile(),
 enabled: !!session,
 })
 const { data: restorePoints = [] } = useQuery({
 queryKey: ['admin-restore-points'],
 queryFn: () => api.adminListRestorePoints(),
 enabled: profile?.role === 'admin',
 })
 const createRestorePointMutation = useMutation({
 mutationFn: (name: string) => api.adminCreateRestorePoint(name),
 onSuccess: (created) => {
 setRestorePointName('')
 void qc.invalidateQueries({ queryKey: ['admin-restore-points'] })
 push(`Ponto de restauração "${created.name}" criado no servidor.`, 'success')
 },
 onError: (err: Error) => push(err.message || 'Falha ao criar ponto de restauração.', 'error'),
 })
 const applyRestorePointMutation = useMutation({
 mutationFn: (id: string) => api.adminRestoreVisualPoint(id),
 onSuccess: (report) => {
 setPendingRestoreTarget(null)
 push(
 `Ponto "${report.name}" restaurado: ${report.characters} fichas, ${report.sessions} mesas e ${report.wallets} carteiras.`,
 'success',
 )
 void qc.invalidateQueries()
 },
 onError: (err: Error) => {
 setPendingRestoreTarget(null)
 push(err.message || 'Falha ao restaurar ponto.', 'error')
 },
 })
 const deleteRestorePointMutation = useMutation({
 mutationFn: (id: string) => api.adminDeleteRestorePoint(id),
 onSuccess: () => {
 void qc.invalidateQueries({ queryKey: ['admin-restore-points'] })
 push('Ponto de restauração removido.', 'info')
 },
 onError: (err: Error) => push(err.message || 'Falha ao remover ponto.', 'error'),
 })
 const { data: activity } = useQuery({
 queryKey: adminQueryKeys.mesaActivity,
 queryFn: () => api.adminMesaActivityStats(),
 })
 const { data: scheduled = [] } = useQuery({
 queryKey: adminQueryKeys.scheduledSessions,
 queryFn: () => api.adminListScheduledSessions(),
 })
 if (isLoading) {
 return <p className="text-sm text-on-surface-variant">Abrindo registro do mestre…</p>
 }
 if (isError || !profile) {
 return (
 <div className="card-surface space-y-3 p-5">
 <p className="text-sm text-primary">Não foi possível carregar o perfil do mestre.</p>
 <button type="button" className="btn-secondary text-xs" onClick={() => void refetch()}>
 Tentar novamente
 </button>
 </div>
 )
 }

 const prefs = profile.preferences
 const mesasTotal = scheduled.length
 const mesasOpen = scheduled.filter((s) => s.status === 'open').length

 return (
 <div className="space-y-4 pb-4">
 <section className="overflow-hidden rounded-lg border border-outline-variant/50 bg-surface-container shadow-lg">
 <div className="relative h-28 sm:h-32">
 {profile.bannerUrl ? (
 <img src={profile.bannerUrl} alt="" className="h-full w-full object-cover" />
 ) : (
 <div className="h-full bg-gradient-to-br from-[#1a0f14] via-surface-container-high to-[#0f1218]" />
 )}
 <div className="absolute inset-0 bg-gradient-to-t from-background/80 via-background/15 to-transparent" />
 </div>

 <div className="flex flex-col gap-4 px-4 pb-5 sm:flex-row sm:items-start sm:px-6">
 <div className="-mt-12 relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border-4 border-primary/80 bg-surface-container-high shadow-xl sm:-mt-14 sm:h-28 sm:w-28">
 {profile.avatarUrl ? (
 <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" />
 ) : (
 <span className="material-symbols-outlined text-4xl text-outline" aria-hidden="true">
 theater_comedy
 </span>
 )}
 </div>
 <div className="min-w-0 flex-1 pt-1 sm:pt-3">
 <p className="font-label-sm text-[0.65rem] tracking-[0.25em] text-secondary uppercase">Mestre da Crônica</p>
 <h1 className="font-headline-lg mt-0.5 break-words text-2xl text-on-surface sm:text-3xl">
 {prefs.courtTitle?.trim() || profile.displayName}
 </h1>
 {prefs.chronicleSlogan?.trim() ? (
 <p className="mt-1 max-w-2xl font-serif text-sm text-on-surface-variant">{prefs.chronicleSlogan}</p>
 ) : null}
 <p className="mt-2 text-sm text-secondary">{profile.handle}</p>
 <p className="break-all text-xs text-on-surface-variant">{profile.email}</p>
 <div className="mt-2 flex flex-wrap items-center gap-2">
 <span className="rounded-full border border-secondary/40 bg-secondary/10 px-2 py-0.5 text-[10px] tracking-wide text-secondary uppercase">
 Mestre de mesa
 </span>
 {profile.publicId ? (
 <button
 type="button"
 className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant/60 bg-surface-container-lowest/70 px-2.5 py-0.5 font-mono text-[11px] text-on-surface transition hover:border-secondary/60"
 title="Clique para copiar seu Código ID de amigo"
 onClick={() => {
 void navigator.clipboard?.writeText(profile.publicId!).then(
 () => push('Código ID copiado.', 'success'),
 () => push(`Código ID: ${profile.publicId}`, 'info'),
 )
 }}
 >
 <span className="text-[10px] font-sans uppercase text-secondary">ID:</span>
 <span>{profile.publicId}</span>
 </button>
 ) : null}
 </div>
 </div>
 </div>
 </section>

 <section className="card-surface flex flex-col items-stretch justify-between gap-3 p-4 sm:flex-row sm:items-center">
  <div className="min-w-0 flex-1 space-y-1">
   <h2 className="font-label-sm text-xs text-secondary uppercase">
    Migração Automática de Fichas Antigas (Valdombra 1242)
   </h2>
   <p className="text-xs leading-relaxed text-on-surface-variant">
    Atualiza em lote todas as fichas antigas da campanha — incluindo fichas aprovadas, em rascunho e fichas que voltaram para revisão — preservando todos os dados salvos.
   </p>
   {migrationSummary ? (
    <p className="pt-1 text-xs font-medium text-on-surface">
     Resultado: {migrationSummary.updated} fichas atualizadas com sucesso
     {migrationSummary.draftsUpdated > 0 ? ` (${migrationSummary.draftsUpdated} em rascunho ou revisão)` : ''} ·{' '}
     {migrationSummary.alreadyUpToDate} já atualizadas · {migrationSummary.errors}{' '}
     {migrationSummary.errors === 1 ? 'erro' : 'erros'}.
    </p>
   ) : null}
  </div>
  <button
   type="button"
   className="btn-secondary w-full text-center text-xs sm:w-auto sm:shrink-0"
   disabled={migrateLegacyMutation.isPending}
   onClick={() => migrateLegacyMutation.mutate()}
  >
   {migrateLegacyMutation.isPending ? 'Atualizando fichas…' : 'Atualizar Fichas Antigas da Campanha'}
  </button>
 </section>

 {profile.role === 'admin' ? (
 <section className="card-surface space-y-4 p-5">
 <div className="flex flex-wrap items-start justify-between gap-2">
 <div>
 <h2 className="font-label-sm text-xs text-secondary uppercase">
 Pontos de Restauração da Campanha
 </h2>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 Salve e restaure marcos completos da campanha diretamente no servidor, com confirmação visual.
 </p>
 </div>
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={validatingStorage}
 onClick={() => {
 if (validatingStorage) return
 setValidatingStorage(true)
 void api
 .adminValidateStorage()
 .then((report) => {
 push(
 `Storage: ${report.reachable} referências ok, ${report.needsManualCheck} para checar no painel. ${report.note}`,
 'success',
 )
 })
 .catch((err: Error) => push(err.message || 'Falha ao validar referências.', 'error'))
 .finally(() => setValidatingStorage(false))
 }}
 >
 {validatingStorage ? 'Validando…' : 'Validar referências de mídia'}
 </button>
 </div>

 <form
 className="inline-form-row sm:items-end"
 onSubmit={(e) => {
 e.preventDefault()
 const name = restorePointName.trim()
 if (name.length < 2) return
 createRestorePointMutation.mutate(name)
 }}
 >
 <label className="min-w-[14rem] flex-1 text-xs uppercase text-on-surface-variant">
 Nome do ponto de restauração
 <input
 className="input-feudal mt-1 w-full text-sm normal-case"
 placeholder="Ex.: Antes do Cerco de Morvain"
 value={restorePointName}
 onChange={(e) => setRestorePointName(e.target.value)}
 />
 </label>
 <button
 type="submit"
 className="btn-primary shrink-0 whitespace-nowrap text-xs sm:self-end"
 disabled={restorePointName.trim().length < 2 || createRestorePointMutation.isPending}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">history</span>
 {createRestorePointMutation.isPending ? 'Salvando…' : 'Criar Ponto de Restauração'}
 </button>
 </form>

 {restorePoints.length === 0 ? (
 <p className="text-xs text-on-surface-variant">
 Nenhum ponto de restauração criado ainda. Crie um antes de grandes eventos da crônica.
 </p>
 ) : (
 <div className="overflow-x-auto rounded border border-outline-variant/35">
 <table className="w-full text-left text-xs">
 <thead className="border-b border-outline-variant/30 bg-surface-container-low/60 text-[10px] uppercase text-on-surface-variant">
 <tr>
 <th className="px-3 py-2">Nome</th>
 <th className="px-3 py-2">Data</th>
 <th className="px-3 py-2">Resumo</th>
 <th className="px-3 py-2 text-right">Ações</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-outline-variant/25">
 {restorePoints.map((rp) => (
 <tr key={rp.id}>
 <td className="px-3 py-2 font-serif text-sm text-on-surface">{rp.name}</td>
 <td className="px-3 py-2 text-on-surface-variant">
 {new Date(rp.createdAt).toLocaleString('pt-BR')}
 </td>
 <td className="px-3 py-2 text-on-surface-variant">
 {rp.counts.characters} fichas · {rp.counts.sessions} mesas · {rp.counts.wallets} carteiras
 {typeof rp.counts.workshopOrders === 'number' ? ` · ${rp.counts.workshopOrders} pedidos` : ''}
 {rp.economicCoherent === false ? (
 <span className="ml-1.5 inline-block rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] text-warning">
 Legado incompleto
 </span>
 ) : null}
 </td>
 <td className="px-3 py-2 text-right">
 <div className="inline-flex items-center gap-1.5">
 <button
 type="button"
 className="btn-primary px-2.5 py-1 text-[11px]"
 disabled={applyRestorePointMutation.isPending || rp.economicCoherent === false}
 title={
 rp.economicCoherent === false
 ? 'Ponto legado sem estoque da loja e pedidos da oficina — bloqueado para evitar divergência econômica.'
 : 'Restaurar ponto completo da campanha'
 }
 onClick={() =>
 setPendingRestoreTarget({
 id: rp.id,
 name: rp.name,
 economicCoherent: rp.economicCoherent,
 coverage: rp.coverage,
 counts: rp.counts,
 })
 }
 >
 Restaurar
 </button>
 <button
 type="button"
 className="btn-secondary px-2 py-1 text-[11px]"
 disabled={deleteRestorePointMutation.isPending}
 onClick={() => deleteRestorePointMutation.mutate(rp.id)}
 >
 Remover
 </button>
 </div>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )}
 </section>
 ) : null}

 <div className="grid auto-rows-fr gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
 {[
 { label: 'Mesas registradas', value: mesasTotal },
 { label: 'Mesas ao vivo', value: mesasOpen },
 { label: 'Horas no mês', value: activity?.month.hoursActive ?? '—' },
 { label: 'Atos encerrados no mês', value: activity?.month.actsClosed ?? '—' },
 ].map((m) => (
 <div key={m.label} className="card-surface flex h-full flex-col justify-center p-4 text-center">
 <p className="text-[0.65rem] uppercase text-on-surface-variant">{m.label}</p>
 <p className="mt-1 font-serif text-2xl text-secondary">{m.value}</p>
 </div>
 ))}
 </div>

 <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
 <section className="card-surface flex flex-col p-5">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Domínio narrativo</h2>
 <dl className="mt-3 space-y-3 text-sm">
 <div>
 <dt className="text-[0.65rem] uppercase text-on-surface-variant">Foco do acervo</dt>
 <dd className="text-on-surface">{prefs.archiveFocus?.trim() || '—'}</dd>
 </div>
 <div>
 <dt className="text-[0.65rem] uppercase text-on-surface-variant">RPG padrão das mesas</dt>
 <dd className="text-on-surface">{prefs.defaultRpgTitle?.trim() || '—'}</dd>
 </div>
 <div>
 <dt className="text-[0.65rem] uppercase text-on-surface-variant">Membro desde</dt>
 <dd className="text-on-surface">{formatMemberSince(profile.memberSince)}</dd>
 </div>
 </dl>
 </section>

 <section className="card-surface flex flex-col p-5">
 <h2 className="font-label-sm text-xs text-secondary uppercase">Juramento</h2>
 {prefs.bio?.trim() ? (
 <p className="mt-3 whitespace-pre-wrap font-serif text-sm leading-relaxed text-on-surface-variant">{prefs.bio}</p>
 ) : (
 <p className="mt-3 text-sm text-on-surface-variant">
 Título, lema e biografia podem ser definidos em Configurações no menu lateral.
 </p>
 )}
 </section>
 </div>

 <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-3">
 <AdminCharacterReviews />
 <AdminNoticesPanel />
 <AdminAchievementsPanel />
 </div>
 <ConfirmDialog
 open={pendingRestoreTarget !== null}
 title="Restaurar ponto da campanha"
 description={
 pendingRestoreTarget
 ? `Restaurar "${pendingRestoreTarget.name}" substitui o estado atual pelos conjuntos salvos: ${(
 pendingRestoreTarget.coverage?.included ?? [
 'Perfis, fichas, inventários, mesas, materiais, carteiras, estoque da loja, pedidos da oficina, regras e quadro',
 ]
 ).join('; ')}. Não entram nesta restauração (exigem backup de desastre separado): ${(
 pendingRestoreTarget.coverage?.excluded ?? [
 'Arquivos binários no Storage e identidades do Supabase Auth',
 ]
 ).join('; ')}. Deseja continuar?`
 : ''
 }
 confirmLabel="Confirmar restauração"
 busy={applyRestorePointMutation.isPending}
 onCancel={() => setPendingRestoreTarget(null)}
 onConfirm={() => {
 if (!pendingRestoreTarget || applyRestorePointMutation.isPending) return
 applyRestorePointMutation.mutate(pendingRestoreTarget.id)
 }}
 />
 </div>
 )
}
