import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ProfileMediaSettings } from '../../components/profile/ProfileMediaSettings'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ToggleSwitch } from '../../components/ui/ToggleSwitch'
import {
 fetchCompletePersonalData,
 triggerPersonalDataJsonDownload,
 triggerPersonalDataSummaryTxtDownload,
} from '../../lib/exportPersonalData'
import { formatSpeciesDisplay } from '../../lib/characterSheetKind'
import { api } from '../../services/api'
import { useAuthStore } from '../../stores/authStore'
import type { UserProfile } from '../../types/profile'

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
 return (
 <section className="card-surface p-4 sm:p-5">
 <h2 className="font-label-sm text-xs text-secondary uppercase">{title}</h2>
 <div className="mt-3">{children}</div>
 </section>
 )
}

function PlayerSettingsForm({ profile }: { profile: UserProfile }) {
 const qc = useQueryClient()
 const navigate = useNavigate()
 const session = useAuthStore((s) => s.session)
 const updateSession = useAuthStore((s) => s.updateSession)
 const logout = useAuthStore((s) => s.logout)

 const [displayName, setDisplayName] = useState(profile.displayName)
 const [handle, setHandle] = useState(profile.handle)
 const [fiefOrigin, setFiefOrigin] = useState(profile.preferences.fiefOrigin ?? '')
 const [narrativePreference, setNarrativePreference] = useState(profile.preferences.narrativePreference ?? '')
 const [bio, setBio] = useState(profile.preferences.bio ?? '')
 const [visibility, setVisibility] = useState<UserProfile['preferences']['visibility']>(
 profile.preferences.visibility ?? 'private',
 )
 const [notifySessions, setNotifySessions] = useState(profile.preferences.notifySessions ?? true)
 const [notifyChronicle, setNotifyChronicle] = useState(profile.preferences.notifyChronicle ?? true)
 const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null)
 const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
 const [visitorPreviewOpen, setVisitorPreviewOpen] = useState(false)
 const [visitorRelation, setVisitorRelation] = useState<'stranger' | 'court'>('stranger')

 const bioLength = bio.length
 const bioTooLong = bioLength > 500
 const formInvalidReason =
 displayName.trim().length < 2
 ? 'O nome de exibição precisa ter ao menos 2 caracteres.'
 : handle.trim().length < 3
 ? 'O @usuário precisa ter ao menos 3 caracteres.'
 : bioTooLong
 ? `A biografia excedeu o limite de 500 caracteres (${bioLength}/500).`
 : null

 const exportData = useMutation({
 mutationFn: async (format: 'complete' | 'summary') => {
 const payload = await fetchCompletePersonalData()
 if (format === 'complete') {
 return { filename: triggerPersonalDataJsonDownload(payload), format }
 }
 return { filename: triggerPersonalDataSummaryTxtDownload(payload, profile), format }
 },
 onSuccess: ({ filename, format }) => {
 setFeedback({
 text:
 format === 'complete'
 ? `Pacote integral autorizado exportado em ${filename}.`
 : `Resumo legível exportado em ${filename}.`,
 isError: false,
 })
 },
 onError: (e: Error) => setFeedback({ text: e.message || 'Falha ao exportar dados.', isError: true }),
 })

 const deleteAccount = useMutation({
 mutationFn: () => api.deleteMyAccount(),
 onSuccess: () => {
 setConfirmDeleteOpen(false)
 logout()
 navigate('/', { replace: true })
 },
 onError: (e: Error) => {
 setConfirmDeleteOpen(false)
 setFeedback({ text: e.message || 'Não foi possível excluir a conta.', isError: true })
 },
 })

 const saveAccount = useMutation({
 mutationFn: async () => {
 // R17: valida todo o formulário antes de enviar qualquer alteração e salva em uma única gravação atômica
 if (formInvalidReason) {
 throw new Error(formInvalidReason)
 }
 const payload: Parameters<typeof api.patchMeSettings>[0] = {
 fiefOrigin: fiefOrigin.trim() || null,
 narrativePreference: narrativePreference.trim() || null,
 bio: bio.trim() || null,
 visibility,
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
 return updated
 },
 onSuccess: async () => {
 setFeedback({ text: 'Configurações salvas em conjunto.', isError: false })
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 void qc.invalidateQueries({ queryKey: ['me-notifications'] })
 },
 onError: (e: Error) => {
 void qc.invalidateQueries({ queryKey: ['me-profile'] })
 setFeedback({ text: e.message, isError: true })
 },
 })

 const visitorCanSeeProfile =
 visibility === 'open' || (visibility === 'court' && visitorRelation === 'court')
 const primaryChar = profile.characters.find((c) => c.isPrimary) ?? profile.characters[0] ?? null

 return (
 <div className="w-full space-y-4 pb-10">
 <header className="flex flex-wrap items-end justify-between gap-3">
 <div>
 <h1 className="font-headline-lg text-2xl text-on-surface">Configurações</h1>
 <p className="mt-1 text-sm text-on-surface-variant">
 Aparência, identidade, preferências narrativas e privacidade da conta.
 </p>
 </div>
 <div className="flex flex-wrap gap-2">
 <Link to="/user/profile" className="btn-secondary text-xs">
 Meu perfil
 </Link>
 <button
 type="button"
 className="btn-secondary text-xs"
 aria-expanded={visitorPreviewOpen}
 onClick={() => setVisitorPreviewOpen((v) => !v)}
 >
 {visitorPreviewOpen ? 'Fechar prévia de visitante' : 'Prévia de visitante'}
 </button>
 </div>
 </header>

 {visitorPreviewOpen ? (
 <SettingsSection title="Prévia de visitante (sem dados internos ou e-mail)">
 <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
 <p className="text-xs text-on-surface-variant">
 Simulação fiel da projeção pública para a visibilidade atual:{' '}
 <strong className="text-on-surface">
 {visibility === 'private' ? 'Privado' : visibility === 'court' ? 'Corte' : 'Aberto'}
 </strong>
 .
 </p>
 <div className="flex flex-wrap items-center gap-1.5">
 <button
 type="button"
 className={`tab-feudal px-2.5 py-1 text-[11px] ${visitorRelation === 'stranger' ? 'tab-feudal--active' : ''}`}
 onClick={() => setVisitorRelation('stranger')}
 >
 Visitante externo
 </button>
 <button
 type="button"
 className={`tab-feudal px-2.5 py-1 text-[11px] ${visitorRelation === 'court' ? 'tab-feudal--active' : ''}`}
 onClick={() => setVisitorRelation('court')}
 >
 Membro da corte / amigo
 </button>
 <Link to="/user/profile?preview=visitor" className="btn-secondary px-2.5 py-1 text-[11px]">
 Abrir perfil como visitante
 </Link>
 </div>
 </div>
 {visitorCanSeeProfile ? (
 <div className="rounded-lg border border-outline-variant/40 bg-bg-inset/60 p-4 text-sm">
 <p className="font-serif text-base text-on-surface">{displayName.trim() || profile.displayName}</p>
 <p className="text-xs text-secondary">{handle.trim() || profile.handle}</p>
 <p className="mt-2 text-xs text-on-surface-variant">
 {bio.trim() || 'Sem biografia pública informada.'}
 </p>
 {primaryChar ? (
 <p className="mt-2 text-xs text-on-surface-variant">
 Personagem em destaque: <strong className="text-on-surface">{primaryChar.name}</strong> ·{' '}
 {formatSpeciesDisplay(primaryChar.species, primaryChar.identity?.otherSpeciesType)}
 {primaryChar.clan ? ` · ${primaryChar.clan}` : ''} · Nível {primaryChar.level}
 </p>
 ) : null}
 <p className="mt-2 text-[11px] text-text-muted">
 E-mail de acesso, configurações privadas e identificadores internos nunca são exibidos a visitantes.
 </p>
 </div>
 ) : (
 <div className="rounded-lg border border-outline-variant/40 bg-bg-inset/60 p-4 text-xs text-on-surface-variant">
 {visibility === 'private'
 ? 'Com o perfil Privado, visitantes recebem acesso restrito (403) e não veem dados da sua conta.'
 : 'Com a visibilidade Corte, visitantes fora das suas alianças/mesas não veem seu perfil.'}
 </div>
 )}
 </SettingsSection>
 ) : null}

 <SettingsSection title="Foto de perfil e banner">
 <ProfileMediaSettings avatarUrl={profile.avatarUrl} bannerUrl={profile.bannerUrl} />
 </SettingsSection>

 <SettingsSection title="Identidade da conta">
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="field-label">Nome de exibição</span>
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
 <label className="block text-xs uppercase text-on-surface-variant sm:col-span-2">
 <span className="flex items-center justify-between gap-2">
 <span>Biografia do jogador</span>
 <span className={`font-mono text-[11px] normal-case ${bioTooLong ? 'font-semibold text-error' : 'text-text-muted'}`}>
 {bioLength}/500
 </span>
 </span>
 <textarea
 className={`input-feudal mt-1 min-h-20 ${bioTooLong ? 'border-error/70' : ''}`}
 value={bio}
 onChange={(e) => setBio(e.target.value)}
 placeholder="Linhas sobre seu estilo de jogo, juramentos ou linhagem…"
 aria-invalid={bioTooLong}
 />
 {bioTooLong ? (
 <span className="mt-1 block text-[11px] normal-case text-error">
 Reduza a biografia para até 500 caracteres antes de salvar.
 </span>
 ) : null}
 </label>
 </div>
 </SettingsSection>

 <SettingsSection title="Preferências de jogo">
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="block text-xs uppercase text-on-surface-variant">
 Feudo de origem
 <input
 className="input-feudal mt-1"
 value={fiefOrigin}
 onChange={(e) => setFiefOrigin(e.target.value)}
 placeholder="Ex.: Corte de Lisboa"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Estilo narrativo preferido
 <input
 className="input-feudal mt-1"
 value={narrativePreference}
 onChange={(e) => setNarrativePreference(e.target.value)}
 placeholder="Ex.: Intriga política, horror gótico…"
 />
 </label>
 </div>
 </SettingsSection>

 <SettingsSection title="Privacidade e avisos">
 <label className="block text-xs uppercase text-on-surface-variant">
 Visibilidade do perfil
 <select
 className="input-feudal mt-1 normal-case"
 value={visibility}
 onChange={(e) => setVisibility(e.target.value as UserProfile['preferences']['visibility'])}
 >
 <option value="private">Privado — só você</option>
 <option value="court">Corte — jogadores da mesa</option>
 <option value="open">Aberto — perfil visível na corte</option>
 </select>
 </label>
 <div className="mt-3 space-y-3 text-sm">
 <ToggleSwitch
 checked={notifySessions}
 onChange={setNotifySessions}
 label="Sino no aplicativo: lembrar sessões agendadas e códigos da mesa"
 />
 <ToggleSwitch
 checked={notifyChronicle}
 onChange={setNotifyChronicle}
 label="Sino no aplicativo: novidades da crônica e handouts publicados"
 />
 </div>
 <p className="mt-2 text-xs text-on-surface-variant">
 Estes controles filtram imediatamente os avisos exibidos no sino e a contagem de não lidos. Envios por e-mail dependem da configuração do servidor em produção.
 </p>
 </SettingsSection>

 <SettingsSection title="Conta">
 <p className="text-sm text-on-surface-variant">
 Papel na mesa: <strong className="text-on-surface">Jogador</strong>
 {profile.role !== 'player' ? ' · esta conta também acessa o painel do mestre' : ''}
 </p>
 <div className="mt-3 flex flex-wrap gap-2">
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => navigate('/auth/recover')}
 >
 Redefinir senha
 </button>
 <button
 type="button"
 className="btn-ghost-danger text-xs"
 onClick={() => {
 logout()
 navigate('/auth/login')
 }}
 >
 Sair da conta
 </button>
 </div>
 </SettingsSection>

 <footer className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface px-4 py-3">
 <div className="min-h-[1rem] text-xs">
 {feedback ? (
 <span className={feedback.isError ? 'text-primary' : 'text-[#7ee0b4]'}>{feedback.text}</span>
 ) : (
 <span className="text-text-muted">Salve para aplicar alterações de identidade e avisos.</span>
 )}
 </div>
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={saveAccount.isPending || Boolean(formInvalidReason)}
 onClick={() => saveAccount.mutate()}
 >
 {saveAccount.isPending ? 'Salvando…' : 'Salvar configurações'}
 </button>
 </footer>

      <SettingsSection title="Privacidade e dados pessoais — LGPD">
        <p className="text-sm text-on-surface-variant">
          Exercite seus direitos garantidos pela Lei Geral de Proteção de Dados — Lei nº 13.709 de 2018: exporte uma cópia
          completa dos seus dados ou solicite a eliminação definitiva da conta.
        </p>
 <div className="mt-3 flex flex-wrap gap-2">
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={exportData.isPending}
 onClick={() => exportData.mutate('complete')}
 >
 {exportData.isPending ? 'Gerando pacote…' : 'Baixar dados completos (LGPD)'}
 </button>
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={exportData.isPending}
 onClick={() => exportData.mutate('summary')}
 >
 {exportData.isPending ? 'Gerando resumo…' : 'Baixar resumo (TXT)'}
 </button>
 <button
 type="button"
 className="rounded border border-primary/50 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-50"
 disabled={deleteAccount.isPending}
 onClick={() => setConfirmDeleteOpen(true)}
 >
 {deleteAccount.isPending ? 'Excluindo…' : 'Excluir minha conta'}
 </button>
 </div>
 <p className="mt-3 text-xs text-on-surface-variant">
 Documentos vigentes:{' '}
 <Link to="/privacidade" className="text-secondary underline">
 Política de Privacidade
 </Link>{' '}
 ·{' '}
 <Link to="/termos" className="text-secondary underline">
 Termos de Uso
 </Link>
 </p>
 </SettingsSection>

 <ConfirmDialog
 open={confirmDeleteOpen}
 title="Excluir conta definitivamente?"
 description="Esta ação é irreversível: seu perfil, fichas, revisões, carteira, alianças, mídias e acesso serão apagados permanentemente."
 confirmLabel="Excluir minha conta"
 cancelLabel="Cancelar"
 tone="danger"
 busy={deleteAccount.isPending}
 onCancel={() => setConfirmDeleteOpen(false)}
 onConfirm={() => deleteAccount.mutate()}
 />
 </div>
 )
}

export default function SettingsPage() {
 const session = useAuthStore((s) => s.session)
 const { data: profile, isLoading, isError, refetch } = useQuery({
 queryKey: ['me-profile'],
 queryFn: () => api.getMeProfile(),
 enabled: !!session,
 })

 if (isLoading) {
 return <p className="text-sm text-on-surface-variant">Carregando configurações…</p>
 }
 if (isError || !profile) {
 return (
 <div className="card-surface mx-auto max-w-md space-y-3 p-5">
 <p className="text-sm text-primary">Não foi possível carregar suas configurações.</p>
 <button type="button" className="btn-secondary text-xs" onClick={() => void refetch()}>
 Tentar novamente
 </button>
 </div>
 )
 }

 return <PlayerSettingsForm key={profile.userId} profile={profile} />
}
