import { useMemo, type ReactNode } from 'react'
import { DotRating } from '../../components/domain/DotRating'
import { useCompendium } from '../../hooks/useCompendium'
import { dieMax, VITAL_DICE } from '../../lib/characterAbilityRules'
import { classArmorDie, OTHER_SPECIES_OPTIONS } from '../../lib/characterOptions'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import { xpRequiredToAdvance } from '../../lib/characterProgression'
import { ATTRIBUTE_GROUPS, useCharacterWizardStore } from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

export default function AttributesStepPage() {
  const { compendium } = useCompendium()
  const attributes = useCharacterWizardStore((s) => s.attributes)
  const virtues = useCharacterWizardStore((s) => s.virtues)
  const species = useCharacterWizardStore((s) => s.species)
  const otherSpeciesKind = useCharacterWizardStore((s) => s.otherSpeciesKind)
  const otherSpeciesType = useCharacterWizardStore((s) => s.otherSpeciesType)
  const startLevel = useCharacterWizardStore((s) => s.startLevel)
  const hpDie = useCharacterWizardStore((s) => s.hpDie)
  const hpValue = useCharacterWizardStore((s) => s.hpValue)
  const manaDie = useCharacterWizardStore((s) => s.manaDie)
  const manaValue = useCharacterWizardStore((s) => s.manaValue)
  const caValue = useCharacterWizardStore((s) => s.caValue)
  const characterClass = useCharacterWizardStore((s) => s.characterClass)
  const setAttribute = useCharacterWizardStore((s) => s.setAttribute)
  const setVirtue = useCharacterWizardStore((s) => s.setVirtue)
  const setVitals = useCharacterWizardStore((s) => s.setVitals)

  const otherLabel = OTHER_SPECIES_OPTIONS.find((o) => o.id === otherSpeciesKind)?.label
  const speciesResolved =
    species === 'vampiro'
      ? 'Vampiro'
      : species === 'mortal'
        ? 'Mortal'
        : otherLabel
          ? `Outras espécies · ${otherLabel}${otherSpeciesType ? ` · ${otherSpeciesType}` : ''}`
          : 'Outras espécies'

  const resources = resolveResourceProfile(speciesResolved)
  const humanity = virtues.conscience + virtues.selfControl
  const willpower = virtues.courage
  const startingXp = compendium.rules.startingXp ?? 0
  const effectiveLevel = compendium.rules.allowLevelZero ? startLevel : 1
  const xpToNext = xpRequiredToAdvance(effectiveLevel)
  const hpMaxAllowed = dieMax(hpDie)
  const manaMaxAllowed = dieMax(manaDie)
  const caDie = classArmorDie(characterClass)
  const caMaxAllowed = caDie ? dieMax(caDie) : 0

  const attrMetaByKey = useMemo(() => {
    const map = new Map<string, { label: string; desc: string; example?: string }>()
    for (const row of compendium.attributes) {
      if (!row.itemKey) continue
      map.set(row.itemKey, {
        label: row.name,
        desc: row.description,
        example: typeof row.metadata?.example === 'string' ? row.metadata.example : undefined,
      })
    }
    return map
  }, [compendium.attributes])

  return (
    <CharacterWizardLayout>
      <Section
        number="01"
        title="Atributos Fundamentais"
        hint="Nove atributos de 0 a 5 pontos, com definição e exemplo da crônica."
      >
        <div className="grid gap-6 lg:grid-cols-3">
          {ATTRIBUTE_GROUPS.map((group) => (
            <div key={group.category} className="rounded-lg border border-outline-variant/35 p-4">
              <h3 className="mb-3 font-label-sm text-xs tracking-wider text-secondary uppercase">
                {group.category}
              </h3>
              <ul className="space-y-4">
                {group.items.map((a) => {
                  const meta = attrMetaByKey.get(a.key)
                  return (
                    <li key={a.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-on-surface">{meta?.label ?? a.label}</span>
                        <DotRating
                          value={attributes[a.key] ?? 0}
                          min={0}
                          onChange={(v) => setAttribute(a.key, v)}
                        />
                      </div>
                      {meta?.desc ? (
                        <p className="text-[11px] leading-snug text-on-surface-variant">{meta.desc}</p>
                      ) : null}
                      {meta?.example ? (
                        <p className="text-[10px] italic text-secondary/90">Ex.: {meta.example}</p>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section number="02" title="Virtudes" hint="Bolinhas começam vazias.">
        <div className="grid gap-3">
          {(
            [
              { key: 'conscience' as const, label: 'Consciência / Convicção' },
              { key: 'selfControl' as const, label: 'Autocontrole / Instinto' },
              { key: 'courage' as const, label: 'Coragem' },
            ] as const
          ).map((v) => (
            <div
              key={v.key}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-outline-variant/35 bg-surface-container-low px-4 py-3"
            >
              <span className="text-sm text-on-surface">{v.label}</span>
              <DotRating
                value={virtues[v.key]}
                min={0}
                tone="gold"
                onChange={(next) => setVirtue(v.key, next)}
              />
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <StatBox label="Humanidade" value={humanity} formula="Consciência + Autocontrole" />
          <StatBox label="Vontade Base" value={willpower} formula="Igual à Coragem" />
          <StatBox
            label="XP Inicial"
            value={startingXp}
            formula={`Começa ${startingXp}/${xpToNext} · regra v${compendium.rules.version}`}
          />
        </div>
      </Section>

      <Section
        number="03"
        title="Vitalidade e Reservas da Espécie"
        hint="Escolha o dado de HP e da reserva mágica quando aplicável, role fora da tela e informe o resultado. A CA usa o dado da classe. Depois de criar, HP, Mana/Glamour e CA ficam travados."
      >
        <div className={`grid gap-4 ${resources.showMana ? 'lg:grid-cols-3' : 'md:grid-cols-2'}`}>
          <VitalField
            label="Dado de HP / Vida"
            die={hpDie}
            value={hpValue}
            max={hpMaxAllowed}
            onDieChange={(d) => setVitals({ hpDie: d, hpValue: null })}
            onValueChange={(v) => setVitals({ hpValue: v })}
          />
          {resources.showMana ? (
            <VitalField
              label={`Dado de ${resources.manaLabel}`}
              die={manaDie}
              value={manaValue}
              max={manaMaxAllowed}
              onDieChange={(d) => setVitals({ manaDie: d, manaValue: null })}
              onValueChange={(v) => setVitals({ manaValue: v })}
            />
          ) : (
            <div className="rounded-lg border border-outline-variant/30 bg-surface-container-lowest/40 p-4 text-sm text-on-surface-variant">
              <p className="font-serif text-on-surface">Reservas de Sangue e Vontade</p>
              <p className="mt-1 text-xs">
                Pontos de Sangue iniciam em <strong>10/10</strong> e Força de Vontade segue a Coragem ({willpower}/
                {Math.max(5, willpower || 5)}).
              </p>
            </div>
          )}
          {caDie ? (
            <VitalField
              label={`Dado de CA · ${characterClass}`}
              die={caDie}
              value={caValue}
              max={caMaxAllowed}
              dieLocked
              onDieChange={() => undefined}
              onValueChange={(v) => setVitals({ caValue: v })}
            />
          ) : (
            <div className="rounded-lg border border-outline-variant/30 bg-surface-container-lowest/40 p-4 text-sm text-on-surface-variant">
              Escolha a classe na etapa de identidade para liberar o dado de CA.
            </div>
          )}
        </div>

        {resources.showDreamEssence ? (
          <div className="mt-4 rounded border border-secondary/35 bg-secondary/5 px-4 py-3 text-xs text-on-surface-variant">
            <strong className="text-secondary">Perfil Feérico:</strong> usa <strong>Glamour</strong> como reserva rolada
            acima e recebe <strong>Essência dos Sonhos (10/10)</strong> com saldo próprio na ficha e na mesa.
          </div>
        ) : null}
      </Section>
    </CharacterWizardLayout>
  )
}

function VitalField({
  label,
  die,
  value,
  max,
  dieLocked = false,
  onDieChange,
  onValueChange,
}: {
  label: string
  die: string
  value: number | null
  max: number
  dieLocked?: boolean
  onDieChange: (die: string) => void
  onValueChange: (value: number | null) => void
}) {
  return (
    <div className="rounded-lg border border-outline-variant/35 bg-surface-container-low p-4">
      <p className="text-[10px] font-bold tracking-wider text-secondary uppercase">{label}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block text-[10px] uppercase text-on-surface-variant">
          Dado
          {dieLocked ? (
            <p className="mt-1 rounded border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 font-serif text-lg text-on-surface">
              {die}
            </p>
          ) : (
            <select
              className="input-feudal mt-1 pl-3 normal-case"
              value={die}
              onChange={(e) => onDieChange(e.target.value)}
            >
              {VITAL_DICE.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}
        </label>
        <label className="block text-[10px] uppercase text-on-surface-variant">
          Valor rolado · 1 a {max}
          <input
            type="number"
            min={1}
            max={max}
            className="input-feudal mt-1 pl-3"
            value={value ?? ''}
            placeholder="Resultado"
            onChange={(e) => {
              const raw = e.target.value
              if (raw === '') {
                onValueChange(null)
                return
              }
              const n = Number(raw)
              if (!Number.isFinite(n)) return
              onValueChange(Math.max(1, Math.min(max, Math.floor(n))))
            }}
          />
        </label>
      </div>
    </div>
  )
}

function StatBox({ label, value, formula }: { label: string; value: number; formula: string }) {
  return (
    <div className="rounded-lg border border-outline-variant/35 bg-surface-container-lowest/40 px-4 py-3 text-center">
      <p className="text-[10px] tracking-wider text-on-surface-variant uppercase">{label}</p>
      <p className="mt-1 font-serif text-2xl text-on-surface">{value}</p>
      <p className="mt-1 text-[10px] text-on-surface-variant">{formula}</p>
    </div>
  )
}

function Section({
  number,
  title,
  hint,
  children,
}: {
  number: string
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <section className="mb-10 last:mb-0">
      <p className="text-[10px] font-bold tracking-[0.2em] text-secondary uppercase">Seção {number}</p>
      <h2 className="mt-1 font-serif text-xl text-on-surface md:text-2xl">{title}</h2>
      {hint ? <p className="mt-1 mb-4 text-xs text-on-surface-variant">{hint}</p> : <div className="mb-4" />}
      {children}
    </section>
  )
}
