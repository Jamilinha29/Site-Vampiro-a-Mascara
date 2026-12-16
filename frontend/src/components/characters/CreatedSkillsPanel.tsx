import { useMemo, useState } from 'react'
import { useCompendium } from '../../hooks/useCompendium'
import { evaluatePlayerSkillLimit } from '../../lib/valdombraRules'
import type { CreatedSkill } from '../../types/profile'
import { ConfirmDialog } from '../ui/ConfirmDialog'

const DICE = ['D4', 'D6', 'D8', 'D10', 'D12', '2D10', 'D20'] as const
const ATTRIBUTES = [
 'Força',
 'Destreza',
 'Vigor',
 'Carisma',
 'Manipulação',
 'Aparência',
 'Percepção',
 'Inteligência',
 'Raciocínio',
] as const

type Props = {
 skills: CreatedSkill[]
 onChange: (skills: CreatedSkill[]) => Promise<void> | void
 busy?: boolean
 /** Nível do personagem para aplicar o limitador oficial `2 + floor(nivel/2)`. */
 characterLevel?: number
 /** Na sessão: botão Usar. */
 onUse?: (skill: CreatedSkill) => void
 compact?: boolean
}

function emptyDraft(): Omit<CreatedSkill, 'id'> {
 return {
 name: '',
 die: 'D10',
 attribute: 'Força',
 attributeMod: 0,
 howItWorks: '',
 manaCost: 0,
 bloodCost: 0,
 prerequisiteKey: '',
 }
}

export function CreatedSkillsPanel({ skills, onChange, busy, characterLevel, onUse, compact }: Props) {
 const { compendium } = useCompendium()
 const [editingId, setEditingId] = useState<string | null>(null)
 const [creating, setCreating] = useState(false)
 const [draft, setDraft] = useState(emptyDraft())
 const [confirmDeleteSkill, setConfirmDeleteSkill] = useState<CreatedSkill | null>(null)
 const skillLimit = useMemo(
 () => (characterLevel != null ? evaluatePlayerSkillLimit(characterLevel, skills) : null),
 [characterLevel, skills],
 )

 const prerequisiteOptions = useMemo(() => {
 const items: Array<{ key: string; label: string }> = []
 for (const r of compendium.abilities) {
 if (r.status === 'approved' && r.itemKey) {
 items.push({ key: r.itemKey, label: `Habilidade · ${r.name}` })
 }
 }
 for (const c of compendium.crafts.slice(0, 40)) {
 if (c.itemKey) items.push({ key: c.itemKey, label: `Ofício · ${c.name}` })
 }
 return items
 }, [compendium.abilities, compendium.crafts])

 function startCreate() {
 setCreating(true)
 setEditingId(null)
 setDraft(emptyDraft())
 }

 function startEdit(skill: CreatedSkill) {
 setCreating(false)
 setEditingId(skill.id)
 setDraft({
 name: skill.name,
 die: skill.die,
 attribute: skill.attribute,
 attributeMod: skill.attributeMod,
 howItWorks: skill.howItWorks,
 manaCost: skill.manaCost ?? 0,
 bloodCost: skill.bloodCost ?? 0,
 prerequisiteKey: skill.prerequisiteKey ?? '',
 })
 }

 async function save() {
 if (!draft.name.trim()) return
 const manaCost = Math.max(0, Math.floor(Number(draft.manaCost) || 0))
 const bloodCost = Math.max(0, Math.floor(Number(draft.bloodCost) || 0))
 const prerequisiteKey = draft.prerequisiteKey?.trim() || undefined
 try {
 if (creating) {
 const next: CreatedSkill = {
 id: crypto.randomUUID(),
 name: draft.name.trim(),
 die: draft.die,
 attribute: draft.attribute,
 attributeMod: draft.attributeMod,
 howItWorks: draft.howItWorks.trim(),
 manaCost,
 origin: 'player',
 ...(bloodCost > 0 ? { bloodCost } : {}),
 ...(prerequisiteKey ? { prerequisiteKey } : {}),
 }
 await onChange([...skills, next])
 } else if (editingId) {
 await onChange(
 skills.map((s) =>
 s.id === editingId
 ? {
 ...s,
 name: draft.name.trim(),
 die: draft.die,
 attribute: draft.attribute,
 attributeMod: draft.attributeMod,
 howItWorks: draft.howItWorks.trim(),
 manaCost,
 bloodCost: bloodCost > 0 ? bloodCost : undefined,
 prerequisiteKey,
 }
 : s,
 ),
 )
 }
 setCreating(false)
 setEditingId(null)
 setDraft(emptyDraft())
 } catch {
 // Mantém rascunho aberto para o jogador não perder o que digitou; o chamador exibe o erro.
 }
 }

 async function remove(id: string) {
 try {
 await onChange(skills.filter((s) => s.id !== id))
 if (editingId === id) {
 setEditingId(null)
 setDraft(emptyDraft())
 }
 } catch {
 // O chamador exibe o erro.
 }
 }

 const formOpen = creating || !!editingId

 return (
 <div className="space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="space-y-0.5">
 <p className="text-xs text-on-surface-variant">
 Técnicas e disciplinas do personagem — podem exigir pré-requisito do catálogo e gastar Mana/Glamour ou Sangue.
 </p>
 {skillLimit ? (
 <p className="text-[11px] font-semibold text-secondary">
 Habilidades: {skillLimit.label}
 {skillLimit.isLegacyOverCap
 ? ' · Ficha legada preservada (evolua de nível para liberar novos espaços)'
 : !skillLimit.canAddPlayerSkill
 ? ' · Limite do nível atingido'
 : ''}
 </p>
 ) : null}
 </div>
 <button
 type="button"
 className="btn-secondary"
 disabled={busy || formOpen || (skillLimit != null && !skillLimit.canAddPlayerSkill)}
 onClick={startCreate}
 >
 Criar Habilidade
 </button>
 </div>

 {formOpen ? (
 <div className="space-y-2 rounded border border-secondary/40 bg-secondary/5 p-3">
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Nome
 <input
 className="input-feudal mt-1 text-sm normal-case"
 value={draft.name}
 onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
 />
 </label>
 <div className="grid gap-2 sm:grid-cols-3">
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Dado
 <select
 className="input-feudal mt-1 normal-case"
 value={draft.die}
 onChange={(e) => setDraft((d) => ({ ...d, die: e.target.value }))}
 >
 {DICE.map((d) => (
 <option key={d} value={d}>
 {d}
 </option>
 ))}
 </select>
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Atributo
 <select
 className="input-feudal mt-1 normal-case"
 value={draft.attribute}
 onChange={(e) => setDraft((d) => ({ ...d, attribute: e.target.value }))}
 >
 {ATTRIBUTES.map((a) => (
 <option key={a} value={a}>
 {a}
 </option>
 ))}
 </select>
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Mod. atributo
 <input
 type="number"
 className="input-feudal mt-1"
 value={draft.attributeMod}
 onChange={(e) => setDraft((d) => ({ ...d, attributeMod: Number(e.target.value) || 0 }))}
 />
 </label>
 </div>
 <div className="grid gap-2 sm:grid-cols-3">
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Custo de Mana / Glamour
 <input
 type="number"
 min={0}
 className="input-feudal mt-1"
 value={draft.manaCost ?? 0}
 onChange={(e) => setDraft((d) => ({ ...d, manaCost: Math.max(0, Number(e.target.value) || 0) }))}
 />
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Custo de Sangue (Disciplina)
 <input
 type="number"
 min={0}
 max={10}
 className="input-feudal mt-1"
 value={draft.bloodCost ?? 0}
 onChange={(e) => setDraft((d) => ({ ...d, bloodCost: Math.max(0, Math.min(10, Number(e.target.value) || 0)) }))}
 />
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Pré-requisito no catálogo
 <select
 className="input-feudal mt-1 normal-case"
 value={draft.prerequisiteKey ?? ''}
 onChange={(e) => setDraft((d) => ({ ...d, prerequisiteKey: e.target.value }))}
 >
 <option value="">Sem pré-requisito</option>
 {prerequisiteOptions.map((opt) => (
 <option key={opt.key} value={opt.key}>
 {opt.label}
 </option>
 ))}
 </select>
 </label>
 </div>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Como funciona
 <textarea
 className="input-feudal mt-1 min-h-16 normal-case"
 value={draft.howItWorks}
 onChange={(e) => setDraft((d) => ({ ...d, howItWorks: e.target.value }))}
 placeholder="Descreva o efeito e o uso na mesa…"
 />
 </label>
 <div className="flex justify-end gap-2">
 <button
 type="button"
 className="btn-secondary"
 onClick={() => {
 setCreating(false)
 setEditingId(null)
 }}
 >
 Cancelar
 </button>
 <button type="button" className="btn-primary" disabled={busy || !draft.name.trim()} onClick={() => void save()}>
 Salvar habilidade
 </button>
 </div>
 </div>
 ) : null}

 {skills.length === 0 && !formOpen ? (
 <p className="text-sm text-on-surface-variant">Nenhuma habilidade criada ainda.</p>
 ) : (
 <ul className={`space-y-2 ${compact ? '' : ''}`}>
 {skills.map((skill) => (
 <li key={skill.id} className="rounded border border-outline-variant/35 bg-surface-container-lowest/40 p-3">
 <div className="flex flex-wrap items-start justify-between gap-2">
 <div>
 <p className="font-serif text-sm text-on-surface">{skill.name}</p>
 <p className="mt-0.5 text-[10px] tracking-wide text-secondary uppercase">
 {skill.die} · {skill.attribute}{' '}
 {skill.attributeMod >= 0 ? `+${skill.attributeMod}` : skill.attributeMod}
 {(skill.manaCost ?? 0) > 0 ? ` · mana ${skill.manaCost}` : ''}
 {(skill.bloodCost ?? 0) > 0 ? ` · sangue ${skill.bloodCost}` : ''}
 {skill.prerequisiteKey ? ` · req. ${skill.prerequisiteKey}` : ''}
 </p>
 </div>
 <div className="flex flex-wrap items-center gap-1.5">
 {onUse ? (
 <button type="button" className="btn-primary" disabled={busy} onClick={() => onUse(skill)}>
 Usar
 {(skill.manaCost ?? 0) > 0 ? ` · −${skill.manaCost} mana` : ''}
 {(skill.bloodCost ?? 0) > 0 ? ` · −${skill.bloodCost} sangue` : ''}
 </button>
 ) : null}
 <button type="button" className="btn-secondary" disabled={busy} onClick={() => startEdit(skill)}>
 Editar
 </button>
 <button
 type="button"
 className="btn-ghost-danger"
 disabled={busy}
 onClick={() => setConfirmDeleteSkill(skill)}
 >
 Excluir
 </button>
 </div>
 </div>
 {skill.howItWorks ? (
 <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">{skill.howItWorks}</p>
 ) : null}
 </li>
 ))}
 </ul>
 )}
 <ConfirmDialog
 open={Boolean(confirmDeleteSkill)}
 title="Excluir habilidade?"
 description={
 confirmDeleteSkill
 ? `A habilidade “${confirmDeleteSkill.name}” será removida desta ficha.`
 : ''
 }
 confirmLabel="Excluir"
 busy={busy}
 onCancel={() => setConfirmDeleteSkill(null)}
 onConfirm={() => {
 if (!confirmDeleteSkill) return
 const target = confirmDeleteSkill
 setConfirmDeleteSkill(null)
 void remove(target.id)
 }}
 />
 </div>
 )
}
