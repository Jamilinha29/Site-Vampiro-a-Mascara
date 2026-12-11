import { useMemo, type ReactNode } from 'react'
import { CreatedSkillsPanel } from '../../components/characters/CreatedSkillsPanel'
import { DotRating } from '../../components/domain/DotRating'
import { useCompendium } from '../../hooks/useCompendium'
import {
  abilityBandAllotment,
  abilitySlotLimits,
  canRaiseAbility,
  countActiveAbilities,
} from '../../lib/characterAbilityRules'
import {
  ABILITY_GROUPS,
  MAX_CREATION_SPECIALTIES,
  useCharacterWizardStore,
  type AbilityCategory,
} from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

/** Criação = nível 1 (faixa 1–3). */
const CREATION_LEVEL = 1

const SINGULAR_BY_CATEGORY: Record<AbilityCategory, string> = {
  Talentos: 'Talento',
  Perícias: 'Perícia',
  Conhecimentos: 'Conhecimento',
}

export default function PowersStepPage() {
  const { compendium } = useCompendium()
  const abilities = useCharacterWizardStore((s) => s.abilities)
  const specialties = useCharacterWizardStore((s) => s.specialties)
  const craftName = useCharacterWizardStore((s) => s.craftName)
  const craftKey = useCharacterWizardStore((s) => s.craftKey)
  const setAbility = useCharacterWizardStore((s) => s.setAbility)
  const toggleSpecialty = useCharacterWizardStore((s) => s.toggleSpecialty)
  const createdSkills = useCharacterWizardStore((s) => s.createdSkills)
  const setCreatedSkills = useCharacterWizardStore((s) => s.setCreatedSkills)

  const limits = abilitySlotLimits(CREATION_LEVEL)
  const band = abilityBandAllotment(CREATION_LEVEL)

  // Monta grupos filtrados pela época e situação aprovada no Compêndio (com fallback nas listas do código)
  const resolvedGroups = useMemo(() => {
    if (!compendium.abilities.length) {
      // Fallback medieval sem catálogo carregado: oculta computadores e armasFogo por padrão
      const era = compendium.rules.era ?? 'fantasia_medieval'
      const allowEpoch = Boolean(compendium.rules.allowEpochDependent)
      return ABILITY_GROUPS.map((g) => ({
        category: g.category,
        items: g.items
          .filter((item) => {
            if (item.key === 'computadores' && era !== 'moderna' && era !== 'todas') return false
            if (item.key === 'armasFogo' && !allowEpoch && era !== 'moderna' && era !== 'todas') return false
            return true
          })
          .map((item) => ({
            key: item.key,
            label: item.label,
          })),
      }))
    }

    return (['Talentos', 'Perícias', 'Conhecimentos'] as const).map((category) => {
      const singular = SINGULAR_BY_CATEGORY[category]
      const baseRows = compendium.abilities.filter(
        (r) =>
          (r.groupName === singular || r.groupName === category) &&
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
  }, [compendium.abilities, compendium.rules.era, compendium.rules.allowEpochDependent])

  const specialtiesByBase = useMemo(() => {
    const map = new Map<string, Array<{ key: string; name: string; description: string }>>()
    for (const row of compendium.abilities) {
      if (row.status !== 'specialty' || !row.parentKey) continue
      const list = map.get(row.parentKey) ?? []
      list.push({ key: row.itemKey ?? row.name, name: row.name, description: row.description })
      map.set(row.parentKey, list)
    }
    return map
  }, [compendium.abilities])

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
        const available = specialtiesByBase.get(item.key) ?? []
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
  }, [abilities, resolvedGroups, specialties, specialtiesByBase])

  return (
    <CharacterWizardLayout>
      <Section
        number="01"
        title="Aptidões"
        hint={`Níveis 1–3: escolha ${band.Talentos} talentos, ${band.Perícias} perícias e ${band.Conhecimentos} conhecimento — 1 ponto na criação; evolução até 4 pts. Escolha até ${MAX_CREATION_SPECIALTIES} especialidades no total entre as aptidões pontuadas.`}
      >
        <div className="mb-4 flex flex-wrap gap-2 text-[11px]">
          {resolvedGroups.map((group) => {
            const cap = limits[group.category]
            const used = countActiveAbilities(abilities, group.items)
            return (
              <span
                key={group.category}
                className={`rounded border px-2.5 py-1 font-semibold ${
                  used >= cap
                    ? 'border-primary-container/50 bg-primary-container/10 text-primary'
                    : 'border-secondary/40 bg-secondary/10 text-secondary'
                }`}
              >
                {group.category}: {used}/{cap}
              </span>
            )
          })}
          <span
            className={`rounded border px-2.5 py-1 font-semibold ${
              totalChosenSpecs >= MAX_CREATION_SPECIALTIES
                ? 'border-primary-container/50 bg-primary-container/10 text-primary'
                : 'border-outline-variant/50 bg-surface-container-low text-on-surface-variant'
            }`}
          >
            Especialidades: {totalChosenSpecs}/{MAX_CREATION_SPECIALTIES}
          </span>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {resolvedGroups.map((group) => {
            const category = group.category as AbilityCategory
            const used = countActiveAbilities(abilities, group.items)
            const cap = limits[category]
            return (
              <div key={group.category} className="min-w-0 rounded-lg border border-outline-variant/35 p-4">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-outline-variant/20 pb-2">
                  <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
                    {group.category}
                  </h3>
                  <span className="text-[10px] text-on-surface-variant">
                    {used}/{cap} · máx. {limits.maxDotsAtPick} pt
                  </span>
                </div>
                <ul className="space-y-2">
                  {group.items.map((a) => {
                    const value = abilities[a.key] ?? 0
                    const craftBadge = a.key === 'oficios' && selectedCraft ? selectedCraft.name : null
                    return (
                      <li
                        key={a.key}
                        className="min-w-0 border-b border-outline-variant/15 pb-1.5 last:border-b-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <span
                            className="min-w-0 truncate text-sm text-on-surface"
                            title={craftBadge ? `${a.label} · ${craftBadge}` : a.label}
                          >
                            {a.label}
                            {craftBadge ? (
                              <span className="ml-1.5 text-[11px] text-secondary">· {craftBadge}</span>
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
                                  level: CREATION_LEVEL,
                                  category,
                                  abilities,
                                  categoryKeys: group.items,
                                  abilityKey: a.key,
                                  nextValue: next,
                                  creationMode: true,
                                })
                              ) {
                                return
                              }
                              setAbility(a.key, next)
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

        <div className="mt-4 rounded-lg border border-outline-variant/35 bg-surface-container-lowest/35 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/20 pb-2">
            <div>
              <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">Especialidades</h3>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Escolha até {MAX_CREATION_SPECIALTIES} especialidades no total para o personagem entre as aptidões pontuadas acima.
              </p>
            </div>
            <span className="rounded border border-outline-variant/40 bg-surface-container px-2.5 py-0.5 text-[11px] font-semibold text-secondary">
              {totalChosenSpecs}/{MAX_CREATION_SPECIALTIES} escolhidas
            </span>
          </div>

          {eligibleSpecialtyEntries.length === 0 ? (
            <p className="text-xs text-on-surface-variant">
              Pontue uma aptidão acima para escolher até {MAX_CREATION_SPECIALTIES} especialidades.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {eligibleSpecialtyEntries.map((entry) => (
                <div
                  key={entry.key}
                  className="min-w-0 rounded border border-outline-variant/30 bg-surface-container/35 p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-on-surface" title={entry.label}>
                      {entry.label}
                    </span>
                    <span className="shrink-0 text-[10px] tracking-wider text-outline uppercase">
                      {entry.category}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {entry.available.map((spec) => {
                      const active = entry.chosen.includes(spec.name)
                      const reachedCap = !active && totalChosenSpecs >= MAX_CREATION_SPECIALTIES
                      return (
                        <button
                          key={spec.key}
                          type="button"
                          disabled={reachedCap}
                          aria-pressed={active}
                          onClick={() => toggleSpecialty(entry.key, spec.name)}
                          className={`min-h-[24px] rounded border px-2 py-0.5 text-[11px] transition ${
                            active
                              ? 'cursor-pointer border-secondary/75 bg-secondary/20 font-medium text-secondary shadow-[0_0_10px_-4px_rgba(158,27,45,0.5)]'
                              : reachedCap
                                ? 'cursor-not-allowed border-outline-variant/25 text-outline/60 opacity-50'
                                : 'cursor-pointer border-outline-variant/40 text-on-surface-variant hover:border-secondary/60 hover:text-on-surface'
                          }`}
                        >
                          {spec.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      <Section
        number="02"
        title="Habilidades"
        hint="Nome, dado, atributo, modificador, pré-requisito opcional e custo de Mana/Glamour ou Sangue — salvas na ficha."
        tracker={`${createdSkills.length} criada${createdSkills.length === 1 ? '' : 's'}`}
      >
        <div className="rounded-lg border border-outline-variant/35 bg-surface-container-lowest/30 p-4">
          <CreatedSkillsPanel skills={createdSkills} onChange={setCreatedSkills} />
        </div>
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
          <span className="rounded border border-secondary/40 bg-secondary/10 px-3 py-1.5 text-[11px] font-semibold text-secondary">
            {tracker}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  )
}
