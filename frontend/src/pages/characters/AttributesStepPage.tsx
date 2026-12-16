import { useMemo, type ReactNode } from 'react'
import { DotRating } from '../../components/domain/DotRating'
import { useCompendium } from '../../hooks/useCompendium'
import {
  INITIAL_ATTRIBUTE_POINTS,
  initialVirtuesForClass,
  MAX_INITIAL_ATTRIBUTE,
  OTHER_SPECIES_OPTIONS,
} from '../../lib/characterOptions'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import {
  computeInitiativeSpec,
  computeMaxHp,
  computeMaxMana,
  dieSidesFromNotation,
  getManaAttributeForClass,
  getOfficialClassProfile,
  OFFICIAL_ATTRIBUTE_LABELS,
} from '../../lib/valdombraRules'
import { ATTRIBUTE_GROUPS, useCharacterWizardStore } from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

function virtueHintForClass(characterClass: string | null): string {
  const v = initialVirtuesForClass(characterClass)
  if (v.conscience > 0 || v.selfControl > 0 || v.courage > 0) {
    const parts: string[] = []
    if (v.conscience > 0) parts.push(`Consciência +${v.conscience}`)
    if (v.selfControl > 0) parts.push(`Autocontrole +${v.selfControl}`)
    if (v.courage > 0) parts.push(`Coragem +${v.courage}`)
    return `Virtudes travadas na criação · Bônus automático de ${characterClass}: ${parts.join(', ')}.`
  }
  return 'Virtudes iniciam zeradas e travadas na criação. Apenas Assassino, Caçador, Ladino (+2 Coragem) e Cavaleiro (+3 Consciência, +1 Autocontrole, +2 Coragem) recebem bônus inicial automático.'
}

function rollDie(sides: number): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    return (buf[0]! % sides) + 1
  }
  return Math.floor(Math.random() * sides) + 1
}

export default function AttributesStepPage() {
  const { compendium } = useCompendium()
  const attributes = useCharacterWizardStore((s) => s.attributes)
  const species = useCharacterWizardStore((s) => s.species)
  const otherSpeciesKind = useCharacterWizardStore((s) => s.otherSpeciesKind)
  const otherSpeciesType = useCharacterWizardStore((s) => s.otherSpeciesType)
  const hpDieStore = useCharacterWizardStore((s) => s.hpDie)
  const hpRoll = useCharacterWizardStore((s) => s.hpRoll ?? s.hpValue)
  const manaDieStore = useCharacterWizardStore((s) => s.manaDie)
  const manaRoll = useCharacterWizardStore((s) => s.manaRoll ?? s.manaValue)
  const caBaseRoll = useCharacterWizardStore((s) => s.caBaseRoll ?? s.caValue)
  const characterClass = useCharacterWizardStore((s) => s.characterClass)
  const setAttribute = useCharacterWizardStore((s) => s.setAttribute)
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
  const virtues = useMemo(() => initialVirtuesForClass(characterClass), [characterClass])
  const humanity = virtues.conscience + virtues.selfControl
  const willpower = virtues.courage

  const classProfile = useMemo(() => getOfficialClassProfile(characterClass), [characterClass])
  const hpDie = classProfile?.hpDie ?? hpDieStore
  const manaDie = classProfile?.manaDie ?? manaDieStore
  const caDie = classProfile?.caDie ?? null

  const hpMaxAllowed = dieSidesFromNotation(hpDie) ?? 8
  const manaMaxAllowed = dieSidesFromNotation(manaDie) ?? 8
  const caMaxAllowed = caDie ? (dieSidesFromNotation(caDie) ?? 8) : 0

  const vigorMod = Math.max(0, Math.floor(attributes.vigor ?? 0))
  const manaAttrKey = getManaAttributeForClass(characterClass)
  const manaAttrLabel = OFFICIAL_ATTRIBUTE_LABELS[manaAttrKey]
  const manaAttrMod = Math.max(0, Math.floor(attributes[manaAttrKey] ?? 0))

  const totalHp = hpRoll != null ? computeMaxHp(hpRoll, attributes) : null
  const totalMana = manaRoll != null ? computeMaxMana(manaRoll, characterClass, attributes) : null

  const initiativeMode = compendium.rules.initiativeRule ?? 'by_class'
  const initSpec = useMemo(
    () =>
      computeInitiativeSpec({
        mode: initiativeMode,
        characterClass,
        attributes,
      }),
    [initiativeMode, characterClass, attributes],
  )

  const attrLabelByKey = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of compendium.attributes) {
      if (!row.itemKey) continue
      map.set(row.itemKey, row.name)
    }
    return map
  }, [compendium.attributes])

  const totalAttributePoints = useMemo(
    () =>
      ATTRIBUTE_GROUPS.reduce(
        (sum, group) => sum + group.items.reduce((acc, item) => acc + (attributes[item.key] ?? 0), 0),
        0,
      ),
    [attributes],
  )
  const remainingAttributePoints = Math.max(0, INITIAL_ATTRIBUTE_POINTS - totalAttributePoints)

  return (
    <CharacterWizardLayout>
      <Section
        number="01"
        title="Atributos Fundamentais"
        hint={`Distribua livremente até ${INITIAL_ATTRIBUTE_POINTS} pontos entre os 9 atributos (máximo de ${MAX_INITIAL_ATTRIBUTE} em um único atributo).`}
        pill={
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              remainingAttributePoints === 0
                ? 'border-success/40 bg-success/12 text-success'
                : 'border-accent-primary/40 bg-accent-primary/12 text-text-primary'
            }`}
            role="status"
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">
              {remainingAttributePoints === 0 ? 'check_circle' : 'tune'}
            </span>
            Pontos restantes: {remainingAttributePoints} / {INITIAL_ATTRIBUTE_POINTS}
          </span>
        }
      >
        <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch">
          {ATTRIBUTE_GROUPS.map((group) => {
            const groupTotal = group.items.reduce((acc, item) => acc + (attributes[item.key] ?? 0), 0)
            return (
              <div key={group.category} className="flex h-full min-w-0 flex-col rounded-lg border border-border-subtle bg-bg-inset/50 p-4">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-border-subtle pb-2">
                  <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
                    {group.category}
                  </h3>
                  <span className="badge-neutral">{groupTotal} pts</span>
                </div>
                <ul className="space-y-2.5">
                  {group.items.map((a) => {
                    const resolvedLabel = attrLabelByKey.get(a.key) ?? a.label
                    const currentVal = attributes[a.key] ?? 0
                    const maxSelectable = Math.min(MAX_INITIAL_ATTRIBUTE, currentVal + remainingAttributePoints)
                    return (
                      <li key={a.key} className="flex min-w-0 items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-medium text-on-surface" title={resolvedLabel}>
                          {resolvedLabel}
                        </span>
                        <DotRating
                          label={resolvedLabel}
                          value={currentVal}
                          min={0}
                          max={MAX_INITIAL_ATTRIBUTE}
                          maxSelectable={maxSelectable}
                          onChange={(v) => setAttribute(a.key, v)}
                        />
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
        title="Virtudes"
        hint={virtueHintForClass(characterClass)}
        pill={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-inset px-3 py-1 text-[11px] font-semibold text-text-muted">
            <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">lock</span>
            Definidas pela Classe
          </span>
        }
      >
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
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-inset/60 px-4 py-3"
            >
              <span className="flex items-center gap-2 text-sm text-on-surface">
                <span className="material-symbols-outlined text-sm text-text-muted" aria-hidden="true">lock</span>
                {v.label}
              </span>
              <div className="flex items-center gap-2.5">
                <DotRating
                  label={v.label}
                  value={virtues[v.key]}
                  min={0}
                  max={5}
                  readOnly
                  tone="gold"
                />
                <span className="badge-neutral min-w-[2rem] justify-center">{virtues[v.key]}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <StatBox label="Humanidade" value={humanity} formula="Consciência + Autocontrole" />
          <StatBox label="Vontade Base" value={willpower} formula="Igual à Coragem" />
          <StatBox
            label="Iniciativa"
            value={`+${initSpec.modifier}`}
            formula={`${initSpec.formula} (${initSpec.attributeLabel} ${initSpec.attributeValue}${initSpec.classBonus ? ` + ${initSpec.classBonus}` : ''})`}
          />
        </div>
      </Section>

      <Section
        number="03"
        title="Vitalidade, Reservas e CA Base da Classe"
        hint="Os dados são definidos automaticamente pela Classe escolhida na Etapa 02. Role aqui ou informe o valor puro do dado — os modificadores de atributo são recalculados em tempo real."
      >
        {!classProfile ? (
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-warning">
            Escolha a <strong>Classe</strong> na Etapa 02 (Identidade) para liberar os dados oficiais de HP, Mana e CA Base.
          </div>
        ) : (
          <div className={`grid gap-4 lg:items-stretch ${resources.showMana ? 'lg:grid-cols-3' : 'md:grid-cols-2'}`}>
            <VitalRollCard
              label={`HP / Vitalidade · ${classProfile.className}`}
              die={hpDie}
              rollValue={hpRoll}
              max={hpMaxAllowed}
              rollButtonLabel="Rolar HP"
              modifierLabel="Vigor"
              modifierValue={vigorMod}
              totalValue={totalHp}
              footnote="Ao subir de nível, rola novamente o Dado HP da classe + Vigor."
              onRoll={() => setVitals({ hpDie, hpRoll: rollDie(hpMaxAllowed) })}
              onValueChange={(v) => setVitals({ hpDie, hpRoll: v })}
            />

            {resources.showMana ? (
              <VitalRollCard
                label={`${resources.manaLabel} · ${classProfile.className}`}
                die={manaDie}
                rollValue={manaRoll}
                max={manaMaxAllowed}
                rollButtonLabel={`Rolar ${resources.manaLabel}`}
                modifierLabel={manaAttrLabel}
                modifierValue={manaAttrMod}
                totalValue={totalMana}
                footnote={
                  manaAttrKey === 'raciocinio'
                    ? 'Classes de Fé e Ritos e Natureza somam Raciocínio.'
                    : 'Soma Inteligência ao resultado puro do dado.'
                }
                onRoll={() => setVitals({ manaDie, manaRoll: rollDie(manaMaxAllowed) })}
                onValueChange={(v) => setVitals({ manaDie, manaRoll: v })}
              />
            ) : (
              <div className="flex h-full flex-col justify-between rounded-lg border border-outline-variant/30 bg-surface-container-lowest/40 p-4 text-sm text-on-surface-variant">
                <div>
                  <p className="font-serif text-on-surface">Reservas de Sangue e Vontade</p>
                  <p className="mt-1.5 text-xs leading-relaxed">
                    Pontos de Sangue iniciam em <strong>10/10</strong> e Força de Vontade segue a Coragem ({willpower}/
                    {Math.max(5, willpower || 5)}). Esta espécie não usa Mana.
                  </p>
                </div>
              </div>
            )}

            <VitalRollCard
              label={`CA Base · ${classProfile.className}`}
              die={caDie!}
              rollValue={caBaseRoll}
              max={caMaxAllowed}
              rollButtonLabel="Rolar CA Base"
              modifierLabel="Itens defensivos"
              modifierValue={0}
              totalValue={caBaseRoll}
              footnote="Armaduras e escudos equipados somam depois no inventário (Destreza não soma automaticamente)."
              onRoll={() => setVitals({ caDie: caDie!, caBaseRoll: rollDie(caMaxAllowed) })}
              onValueChange={(v) => setVitals({ caDie: caDie!, caBaseRoll: v })}
            />
          </div>
        )}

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

function VitalRollCard({
  label,
  die,
  rollValue,
  max,
  rollButtonLabel,
  modifierLabel,
  modifierValue,
  totalValue,
  footnote,
  onRoll,
  onValueChange,
}: {
  label: string
  die: string
  rollValue: number | null
  max: number
  rollButtonLabel: string
  modifierLabel: string
  modifierValue: number
  totalValue: number | null
  footnote: string
  onRoll: () => void
  onValueChange: (value: number | null) => void
}) {
  return (
    <div className="flex h-full flex-col justify-between rounded-lg border border-border-subtle bg-bg-inset/60 p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold tracking-wider text-secondary uppercase">{label}</p>
          <span className="rounded border border-secondary/40 bg-secondary/10 px-2 py-0.5 font-serif text-xs font-semibold text-secondary">
            {die}
          </span>
        </div>

        <div className="mt-3 flex items-end gap-2">
          <label className="block flex-1 text-[10px] uppercase text-on-surface-variant">
            Dado rolado · 1 a {max}
            <input
              type="number"
              min={1}
              max={max}
              className="input-feudal mt-1"
              value={rollValue ?? ''}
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
          <button
            type="button"
            className="btn-secondary shrink-0 px-3 py-2 text-xs"
            onClick={onRoll}
          >
            <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">casino</span>
            {rollButtonLabel}
          </button>
        </div>

        <div className="mt-3 rounded border border-border-subtle bg-surface px-3 py-2 text-xs">
          <div className="flex items-center justify-between text-on-surface-variant">
            <span>Dado puro ({die})</span>
            <span className="font-mono text-on-surface">{rollValue ?? '—'}</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-on-surface-variant">
            <span>Modificador ({modifierLabel})</span>
            <span className="font-mono text-secondary">+{modifierValue}</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between border-t border-border-subtle pt-1.5 font-semibold text-on-surface">
            <span>Total calculado</span>
            <span className="font-serif text-base text-accent-gold">{totalValue ?? '—'}</span>
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-[11px] leading-snug text-on-surface-variant">{footnote}</p>
    </div>
  )
}

function StatBox({ label, value, formula }: { label: string; value: number | string; formula: string }) {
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
  pill,
  children,
}: {
  number: string
  title: string
  hint?: string
  pill?: ReactNode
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
        {pill}
      </div>
      {children}
    </section>
  )
}
