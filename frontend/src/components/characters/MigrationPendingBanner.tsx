import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useCompendium } from '../../hooks/useCompendium'
import { playerQueryKeys } from '../../lib/queryKeys'
import { resolveCharacterClass } from '../../lib/characterOptions'
import {
  MAX_CRAFT_FAMILIES,
  MAX_SPECIALIZATIONS,
  MAX_SPECIALIZATIONS_PER_ORIGIN,
  OFFICIAL_CRAFT_FAMILIES,
  WEAPON_TYPE_OPTIONS,
  craftIncomeTierForFamily,
  foldLookup,
  hasPendingMigrationChoices,
  initialToolForCraft,
  normalizeCraftCompetenceKey,
  resolveCanonicalCraftFamily,
} from '../../lib/valdombraRules'
import type {
  CraftSpecializationSelection,
  CreatedSkill,
  ProfileCharacterSummary,
} from '../../types/profile'
import { mergeCharacterIntoProfileCache } from './useCharacterPortraitEditor'
import { SubclassSelectorPanel } from './SubclassSelectorPanel'
import { useToast } from '../ui/useToast'

type Props = {
  character: ProfileCharacterSummary
}

export function MigrationPendingBanner({ character }: Props) {
  const pending = character.pendingMigrationChoices
  const [openModal, setOpenModal] = useState<'professions' | 'weapons' | 'subclass' | null>(null)

  if (!hasPendingMigrationChoices(pending)) return null

  const needsProfessions = Boolean(pending?.needsProfessions)
  const missingWeaponIds = pending?.skillsMissingWeaponType ?? []
  const missingWeaponSkills = (character.createdSkills ?? []).filter((sk) =>
    missingWeaponIds.includes(sk.id),
  )
  const needsSubclass = Boolean(pending?.needsSubclass)
  const isDraftOrReview =
    !character.approval ||
    character.approval === 'draft' ||
    character.approval === 'changes' ||
    Boolean(character.needsRuleReview)

  if (!needsProfessions && missingWeaponSkills.length === 0 && !needsSubclass) {
    return null
  }

  return (
    <>
      <section
        aria-label="Atualização automática da ficha"
        className="rounded-lg border border-secondary/45 bg-secondary/10 p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">
                auto_fix_high
              </span>
              <p className="font-serif text-sm font-semibold text-on-surface">
                Sua ficha foi atualizada automaticamente — complete as escolhas novas abaixo sem perder nada
              </p>
              {isDraftOrReview ? (
                <span className="rounded-full border border-secondary/40 bg-surface px-2 py-0.5 text-[10px] font-medium text-secondary">
                  Rascunho / revisão preservado
                </span>
              ) : null}
            </div>
            <p className="text-xs text-on-surface-variant">
              Todos os seus pontos de vida, reservas, CA, atributos, moedas, itens e habilidades anteriores foram mantidos intactos.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {needsProfessions ? (
            <button
              type="button"
              className="btn-primary inline-flex items-center gap-1.5 text-xs"
              onClick={() => setOpenModal('professions')}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                handyman
              </span>
              Escolher Ofícios e Especializações
            </button>
          ) : null}

          {missingWeaponSkills.length > 0 ? (
            <button
              type="button"
              className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              onClick={() => setOpenModal('weapons')}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                swords
              </span>
              Vincular Tipo de Arma ({missingWeaponSkills.length})
            </button>
          ) : null}

          {needsSubclass ? (
            <button
              type="button"
              className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              onClick={() => setOpenModal('subclass')}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                military_tech
              </span>
              Escolher Subclasse Desbloqueada
            </button>
          ) : null}
        </div>
      </section>

      {openModal === 'professions' ? (
        <ProfessionsMigrationModal
          character={character}
          onClose={() => setOpenModal(null)}
        />
      ) : null}

      {openModal === 'weapons' ? (
        <WeaponTypeMigrationModal
          character={character}
          skills={missingWeaponSkills}
          onClose={() => setOpenModal(null)}
        />
      ) : null}

      {openModal === 'subclass' ? (
        <SubclassMigrationModal
          character={character}
          onClose={() => setOpenModal(null)}
        />
      ) : null}
    </>
  )
}

function ProfessionsMigrationModal({
  character,
  onClose,
}: {
  character: ProfileCharacterSummary
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const { compendium } = useCompendium()
  const [selectedFamilies, setSelectedFamilies] = useState<string[]>(
    () => character.identity?.craftFamilies ?? [],
  )
  const [selectedSpecs, setSelectedSpecs] = useState<CraftSpecializationSelection[]>(
    () => character.identity?.craftSpecializations ?? [],
  )
  const [saving, setSaving] = useState(false)

  const craftsByFamily = useMemo(() => {
    const map = new Map<string, typeof compendium.crafts>()
    for (const family of OFFICIAL_CRAFT_FAMILIES) map.set(family, [])
    for (const entry of compendium.crafts) {
      const fam = resolveCanonicalCraftFamily(entry.groupName)
      if (!fam) continue
      const list = map.get(fam) ?? []
      list.push(entry)
      map.set(fam, list)
    }
    return map
  }, [compendium.crafts])

  function toggleFamily(family: string) {
    const exists = selectedFamilies.some(
      (f) => foldLookup(resolveCanonicalCraftFamily(f) ?? f) === foldLookup(family),
    )
    if (exists) {
      setSelectedFamilies((prev) =>
        prev.filter((f) => foldLookup(resolveCanonicalCraftFamily(f) ?? f) !== foldLookup(family)),
      )
      setSelectedSpecs((prev) =>
        prev.filter((s) => foldLookup(resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId) !== foldLookup(family)),
      )
      return
    }
    if (selectedFamilies.length >= MAX_CRAFT_FAMILIES) return
    setSelectedFamilies((prev) => [...prev, family])
  }

  function toggleSpec(family: string, craftKey: string, craftName: string, competenceKey?: string | null) {
    const foldedFamily = foldLookup(family)
    const exists = selectedSpecs.some(
      (s) => foldLookup(s.craftKey) === foldLookup(craftKey) && foldLookup(s.oficioOrigemId) === foldedFamily,
    )
    if (exists) {
      setSelectedSpecs((prev) =>
        prev.filter(
          (s) => !(foldLookup(s.craftKey) === foldLookup(craftKey) && foldLookup(s.oficioOrigemId) === foldedFamily),
        ),
      )
      return
    }
    const alreadyFromOrigin = selectedSpecs.filter(
      (s) => foldLookup(resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId) === foldedFamily,
    ).length
    if (alreadyFromOrigin >= MAX_SPECIALIZATIONS_PER_ORIGIN) {
      push(`Limite de ${MAX_SPECIALIZATIONS_PER_ORIGIN} especialização por ofício distinto.`, 'error')
      return
    }
    if (selectedSpecs.length >= MAX_SPECIALIZATIONS) {
      push(`Limite máximo de ${MAX_SPECIALIZATIONS} especializações atingido.`, 'error')
      return
    }
    setSelectedSpecs((prev) => [
      ...prev,
      {
        oficioOrigemId: family,
        craftKey,
        craftName,
        competenceKey: competenceKey ? normalizeCraftCompetenceKey(competenceKey) : null,
        role: prev.length === 0 ? 'primary' : 'secondary',
        specialtyLevel: 0,
        knowledgePoints: 0,
        unlockedRecipes: [],
      },
    ])
  }

  const primaryFamily = selectedFamilies[0] ?? selectedSpecs[0]?.oficioOrigemId ?? null
  const previewTool = primaryFamily ? initialToolForCraft({ family: primaryFamily }) : null

  async function handleConfirm() {
    if (saving || (selectedFamilies.length === 0 && selectedSpecs.length === 0)) return
    setSaving(true)
    try {
      const result = await api.resolveCharacterMigration(character.id, {
        craftFamilies: selectedFamilies,
        craftSpecializations: selectedSpecs,
      })
      mergeCharacterIntoProfileCache(qc, result.character)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      push(
        result.initialToolAdded
          ? `Ofícios salvos no Nível 0 (Iniciante). Ferramenta inicial entregue: ${result.initialToolAdded}.`
          : 'Ofícios e especializações salvos no Nível 0 (Iniciante).',
        'success',
      )
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível salvar os ofícios.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-professions-title"
      onClick={onClose}
    >
      <div
        className="card-surface flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Atualização da ficha</p>
            <h2 id="migration-professions-title" className="font-serif text-lg text-on-surface">
              Escolher Ofícios e Especializações
            </h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              Selecione até {MAX_CRAFT_FAMILIES} ofícios distintos e até {MAX_SPECIALIZATIONS} especializações (máx. {MAX_SPECIALIZATIONS_PER_ORIGIN} por ofício). Todas iniciam no <strong>Nível 0 — Iniciante</strong>.
            </p>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {OFFICIAL_CRAFT_FAMILIES.map((family) => {
            const idx = selectedFamilies.findIndex(
              (f) => foldLookup(resolveCanonicalCraftFamily(f) ?? f) === foldLookup(family),
            )
            const chosen = idx >= 0
            const disabled = !chosen && selectedFamilies.length >= MAX_CRAFT_FAMILIES
            const tier = craftIncomeTierForFamily(family)
            return (
              <button
                key={family}
                type="button"
                disabled={disabled}
                aria-pressed={chosen}
                onClick={() => toggleFamily(family)}
                className={`rounded border px-3 py-2 text-left text-xs transition ${
                  chosen
                    ? 'border-primary bg-primary/15 text-on-surface'
                    : disabled
                      ? 'cursor-not-allowed border-outline-variant/25 opacity-45'
                      : 'border-outline-variant/40 bg-surface-container-low/50 text-on-surface-variant hover:border-secondary/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-medium text-on-surface">{family}</span>
                  {chosen ? (
                    <span className="rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                      {idx === 0 ? 'Principal' : 'Secundário'}
                    </span>
                  ) : null}
                </div>
                {tier ? (
                  <span className="mt-1 block text-[10px] text-on-surface-variant">
                    Renda base: {tier.label}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>

        {selectedFamilies.length > 0 ? (
          <div className="space-y-3 rounded border border-outline-variant/35 bg-surface-container-low/30 p-3">
            <p className="text-[11px] font-semibold uppercase text-secondary">
              Especializações disponíveis ({selectedSpecs.length}/{MAX_SPECIALIZATIONS})
            </p>
            {selectedFamilies.map((family) => {
              const items = craftsByFamily.get(family) ?? []
              return (
                <div key={family} className="space-y-1.5">
                  <p className="text-xs font-medium text-on-surface">{family}</p>
                  {items.length === 0 ? (
                    <button
                      type="button"
                      className={`rounded border px-2.5 py-1 text-xs ${
                        selectedSpecs.some((s) => foldLookup(s.oficioOrigemId) === foldLookup(family))
                          ? 'border-primary bg-primary/15 text-on-surface'
                          : 'border-outline-variant/40 text-on-surface-variant'
                      }`}
                      onClick={() => toggleSpec(family, foldLookup(family), family, null)}
                    >
                      {family} (Especialização Geral)
                    </button>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((item) => {
                        const key = item.itemKey || item.id
                        const active = selectedSpecs.some(
                          (s) =>
                            foldLookup(s.craftKey) === foldLookup(key) &&
                            foldLookup(s.oficioOrigemId) === foldLookup(family),
                        )
                        const compKey =
                          typeof item.metadata?.competenceKey === 'string'
                            ? item.metadata.competenceKey
                            : null
                        return (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleSpec(family, key, item.name, compKey)}
                            className={`rounded border px-2.5 py-1 text-xs transition ${
                              active
                                ? 'border-primary bg-primary/20 text-on-surface'
                                : 'border-outline-variant/40 bg-surface text-on-surface-variant hover:border-secondary/60'
                            }`}
                          >
                            {item.name}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : null}

        {previewTool && !character.initialToolGranted ? (
          <p className="rounded border border-secondary/35 bg-secondary/10 px-3 py-2 text-xs text-on-surface">
            Ferramenta inicial incluída automaticamente ao confirmar: <strong>{previewTool.name}</strong> ({previewTool.weightKg} kg).
          </p>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={saving || selectedFamilies.length === 0}
            onClick={() => void handleConfirm()}
          >
            {saving ? 'Salvando…' : 'Confirmar Ofícios'}
          </button>
        </div>
      </div>
    </div>
  )
}

function WeaponTypeMigrationModal({
  character,
  skills,
  onClose,
}: {
  character: ProfileCharacterSummary
  skills: CreatedSkill[]
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [selections, setSelections] = useState<
    Record<string, { weaponType: string; dismissed: boolean }>
  >(() => {
    const initial: Record<string, { weaponType: string; dismissed: boolean }> = {}
    for (const sk of skills) {
      initial[sk.id] = { weaponType: sk.weaponType ?? '', dismissed: false }
    }
    return initial
  })
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (saving) return
    const updates = skills
      .map((sk) => {
        const entry = selections[sk.id]
        if (!entry) return null
        if (entry.dismissed) {
          return { skillId: sk.id, weaponType: null, isWeaponDamageSkill: false }
        }
        if (entry.weaponType.trim()) {
          return { skillId: sk.id, weaponType: entry.weaponType.trim(), isWeaponDamageSkill: true }
        }
        return null
      })
      .filter((v): v is { skillId: string; weaponType: string | null; isWeaponDamageSkill: boolean } => v !== null)

    if (updates.length === 0) {
      push('Selecione um tipo de arma ou marque a opção para dispensar ao menos uma habilidade.', 'info')
      return
    }

    setSaving(true)
    try {
      const result = await api.resolveCharacterMigration(character.id, {
        skillWeaponTypes: updates,
      })
      mergeCharacterIntoProfileCache(qc, result.character)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      push('Habilidades atualizadas com sucesso.', 'success')
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível salvar os tipos de arma.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-weapons-title"
      onClick={onClose}
    >
      <div
        className="card-surface flex max-h-[90vh] w-full max-w-xl flex-col gap-4 overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Atualização da ficha</p>
            <h2 id="migration-weapons-title" className="font-serif text-lg text-on-surface">
              Vincular Tipo de Arma em Habilidades Antigas
            </h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              Informe qual tipo de arma cada habilidade de combate utiliza ou dispense caso não seja uma habilidade de dano de arma.
            </p>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        <ul className="space-y-3">
          {skills.map((sk) => {
            const state = selections[sk.id] ?? { weaponType: '', dismissed: false }
            return (
              <li
                key={sk.id}
                className="space-y-2 rounded border border-outline-variant/40 bg-surface-container-low/40 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-serif text-sm text-on-surface">{sk.name}</span>
                  <span className="text-[11px] text-on-surface-variant">
                    {sk.die} · {sk.attribute}
                  </span>
                </div>
                {sk.howItWorks ? (
                  <p className="text-xs text-on-surface-variant">{sk.howItWorks}</p>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-2 sm:items-center">
                  <select
                    aria-label={`Tipo de arma para ${sk.name}`}
                    className="input-feudal text-xs normal-case"
                    disabled={state.dismissed}
                    value={state.weaponType}
                    onChange={(e) =>
                      setSelections((prev) => ({
                        ...prev,
                        [sk.id]: { weaponType: e.target.value, dismissed: false },
                      }))
                    }
                  >
                    <option value="">Selecionar tipo de arma…</option>
                    {WEAPON_TYPE_OPTIONS.map((wt) => (
                      <option key={wt} value={wt}>
                        {wt}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-xs text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={state.dismissed}
                      onChange={(e) =>
                        setSelections((prev) => ({
                          ...prev,
                          [sk.id]: {
                            weaponType: e.target.checked ? '' : state.weaponType,
                            dismissed: e.target.checked,
                          },
                        }))
                      }
                    />
                    <span>Não é habilidade de dano de arma</span>
                  </label>
                </div>
              </li>
            )
          })}
        </ul>

        <div className="flex justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Salvando…' : 'Salvar vínculos'}
          </button>
        </div>
      </div>
    </div>
  )
}

function SubclassMigrationModal({
  character,
  onClose,
}: {
  character: ProfileCharacterSummary
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const { compendium } = useCompendium()
  const [saving, setSaving] = useState(false)
  const characterClass = resolveCharacterClass(character)
  const sub1Level = compendium.rules.subclassLevel ?? 5
  const sub2Level = compendium.rules.secondarySubclassLevel ?? 7

  async function handleSelect(_slot: 'primary' | 'secondary', subclassName: string) {
    if (saving) return
    setSaving(true)
    try {
      const result = await api.resolveCharacterMigration(character.id, {
        subclass: subclassName,
      })
      mergeCharacterIntoProfileCache(qc, result.character)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      push(`Subclasse definida: ${subclassName}.`, 'success')
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível definir a subclasse.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-subclass-title"
      onClick={onClose}
    >
      <div
        className="card-surface flex max-h-[90vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Atualização da ficha · Nível {character.level}</p>
            <h2 id="migration-subclass-title" className="font-serif text-lg text-on-surface">
              Escolher Subclasse Desbloqueada
            </h2>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        {characterClass ? (
          <SubclassSelectorPanel
            character={character}
            characterClass={characterClass}
            sub1Level={sub1Level}
            sub2Level={sub2Level}
            selectedPrimary={character.subclass ?? null}
            selectedSecondary={character.secondarySubclass ?? null}
            activeSlot="primary"
            busy={saving}
            compact
            onSelect={(slot, name) => void handleSelect(slot, name)}
          />
        ) : (
          <p className="text-xs text-on-surface-variant">
            Defina primeiro a classe do personagem para visualizar as subclasses compatíveis.
          </p>
        )}
      </div>
    </div>
  )
}
