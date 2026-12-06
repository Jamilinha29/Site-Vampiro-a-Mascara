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
            description: '',
            suggestedAttribute: '',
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
          description: r.description,
          suggestedAttribute:
            typeof r.metadata?.suggestedAttribute === 'string' ? r.metadata.suggestedAttribute : '',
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

  return (
    <CharacterWizardLayout>
      <Section
        number="01"
        title="Habilidades Feudais"
        hint={`Níveis 1–3: escolha ${band.Talentos} talentos, ${band.Perícias} perícias e ${band.Conhecimentos} conhecimento — 1 ponto na criação; evolução até 4 pts. Especialidades vinculadas herdam a perícia-base pontuada.`}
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
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {resolvedGroups.map((group) => {
            const category = group.category as AbilityCategory
            const used = countActiveAbilities(abilities, group.items)
            const cap = limits[category]
            return (
              <div key={group.category} className="rounded-lg border border-outline-variant/35 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
                    {group.category}
                  </h3>
                  <span className="text-[10px] text-on-surface-variant">
                    {used}/{cap} · máx. {limits.maxDotsAtPick} pt
                  </span>
                </div>
                <ul className="space-y-3">
                  {group.items.map((a) => {
                    const value = abilities[a.key] ?? 0
                    const availableSpecs = specialtiesByBase.get(a.key) ?? []
                    const chosenSpecs = specialties[a.key] ?? []
                    return (
                      <li key={a.key} className="space-y-1.5 border-b border-outline-variant/15 pb-2 last:border-b-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm text-on-surface">{a.label}</span>
                            {a.suggestedAttribute ? (
                              <span className="ml-1.5 text-[10px] text-secondary">· {a.suggestedAttribute}</span>
                            ) : null}
                          </div>
                          <DotRating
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
                        {a.description ? (
                          <p className="text-[11px] leading-snug text-on-surface-variant">{a.description}</p>
                        ) : null}

                        {a.key === 'oficios' && selectedCraft ? (
                          <p className="rounded bg-secondary/10 px-2 py-1 text-[11px] text-secondary">
                            Ofício escolhido na Identidade: <strong>{selectedCraft.name}</strong> ({selectedCraft.groupName})
                          </p>
                        ) : null}

                        {value > 0 && availableSpecs.length > 0 ? (
                          <div className="pt-1">
                            <p className="mb-1 text-[10px] font-semibold tracking-wide text-secondary uppercase">
                              Especialidades de {a.label}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {availableSpecs.map((spec) => {
                                const active = chosenSpecs.includes(spec.name)
                                return (
                                  <button
                                    key={spec.key}
                                    type="button"
                                    title={spec.description}
                                    onClick={() => toggleSpecialty(a.key, spec.name)}
                                    className={`rounded border px-2 py-0.5 text-[11px] transition ${
                                      active
                                        ? 'border-secondary bg-secondary/20 text-on-surface'
                                        : 'border-outline-variant/40 text-on-surface-variant hover:border-secondary'
                                    }`}
                                  >
                                    {spec.name}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      </Section>

      <Section
        number="02"
        title="Habilidades Criadas"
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
