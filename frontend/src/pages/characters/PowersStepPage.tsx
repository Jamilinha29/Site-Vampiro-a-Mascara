import { useMemo, useState, type ReactNode } from 'react'
import { CreatedSkillsPanel } from '../../components/characters/CreatedSkillsPanel'
import { DotRating } from '../../components/domain/DotRating'
import { useToast } from '../../components/ui/useToast'
import { useCompendium } from '../../hooks/useCompendium'
import {
  abilityBandAllotment,
  abilitySlotLimits,
  canRaiseAbility,
  countActiveAbilities,
  countTotalAbilityPoints,
  INITIAL_APTITUDE_POINTS,
} from '../../lib/characterAbilityRules'
import { OTHER_SPECIES_OPTIONS } from '../../lib/characterOptions'
import { normalizeKeySlug } from '../../lib/spreadsheetImport'
import {
  evaluatePlayerSkillLimit,
  getCraftCompetenceBonuses,
  isSpecialtyCompatibleWithCharacter,
  normalizeCraftCompetenceKey,
} from '../../lib/valdombraRules'
import {
  ABILITY_GROUPS,
  MAX_CREATION_SPECIALTIES,
  MAX_SPECIALTIES_PER_ORIGIN,
  useCharacterWizardStore,
  type AbilityCategory,
} from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

function normalizeAbilityCategory(raw: string | null | undefined): AbilityCategory | null {
  const s = (raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (s.startsWith('talent')) return 'Talentos'
  if (s.startsWith('peric')) return 'Perícias'
  if (s.startsWith('conhec')) return 'Conhecimentos'
  return null
}

export default function PowersStepPage() {
  const { compendium } = useCompendium()
  const { push } = useToast()
  const creationLevel = useCharacterWizardStore((s) => s.startLevel)
  const species = useCharacterWizardStore((s) => s.species)
  const otherSpeciesKind = useCharacterWizardStore((s) => s.otherSpeciesKind)
  const otherSpeciesType = useCharacterWizardStore((s) => s.otherSpeciesType)
  const characterClass = useCharacterWizardStore((s) => s.characterClass)
  const faithPath = useCharacterWizardStore((s) => s.faithPath)
  const cathedralName = useCharacterWizardStore((s) => s.cathedralName)
  const abilities = useCharacterWizardStore((s) => s.abilities)
  const specialties = useCharacterWizardStore((s) => s.specialties)
  const craftName = useCharacterWizardStore((s) => s.craftName)
  const craftKey = useCharacterWizardStore((s) => s.craftKey)
  const craftFamilies = useCharacterWizardStore((s) => s.craftFamilies)
  const craftSpecializations = useCharacterWizardStore((s) => s.craftSpecializations)
  const setAbility = useCharacterWizardStore((s) => s.setAbility)
  const toggleSpecialty = useCharacterWizardStore((s) => s.toggleSpecialty)
  const createdSkills = useCharacterWizardStore((s) => s.createdSkills)
  const setCreatedSkills = useCharacterWizardStore((s) => s.setCreatedSkills)

  const [showCustomSkills, setShowCustomSkills] = useState(() => createdSkills.length > 0)
  const [specialtyWarning, setSpecialtyWarning] = useState<string | null>(null)

  const otherLabel = OTHER_SPECIES_OPTIONS.find((o) => o.id === otherSpeciesKind)?.label
  const speciesFinal =
    species === 'vampiro'
      ? 'Vampiro'
      : species === 'mortal'
        ? 'Mortal'
        : otherLabel
          ? `Outras espécies · ${otherLabel}${otherSpeciesType ? ` · ${otherSpeciesType}` : ''}`
          : 'Outras espécies'

  const limits = abilitySlotLimits(creationLevel)
  const band = abilityBandAllotment(creationLevel)

  const resolvedGroups = useMemo(() => {
    const aptitudeRows = compendium.aptitudes ?? []
    if (aptitudeRows.length > 0) {
      const buckets: Record<AbilityCategory, Array<{ key: string; label: string }>> = {
        Talentos: [],
        Perícias: [],
        Conhecimentos: [],
      }
      for (const row of aptitudeRows) {
        if (row.status && row.status !== 'approved' && row.status !== 'partial') continue
        const cat = normalizeAbilityCategory(row.groupName) ?? 'Perícias'
        buckets[cat].push({
          key: row.itemKey || normalizeKeySlug(row.name) || row.name,
          label: row.name,
        })
      }
      if (buckets.Talentos.length + buckets.Perícias.length + buckets.Conhecimentos.length > 0) {
        return (['Talentos', 'Perícias', 'Conhecimentos'] as const).map((category) => ({
          category,
          items: buckets[category],
        }))
      }
    }

    if (compendium.abilities.length > 0) {
      const groups = (['Talentos', 'Perícias', 'Conhecimentos'] as const).map((category) => {
        const baseRows = compendium.abilities.filter(
          (r) =>
            normalizeAbilityCategory(r.groupName) === category &&
            (r.status ?? 'approved') === 'approved' &&
            !r.parentKey,
        )
        return {
          category,
          items: baseRows.map((r) => ({
            key: r.itemKey ?? r.name,
            label: r.name,
          })),
        }
      })
      if (groups.some((g) => g.items.length > 0)) return groups
    }

    return ABILITY_GROUPS.map((g) => ({
      category: g.category,
      items: g.items.map((item) => ({
        key: item.key,
        label: item.label,
      })),
    }))
  }, [compendium.aptitudes, compendium.abilities])

  const allAbilityKeys = useMemo(
    () => resolvedGroups.flatMap((g) => g.items),
    [resolvedGroups],
  )
  const totalAptitudePoints = useMemo(
    () => countTotalAbilityPoints(abilities, allAbilityKeys),
    [abilities, allAbilityKeys],
  )
  const remainingAptitudePoints = Math.max(0, INITIAL_APTITUDE_POINTS - totalAptitudePoints)

  const craftFallbackMap = useMemo(() => {
    const map: Record<string, { competenceKey?: string | null; family?: string | null; name?: string | null }> = {}
    for (const c of compendium.crafts) {
      const k = c.itemKey ?? c.name
      const comp =
        typeof c.metadata?.competenceKey === 'string' && c.metadata.competenceKey
          ? c.metadata.competenceKey
          : c.parentKey
      map[k] = { competenceKey: comp, family: c.groupName, name: c.name }
    }
    return map
  }, [compendium.crafts])

  const craftBonuses = useMemo(
    () =>
      getCraftCompetenceBonuses({
        craftSpecializations,
        craftKey,
        craftName,
        craftFamilies,
        fallbackCompetenceByCraftKey: craftFallbackMap,
      }),
    [craftSpecializations, craftKey, craftName, craftFamilies, craftFallbackMap],
  )

  const craftBonusList = useMemo(() => Object.entries(craftBonuses), [craftBonuses])

  const specialtiesByParent = useMemo(() => {
    const map = new Map<string, Array<{ key: string; name: string; description: string }>>()
    const pushTo = (parentToken: string, item: { key: string; name: string; description: string }) => {
      if (!parentToken) return
      const list = map.get(parentToken) ?? []
      if (!list.some((existing) => existing.key === item.key || existing.name === item.name)) {
        list.push(item)
        map.set(parentToken, list)
      }
    }

    for (const row of compendium.abilities) {
      if (!row.parentKey) continue
      const compatible = isSpecialtyCompatibleWithCharacter({
        specialtyName: row.name,
        aptitudeKey: row.parentKey,
        species: speciesFinal,
        characterClass,
        religion: cathedralName || faithPath || null,
      })
      if (!compatible) continue
      const entry = { key: row.itemKey ?? row.name, name: row.name, description: row.description }
      pushTo(row.parentKey, entry)
      pushTo(normalizeKeySlug(row.parentKey), entry)
      const aptitudeName = typeof row.metadata?.aptitudeName === 'string' ? row.metadata.aptitudeName : ''
      if (aptitudeName) pushTo(normalizeKeySlug(aptitudeName), entry)
    }
    return map
  }, [compendium.abilities, speciesFinal, characterClass, faithPath, cathedralName])

  const selectedCraft = useMemo(
    () => compendium.crafts.find((c) => (c.itemKey ?? c.name) === craftKey || c.name === craftName) ?? null,
    [compendium.crafts, craftKey, craftName],
  )

  const totalChosenSpecs = useMemo(
    () => Object.values(specialties).reduce((sum, list) => sum + list.length, 0),
    [specialties],
  )

  const eligibleSpecialtyEntries = useMemo(() => {
    const entries: Array<{
      key: string
      label: string
      category: AbilityCategory
      chosen: string[]
      available: Array<{ key: string; name: string; description: string }>
    }> = []
    for (const group of resolvedGroups) {
      for (const item of group.items) {
        const value = abilities[item.key] ?? 0
        const lookupKeys = [
          item.key,
          normalizeKeySlug(item.key),
          normalizeKeySlug(item.label),
          normalizeCraftCompetenceKey(item.key),
        ]
        const seen = new Set<string>()
        const available: Array<{ key: string; name: string; description: string }> = []
        for (const token of lookupKeys) {
          for (const spec of specialtiesByParent.get(token) ?? []) {
            if (seen.has(spec.name)) continue
            seen.add(spec.name)
            available.push(spec)
          }
        }
        const chosen = specialties[item.key] ?? []
        if ((value > 0 && available.length > 0) || chosen.length > 0) {
          entries.push({
            key: item.key,
            label: item.label,
            category: group.category,
            chosen,
            available,
          })
        }
      }
    }
    return entries
  }, [abilities, resolvedGroups, specialties, specialtiesByParent])

  const isCustomSkillsOpen = showCustomSkills || createdSkills.length > 0

  function findCraftBonusForAptitude(key: string, label: string) {
    const candidates = [
      key,
      normalizeCraftCompetenceKey(key),
      normalizeCraftCompetenceKey(label),
    ]
    for (const c of candidates) {
      if (c && craftBonuses[c]) return craftBonuses[c]
    }
    return null
  }

  return (
    <CharacterWizardLayout>
      <Section
        number="01"
        title="Aptidões"
        hint={`Distribua até ${INITIAL_APTITUDE_POINTS} pontos totais — limites de slots por grupo: ${band.Talentos} talentos, ${band.Perícias} perícias e ${band.Conhecimentos} conhecimentos. Especialidades — até ${MAX_CREATION_SPECIALTIES}, sendo ${MAX_SPECIALTIES_PER_ORIGIN} por aptidão.`}
        tracker={`Pontos restantes: ${remainingAptitudePoints} de ${INITIAL_APTITUDE_POINTS}`}
      >
        <div className="mb-4 flex flex-wrap gap-2 text-[11px]">
          {resolvedGroups.map((group) => {
            const cap = limits[group.category]
            const used = countActiveAbilities(abilities, group.items)
            const remaining = Math.max(0, cap - used)
            return (
              <span
                key={group.category}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                  remaining === 0
                    ? 'border-success/40 bg-success/12 text-success'
                    : 'border-accent-primary/40 bg-accent-primary/12 text-text-primary'
                }`}
              >
                <span>{group.category}:</span>
                <span>
                  {used} de {cap}
                </span>
                <span className="text-[10px] font-normal opacity-85">
                  · {remaining === 0 ? 'completo' : `${remaining} rest.`}
                </span>
              </span>
            )
          })}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
              totalChosenSpecs >= MAX_CREATION_SPECIALTIES
                ? 'border-success/40 bg-success/12 text-success'
                : 'border-border-subtle bg-bg-inset text-text-secondary'
            }`}
          >
            Especialidades: {totalChosenSpecs} de {MAX_CREATION_SPECIALTIES}
          </span>
        </div>

        {craftBonusList.length > 0 ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-secondary/35 bg-secondary/8 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-secondary">Bônus de Ofício da Etapa 02:</span>
            {craftBonusList.map(([compKey, info]) => (
              <span
                key={compKey}
                className="inline-flex items-center gap-1 rounded-full border border-secondary/45 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-on-surface"
              >
                <strong className="text-secondary">+{info.bonus} Ofício</strong>
                <span>em {compKey}</span>
                <span className="text-on-surface-variant">— {info.craftName}</span>
              </span>
            ))}
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch">
          {resolvedGroups.map((group) => {
            const category = group.category as AbilityCategory
            const used = countActiveAbilities(abilities, group.items)
            const cap = limits[category]
            return (
              <div key={group.category} className="flex h-full min-w-0 flex-col rounded-lg border border-border-subtle bg-bg-inset/50 p-4">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-border-subtle pb-2">
                  <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
                    {group.category}
                  </h3>
                  <span className="badge-neutral">
                    {used} de {cap} · até {limits.maxDotsAtPick} pt
                  </span>
                </div>
                <ul className="space-y-2">
                  {group.items.map((a) => {
                    const value = abilities[a.key] ?? 0
                    const craftBonus = findCraftBonusForAptitude(a.key, a.label)
                    const craftBadge =
                      !craftBonus &&
                      (a.key === 'oficios' || normalizeKeySlug(a.label) === 'oficios') &&
                      selectedCraft
                        ? selectedCraft.name
                        : null
                    return (
                      <li
                        key={a.key}
                        className={`min-w-0 border-b border-outline-variant/15 pb-1.5 last:border-b-0 last:pb-0 ${
                          craftBonus ? 'rounded bg-secondary/8 px-1.5 py-1' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <span
                            className="flex min-w-0 items-center gap-1.5 truncate text-sm text-on-surface"
                            title={
                              craftBonus
                                ? `${a.label} · +${craftBonus.bonus} Ofício — ${craftBonus.craftName}`
                                : craftBadge
                                  ? `${a.label} · ${craftBadge}`
                                  : a.label
                            }
                          >
                            <span className="truncate">{a.label}</span>
                            {craftBonus ? (
                              <span className="shrink-0 rounded border border-secondary/50 bg-secondary/15 px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                                +{craftBonus.bonus} Ofício
                              </span>
                            ) : craftBadge ? (
                              <span className="truncate text-[11px] text-secondary">· {craftBadge}</span>
                            ) : null}
                          </span>
                          <DotRating
                            label={a.label}
                            value={value}
                            min={0}
                            max={limits.maxDotsAtPick}
                            onChange={(next) => {
                              if (
                                !canRaiseAbility({
                                  level: creationLevel,
                                  category,
                                  abilities,
                                  categoryKeys: group.items,
                                  abilityKey: a.key,
                                  nextValue: next,
                                  creationMode: true,
                                  allAbilityKeys,
                                })
                              ) {
                                return
                              }
                              const removedSpecs = setAbility(a.key, next)
                              if (removedSpecs.length > 0) {
                                const msg = `Especialidade “${removedSpecs.join(', ')}” removida automaticamente porque a aptidão “${a.label}” ficou abaixo do pré-requisito.`
                                setSpecialtyWarning(msg)
                                push(msg, 'info')
                              }
                            }}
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

        <div className="mt-4 rounded-lg border border-border-subtle bg-bg-inset/50 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
            <div>
              <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
                Especialidades — até {MAX_CREATION_SPECIALTIES}, sendo {MAX_SPECIALTIES_PER_ORIGIN} por aptidão
              </h3>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Escolha até {MAX_CREATION_SPECIALTIES} especialidades de aptidões distintas pontuadas acima. Opções incompatíveis com sua Classe, Espécie e Religião ficam ocultas.
              </p>
            </div>
            <span className="rounded-full border border-border-subtle bg-surface px-3 py-0.5 text-[11px] font-semibold text-secondary">
              {totalChosenSpecs} de {MAX_CREATION_SPECIALTIES} escolhidas
            </span>
          </div>

          {specialtyWarning ? (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded border border-warning/50 bg-warning/10 px-3 py-2 text-xs text-warning"
            >
              <span className="material-symbols-outlined shrink-0 text-sm" aria-hidden="true">warning</span>
              <span>{specialtyWarning}</span>
            </div>
          ) : null}

          {eligibleSpecialtyEntries.length === 0 ? (
            <p className="text-xs text-on-surface-variant">
              Pontue uma aptidão acima para escolher até {MAX_CREATION_SPECIALTIES} especialidades · {MAX_SPECIALTIES_PER_ORIGIN} por aptidão.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {eligibleSpecialtyEntries.map((entry) => {
                const originLocked = entry.chosen.length >= MAX_SPECIALTIES_PER_ORIGIN
                const spanClass =
                  entry.available.length >= 9
                    ? 'col-span-full'
                    : entry.available.length >= 5
                      ? 'sm:col-span-2'
                      : 'col-span-1'
                const chipsLayoutClass =
                  entry.available.length >= 9
                    ? 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
                    : 'flex flex-wrap gap-1.5'
                return (
                  <div
                    key={entry.key}
                    className={`min-w-0 rounded-lg border border-border-subtle bg-surface p-3 ${spanClass}`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-on-surface" title={entry.label}>
                        {entry.label}
                      </span>
                      <span className="shrink-0 text-[10px] tracking-wider text-outline uppercase">
                        {entry.category} · {entry.chosen.length} de {MAX_SPECIALTIES_PER_ORIGIN}
                      </span>
                    </div>
                    {originLocked ? (
                      <p className="mb-2 text-[10px] text-secondary">
                        Limite de 1 especialidade nesta aptidão atingido — escolha a 2ª em outra aptidão.
                      </p>
                    ) : null}
                    <div className={chipsLayoutClass}>
                      {entry.available.map((spec) => {
                        const active = entry.chosen.includes(spec.name)
                        const blockedByOrigin = !active && originLocked
                        const blockedByCap = !active && totalChosenSpecs >= MAX_CREATION_SPECIALTIES
                        const disabled = blockedByOrigin || blockedByCap
                        return (
                          <button
                            key={spec.key}
                            type="button"
                            disabled={disabled}
                            aria-pressed={active}
                            title={
                              blockedByOrigin
                                ? 'Limite de 1 especialidade nesta aptidão atingido.'
                                : blockedByCap
                                  ? `Máximo de ${MAX_CREATION_SPECIALTIES} especialidades atingido.`
                                  : spec.description
                            }
                            onClick={() => {
                              setSpecialtyWarning(null)
                              toggleSpecialty(entry.key, spec.name)
                            }}
                            className={`inline-flex min-h-[28px] items-center justify-center gap-1 rounded-md border px-2.5 py-1 text-[11px] transition ${
                              active
                                ? 'cursor-pointer border-accent-primary-hover bg-accent-primary font-semibold text-white shadow-[0_0_10px_-4px_rgba(158,42,43,0.65)]'
                                : disabled
                                  ? 'cursor-not-allowed border-border-subtle text-text-muted opacity-45'
                                  : 'cursor-pointer border-border-subtle bg-bg-inset text-text-secondary hover:border-border-strong hover:bg-surface-elevated hover:text-text-primary'
                            }`}
                          >
                            {disabled ? (
                              <span className="material-symbols-outlined text-[12px]" aria-hidden="true">lock</span>
                            ) : null}
                            <span className="truncate">{spec.name}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Section>

      <Section
        number="02"
        title="Habilidades da Ficha"
        hint="Opcional — escolha modelos prontos da Classe ou crie técnicas autorais com dado, atributo, cargas e custo."
        tracker={`Habilidades: ${evaluatePlayerSkillLimit(creationLevel, createdSkills).label}`}
      >
        {!isCustomSkillsOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-inset/50 px-4 py-3.5">
            <p className="text-xs text-on-surface-variant">
              Deseja adicionar habilidades prontas compatíveis com {characterClass || 'sua classe'} ou criar técnicas agora? ·{' '}
              {evaluatePlayerSkillLimit(creationLevel, createdSkills).label}
            </p>
            <button
              type="button"
              disabled={!evaluatePlayerSkillLimit(creationLevel, createdSkills).canAddPlayerSkill}
              onClick={() => setShowCustomSkills(true)}
              className="btn-secondary text-xs disabled:opacity-50"
            >
              Escolher ou criar habilidade
            </button>
          </div>
        ) : (
          <div className="space-y-3 rounded-lg border border-border-subtle bg-bg-inset/50 p-4">
            {createdSkills.length === 0 ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowCustomSkills(false)}
                  className="text-xs font-medium text-text-muted hover:text-text-primary"
                >
                  Recolher
                </button>
              </div>
            ) : null}
            <CreatedSkillsPanel
              skills={createdSkills}
              characterLevel={creationLevel}
              species={speciesFinal}
              characterClass={characterClass}
              abilities={abilities}
              craftSpecializations={craftSpecializations}
              onChange={setCreatedSkills}
            />
          </div>
        )}
      </Section>
    </CharacterWizardLayout>
  )
}

function Section({
  number,
  title,
  hint,
  tracker,
  children,
}: {
  number: string
  title: string
  hint?: string
  tracker?: string
  children: ReactNode
}) {
  return (
    <section className="mb-10 last:mb-0">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.2em] text-secondary uppercase">Seção {number}</p>
          <h2 className="mt-1 font-serif text-xl text-on-surface md:text-2xl">{title}</h2>
          {hint ? <p className="mt-1 text-xs text-on-surface-variant">{hint}</p> : null}
        </div>
        {tracker ? (
          <span className="badge-neutral">{tracker}</span>
        ) : null}
      </div>
      {children}
    </section>
  )
}
