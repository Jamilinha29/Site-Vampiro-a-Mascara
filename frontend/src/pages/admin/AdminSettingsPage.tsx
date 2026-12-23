import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ProfileMediaSettings } from '../../components/profile/ProfileMediaSettings'
import { ToggleSwitch } from '../../components/ui/ToggleSwitch'
import { api } from '../../services/api'
import { useAuthStore } from '../../stores/authStore'
import type { UserProfile } from '../../types/profile'

function Block({ title, children }: { title: string; children: React.ReactNode }) {
 return (
 <section className="admin-form-panel">
 <h2 className="font-label-sm text-xs text-secondary uppercase">{title}</h2>
 <div className="mt-3">{children}</div>
 </section>
 )
}

function AdminSettingsForm({ profile }: { profile: UserProfile }) {
 const qc = useQueryClient()
 const session = useAuthStore((s) => s.session)
 const updateSession = useAuthStore((s) => s.updateSession)

 const p = profile.preferences
 const [displayName, setDisplayName] = useState(profile.displayName)
 const [handle, setHandle] = useState(profile.handle)
 const [courtTitle, setCourtTitle] = useState(p.courtTitle ?? '')
 const [chronicleSlogan, setChronicleSlogan] = useState(p.chronicleSlogan ?? '')
 const [archiveFocus, setArchiveFocus] = useState(p.archiveFocus ?? '')
 const [defaultRpgTitle, setDefaultRpgTitle] = useState(p.defaultRpgTitle ?? '')
 const [bio, setBio] = useState(p.bio ?? '')
 const [notifySessions, setNotifySessions] = useState(p.notifySessions ?? true)
 const [notifyChronicle, setNotifyChronicle] = useState(p.notifyChronicle ?? true)
 const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null)

 const bioLength = bio.trim().length
 const bioTooLong = bioLength > 500

 const save = useMutation({
 mutationFn: async () => {
 if (bioTooLong) {
 throw new Error('A biografia deve ter no máximo 500 caracteres.')
 }
 const payload: Parameters<typeof api.patchMeSettings>[0] = {
 courtTitle: courtTitle.trim() || null,
 chronicleSlogan: chronicleSlogan.trim() || null,
 archiveFocus: archiveFocus.trim() || null,
 defaultRpgTitle: defaultRpgTitle.trim() || null,
 bio: bio.trim() || null,
 notifySessions,
 notifyChronicle,
 }
 if (displayName.trim() !== profile.displayName) {
 payload.displayName = displayName.trim()
 }
 if (handle.trim() !== profile.handle) {
 payload.handle = handle.trim()
 }
 const updated = await api.patchMeSettings(payload)
 setDisplayName(updated.displayName)
 setHandle(updated.handle)
 if (session && updated.displayName) {
 updateSession({ displayName: updated.displayName })
 }
 },
 onSuccess: () => {
 setFeedback({ text: 'Configurações salvas.', isError: false })
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 void qc.invalidateQueries({ queryKey: ['me-notifications'] })
 },
 onError: (e: Error) => {
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 setFeedback({ text: e.message, isError: true })
 },
 })

 return (
 <div className="w-full space-y-4 pb-10">
 <header>
 <h1 className="font-headline-lg text-2xl text-on-surface">Configurações</h1>
 <p className="mt-1 text-sm text-on-surface-variant">Identidade pública e avisos do painel ADM.</p>
 </header>

 <Block title="Foto de perfil e banner">
 <ProfileMediaSettings avatarUrl={profile.avatarUrl} bannerUrl={profile.bannerUrl} compact />
 </Block>

 <Block title="Identidade da conta e do narrador">
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="field-label">Nome de exibição no login</span>
            <input className="input-feudal" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </label>
          <label className="block">
            <span className="field-label">Nome de usuário @</span>
            <input
              className="input-feudal"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@seu_usuario"
            />
          </label>
          <label className="block">
            <span className="field-label">E-mail de acesso</span>
            <div className="relative">
              <span
                className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[17px] text-text-muted"
                title="Somente leitura"
                aria-hidden="true"
              >
                lock
              </span>
              <input
                className="input-feudal input-feudal--icon cursor-not-allowed bg-bg-inset/60 text-text-secondary opacity-80"
                value={profile.email}
                readOnly
                disabled
              />
            </div>
          </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Título público do narrador
 <input
 className="input-feudal mt-1"
 value={courtTitle}
 onChange={(e) => setCourtTitle(e.target.value)}
 placeholder="Ex.: Príncipe de Sombras de Beladona"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Lema da crônica
 <input
 className="input-feudal mt-1"
 value={chronicleSlogan}
 onChange={(e) => setChronicleSlogan(e.target.value)}
 placeholder="Ex.: O véu entre mundos exige testemunhas."
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Foco do glossário e bestiário
 <input
 className="input-feudal mt-1"
 value={archiveFocus}
 onChange={(e) => setArchiveFocus(e.target.value)}
 placeholder="Ex.: Linhagem Toreador, cultos de sangue…"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 RPG padrão das mesas
 <input
 className="input-feudal mt-1"
 value={defaultRpgTitle}
 onChange={(e) => setDefaultRpgTitle(e.target.value)}
 placeholder="Ex.: Vampiro: A Máscara — Idade das Trevas"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant sm:col-span-2">
 <span className="flex items-center justify-between gap-2">
 <span>Biografia do narrador</span>
 <span className={`font-mono text-[11px] normal-case ${bioTooLong ? 'font-semibold text-error' : 'text-text-muted'}`}>
 {bioLength}/500
 </span>
 </span>
 <textarea
 className={`input-feudal textarea-compact mt-1 ${bioTooLong ? 'border-error/70' : ''}`}
 value={bio}
 onChange={(e) => setBio(e.target.value)}
 placeholder="Estilo de condução, temas preferidos, limites da mesa…"
 aria-invalid={bioTooLong}
 />
 {bioTooLong ? (
 <span className="mt-1 block text-[11px] normal-case text-error">
 Reduza a biografia para até 500 caracteres antes de salvar.
 </span>
 ) : null}
 </label>
 </div>
 </Block>

 <Block title="Operação e avisos">
 <div className="space-y-3 text-sm">
 <ToggleSwitch
 checked={notifySessions}
 onChange={setNotifySessions}
 label="Alertas quando uma mesa abre ou encerra"
 />
 <ToggleSwitch
 checked={notifyChronicle}
 onChange={setNotifyChronicle}
 label="Resumir publicações pendentes de handouts e rascunhos"
 />
 </div>
 </Block>

 <footer className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface px-4 py-3">
 <div className="min-h-[1rem] text-xs">
 {feedback ? (
 <span className={feedback.isError ? 'text-primary' : 'text-[#7ee0b4]'}>{feedback.text}</span>
 ) : (
 <span className="text-text-muted">Alterações sincronizadas com seu perfil público.</span>
 )}
 </div>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={save.isPending || bioTooLong || displayName.trim().length < 2 || handle.trim().length < 3}
 onClick={() => save.mutate()}
 >
 {save.isPending ? 'Salvando…' : 'Salvar configurações'}
 </button>
 </footer>
 </div>
 )
}

export default function AdminSettingsPage() {
 const session = useAuthStore((s) => s.session)
 const { data: profile, isLoading, isError, refetch } = useQuery({
 queryKey: ['me-profile'],
 queryFn: () => api.getMeProfile(),
 enabled: !!session,
 })

 if (isLoading) {
 return <p className="text-sm text-on-surface-variant">Carregando…</p>
 }
 if (isError || !profile) {
 return (
 <div className="card-surface mx-auto max-w-md space-y-3 p-5">
 <p className="text-sm text-primary">Não foi possível carregar as configurações do narrador.</p>
 <button type="button" className="btn-secondary text-xs" onClick={() => void refetch()}>
 Tentar novamente
 </button>
 </div>
 )
 }

 return <AdminSettingsForm key={profile.userId} profile={profile} />
}
