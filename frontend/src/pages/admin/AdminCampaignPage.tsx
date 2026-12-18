import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminQueryKeys, playerQueryKeys } from '../../lib/queryKeys'
import { api, type CampaignRules } from '../../services/api'
import { useAuthStore } from '../../stores/authStore'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ToggleSwitch } from '../../components/ui/ToggleSwitch'
import { useToast } from '../../components/ui/useToast'
import { COMBAT_TURN_ORDER_MODES, type CombatTurnOrderMode } from '../../lib/valdombraRules'

const kinds = [
 { id: 'mystery', label: 'Mistério' },
 { id: 'mission', label: 'Missão' },
 { id: 'npc', label: 'NPC' },
 { id: 'place', label: 'Local' },
 { id: 'pending', label: 'Pendência' },
] as const

const kindLabelMap: Record<string, string> = {
 mystery: 'Mistério',
 mission: 'Missão',
 npc: 'NPC',
 place: 'Local',
 pending: 'Pendência',
}

const statusLabelMap: Record<string, string> = {
 pending: 'Pendente',
 proposed: 'Proposto',
 confirmed: 'Confirmado',
}

const OPTIONAL_GROUPS = [
 'Social',
 'Ferimentos',
 'Sobrenatural',
 'Cansaço',
 'Mentais',
 'Benefícios',
 'Posição',
 'Movimento',
 'Suprimentos',
 'Posses',
 'Vínculos',
 'Influência',
 'Necessidades',
 'Exposição',
 'Aflições',
 'Restrições',
] as const

function CampaignRulesCard({
 rules,
 canEdit,
 onAffected,
}: {
 rules?: CampaignRules
 canEdit: boolean
 onAffected: (rows: Array<{ name: string; reason: string }>) => void
}) {
 const { push } = useToast()
 const queryClient = useQueryClient()
 const [maxLevel, setMaxLevel] = useState(rules?.maxLevel ?? 20)
 const [subclassLevel, setSubclassLevel] = useState(rules?.subclassLevel ?? 5)
 const [secondarySubclassLevel, setSecondarySubclassLevel] = useState(rules?.secondarySubclassLevel ?? 10)
 const [startingXp, setStartingXp] = useState(rules?.startingXp ?? 0)
 const [shopBudgetCopper, setShopBudgetCopper] = useState(rules?.shopBudgetCopper ?? 0)
 const [era, setEra] = useState<NonNullable<CampaignRules['era']>>(
 rules?.era && rules.era !== 'moderna' ? rules.era : 'fantasia_medieval',
 )
 const legacyAllowEpochDependent = Boolean(rules?.allowEpochDependent)
 const [allowLevelZero, setAllowLevelZero] = useState(Boolean(rules?.allowLevelZero))
 const [initiativeRule, setInitiativeRule] = useState<'uniform' | 'by_class'>(
 rules?.initiativeRule === 'uniform' ? 'uniform' : 'by_class',
 )
 const [combatTurnOrderMode, setCombatTurnOrderMode] = useState<CombatTurnOrderMode>(
 rules?.combatTurnOrderMode ?? 'alternate_1_1',
 )
 const [defaultTimeZone, setDefaultTimeZone] = useState<string>(
 rules?.defaultTimeZone || 'America/Sao_Paulo',
 )
 const [enabledGroups, setEnabledGroups] = useState<string[]>(
 rules?.enabledOptionalGroups ?? ['Social', 'Ferimentos', 'Sobrenatural', 'Cansaço', 'Mentais', 'Benefícios', 'Posição', 'Movimento'],
 )

 function toggleGroup(group: string) {
 setEnabledGroups((prev) => (prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]))
 }

 const saveRules = useMutation({
 mutationFn: (decision: 'keep-existing' | 'mark-review') => {
 const safeMax = Math.min(20, Math.max(1, Number.isFinite(maxLevel) ? maxLevel : 20))
 const safeSub1 = Math.min(safeMax, Math.max(1, Number.isFinite(subclassLevel) ? subclassLevel : 5))
 const safeSub2 = Math.min(safeMax, Math.max(safeSub1, Number.isFinite(secondarySubclassLevel) ? secondarySubclassLevel : 10))
 return api.adminSaveRules({
 maxLevel: safeMax,
 subclassLevel: safeSub1,
 secondarySubclassLevel: safeSub2,
 startingXp: Math.max(0, Number.isFinite(startingXp) ? startingXp : 0),
 shopBudgetCopper: Math.max(0, Number.isFinite(shopBudgetCopper) ? shopBudgetCopper : 0),
 era,
 allowEpochDependent: legacyAllowEpochDependent,
 allowLevelZero,
 initiativeRule,
 combatTurnOrderMode,
 defaultTimeZone: defaultTimeZone.trim() || 'America/Sao_Paulo',
 clanWeaponLinks: rules?.clanWeaponLinks,
 enabledOptionalGroups: enabledGroups,
 decision,
 })
 },
 onSuccess: async (result) => {
 onAffected(result.affected)
 await queryClient.invalidateQueries({ queryKey: ['campaign-rules'] })
 await queryClient.invalidateQueries({ queryKey: ['compendium'] })
 await queryClient.invalidateQueries({ queryKey: ['catalog-progression'] })
 await queryClient.invalidateQueries({ queryKey: ['admin-character-reviews'] })
 await queryClient.invalidateQueries({ queryKey: playerQueryKeys.profile })
 push('Regra gravada. As fichas existentes não tiveram nível nem XP alterados.', 'success')
 },
 onError: (error: Error) => push(error.message, 'error'),
 })

 return (
 <section className="card-surface flex h-full flex-col space-y-3 p-5">
 <div className="flex items-center justify-between gap-2">
 <h2 className="text-xs uppercase tracking-wide text-secondary">Regras da campanha</h2>
 {!canEdit ? (
 <span className="rounded border border-outline-variant/40 px-2 py-0.5 text-[10px] uppercase text-on-surface-variant">
 Somente leitura · ADM edita
 </span>
 ) : null}
 </div>
 <p className="text-sm text-on-surface-variant">
 Versão atual: {rules?.version ?? 1}. Nível máximo {rules?.maxLevel ?? 20}. Subclasse I no nível{' '}
 {rules?.subclassLevel ?? 5}. Subclasse II no nível {rules?.secondarySubclassLevel ?? 10}.
 </p>
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="text-xs text-on-surface-variant">
 Nível máximo
 <input
 className="input-feudal mt-1 w-full"
 type="number"
 min={1}
 max={20}
 disabled={!canEdit}
 value={maxLevel}
 onChange={(event) => setMaxLevel(Number(event.target.value))}
 />
 </label>
 <label className="text-xs text-on-surface-variant">
 Subclasse I · nível
 <input
 className="input-feudal mt-1 w-full"
 type="number"
 min={1}
 max={20}
 disabled={!canEdit}
 value={subclassLevel}
 onChange={(event) => setSubclassLevel(Number(event.target.value))}
 />
 </label>
 <label className="text-xs text-on-surface-variant">
 Subclasse II · nível
 <input
 className="input-feudal mt-1 w-full"
 type="number"
 min={1}
 max={20}
 disabled={!canEdit}
 value={secondarySubclassLevel}
 onChange={(event) => setSecondarySubclassLevel(Number(event.target.value))}
 />
 </label>
 <label className="text-xs text-on-surface-variant">
 XP inicial de novas fichas
 <input
 className="input-feudal mt-1 w-full"
 type="number"
 min={0}
 max={10000}
 disabled={!canEdit}
 value={startingXp}
 onChange={(event) => setStartingXp(Number(event.target.value))}
 />
 </label>
 <label className="text-xs text-on-surface-variant">
 Época ou filtro do catálogo
 <select
 className="input-feudal mt-1 w-full"
 disabled={!canEdit}
 value={era}
 onChange={(event) => setEra(event.target.value as NonNullable<CampaignRules['era']>)}
 >
 <option value="fantasia_medieval">Fantasia medieval · Padrão Beladona</option>
 <option value="medieval">Base medieval estrita</option>
 <option value="todas">Todas as entradas medievais</option>
 </select>
 </label>
 <label className="text-xs text-on-surface-variant">
 Teto de bronze da loja
 <input
 className="input-feudal mt-1 w-full"
 type="number"
 min={0}
 max={1000000}
 disabled={!canEdit}
 value={shopBudgetCopper}
 onChange={(event) => setShopBudgetCopper(Number(event.target.value))}
 />
 </label>
 <label className="text-xs text-on-surface-variant sm:col-span-2">
 Regra de iniciativa
 <select
 className="input-feudal mt-1 w-full"
 aria-label="Regra de iniciativa"
 disabled={!canEdit}
 value={initiativeRule}
 onChange={(event) => setInitiativeRule(event.target.value as 'uniform' | 'by_class')}
 >
 <option value="by_class">Por Classe · fórmula de cada classe ou 1d20 + Raciocínio</option>
 <option value="uniform">Regra Única · 1d20 + Raciocínio para todos</option>
 </select>
 </label>
 <label className="text-xs text-on-surface-variant">
 Ordem de turnos em combate
 <select
 className="input-feudal mt-1 w-full"
 aria-label="Ordem de turnos em combate"
 disabled={!canEdit}
 value={combatTurnOrderMode}
 onChange={(event) => setCombatTurnOrderMode(event.target.value as CombatTurnOrderMode)}
 >
 {COMBAT_TURN_ORDER_MODES.map((m) => (
 <option key={m.key} value={m.key}>
 {m.label}
 </option>
 ))}
 </select>
 </label>
 <label className="text-xs text-on-surface-variant">
 Fuso horário padrão da campanha
 <select
 className="input-feudal mt-1 w-full"
 aria-label="Fuso horário padrão da campanha"
 disabled={!canEdit}
 value={defaultTimeZone}
 onChange={(event) => setDefaultTimeZone(event.target.value)}
 >
 <option value="America/Sao_Paulo">Brasília (America/Sao_Paulo)</option>
 <option value="America/Manaus">Manaus (America/Manaus)</option>
 <option value="America/Rio_Branco">Acre (America/Rio_Branco)</option>
 <option value="Europe/Lisbon">Lisboa (Europe/Lisbon)</option>
 <option value="UTC">UTC</option>
 </select>
 </label>
 </div>

 <div className="space-y-2 pt-1 text-xs text-on-surface-variant">
 <ToggleSwitch
 disabled={!canEdit}
 checked={allowLevelZero}
 onChange={setAllowLevelZero}
 label="Permitir opção de criação iniciante no nível 0"
 />
 </div>

 <div className="space-y-2 pt-1">
 <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
 Grupos de recursos e condições ativos na campanha
 </p>
 <div className="flex flex-wrap gap-2">
 {OPTIONAL_GROUPS.map((group) => {
 const active = enabledGroups.includes(group)
 return (
 <button
 key={group}
 type="button"
 disabled={!canEdit}
 onClick={() => toggleGroup(group)}
 className={`tab-feudal px-2.5 py-1 text-[11px] ${
 active ? 'tab-feudal--active' : 'bg-bg-inset/80 text-text-secondary'
 }`}
 >
 {group}
 </button>
 )
 })}
 </div>
 </div>

 {canEdit ? (
 <div className="flex flex-wrap gap-2 pt-1">
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={saveRules.isPending}
 onClick={() => saveRules.mutate('keep-existing')}
 >
 Guardar e manter as fichas
 </button>
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={saveRules.isPending}
 onClick={() => saveRules.mutate('mark-review')}
 >
 Guardar e pedir revisão das afetadas
 </button>
 </div>
 ) : null}
 </section>
 )
}

export default function AdminCampaignPage() {
 const { push } = useToast()
 const queryClient = useQueryClient()
 const sessionRole = useAuthStore((s) => s.session?.role ?? 'narrator')
 const isAdmin = sessionRole === 'admin'
 const [title, setTitle] = useState('')
 const [detail, setDetail] = useState('')
 const [kind, setKind] = useState<(typeof kinds)[number]['id']>('mystery')
 const [status, setStatus] = useState<'confirmed' | 'proposed' | 'pending'>('pending')
 const [affected, setAffected] = useState<Array<{ name: string; reason: string }>>([])
 const [sessionId, setSessionId] = useState('')
 const [entityId, setEntityId] = useState('')
 const [secret, setSecret] = useState('')
 const [audienceEmail, setAudienceEmail] = useState('')

 const board = useQuery({
 queryKey: ['campaign-board'],
 queryFn: () => api.adminListBoard(),
 enabled: isAdmin,
 })
 const rules = useQuery({
 queryKey: ['campaign-rules'],
 queryFn: () => api.adminGetRules(),
 })
 const sessions = useQuery({ queryKey: adminQueryKeys.scheduledSessions, queryFn: () => api.adminListScheduledSessions() })
 const secrets = useQuery({ queryKey: ['campaign-secrets'], queryFn: () => api.adminListSecrets() })
 const npcs = useQuery({ queryKey: ['admin-entities', 'npc'], queryFn: () => api.adminListEntities('npc') })
 const players = useQuery({ queryKey: ['admin-registered-players'], queryFn: () => api.adminListRegisteredPlayers() })
 const [removingCardId, setRemovingCardId] = useState<string | null>(null)
 const [confirmRemoveCard, setConfirmRemoveCard] = useState<{ id: string; title: string } | null>(null)
 const [savingSecret, setSavingSecret] = useState(false)
 const [advancingTurn, setAdvancingTurn] = useState(false)

 const selectedSession = (sessions.data ?? []).find((s) => s.id === sessionId)
 const recipientOptions = (() => {
 const map = new Map<string, string>()
 for (const seat of selectedSession?.seats ?? []) {
 if (seat.email) map.set(seat.email, `${seat.displayName} · ${seat.characterName}`)
 }
 for (const p of selectedSession?.presence ?? []) {
 if (p.email && !map.has(p.email)) map.set(p.email, p.displayName)
 }
 for (const pl of players.data ?? []) {
 if (pl.email && !map.has(pl.email)) map.set(pl.email, `${pl.displayName} · ${pl.handle}`)
 }
 return [...map.entries()].map(([email, label]) => ({ email, label }))
 })()

 const addCard = useMutation({
 mutationFn: () => api.adminAddBoardCard({ kind, title, status, detail, owner: '', priority: 'media' }),
 onSuccess: async () => {
 setTitle('')
 setDetail('')
 await queryClient.invalidateQueries({ queryKey: ['campaign-board'] })
 push('Cartão guardado.', 'success')
 },
 onError: (error: Error) => push(error.message, 'error'),
 })

 return (
 <div className="space-y-6">
 <header>
 <h1 className="font-headline-lg text-2xl text-on-surface">Campanha</h1>
 <p className="mt-1 text-sm text-on-surface-variant">
 Organize o quadro da crônica, ajuste as regras globais e registre segredos revelados por mesa.
 </p>
 </header>

 <div className="grid auto-rows-fr grid-cols-1 gap-4 md:grid-cols-[repeat(auto-fit,minmax(360px,1fr))] items-stretch">
 <section className="card-surface flex h-full flex-col space-y-3 p-5">
 <h2 className="text-xs uppercase tracking-wide text-secondary">Novo cartão</h2>
 <div className="grid gap-3 sm:grid-cols-2">
 <select aria-label="Tipo de cartão" className="input-feudal" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
 {kinds.map((item) => (
 <option key={item.id} value={item.id}>
 {item.label}
 </option>
 ))}
 </select>
 <select aria-label="Situação do cartão" className="input-feudal" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
 <option value="pending">Pendente</option>
 <option value="proposed">Proposto</option>
 <option value="confirmed">Confirmado</option>
 </select>
 <input
 aria-label="Título do cartão"
 className="input-feudal sm:col-span-2"
 placeholder="Título"
 value={title}
 onChange={(event) => setTitle(event.target.value)}
 />
 </div>
 <textarea
 aria-label="Detalhe do cartão"
 className="input-feudal min-h-24 w-full flex-1"
 placeholder="Detalhe"
 value={detail}
 onChange={(event) => setDetail(event.target.value)}
 />
 <div className="flex flex-wrap gap-2">
 <button type="button" className="btn-primary text-xs" disabled={!title.trim() || addCard.isPending} onClick={() => addCard.mutate()}>
 Guardar cartão
 </button>
 </div>
 {(board.data ?? []).length > 0 ? (
 <ul className="max-h-36 space-y-2 overflow-y-auto pr-1">
 {(board.data ?? []).map((card) => (
 <li key={card.id} className="flex flex-wrap items-start justify-between gap-2 rounded border border-white/10 p-3">
 <div className="min-w-0 flex-1">
 <p className="font-serif text-on-surface">{card.title}</p>
 <p className="text-xs uppercase text-secondary">
 {kindLabelMap[card.kind] ?? card.kind} · {statusLabelMap[card.status] ?? card.status}
 </p>
 {card.detail ? <p className="mt-1 text-sm text-on-surface-variant">{card.detail}</p> : null}
 </div>
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={removingCardId === card.id}
 onClick={() => setConfirmRemoveCard({ id: card.id, title: card.title })}
 >
 Remover
 </button>
 </li>
 ))}
 </ul>
 ) : (
 <p className="mt-auto text-xs text-on-surface-variant">
 Nenhum cartão registrado ainda. Os cartões salvos ficam listados aqui.
 </p>
 )}
 </section>

 <div className="flex h-full flex-col">
 <CampaignRulesCard
 key={rules.data ? `${rules.data.version}:${rules.data.updatedAt}` : 'loading'}
 rules={rules.data}
 canEdit={isAdmin}
 onAffected={setAffected}
 />
 {affected.length > 0 ? (
 <ul className="mt-2 max-h-36 overflow-y-auto rounded border border-white/10 p-3 text-sm text-on-surface-variant">
 {affected.map((row) => (
 <li key={`${row.name}${row.reason}`}>
 {row.name}: {row.reason}
 </li>
 ))}
 </ul>
 ) : null}
 </div>

 <section className="card-surface flex h-full flex-col space-y-3 p-5">
 <h2 className="text-xs uppercase tracking-wide text-secondary">Segredo por mesa</h2>
 <div className="grid gap-3 sm:grid-cols-2">
 <select className="input-feudal" value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
 <option value="">Mesa</option>
 {(sessions.data ?? []).map((session) => (
 <option key={session.id} value={session.id}>
 {session.title}
 </option>
 ))}
 </select>
 <select
 className="input-feudal"
 aria-label="Selecionar NPC ou alvo do segredo"
 value={entityId}
 onChange={(event) => setEntityId(event.target.value)}
 >
 <option value="">Selecionar NPC…</option>
 {(npcs.data ?? []).map((npc) => (
 <option key={npc.id} value={npc.id}>
 {npc.name}
 </option>
 ))}
 </select>
 {recipientOptions.length > 0 ? (
 <select
 className="input-feudal sm:col-span-2"
 aria-label="Destinatário do segredo"
 value={audienceEmail}
 onChange={(event) => setAudienceEmail(event.target.value)}
 >
 <option value="">Visível para toda a mesa</option>
 {recipientOptions.map((r) => (
 <option key={r.email} value={r.email}>
 Somente {r.label}
 </option>
 ))}
 </select>
 ) : (
 <input
 aria-label="E-mail do jogador destinatário"
 className="input-feudal sm:col-span-2"
 placeholder="E-mail do jogador — opcional"
 value={audienceEmail}
 onChange={(event) => setAudienceEmail(event.target.value)}
 />
 )}
 <textarea
 aria-label="Texto do segredo da mesa"
 className="input-feudal min-h-20 w-full flex-1 sm:col-span-2"
 placeholder="O que essa mesa descobriu"
 value={secret}
 onChange={(event) => setSecret(event.target.value)}
 />
 </div>
 <div className="flex flex-wrap gap-2">
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={!sessionId || !entityId || !secret.trim() || savingSecret}
 onClick={() => {
 setSavingSecret(true)
 void api
 .adminAddSecret({ sessionId, entityId, text: secret, audienceEmail: audienceEmail || null })
 .then(async () => {
 setSecret('')
 await queryClient.invalidateQueries({ queryKey: ['campaign-secrets'] })
 push('Segredo guardado para essa mesa.', 'success')
 })
 .catch((error: Error) => push(error.message, 'error'))
 .finally(() => setSavingSecret(false))
 }}
 >
 {savingSecret ? 'Guardando…' : 'Guardar segredo'}
 </button>
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={!sessionId || advancingTurn}
 onClick={() => {
 setAdvancingTurn(true)
 void api
 .adminAdvanceTurn(sessionId)
 .then((result) => {
 void queryClient.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(sessionId) })
 void queryClient.invalidateQueries({ queryKey: ['admin-seated-conditions', sessionId] })
 void queryClient.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
 void queryClient.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
 push(
 `Turno avançado. ${result.changed} ${result.changed === 1 ? 'efeito contado' : 'efeitos contados'}.`,
 'success',
 )
 })
 .catch((error: Error) => push(error.message || 'Erro ao avançar turno.', 'error'))
 .finally(() => setAdvancingTurn(false))
 }}
 >
 {advancingTurn ? 'Avançando…' : 'Avançar turno'}
 </button>
 </div>
 {(secrets.data ?? []).length > 0 ? (
 <ul className="max-h-36 space-y-1 overflow-y-auto pr-1 text-xs text-on-surface-variant">
 {(secrets.data ?? []).map((row) => {
 const npcName = (npcs.data ?? []).find((n) => n.id === row.entityId)?.name ?? row.entityId
 return (
 <li key={row.id} className="rounded border border-white/10 p-2">
 <span className="font-semibold text-on-surface">{npcName}:</span> {row.text}{' '}
 {row.audienceEmail ? `(${row.audienceEmail})` : '(toda a mesa)'}
 </li>
 )
 })}
 </ul>
 ) : (
 <p className="mt-auto text-xs text-on-surface-variant">Nenhum segredo por mesa ainda.</p>
 )}
 </section>
 </div>
 <ConfirmDialog
 open={Boolean(confirmRemoveCard)}
 title="Remover cartão do quadro?"
 description={
 confirmRemoveCard
 ? `O cartão “${confirmRemoveCard.title}” será removido permanentemente do quadro da campanha.`
 : ''
 }
 confirmLabel="Remover"
 busy={Boolean(confirmRemoveCard && removingCardId === confirmRemoveCard.id)}
 onCancel={() => setConfirmRemoveCard(null)}
 onConfirm={() => {
 if (!confirmRemoveCard) return
 const target = confirmRemoveCard
 setRemovingCardId(target.id)
 void api
 .adminRemoveBoardCard(target.id)
 .then(() => {
 setConfirmRemoveCard(null)
 return queryClient.invalidateQueries({ queryKey: ['campaign-board'] })
 })
 .catch((err: Error) => push(err.message || 'Erro ao remover cartão.', 'error'))
 .finally(() => setRemovingCardId((cur) => (cur === target.id ? null : cur)))
 }}
 />
 </div>
 )
}
