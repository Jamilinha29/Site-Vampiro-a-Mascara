import { useMemo, useState, type ReactNode } from 'react'
import { DotRating } from '../domain/DotRating'
import { useToast } from '../ui/useToast'
import { useCompendium } from '../../hooks/useCompendium'
import type { CharacterIdentity, CreatedSkill, ProfileCharacterSummary } from '../../types/profile'
import { resolveResourceProfile, resolveSheetKind, type SheetKind } from '../../lib/characterSheetKind'
import { SECOND_SUBCLASS_CHOICE_LEVEL, SUBCLASS_CHOICE_LEVEL } from '../../lib/characterProgression'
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
 SHEET_BACKGROUNDS,
 SHEET_VIRTUES,
} from '../../lib/characterSheetStats'
import type { AbilityCategory } from '../../stores/characterWizardStore'

const EXTRA_BACKGROUNDS = [
 { key: 'refugio', label: 'Refúgio / Moradia' },
 { key: 'dominio', label: 'Domínio / Território' },
 { key: 'influencia', label: 'Influência Institucional' },
 { key: 'reputacao', label: 'Reputação' },
 { key: 'mentor', label: 'Mentor de Ofício' },
 { key: 'criados', label: 'Servidores & Séquito' },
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
 <Field label="Espécie" value={character.species} hint="Definida na criação" />
 <Field
 label="Condição social"
 value={idn?.socialRank || '—'}
 hint="Identidade social na crônica"
 />
 <Field
 label="Ofício principal"
 value={idn?.craftName || '—'}
 hint="Ocupação ou profissão"
 />
 <EditableIdentityField
 label="Casa & legado"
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
 <Field label="Fé" value={idn?.faith ?? '—'} />
 <Field label="Clã" value={character.clan ?? '—'} />
 </div>
 )
}

function SectionCard({
 title,
 children,
 compact,
}: {
 title: string
 children: ReactNode
 compact?: boolean
}) {
 return (
 <section className={`mesa-panel flex h-full min-w-0 flex-col overflow-hidden ${compact ? 'space-y-2.5 p-3.5 sm:p-4' : 'space-y-3.5 p-4 sm:p-5'}`}>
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

 const specialtiesByBase = useMemo(() => {
 const map = new Map<string, string[]>()
 for (const row of compendium.abilities) {
 if (row.status !== 'specialty' || !row.parentKey) continue
 const cur = map.get(row.parentKey) ?? []
 cur.push(row.name)
 map.set(row.parentKey, cur)
 }
 return map
 }, [compendium.abilities])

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

 const eligibleSpecialtyItems = useMemo(() => {
 const entries: Array<{
 key: string
 label: string
 groupTitle: string
 value: number
 specs: string[]
 options: string[]
 }> = []
 for (const g of resolvedAbilityGroups) {
 for (const item of g.items) {
 const value = readSheetStat(stats, item.key, 0)
 const specs = specialtiesMap[item.key] ?? []
 const catalogSpecs = specialtiesByBase.get(item.key) ?? []
 const options = Array.from(new Set([...catalogSpecs, ...specs]))
 if ((value > 0 && options.length > 0) || specs.length > 0) {
 entries.push({
 key: item.key,
 label: item.label,
 groupTitle: g.title,
 value,
 specs,
 options,
 })
 }
 }
 }
 return entries
 }, [resolvedAbilityGroups, specialtiesByBase, specialtiesMap, stats])

 const totalSelectedSpecs = useMemo(
 () => eligibleSpecialtyItems.reduce((acc, entry) => acc + entry.specs.length, 0),
 [eligibleSpecialtyItems],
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

 <SectionCard title="Aptidões">
 <p className="text-[11px] text-on-surface-variant">
 Nível {level}: até {limits.Talentos} talentos, {limits.Perícias} perícias, {limits.Conhecimentos}{' '}
 conhecimentos · cada aptidão pode evoluir até {limits.maxDotsEvolved} pts.
 </p>
 <div className="grid gap-3 md:grid-cols-3">
 {resolvedAbilityGroups.map((g) => {
 const category = g.category as AbilityCategory
 const used = countActiveAbilities(stats, g.items)
 const cap = limits[category]
 return (
 <div
 key={g.title}
 className="min-w-0 rounded-md border border-outline-variant/25 bg-surface-container-lowest/35 p-3.5"
 >
 <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-outline-variant/20 pb-1.5">
 <h4 className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
 {g.title}
 </h4>
 <span
 className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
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
 {g.items.map((item) => {
 const value = readSheetStat(stats, item.key, 0)
 const craftTag = item.key === 'oficios' ? props.character.identity?.craftName : null
 return (
 <li
 key={item.key}
 className="min-w-0 border-b border-outline-variant/15 pb-1.5 text-xs last:border-b-0 last:pb-0"
 >
 <div className="flex min-w-0 items-center justify-between gap-2">
 <span className="min-w-0 truncate leading-snug text-on-surface-variant" title={craftTag ? `${item.label} · ${craftTag}` : item.label}>
 {item.label}
 {craftTag ? <span className="ml-1 text-[10px] text-secondary">· {craftTag}</span> : null}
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
 </div>
 )
 })}
 </div>

 <div className="min-w-0 rounded-md border border-outline-variant/25 bg-surface-container-lowest/35 p-3.5">
 <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/20 pb-1.5">
 <div>
 <h4 className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
 Especialidades
 </h4>
 <p className="mt-0.5 text-[11px] text-on-surface-variant">
 Especialidades vinculadas às aptidões pontuadas acima · até 3 por aptidão.
 </p>
 </div>
 <span className="rounded border border-outline-variant/35 bg-surface-container/60 px-2 py-0.5 text-[10px] font-semibold text-secondary">
 {totalSelectedSpecs} {totalSelectedSpecs === 1 ? 'ativa' : 'ativas'}
 </span>
 </div>

 {eligibleSpecialtyItems.length === 0 ? (
 <p className="text-xs text-on-surface-variant">
 Pontue uma aptidão acima para liberar suas especialidades correspondentes.
 </p>
 ) : (
 <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
 {eligibleSpecialtyItems.map((entry) => {
 const canEditEntry = Boolean(editable && props.onPatchIdentity && entry.value > 0 && entry.options.length > 0)
 return (
 <div
 key={entry.key}
 className="min-w-0 rounded border border-outline-variant/25 bg-surface-container/35 p-2.5"
 >
 <div className="mb-1.5 flex items-center justify-between gap-2">
 <div className="min-w-0">
 <span className="block truncate text-xs font-semibold text-on-surface" title={entry.label}>
 {entry.label}
 </span>
 <span className="text-[10px] tracking-wider text-outline uppercase">
 {entry.groupTitle}
 </span>
 </div>
 <span className="shrink-0 text-[10px] font-semibold text-secondary">
 {entry.specs.length}/3
 </span>
 </div>

 {canEditEntry ? (
 <div className="flex flex-wrap gap-1.5">
 {entry.options.map((spName) => {
 const active = entry.specs.includes(spName)
 return (
 <button
 key={spName}
 type="button"
 disabled={saving}
 aria-pressed={active}
 onClick={() => {
 const nextList = active
 ? entry.specs.filter((s) => s !== spName)
 : [...entry.specs, spName].slice(0, 3)
 const nextMap = { ...specialtiesMap }
 if (nextList.length > 0) nextMap[entry.key] = nextList
 else delete nextMap[entry.key]
 void props.onPatchIdentity?.({ specialties: nextMap })
 }}
 className={`min-h-[24px] cursor-pointer rounded border px-2 py-0.5 text-[10.5px] transition ${
 active
 ? 'border-secondary/75 bg-secondary/20 font-medium text-secondary shadow-[0_0_10px_-4px_rgba(158,27,45,0.5)]'
 : 'border-outline-variant/40 bg-surface-container-lowest/70 text-on-surface-variant hover:border-secondary/50 hover:text-on-surface'
 }`}
 >
 {spName}
 </button>
 )
 })}
 </div>
 ) : entry.specs.length > 0 ? (
 <div className="flex flex-wrap gap-1">
 {entry.specs.map((sp) => (
 <span
 key={sp}
 className="inline-flex items-center rounded border border-secondary/45 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-medium text-secondary"
 >
 {sp}
 </span>
 ))}
 </div>
 ) : (
 <p className="text-[11px] text-on-surface-variant">Nenhuma especialidade selecionada.</p>
 )}
 </div>
 )
 })}
 </div>
 )}
 </div>
 </SectionCard>
 </div>
 )
}

function PathAndVirtues(props: Props & { title?: string; virtueLabels?: readonly { key: string; label: string }[] }) {
 const { stats, editable, setStat, saving } = useSheetStats(props)
 const virtues = props.virtueLabels ?? SHEET_VIRTUES
 const path = readSheetStat(stats, PATH_KEY, 0)

 return (
 <SectionCard title={props.title ?? 'Trilha & virtudes'}>
 <p className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">Trilha / Humanidade</p>
 <div className="mt-2 mb-4">
 <DotRating
 value={path}
 min={0}
 max={10}
 readOnly={!editable || saving}
 onChange={editable ? (v) => void setStat(PATH_KEY, v) : undefined}
 />
 </div>
 <ul className="space-y-2">
 {virtues.map((v) => (
 <li key={v.key} className="flex items-center justify-between text-sm">
 <span className="text-on-surface-variant">{v.label}</span>
 <DotRating
 value={readSheetStat(stats, v.key, 0)}
 min={0}
 max={5}
 tone="gold"
 readOnly={!editable || saving}
 onChange={editable ? (n) => void setStat(v.key, n) : undefined}
 />
 </li>
 ))}
 </ul>
 </SectionCard>
 )
}

function BackgroundsAndResources(props: Props) {
 const { stats, editable, setStat, saving } = useSheetStats(props)
 const [noteDraft, setNoteDraft] = useState(props.character.identity?.backgroundsNote ?? '')
 const [editingNote, setEditingNote] = useState(false)

 return (
 <SectionCard title="Antecedentes & recursos">
 <p className="mb-3 text-xs text-on-surface-variant">
 Posses, vínculos e vantagens da vida na crônica: Recursos, Aliados, Contatos, Refúgio, Domínio, Influência,
 Mentor e Séquito.
 </p>
 <ul className="space-y-2">
 {[...SHEET_BACKGROUNDS, ...EXTRA_BACKGROUNDS].map((b) => (
 <li key={b.key} className="flex items-center justify-between text-sm">
 <span className="text-on-surface-variant">{b.label}</span>
 <DotRating
 value={readSheetStat(stats, b.key, 0)}
 min={0}
 max={5}
 readOnly={!editable || saving}
 onChange={editable ? (v) => void setStat(b.key, v) : undefined}
 />
 </li>
 ))}
 </ul>

 <div className="mt-3 border-t border-outline-variant/30 pt-3">
 <div className="flex items-center justify-between gap-2">
 <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
 Posses, oficinas, favores e acordos
 </p>
 {props.onPatchIdentity && !editingNote ? (
 <button
 type="button"
 className="text-[11px] text-secondary underline"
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
 <div className="mt-2 space-y-2">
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
 <p className="mt-1 text-xs text-on-surface-variant">
 {props.character.identity?.backgroundsNote || 'Nenhuma posse ou vínculo detalhado ainda.'}
 </p>
 )}
 </div>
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
 <PathAndVirtues {...props} title="Virtudes & caminho" />
 <BackgroundsAndResources {...props} />
 </div>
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
 <BackgroundsAndResources {...props} />
 </div>
 </div>
 )
}

function OtherSpeciesSheet(props: Props) {
 const { character } = props
 const isFae = resolveResourceProfile(character.species).showDreamEssence
 const pathTitle = isFae ? 'Trilha do Juramento Feérico' : 'Trilha & virtudes'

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
 title={pathTitle}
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
 <BackgroundsAndResources {...props} />
 </div>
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
