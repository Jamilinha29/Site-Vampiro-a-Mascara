import { useMemo, useState } from 'react'
import { useCompendium } from '../../hooks/useCompendium'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import { evaluatePlayerSkillLimit, foldLookup, inferReligionAlignment } from '../../lib/valdombraRules'
import type { CraftSpecializationSelection, CreatedSkill } from '../../types/profile'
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
  characterLevel?: number
  species?: string | null
  characterClass?: string | null
  subclass?: string | null
  secondarySubclass?: string | null
  religion?: string | null
  abilities?: Record<string, number> | null
  craftSpecializations?: CraftSpecializationSelection[]
  onUse?: (skill: CreatedSkill) => void
  onAdjustCharge?: (skill: CreatedSkill, delta: 1 | -1) => void
  compact?: boolean
}

function emptyDraft(): Omit<CreatedSkill, 'id'> {
  return {
    name: '',
    die: 'D10',
    attribute: 'Força',
    attributeMod: 0,
    description: '',
    howItWorks: '',
    manaCost: 0,
    bloodCost: 0,
    prerequisiteKey: '',
    resourceName: '',
    maxCharges: 0,
    currentCharges: 0,
  }
}

function normalizeTextToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function matchesClassOrSpecies(
  indicatedRaw: string | undefined,
  currentValue: string | null | undefined,
  allowAllToken = true,
): boolean {
  const ind = normalizeTextToken(indicatedRaw ?? '')
  if (!ind) return true
  if (allowAllToken && (ind.includes('todas') || ind.includes('todos') || ind.includes('qualquer'))) return true
  const cur = normalizeTextToken(currentValue ?? '')
  if (!cur) return false
  const tokens = ind
    .split(/[,;]+|\s+e\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
  return tokens.some((tok) => cur.includes(tok) || tok.includes(cur))
}

export function CreatedSkillsPanel({
  skills,
  onChange,
  busy,
  characterLevel,
  species,
  characterClass,
  subclass,
  secondarySubclass,
  religion,
  abilities,
  craftSpecializations,
  onUse,
  onAdjustCharge,
  compact,
}: Props) {
  const { compendium } = useCompendium()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [readyOpen, setReadyOpen] = useState(false)
  const [selectedReadyId, setSelectedReadyId] = useState<string | null>(null)
  const [draft, setDraft] = useState(emptyDraft())
  const [confirmDeleteSkill, setConfirmDeleteSkill] = useState<CreatedSkill | null>(null)

  const resources = useMemo(
    () => resolveResourceProfile(species || 'Mortal', characterClass, subclass, secondarySubclass),
    [species, characterClass, subclass, secondarySubclass],
  )

  const skillLimit = useMemo(
    () => (characterLevel != null ? evaluatePlayerSkillLimit(characterLevel, skills) : null),
    [characterLevel, skills],
  )

  const prerequisiteOptions = useMemo(() => {
    const items: Array<{ key: string; label: string }> = []
    const seen = new Set<string>()
    const scoredKeys = abilities
      ? new Set(Object.entries(abilities).filter(([, v]) => (v ?? 0) > 0).map(([k]) => foldLookup(k)))
      : null

    for (const row of [...(compendium.aptitudes ?? []), ...compendium.abilities]) {
      const k = row.itemKey ?? row.name
      if (!k || seen.has(foldLookup(k))) continue
      if (scoredKeys && !scoredKeys.has(foldLookup(k))) continue
      if (!scoredKeys && row.status && row.status !== 'approved') continue
      seen.add(foldLookup(k))
      items.push({ key: k, label: row.name })
    }
    for (const spec of craftSpecializations ?? []) {
      const k = spec.craftKey
      if (!k || seen.has(foldLookup(k))) continue
      seen.add(foldLookup(k))
      items.push({ key: k, label: spec.craftName })
    }
    return items.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  }, [compendium.aptitudes, compendium.abilities, abilities, craftSpecializations])

  const compatibleReadySkills = useMemo(() => {
    const list = compendium.readySkills ?? []
    const chosenKeys = new Set(skills.map((s) => foldLookup(s.readySkillKey ?? s.name)))
    const charFaithAlign = inferReligionAlignment(religion)
    const charFaithFold = foldLookup(religion)
    return list.filter((row) => {
      const m = row.metadata ?? {}
      const indClasses = typeof m.indicatedClasses === 'string' ? m.indicatedClasses : row.className
      const indSpecies = typeof m.indicatedSpecies === 'string' ? m.indicatedSpecies : ''
      const reqReligion = foldLookup(String(m.religion ?? m.religiao ?? m.restriction ?? m.restricao ?? ''))
      if (characterClass && !matchesClassOrSpecies(indClasses, characterClass, false)) return false
      if (species && indSpecies && !matchesClassOrSpecies(indSpecies, species, true)) return false
      if (
        reqReligion &&
        !reqReligion.includes('qualquer') &&
        !reqReligion.includes('todas') &&
        !reqReligion.includes('livre') &&
        !reqReligion.includes('nenhuma')
      ) {
        const reqAlign = inferReligionAlignment(reqReligion)
        if (reqAlign) {
          if (!charFaithAlign || charFaithAlign !== reqAlign) return false
        } else if (/(religiao|igreja|clero|ordem|devoto|fe )/.test(reqReligion)) {
          if (!charFaithFold || (!reqReligion.includes(charFaithFold) && !charFaithFold.includes(reqReligion))) {
            return false
          }
        }
      }
      return !chosenKeys.has(foldLookup(row.itemKey || row.name))
    })
  }, [compendium.readySkills, characterClass, species, religion, skills])

  const selectedReadyEntry = useMemo(
    () => compatibleReadySkills.find((r) => r.id === selectedReadyId) ?? null,
    [compatibleReadySkills, selectedReadyId],
  )

  function startCreate() {
    setCreating(true)
    setReadyOpen(false)
    setEditingId(null)
    setDraft(emptyDraft())
  }

  function startEdit(skill: CreatedSkill) {
    setCreating(false)
    setReadyOpen(false)
    setEditingId(skill.id)
    setDraft({
      name: skill.name,
      die: skill.die,
      attribute: skill.attribute,
      attributeMod: skill.attributeMod,
      description: skill.description ?? '',
      howItWorks: skill.howItWorks,
      manaCost: skill.manaCost ?? 0,
      bloodCost: skill.bloodCost ?? 0,
      prerequisiteKey: skill.prerequisiteKey ?? '',
      resourceName: skill.resourceName ?? '',
      maxCharges: skill.maxCharges ?? 0,
      currentCharges: skill.currentCharges ?? 0,
      readySkillKey: skill.readySkillKey,
    })
  }

  async function addReadySkill(row: (typeof compatibleReadySkills)[number]) {
    const m = row.metadata ?? {}
    const dieRaw = typeof m.die === 'string' ? m.die : 'D10'
    const dieToken = (/\d*D\d+/i.exec(dieRaw)?.[0] ?? 'D10').toUpperCase()
    const validDie = (DICE as readonly string[]).includes(dieToken) ? dieToken : 'D10'
    const attrRaw = typeof m.suggestedAttribute === 'string' ? m.suggestedAttribute : 'Força'
    const attr = (ATTRIBUTES as readonly string[]).find((a) => foldLookup(a) === foldLookup(attrRaw)) ?? 'Força'
    const bonusRaw = typeof m.bonusText === 'string' ? m.bonusText : ''
    const bonusNum = /-?\d+/.exec(bonusRaw)?.[0]
    const attributeMod = bonusNum ? Math.max(-5, Math.min(5, Math.floor(Number(bonusNum)))) : 1
    const maxCharges =
      typeof m.maxCharges === 'number' && Number.isFinite(m.maxCharges)
        ? Math.max(0, Math.min(5, Math.floor(m.maxCharges)))
        : 0
    const resourceName =
      typeof m.resourceName === 'string' && m.resourceName.trim() ? m.resourceName.trim() : undefined
    const usageCost = typeof m.usageCost === 'string' ? foldLookup(m.usageCost) : ''
    const hasExplicitZero = /\b0\b/.test(usageCost) || usageCost.includes('sem custo') || usageCost.includes('gratuito') || usageCost.includes('passiva')
    const costMatch = /\d+/.exec(usageCost)
    const costNum = costMatch ? parseInt(costMatch[0], 10) : 0
    const isMaterialOnlyCost =
      (usageCost.includes('insumo') || usageCost.includes('material') || usageCost.includes('ingrediente')) &&
      !usageCost.includes('mana') &&
      !usageCost.includes('glamour')
    const usesManaOrGlamourCost = !isMaterialOnlyCost && (usageCost.includes('mana') || usageCost.includes('glamour'))
    const manaCost =
      resources.showMana && usesManaOrGlamourCost && !hasExplicitZero
        ? Math.max(0, Math.min(100, costMatch ? costNum : 1))
        : 0
    const bloodCost =
      resources.showBlood && usageCost.includes('sangue') && !hasExplicitZero
        ? Math.max(0, Math.min(10, costMatch ? costNum : 1))
        : 0
    const next: CreatedSkill = {
      id: crypto.randomUUID(),
      readySkillKey: row.itemKey || row.name,
      name: row.name,
      die: validDie,
      attribute: attr,
      attributeMod,
      description: row.description.trim(),
      howItWorks: (typeof m.effect === 'string' ? m.effect : row.description).trim(),
      manaCost,
      origin: 'player',
      ...(bloodCost > 0 ? { bloodCost } : {}),
      ...(resourceName ? { resourceName } : {}),
      ...(maxCharges > 0 ? { maxCharges, currentCharges: 0 } : {}),
    }
    await onChange([...skills, next])
    setReadyOpen(false)
    setSelectedReadyId(null)
  }

  async function save() {
    if (!draft.name.trim()) return
    const manaCost = resources.showMana ? Math.max(0, Math.floor(Number(draft.manaCost) || 0)) : 0
    const bloodCost = resources.showBlood ? Math.max(0, Math.min(10, Math.floor(Number(draft.bloodCost) || 0))) : 0
    const prerequisiteKey = draft.prerequisiteKey?.trim() || undefined
    const maxCharges = Math.max(0, Math.min(5, Math.floor(Number(draft.maxCharges) || 0)))
    const resourceName = draft.resourceName?.trim() || undefined
    try {
      if (creating) {
        const next: CreatedSkill = {
          id: crypto.randomUUID(),
          name: draft.name.trim(),
          die: draft.die,
          attribute: draft.attribute,
          attributeMod: Math.floor(Number(draft.attributeMod) || 0),
          ...(draft.description?.trim() ? { description: draft.description.trim() } : {}),
          howItWorks: draft.howItWorks.trim(),
          manaCost,
          origin: 'player',
          ...(bloodCost > 0 ? { bloodCost } : {}),
          ...(prerequisiteKey ? { prerequisiteKey } : {}),
          ...(resourceName ? { resourceName } : {}),
          ...(maxCharges > 0 ? { maxCharges, currentCharges: 0 } : {}),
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
                  attributeMod: Math.floor(Number(draft.attributeMod) || 0),
                  description: draft.description?.trim() || undefined,
                  howItWorks: draft.howItWorks.trim(),
                  manaCost,
                  bloodCost: bloodCost > 0 ? bloodCost : undefined,
                  prerequisiteKey,
                  resourceName,
                  maxCharges: maxCharges > 0 ? maxCharges : undefined,
                  currentCharges:
                    maxCharges > 0 ? Math.min(maxCharges, Math.max(0, Math.floor(s.currentCharges ?? 0))) : undefined,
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
            Técnicas e disciplinas do personagem — escolha modelos prontos compatíveis com sua Classe ou crie técnicas autorais.
          </p>
          {skillLimit ? (
            <p className="text-[11px] font-semibold text-secondary">
              Habilidades: {skillLimit.label}
              {skillLimit.isLegacyOverCap
                ? ' · Ficha legada preservada — evolua de nível para liberar novos espaços'
                : !skillLimit.canAddPlayerSkill
                  ? ' · Limite do nível atingido'
                  : ''}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {compatibleReadySkills.length > 0 ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={busy || formOpen || (skillLimit != null && !skillLimit.canAddPlayerSkill)}
              onClick={() => {
                setReadyOpen((v) => !v)
                setSelectedReadyId(null)
              }}
            >
              {readyOpen ? 'Fechar Prontas' : 'Escolher Habilidade Pronta'}
            </button>
          ) : null}
          <button
            type="button"
            className="btn-secondary"
            disabled={busy || formOpen || (skillLimit != null && !skillLimit.canAddPlayerSkill)}
            onClick={startCreate}
          >
            Criar Habilidade
          </button>
        </div>
      </div>

      {readyOpen && !formOpen ? (
        <div className="space-y-3 rounded border border-secondary/40 bg-secondary/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-secondary uppercase">
              Modelos prontos compatíveis {characterClass ? `· ${characterClass}` : ''}
            </p>
            <span className="badge-neutral">{compatibleReadySkills.length} disponíveis</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {compatibleReadySkills.map((row) => {
              const m = row.metadata ?? {}
              const selected = selectedReadyId === row.id
              const resName = typeof m.resourceName === 'string' ? m.resourceName : ''
              const charges = typeof m.maxCharges === 'number' ? m.maxCharges : 0
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setSelectedReadyId(selected ? null : row.id)}
                  className={`flex h-full flex-col rounded border p-2.5 text-left text-xs transition ${
                    selected
                      ? 'border-accent-primary bg-accent-primary/14 text-on-surface'
                      : 'border-border-subtle bg-surface text-on-surface-variant hover:border-border-strong hover:text-on-surface'
                  }`}
                >
                  <span className="font-serif text-sm font-medium text-on-surface">{row.name}</span>
                  <span className="mt-1 text-[10px] text-secondary uppercase">
                    {typeof m.die === 'string' ? m.die : '1d20'} · {row.groupName || 'Geral'}
                    {charges > 0 && resName ? ` · ${charges} ${resName}` : ''}
                  </span>
                  <span className="mt-1 line-clamp-2 text-[11px] leading-snug text-on-surface-variant">
                    {row.description}
                  </span>
                </button>
              )
            })}
          </div>
          {selectedReadyEntry ? (
            <div className="space-y-2 rounded border border-accent-primary/40 bg-bg-inset/80 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="font-serif text-base text-on-surface">{selectedReadyEntry.name}</strong>
                <span className="badge-gold">{String(selectedReadyEntry.metadata?.die ?? '1d20')}</span>
              </div>
              <p className="text-on-surface-variant">
                <strong className="text-secondary">Descrição:</strong> {selectedReadyEntry.description}
              </p>
              {typeof selectedReadyEntry.metadata?.effect === 'string' ? (
                <p className="text-on-surface">
                  <strong className="text-secondary">Efeito:</strong> {selectedReadyEntry.metadata.effect}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-3 text-[11px] text-text-muted">
                {selectedReadyEntry.metadata?.suggestedAttribute ? (
                  <span>Atributo: {String(selectedReadyEntry.metadata.suggestedAttribute)}</span>
                ) : null}
                {selectedReadyEntry.metadata?.usageCost ? (
                  <span>Custo: {String(selectedReadyEntry.metadata.usageCost)}</span>
                ) : null}
                {selectedReadyEntry.metadata?.resourceName ? (
                  <span>
                    Recurso: {String(selectedReadyEntry.metadata.resourceName)} · até{' '}
                    {String(selectedReadyEntry.metadata.maxCharges ?? 0)} cargas
                  </span>
                ) : null}
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  className="btn-primary text-xs"
                  disabled={busy}
                  onClick={() => void addReadySkill(selectedReadyEntry)}
                >
                  Adicionar à ficha
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {formOpen ? (
        <div className="space-y-2.5 rounded border border-secondary/40 bg-secondary/5 p-3">
          <label className="block">
            <span className="field-label">Nome</span>
            <input
              className="input-feudal text-sm"
              value={draft.name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block">
              <span className="field-label">Dado</span>
              <select
                className="input-feudal"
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
            <label className="block">
              <span className="field-label">Atributo</span>
              <select
                className="input-feudal"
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
            <label className="block">
              <span className="field-label">Modificador inteiro</span>
              <input
                type="number"
                step={1}
                className="input-feudal"
                value={draft.attributeMod}
                onChange={(e) => setDraft((d) => ({ ...d, attributeMod: Math.trunc(Number(e.target.value) || 0) }))}
              />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {resources.showMana ? (
              <label className="block">
                <span className="field-label">Custo de {resources.manaLabel}</span>
                <input
                  type="number"
                  step={1}
                  min={0}
                  className="input-feudal"
                  value={draft.manaCost ?? 0}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, manaCost: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))
                  }
                />
              </label>
            ) : null}
            {resources.showBlood ? (
              <label className="block">
                <span className="field-label">Custo de Sangue — Disciplina</span>
                <input
                  type="number"
                  step={1}
                  min={0}
                  max={10}
                  className="input-feudal"
                  value={draft.bloodCost ?? 0}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      bloodCost: Math.max(0, Math.min(10, Math.floor(Number(e.target.value) || 0))),
                    }))
                  }
                />
              </label>
            ) : null}
            <label className="block">
              <span className="field-label">Pré-requisito</span>
              <select
                className="input-feudal"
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
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">Recurso acumulado — opcional</span>
              <input
                className="input-feudal"
                placeholder="Ex.: Pontos de Análise, Pontos de Guarda"
                value={draft.resourceName ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, resourceName: e.target.value }))}
              />
            </label>
            <label className="block">
              <span className="field-label">Limite de cargas — 0 a 5</span>
              <input
                type="number"
                step={1}
                min={0}
                max={5}
                className="input-feudal"
                value={draft.maxCharges ?? 0}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    maxCharges: Math.max(0, Math.min(5, Math.floor(Number(e.target.value) || 0))),
                  }))
                }
              />
            </label>
          </div>
          <label className="block">
            <span className="field-label">Descrição narrativa</span>
            <textarea
              className="input-feudal min-h-14"
              value={draft.description ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
              placeholder="Descreva a origem, estilo ou postura da técnica…"
            />
          </label>
          <label className="block">
            <span className="field-label">Efeito mecânico</span>
            <textarea
              className="input-feudal min-h-16"
              value={draft.howItWorks}
              onChange={(e) => setDraft((d) => ({ ...d, howItWorks: e.target.value }))}
              placeholder="Descreva o efeito exato e o uso na mesa…"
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

      {skills.length === 0 && !formOpen && !readyOpen ? (
        <p className="text-sm text-on-surface-variant">Nenhuma habilidade adicionada ainda.</p>
      ) : (
        <ul className={`space-y-2 ${compact ? '' : ''}`}>
          {skills.map((skill) => {
            const hasCharges = (skill.maxCharges ?? 0) > 0
            const curCharges = Math.max(0, Math.floor(skill.currentCharges ?? 0))
            return (
              <li key={skill.id} className="rounded border border-outline-variant/35 bg-surface-container-lowest/40 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-serif text-sm text-on-surface">{skill.name}</p>
                    <p className="mt-0.5 text-[10px] tracking-wide text-secondary uppercase">
                      {skill.die} · {skill.attribute}{' '}
                      {skill.attributeMod >= 0 ? `+${skill.attributeMod}` : skill.attributeMod}
                      {resources.showMana && (skill.manaCost ?? 0) > 0
                        ? ` · ${resources.manaLabel.toLowerCase()} ${skill.manaCost}`
                        : ''}
                      {resources.showBlood && (skill.bloodCost ?? 0) > 0 ? ` · sangue ${skill.bloodCost}` : ''}
                      {skill.prerequisiteKey ? ` · req. ${skill.prerequisiteKey}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onUse ? (
                      <button type="button" className="btn-primary" disabled={busy} onClick={() => onUse(skill)}>
                        Usar
                        {resources.showMana && (skill.manaCost ?? 0) > 0
                          ? ` · −${skill.manaCost} ${resources.manaLabel.toLowerCase()}`
                          : ''}
                        {resources.showBlood && (skill.bloodCost ?? 0) > 0 ? ` · −${skill.bloodCost} sangue` : ''}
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
                {hasCharges ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-secondary/30 bg-secondary/8 px-2.5 py-1.5 text-xs">
                    <span className="font-medium text-secondary">
                      {skill.resourceName || 'Cargas'} — {curCharges} de {skill.maxCharges}
                    </span>
                    {onAdjustCharge ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className="btn-secondary px-2 py-0.5 text-[11px]"
                          disabled={busy || curCharges >= (skill.maxCharges ?? 0)}
                          onClick={() => onAdjustCharge(skill, 1)}
                        >
                          Acumular +1
                        </button>
                        <button
                          type="button"
                          className="btn-secondary px-2 py-0.5 text-[11px]"
                          disabled={busy || curCharges <= 0}
                          onClick={() => onAdjustCharge(skill, -1)}
                        >
                          Gastar -1
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {skill.description ? (
                  <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">{skill.description}</p>
                ) : null}
                {skill.howItWorks ? (
                  <p className="mt-1 text-xs leading-relaxed text-on-surface">
                    {skill.description ? <strong className="text-secondary">Efeito: </strong> : null}
                    {skill.howItWorks}
                  </p>
                ) : null}
              </li>
            )
          })}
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
