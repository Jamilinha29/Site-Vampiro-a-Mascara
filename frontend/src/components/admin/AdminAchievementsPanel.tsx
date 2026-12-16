import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { playerQueryKeys } from '../../lib/queryKeys'
import { api } from '../../services/api'
import { useAuthStore } from '../../stores/authStore'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/EmptyState'
import { useToast } from '../ui/useToast'

export function AdminAchievementsPanel() {
 const authRole = useAuthStore((s) => s.session?.role)
 const [title, setTitle] = useState('')
 const [description, setDescription] = useState('')
 const [howToEarn, setHowToEarn] = useState('')
 const [grantEmail, setGrantEmail] = useState<Record<string, string>>({})
 const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null)
 const qc = useQueryClient()
 const { push } = useToast()

 const { data: achievements = [] } = useQuery({
 queryKey: ['admin-achievements'],
 queryFn: () => api.adminListAchievements(),
 })
 const { data: court } = useQuery({
 queryKey: ['admin-court-players'],
 queryFn: () => api.adminCourtPlayers(),
 })

 const create = useMutation({
 mutationFn: () => api.adminCreateAchievement({ title, description, howToEarn }),
 onSuccess: () => {
 setTitle('')
 setDescription('')
 setHowToEarn('')
 push('Conquista criada.', 'success')
 void qc.invalidateQueries({ queryKey: ['admin-achievements'] })
 void qc.invalidateQueries({ queryKey: ['achievement-mural'] })
 },
 onError: (e: Error) => push(e.message, 'error'),
 })
 const remove = useMutation({
 mutationFn: (id: string) => api.adminDeleteAchievement(id),
 onSuccess: () => {
 push('Conquista removida.', 'info')
 void qc.invalidateQueries({ queryKey: ['admin-achievements'] })
 void qc.invalidateQueries({ queryKey: ['achievement-mural'] })
 },
 onError: (e: Error) => push(e.message, 'error'),
 })
 const grant = useMutation({
 mutationFn: ({ id, email }: { id: string; email: string }) => api.adminGrantAchievement(id, email),
 onSuccess: () => {
 push('Conquista concedida ao jogador.', 'success')
 void qc.invalidateQueries({ queryKey: ['achievement-mural'] })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.notifications })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.notificationsUnread })
 },
 onError: (e: Error) => push(e.message, 'error'),
 })

 const friends = court?.friends ?? []
 const rosterOptions = authRole === 'admin' ? (court?.roster ?? friends) : friends

 return (
 <section id="conquistas" className="admin-form-panel flex h-full flex-col">
 <p className="font-label-sm text-xs text-secondary uppercase">Conquistas</p>
 <label className="mt-1 block text-xs uppercase text-on-surface-variant">
 Título
 <input className="input-feudal mt-1" value={title} onChange={(e) => setTitle(e.target.value)} />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Descrição
 <input className="input-feudal mt-1" value={description} onChange={(e) => setDescription(e.target.value)} />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Como deve ser conquistada
 <textarea className="input-feudal textarea-compact mt-1" value={howToEarn} onChange={(e) => setHowToEarn(e.target.value)} />
 </label>
 <div className="pt-1">
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={create.isPending || title.trim().length < 2 || howToEarn.trim().length < 4}
 onClick={() => create.mutate()}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">military_tech</span>
 Criar conquista
 </button>
 </div>
 <ul className="mt-2 max-h-72 flex-1 space-y-3 overflow-y-auto">
 {achievements.length === 0 ? (
 <li>
 <EmptyState
 compact
 icon="military_tech"
 title="Nenhuma conquista criada ainda"
 description="Preencha os campos acima para registrar a primeira conquista."
 />
 </li>
 ) : null}
 {achievements.map((item) => (
 <li key={item.id} className="rounded border border-outline-variant/40 p-3">
 <p className="font-serif text-on-surface">{item.title}</p>
 {item.description ? <p className="mt-1 text-xs text-on-surface-variant">{item.description}</p> : null}
 <p className="mt-1 text-xs text-secondary">Como conquistar · {item.howToEarn}</p>
 <div className="mt-2 flex flex-wrap items-end gap-2">
 <select
 className="input-feudal min-w-[10rem] flex-1 py-2 text-sm normal-case"
 value={grantEmail[item.id] ?? ''}
 onChange={(e) => setGrantEmail((prev) => ({ ...prev, [item.id]: e.target.value }))}
 aria-label={`Jogador para ${item.title}`}
 >
 <option value="">Selecionar jogador…</option>
 {rosterOptions.map((person) => {
 const target = person.id || person.handle || person.email || person.displayName
 return (
 <option key={target} value={target}>
 {person.displayName} · {person.handle}
 </option>
 )
 })}
 </select>
 <button
 type="button"
 className="btn-primary"
 disabled={!grantEmail[item.id] || grant.isPending}
 onClick={() => grant.mutate({ id: item.id, email: grantEmail[item.id] })}
 >
 Marcar
 </button>
 <button
 type="button"
 className="btn-ghost-danger"
 disabled={remove.isPending}
 onClick={() => setConfirmDelete({ id: item.id, title: item.title })}
 >
 Apagar
 </button>
 </div>
 </li>
 ))}
 </ul>
 <ConfirmDialog
 open={Boolean(confirmDelete)}
 title="Apagar conquista?"
 description={
 confirmDelete
 ? `A conquista “${confirmDelete.title}” será removida permanentemente do mural.`
 : ''
 }
 confirmLabel="Apagar"
 busy={remove.isPending}
 onCancel={() => setConfirmDelete(null)}
 onConfirm={() => {
 if (!confirmDelete) return
 const id = confirmDelete.id
 setConfirmDelete(null)
 remove.mutate(id)
 }}
 />
 </section>
 )
}
