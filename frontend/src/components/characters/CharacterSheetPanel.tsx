import { useMemo, useState, type ReactNode } from 'react'
import { DotRating } from '../domain/DotRating'
import { useToast } from '../ui/useToast'
import { useCompendium } from '../../hooks/useCompendium'
import type { CharacterIdentity, CreatedSkill, ProfileCharacterSummary } from '../../types/profile'
import { resolveResourceProfile, resolveSheetKind, type SheetKind } from '../../lib/characterSheetKind'
import { SECOND_SUBCLASS_CHOICE_LEVEL, SUBCLASS_CHOICE_LEVEL } from '../../lib/characterProgression'
import { MAX_CREATION_SPECIALTIES } from '../../stores/characterWizardStore'
import { IDENTITY_EDIT_LIMIT, MAX_PATRONS, type IdentityFieldKey } from '../../lib/characterOptions'
import {
 abilitySlotLimits,
 canRaiseAbility,
 countActiveAbilities,
} from '../../lib/characterAbilityRules'
import {
 mergeSheetStat,
 PATH_KEY,
 readSheetStat,
 SHEET_ABILITY_GROUPS,
 SHEET_ATTR_GROUPS,
 SHEET_VIRTUES,
} from '../../lib/characterSheetStats'
import type { AbilityCategory } from '../../stores/characterWizardStore'

const ANTECEDENT_GROUPS = [
 {
 title: 'Estrutura',
 items: [
 { key: 'recursos', label: 'Recursos', hint: 'Dinheiro, bens e condições financeiras.' },
 { key: 'refugio', label: 'Refúgio', hint: 'Residência, esconderijo ou propriedade.' },
 { key: 'dominio', label: 'Domínio', hint: 'Área sob proteção ou controle.' },
 ],
 },
 {
 title: 'Relações',
 items: [
 { key: 'aliados', label: 'Aliados', hint: 'Pessoas dispostas a ajudar.' },
 { key: 'contatos', label: 'Contatos', hint: 'Fontes de informação e conexões.' },
 { key: 'influencia', label: 'Influência', hint: 'Poder e prestígio em instituições.' },
 { key: 'reputacao', label: 'Reputação', hint: 'Reconhecimento perante a sociedade.' },
 ],
 },
 {
 title: 'Serviços',
 items: [
 { key: 'mentor', label: 'Mentor', hint: 'Pessoa que ensina ou orienta.' },
 { key: 'criados', label: 'Séquito', hint: 'Pessoas sob suas ordens ou serviço.' },
 ],
 },
] as const

type ExtendedIdentityPatch = Partial<Record<IdentityFieldKey, string | null>> &
 Partial<Pick<CharacterIdentity, 'craftKey' | 'craftName' | 'socialRank' | 'specialties' | 'backgroundsNote'>>

type Props = {
 character: ProfileCharacterSummary
 playerName?: string
 onPatchIdentity?: (patch: ExtendedIdentityPatch) => Promise<void>
 onChangeSheetStats?: (stats: Record<string, number>) => Promise<void>
 saving?: boolean
}

function Field({ label, value, hint }: { label: string; value: string; hint?: string }) {
 return (
 <div className="rounded border border-outline-variant/30 bg-surface-container-lowest/40 px-3 py-2">
 <p className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">{label}</p>
 <p className="mt-0.5 text-sm text-on-surface">{value || '—'}</p>
 {hint ? <p className="mt-1 text-[10px] text-on-surface-variant">{hint}</p> : null}
 </div>
 )
}

function EditableIdentityField({
 label,
 field,
 value,
 editsUsed,
 onSave,
 saving,
}: {
 label: string
 field: IdentityFieldKey
 value: string
 editsUsed: number
 onSave?: (field: IdentityFieldKey, next: string) => Promise<void>
 saving?: boolean
}) {
 const [editing, setEditing] = useState(false)
 const [draft, setDraft] = useState(value)
 const remaining = Math.max(0, IDENTITY_EDIT_LIMIT - editsUsed)
 const locked = remaining <= 0 || !onSave

 if (!editing) {
 return (
 <button
 type="button"
 disabled={locked}
 onClick={() => {
 setDraft(value)
 setEditing(true)
 }}
 className="rounded border border-outline-variant/30 bg-surface-container-lowest/40 px-3 py-2 text-left transition hover:border-secondary/40 disabled:cursor-default disabled:hover:border-outline-variant/30"
 >
 <p className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">{label}</p>
 <p className="mt-0.5 text-sm text-on-surface">{value || '—'}</p>
 <p className="mt-1 text-[10px] text-on-surface-variant">
 {locked
 ? 'Edições esgotadas · máx. 2'
 : `${remaining} ${remaining === 1 ? 'edição restante' : 'edições restantes'}`}
 </p>
 </button>
 )
 }

 return (
 <div className="rounded border border-secondary/40 bg-secondary/5 px-3 py-2">
 <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">{label}</p>
 <input
 className="input-feudal mt-1 pl-3 normal-case"
 value={draft}
 onChange={(e) => setDraft(e.target.value)}
 autoFocus
 />
 <div className="mt-2 flex gap-2">
 <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>
 Cancelar
 </button>
 <button
 type="button"
 className="btn-primary"
 disabled={saving}
 onClick={async () => {
 try {
 await onSave?.(field, draft.trim())
 setEditing(false)
 } catch {
 // Mantém campo aberto e exibe erro no painel pai.
 }
 }}
 >
 Salvar
 </button>
 </div>
 </div>
 )
}

function IdentityGrid({ character, playerName, onPatchIdentity, saving }: Props) {
 const { compendium } = useCompendium()
 const idn = character.identity
 const patrons = idn?.patrons ?? []
 const sub1Level = compendium.rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL
 const sub2Level = compendium.rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL

 async function saveField(field: IdentityFieldKey, next: string) {
 await onPatchIdentity?.({ [field]: next || null })
 }

 return (
 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
 <Field label="Nome" value={character.name} />
 <Field label="Jogador" value={playerName ?? '—'} hint="Não editável" />
 <Field
 label="Crônica"
 value={idn?.chronicleName || 'Beladona'}
 hint="Atualiza conforme as sessões do personagem"
 />
 <Field label="Raça" value={character.species} hint="Definida na criação" />
 <Field
 label="Condição social"
 value={idn?.socialRank || '—'}
 hint="Identidade social na crônica"
 />
 <Field
 label="Profissão"
 value={idn?.craftName || '—'}
 hint="Ocupação ou profissão"
 />
 <EditableIdentityField
 label="Facção"
 field="house"
 value={idn?.house ?? ''}
 editsUsed={idn?.editCounts.house ?? 0}
 onSave={onPatchIdentity ? saveField : undefined}
 saving={saving}
 />
 <Field
 label="Patrono"
 value={patrons.length ? patrons.join(' · ') : '—'}
 hint={`Definido na sessão · máx. ${MAX_PATRONS}`}
 />
 <Field label="Senhor" value={idn?.sire || '—'} hint="Definido na criação" />
 <Field label="Natureza" value={idn?.nature ?? ''} hint="Definida na criação" />
 <Field label="Comportamento" value={idn?.demeanor ?? ''} hint="Definida na criação" />
 <EditableIdentityField
 label="Conceito"
 field="concept"
 value={idn?.concept ?? ''}
 editsUsed={idn?.editCounts.concept ?? 0}
 onSave={onPatchIdentity ? saveField : undefined}
 saving={saving}
 />
 <EditableIdentityField
 label="Residência"
 field="residence"
 value={idn?.residence ?? ''}
 editsUsed={idn?.editCounts.residence ?? 0}
 onSave={onPatchIdentity ? saveField : undefined}
 saving={saving}
 />
 <Field
 label={`Subclasse I · nível ${sub1Level}+`}
 value={
 character.subclass ??
 (character.level >= sub1Level
 ? `Pendente · nível ${sub1Level}+`
 : `Disponível no nível ${sub1Level}`)
 }
 />
 <Field
 label={`Subclasse II · nível ${sub2Level}+`}
 value={
 character.secondarySubclass ??
 (character.level >= sub2Level
 ? `Pendente · nível ${sub2Level}+`
 : `Disponível no nível ${sub2Level}`)
 }
 />
 <Field label="Religião" value={idn?.faith ?? '—'} />
 <Field label="Idioma adicional" value={idn?.extraLanguage ?? '—'} />
 <Field label="Linhagem" value={character.clan ?? '—'} />
 </div>
 )
}

function SectionCard({
 title,
 children,
 compact,
 className,
}: {
 title: string
 children: ReactNode
 compact?: boolean
 className?: string
}) {
 return (
 <section className={`mesa-panel flex h-full min-w-0 flex-col overflow-hidden ${compact ? 'space-y-2.5 p-3.5 sm:p-4' : 'space-y-3.5 p-4 sm:p-5'} ${className ?? ''}`}>
 <h3 className="font-label-sm text-xs text-secondary uppercase">{title}</h3>
 {children}
 </section>
 )
}

function useSheetStats(props: Props) {
 const stats = props.character.balanceStats ?? {}
 const editable = !!props.onChangeSheetStats
 const { push } = useToast()

 async function setStat(key: string, value: number) {
 if (!props.onChangeSheetStats) return
 try {
 await props.onChangeSheetStats(mergeSheetStat(stats, key, value))
 } catch (err) {
 push(err instanceof Error ? err.message : 'Não foi possível salvar a ficha.', 'error')
 }
 }

 return { stats, editable, setStat, saving: props.saving }
}

const EMPTY_SPECIALTIES: Record<string, string[]> = {}

function AttributesAndAbilities(props: Props) {
 const { compendium } = useCompendium()
 const { stats, editable, setStat, saving } = useSheetStats(props)
 const level = props.character.level ?? 1
 const limits = abilitySlotLimits(level)
 const specialtiesMap = props.character.identity?.specialties ?? EMPTY_SPECIALTIES

 const resolvedAbilityGroups = useMemo(() => {
 const era = compendium.rules.era ?? 'fantasia_medieval'
 const allowEpoch = Boolean(compendium.rules.allowEpochDependent)
 const singularByCat: Record<string, string> = {
 Talentos: 'Talento',
 Perícias: 'Perícia',
 Conhecimentos: 'Conhecimento',
 }
 return SHEET_ABILITY_GROUPS.map((g) => {
 const singular = singularByCat[g.category] ?? g.category
 const fromCatalog = compendium.abilities
 .filter((r) => (r.groupName === singular || r.groupName === g.category) && (r.status ?? 'approved') === 'approved' && !r.parentKey)
 .map((r) => ({ key: r.itemKey ?? r.name, label: r.name }))

 const baseItems = fromCatalog.length
 ? fromCatalog
 : g.items.filter((item) => {
 if ((stats[item.key] ?? 0) > 0) return true
 if (item.key === 'computadores' && era !== 'moderna' && era !== 'todas') return false
 if (item.key === 'armasFogo' && !allowEpoch && era !== 'moderna' && era !== 'todas') return false
 return true
 })

 // Preserva na ficha qualquer chave legada que já tenha ponto > 0
 const presentKeys = new Set(baseItems.map((i) => i.key))
 const extras = g.items.filter((i) => !presentKeys.has(i.key) && (stats[i.key] ?? 0) > 0)
 return {
 ...g,
 items: [...baseItems, ...extras],
 }
 })
 }, [compendium.abilities, compendium.rules.era, compendium.rules.allowEpochDependent, stats])

 const chosenSpecialtyItems = useMemo(() => {
 const entries: Array<{
 key: string
 label: string
 groupTitle: string
 specs: string[]
 }> = []
 const seen = new Set<string>()
 for (const g of resolvedAbilityGroups) {
 for (const item of g.items) {
 const specs = specialtiesMap[item.key] ?? []
 if (specs.length > 0) {
 seen.add(item.key)
 entries.push({
 key: item.key,
 label: item.label,
 groupTitle: g.title,
 specs,
 })
 }
 }
 }
 for (const [key, specs] of Object.entries(specialtiesMap)) {
 if (!seen.has(key) && specs.length > 0) {
 entries.push({
 key,
 label: key,
 groupTitle: 'Aptidão',
 specs,
 })
 }
 }
 return entries
 }, [resolvedAbilityGroups, specialtiesMap])

 const totalSelectedSpecs = useMemo(
 () => chosenSpecialtyItems.reduce((acc, entry) => acc + entry.specs.length, 0),
 [chosenSpecialtyItems],
 )

 return (
 <div className="space-y-4">
 <SectionCard title="Atributos" compact>
 <div className="grid gap-3 md:grid-cols-3">
 {SHEET_ATTR_GROUPS.map((g) => (
 <div
 key={g.title}
 className="min-w-0 rounded-md border border-outline-variant/25 bg-surface-container-lowest/35 p-3.5"
 >
 <h4 className="mb-2 border-b border-outline-variant/20 pb-1.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
 {g.title}
 </h4>
 <ul className="space-y-1.5">
 {g.items.map((item) => (
 <li key={item.key} className="flex min-w-0 items-center justify-between gap-2 text-sm">
 <span className="min-w-0 truncate text-on-surface-variant" title={item.label}>
 {item.label}
 </span>
 <DotRating
 label={item.label}
 value={readSheetStat(stats, item.key, 0)}
 min={0}
 max={5}
 readOnly={!editable || saving}
 onChange={editable ? (v) => void setStat(item.key, v) : undefined}
 />
 </li>
 ))}
 </ul>
 </div>
 ))}
 </div>
 </SectionCard>

 <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
 {resolvedAbilityGroups.map((g) => {
 const category = g.category as AbilityCategory
 const skillItems = category === 'Perícias' ? g.items.filter((item) => item.key !== 'oficios') : g.items
 const used = countActiveAbilities(stats, g.items)
 const cap = limits[category]
 return (
 <SectionCard
 key={g.title}
 title={g.title}
 className={category === 'Talentos' ? 'order-1' : category === 'Perícias' ? 'order-4' : 'order-3'}
 >
 <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-outline-variant/20 pb-1.5">
 <p className="text-[11px] text-on-surface-variant">
 {category === 'Talentos'
 ? 'Aptidões naturais e habilidades especiais.'
 : category === 'Perícias'
 ? 'Furtividade, investigação, persuasão, combate e especializações.'
 : 'História, anatomia, ocultismo, política e outros saberes.'}
 </p>
 <span
 className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
 used >= cap
 ? 'border-primary-container/50 bg-primary-container/15 text-primary'
 : used > 0
 ? 'border-secondary/45 bg-secondary/10 text-secondary'
 : 'border-outline-variant/35 bg-surface-container/60 text-on-surface-variant'
 }`}
 >
 {used}/{cap}
 </span>
 </div>
 <ul className="space-y-2">
 {skillItems.map((item) => {
 const value = readSheetStat(stats, item.key, 0)
 return (
 <li
 key={item.key}
 className="min-w-0 border-b border-outline-variant/15 pb-1.5 text-xs last:border-b-0 last:pb-0"
 >
 <div className="flex min-w-0 items-center justify-between gap-2">
 <span className="min-w-0 truncate leading-snug text-on-surface-variant" title={item.label}>
 {item.label}
 </span>
 <DotRating
 label={item.label}
 value={value}
 min={0}
 max={limits.maxDotsEvolved}
 readOnly={!editable || saving}
 onChange={
 editable
 ? (next) => {
 if (
 !canRaiseAbility({
 level,
 category,
 abilities: stats,
 categoryKeys: g.items,
 abilityKey: item.key,
 nextValue: next,
 creationMode: false,
 })
 ) {
 return
 }
 void setStat(item.key, next)
 }
 : undefined
 }
 />
 </div>
 </li>
 )
 })}
 </ul>
 {category === 'Perícias' ? (
 <div className="mt-3 border-t border-outline-variant/25 pt-3">
 <div className="mb-2 flex items-center justify-between gap-2">
 <h4 className="text-[10px] font-semibold tracking-wider text-secondary uppercase">Especialidades</h4>
 <span className="rounded border border-outline-variant/35 bg-surface-container/60 px-1.5 py-0.5 text-[10px] font-semibold text-on-surface-variant">
 {totalSelectedSpecs}/{MAX_CREATION_SPECIALTIES}
 </span>
 </div>
 <ul className="space-y-2">
 {chosenSpecialtyItems.length === 0 ? (
 <li className="text-xs text-on-surface-variant">Nenhuma especialidade definida na criação da ficha.</li>
 ) : (
 chosenSpecialtyItems.map((entry) => (
 <li key={entry.key} className="flex min-w-0 items-center justify-between gap-2 border-b border-outline-variant/15 pb-1.5 text-xs last:border-b-0 last:pb-0">
 <span className="min-w-0 truncate text-on-surface-variant" title={entry.label}>
 {entry.label}
 </span>
 <span className="max-w-[55%] truncate text-right text-[11px] text-secondary" title={entry.specs.join(', ')}>
 {entry.specs.join(' · ')}
 </span>
 </li>
 ))
 )}
 </ul>
 </div>
 ) : null}
 </SectionCard>
 )
 })}
 <SectionCard title="Ofícios" className="order-2">
 <p className="text-[11px] text-on-surface-variant">Ferreiro, alquimista, curandeiro, caçador e outros.</p>
 <p className="text-sm text-on-surface">{props.character.identity?.craftName || 'Nenhum ofício escolhido.'}</p>
 <ul className="space-y-2">
 {(resolvedAbilityGroups.find((g) => g.category === 'Perícias')?.items ?? [])
 .filter((item) => item.key === 'oficios')
 .map((item) => {
 const value = readSheetStat(stats, item.key, 0)
 const pericias = resolvedAbilityGroups.find((g) => g.category === 'Perícias')
 return (
 <li key={item.key} className="flex min-w-0 items-center justify-between gap-2 text-xs">
 <span className="text-on-surface-variant">{item.label}</span>
 <DotRating
 label={item.label}
 value={value}
 min={0}
 max={limits.maxDotsEvolved}
 readOnly={!editable || saving}
 onChange={
 editable
 ? (next) => {
 if (
 !canRaiseAbility({
 level,
 category: 'Perícias',
 abilities: stats,
 categoryKeys: pericias?.items ?? [],
 abilityKey: item.key,
 nextValue: next,
 creationMode: false,
 })
 ) {
 return
 }
 void setStat(item.key, next)
 }
 : undefined
 }
 />
 </li>
 )
 })}
 </ul>
 </SectionCard>
 </div>
 </div>
 )
}

const VIRTUE_HINTS: Record<string, string> = {
 humanidade: 'O quanto o personagem ainda se reconhece como humano.',
 consciencia: 'Julgamento moral e o peso da culpa.',
 autocontrole: 'Contenção dos impulsos e da Fera.',
 coragem: 'Firmeza diante do medo e do perigo.',
 nobreza: 'A honra e o peso do juramento.',
 esperteza: 'Astúcia para contornar o pacto.',
}

function ScoreRow({
 label,
 hint,
 value,
 max,
 tone,
 editable,
 saving,
 onChange,
}: {
 label: string
 hint: string
 value: number
 max: number
 tone?: 'blood' | 'gold'
 editable?: boolean
 saving?: boolean
 onChange?: (value: number) => void
}) {
 return (
 <li className="flex items-center justify-between gap-3 border-b border-outline-variant/15 pb-2.5 last:border-b-0 last:pb-0">
 <div className="min-w-0">
 <p className="text-sm text-on-surface">{label}</p>
 <p className="text-[11px] leading-snug text-on-surface-variant">{hint}</p>
 </div>
 <div className="flex shrink-0 items-center gap-2">
 <DotRating
 label={label}
 value={value}
 min={0}
 max={max}
 tone={tone}
 readOnly={!editable || saving}
 onChange={editable ? onChange : undefined}
 />
 <span className="w-9 text-right text-xs tabular-nums text-on-surface">
 {value}/{max}
 </span>
 </div>
 </li>
 )
}

function PathAndVirtues(
 props: Props & {
 virtueLabels?: readonly { key: string; label: string }[]
 },
) {
 const { stats, editable, setStat, saving } = useSheetStats(props)
 const virtues = props.virtueLabels ?? SHEET_VIRTUES
 const path = readSheetStat(stats, PATH_KEY, 0)

 return (
 <SectionCard title="Virtudes">
 <ul>
 <ScoreRow
 label="Humanidade"
 hint={VIRTUE_HINTS.humanidade}
 value={path}
 max={10}
 tone="blood"
 editable={editable}
 saving={saving}
 onChange={(v) => void setStat(PATH_KEY, v)}
 />
 </ul>
 <ul className="space-y-2.5 border-t border-outline-variant/25 pt-2.5">
 {virtues.map((v) => (
 <ScoreRow
 key={v.key}
 label={v.label}
 hint={VIRTUE_HINTS[v.key] ?? ''}
 value={readSheetStat(stats, v.key, 0)}
 max={5}
 tone="gold"
 editable={editable}
 saving={saving}
 onChange={(n) => void setStat(v.key, n)}
 />
 ))}
 </ul>
 </SectionCard>
 )
}

function BackgroundsAndResources(props: Props) {
 const { stats, editable, setStat, saving } = useSheetStats(props)

 return (
 <SectionCard title="Antecedentes">
 <p className="text-[11px] text-on-surface-variant">Vínculos, recursos e influência na crônica.</p>
 <div className="grid gap-3 md:grid-cols-3">
 {ANTECEDENT_GROUPS.map((group) => (
 <div key={group.title} className="min-w-0 rounded-md border border-outline-variant/25 bg-surface-container-lowest/35 p-3.5">
 <h4 className="mb-2.5 border-b border-outline-variant/20 pb-1.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
 {group.title}
 </h4>
 <ul className="space-y-2.5">
 {group.items.map((item) => (
 <ScoreRow
 key={item.key}
 label={item.label}
 hint={item.hint}
 value={readSheetStat(stats, item.key, 0)}
 max={5}
 editable={editable}
 saving={saving}
 onChange={(v) => void setStat(item.key, v)}
 />
 ))}
 </ul>
 </div>
 ))}
 </div>
 </SectionCard>
 )
}

function Patrimony(props: Props) {
 const { saving } = useSheetStats(props)
 const [noteDraft, setNoteDraft] = useState(props.character.identity?.backgroundsNote ?? '')
 const [editingNote, setEditingNote] = useState(false)

 return (
 <SectionCard title="Patrimônio">
 <div className="flex items-center justify-between gap-2">
 <p className="text-[11px] text-on-surface-variant">Posses, propriedades, oficinas, acordos, favores e bens.</p>
 {props.onPatchIdentity && !editingNote ? (
 <button
 type="button"
 className="shrink-0 text-[11px] text-secondary underline"
 onClick={() => {
 setNoteDraft(props.character.identity?.backgroundsNote ?? '')
 setEditingNote(true)
 }}
 >
 Editar registro
 </button>
 ) : null}
 </div>
 {editingNote ? (
 <div className="space-y-2">
 <textarea
 className="input-feudal min-h-20 w-full pl-3 text-xs normal-case"
 value={noteDraft}
 onChange={(e) => setNoteDraft(e.target.value)}
 placeholder="Ex.: Oficina de ferraria no burgo sul · Favor a cobrar de Lorde Vencel · Montaria baia…"
 />
 <div className="flex gap-2">
 <button
 type="button"
 className="btn-primary"
 disabled={saving}
 onClick={async () => {
 await props.onPatchIdentity?.({ backgroundsNote: noteDraft.trim() || null })
 setEditingNote(false)
 }}
 >
 Salvar
 </button>
 <button type="button" className="btn-secondary" onClick={() => setEditingNote(false)}>
 Cancelar
 </button>
 </div>
 </div>
 ) : (
 <p className="text-sm text-on-surface">
 {props.character.identity?.backgroundsNote || 'Nenhuma posse ou vínculo detalhado ainda.'}
 </p>
 )}
 </SectionCard>
 )
}

function formatSkillAttr(skill: CreatedSkill) {
 const mod = skill.attributeMod >= 0 ? `+${skill.attributeMod}` : `${skill.attributeMod}`
 const mana = (skill.manaCost ?? 0) > 0 ? ` · mana ${skill.manaCost}` : ''
 const blood = (skill.bloodCost ?? 0) > 0 ? ` · sangue ${skill.bloodCost}` : ''
 const prereq = skill.prerequisiteKey ? ` · req. ${skill.prerequisiteKey}` : ''
 return `${skill.attribute} ${mod}${mana}${blood}${prereq}`
}

/** Na ficha: só nome + atributo (ex.: Dano +3). Edição fica no menu Habilidades. */
function CreatedSkillsSection({ character }: Props) {
 const skills = character.createdSkills ?? []
 return (
 <SectionCard title="Habilidades">
 {skills.length === 0 ? (
 <p className="text-sm text-on-surface-variant">
 Nenhuma habilidade — crie e edite no menu Habilidades.
 </p>
 ) : (
 <ul className="space-y-2">
 {skills.map((s) => (
 <li
 key={s.id}
 className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-outline-variant/30 bg-surface-container-lowest/40 px-3 py-2"
 >
 <span className="font-serif text-sm text-on-surface">{s.name}</span>
 <span className="text-xs tracking-wide text-secondary uppercase">{formatSkillAttr(s)}</span>
 </li>
 ))}
 </ul>
 )}
 </SectionCard>
 )
}

function MortalSheet(props: Props) {
 return (
 <div className="space-y-4">
 <SectionCard title="Identidade & vínculos">
 <IdentityGrid {...props} />
 </SectionCard>
 <AttributesAndAbilities {...props} />
 <CreatedSkillsSection {...props} />
 <div className="grid auto-rows-fr gap-4 lg:grid-cols-2 lg:items-stretch">
 <PathAndVirtues {...props} />
 <Patrimony {...props} />
 </div>
 <BackgroundsAndResources {...props} />
 </div>
 )
}

function VampireSheet(props: Props) {
 return (
 <div className="space-y-4">
 <SectionCard title="Identidade & linhagem">
 <IdentityGrid {...props} />
 </SectionCard>
 <AttributesAndAbilities {...props} />
 <CreatedSkillsSection {...props} />
 <div className="grid auto-rows-fr gap-4 lg:grid-cols-2 lg:items-stretch">
 <PathAndVirtues {...props} />
 <Patrimony {...props} />
 </div>
 <BackgroundsAndResources {...props} />
 </div>
 )
}

function OtherSpeciesSheet(props: Props) {
 const { character } = props
 const isFae = resolveResourceProfile(character.species).showDreamEssence

 return (
 <div className="space-y-4">
 <SectionCard title="Identidade & linhagem">
 <IdentityGrid {...props} />
 </SectionCard>
 <AttributesAndAbilities {...props} />
 <CreatedSkillsSection {...props} />
 <div className="grid auto-rows-fr gap-4 lg:grid-cols-2 lg:items-stretch">
 <PathAndVirtues
 {...props}
 virtueLabels={
 isFae
 ? [
 { key: 'nobreza', label: 'Nobreza' },
 { key: 'coragem', label: 'Coragem' },
 { key: 'esperteza', label: 'Esperteza' },
 ]
 : SHEET_VIRTUES
 }
 />
 <Patrimony {...props} />
 </div>
 <BackgroundsAndResources {...props} />
 </div>
 )
}

const SHEETS: Record<SheetKind, (props: Props) => ReactNode> = {
 mortal: MortalSheet,
 vampire: VampireSheet,
 other: OtherSpeciesSheet,
}

export function CharacterSheetPanel(props: Props) {
 const kind = resolveSheetKind(props.character.species)
 const Sheet = SHEETS[kind]
 return <Sheet {...props} />
}
