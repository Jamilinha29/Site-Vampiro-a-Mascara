import { useMemo, useState, type ReactNode } from 'react'
import { WIZARD_DEMEANORS, WIZARD_NATURES } from '../../lib/characterOptions'
import { useCharacterWizardStore } from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function bondFieldForSpecies(species: string | null): { label: string; placeholder: string } {
  if (species === 'mortal') {
    return {
      label: 'Juramento / Alvo da Caçada',
      placeholder: 'Ex.: Rastrear o covil que dizimou sua aldeia nas fronteiras de Valdombra…',
    }
  }
  if (species === 'outros') {
    return {
      label: 'Pacto ou Código de Origem',
      placeholder: 'Ex.: Honrar o pacto ancestral das florestas e jamais trair o sangue jurado…',
    }
  }
  return {
    label: 'Vínculo com o Criador (Sire)',
    placeholder: 'Ex.: Rivalidade silenciosa — busca suplantá-lo na corte…',
  }
}

export default function ArchetypeStepPage() {
  const archetype = useCharacterWizardStore((s) => s.archetype)
  const demeanor = useCharacterWizardStore((s) => s.demeanor)
  const ambition = useCharacterWizardStore((s) => s.ambition)
  const secretWeakness = useCharacterWizardStore((s) => s.secretWeakness)
  const sireRelation = useCharacterWizardStore((s) => s.sireRelation)
  const concept = useCharacterWizardStore((s) => s.concept)
  const craftName = useCharacterWizardStore((s) => s.craftName)
  const species = useCharacterWizardStore((s) => s.species)
  const setArchetype = useCharacterWizardStore((s) => s.setArchetype)
  const setDemeanor = useCharacterWizardStore((s) => s.setDemeanor)
  const setIdentity = useCharacterWizardStore((s) => s.setIdentity)

  const [natureQuery, setNatureQuery] = useState('')
  const [demeanorQuery, setDemeanorQuery] = useState('')

  const filteredNatures = useMemo(() => {
    const q = fold(natureQuery)
    if (!q) return WIZARD_NATURES
    return WIZARD_NATURES.filter((n) => fold(`${n.name} ${n.desc} ${n.willpower}`).includes(q))
  }, [natureQuery])

  const filteredDemeanors = useMemo(() => {
    const q = fold(demeanorQuery)
    if (!q) return WIZARD_DEMEANORS
    return WIZARD_DEMEANORS.filter((d) => fold(`${d.name} ${d.desc}`).includes(q))
  }, [demeanorQuery])

  const bondField = bondFieldForSpecies(species)

  return (
    <CharacterWizardLayout>
      <Section
        number="01"
        title="Selecionar Natureza"
        hint="A verdadeira alma · 14 arquétipos"
        action={
          <div className="relative w-full max-w-xs">
            <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
              search
            </span>
            <input
              aria-label="Filtrar naturezas"
              className="input-feudal input-feudal--icon py-2 text-sm normal-case"
              placeholder="Buscar natureza…"
              value={natureQuery}
              onChange={(e) => setNatureQuery(e.target.value)}
            />
          </div>
        }
      >
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 lg:items-stretch">
          {filteredNatures.map((n) => {
            const selected = archetype === n.name
            return (
              <button
                key={n.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setArchetype(n.name)}
                className={`flex h-full flex-col rounded-lg border px-3.5 py-3 text-left transition ${
                  selected
                    ? 'border-accent-primary bg-accent-primary/12 text-text-primary shadow-[inset_0_0_0_1px_rgba(158,42,43,0.35)]'
                    : 'border-border-subtle bg-bg-inset/70 text-text-secondary hover:border-border-strong hover:bg-surface-elevated'
                }`}
              >
                <span className="font-serif text-sm text-on-surface">{n.name}</span>
                <span className="mt-1 block text-xs leading-snug text-on-surface-variant">{n.desc}</span>
                <span className="mt-auto block pt-2 text-[10px] leading-relaxed text-secondary">{n.willpower}</span>
              </button>
            )
          })}
        </div>
      </Section>

      <Section
        number="02"
        title="Selecionar Comportamento"
        hint="A máscara social · 14 arquétipos"
        action={
          <div className="relative w-full max-w-xs">
            <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
              search
            </span>
            <input
              aria-label="Filtrar comportamentos"
              className="input-feudal input-feudal--icon py-2 text-sm normal-case"
              placeholder="Buscar comportamento…"
              value={demeanorQuery}
              onChange={(e) => setDemeanorQuery(e.target.value)}
            />
          </div>
        }
      >
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 lg:items-stretch">
          {filteredDemeanors.map((d) => {
            const selected = demeanor === d.name
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setDemeanor(d.name)}
                className={`flex h-full flex-col rounded-lg border px-3.5 py-3 text-left transition ${
                  selected
                    ? 'border-accent-primary bg-accent-primary/12 text-text-primary shadow-[inset_0_0_0_1px_rgba(158,42,43,0.35)]'
                    : 'border-border-subtle bg-bg-inset/70 text-text-secondary hover:border-border-strong hover:bg-surface-elevated'
                }`}
              >
                <span className="font-serif text-sm text-on-surface">{d.name}</span>
                <span className="mt-1 block text-xs leading-snug text-on-surface-variant">{d.desc}</span>
              </button>
            )
          })}
        </div>

        <div className="mt-4 rounded-lg border border-border-subtle bg-bg-inset/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase" htmlFor="wizard-concept-input">
              Conceito do personagem
            </label>
            {craftName ? (
              <button
                type="button"
                className="text-xs font-medium text-secondary hover:text-on-surface"
                onClick={() =>
                  setIdentity({
                    concept: archetype ? `${craftName} ${archetype.toLowerCase()}` : craftName,
                  })
                }
              >
                Refletir ofício ({craftName})
              </button>
            ) : null}
          </div>
          <input
            id="wizard-concept-input"
            className="input-feudal mt-1 w-full normal-case"
            value={concept}
            maxLength={240}
            onChange={(e) => setIdentity({ concept: e.target.value })}
            placeholder={craftName ? `Ex.: ${craftName} marcado pela vigília` : 'Ex.: Erudito errante em busca de relíquias'}
          />
        </div>
      </Section>

      <Section
        number="03"
        title="Vínculo e Motivação"
        hint="Campos opcionais — adaptados à espécie escolhida."
      >
        <div className="grid gap-4">
          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              Ambição / Objetivo na Crônica
            </span>
            <input
              className="input-feudal mt-1 normal-case"
              value={ambition}
              maxLength={240}
              onChange={(e) => setIdentity({ ambition: e.target.value })}
              placeholder="Ex.: Conquistar um domínio respeitado ou desvendar um segredo ancestral…"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              Fraqueza Pessoal
            </span>
            <input
              className="input-feudal mt-1 normal-case"
              value={secretWeakness}
              maxLength={240}
              onChange={(e) => setIdentity({ secretWeakness: e.target.value })}
              placeholder="Ex.: Orgulho ferido facilmente, pavor de fogo ou dívida oculta…"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              {bondField.label}
            </span>
            <input
              className="input-feudal mt-1 normal-case"
              value={sireRelation}
              maxLength={240}
              onChange={(e) => setIdentity({ sireRelation: e.target.value })}
              placeholder={bondField.placeholder}
            />
          </label>
        </div>
      </Section>
    </CharacterWizardLayout>
  )
}

function Section({
  number,
  title,
  hint,
  action,
  children,
}: {
  number: string
  title: string
  hint?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mb-10 last:mb-0">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.2em] text-secondary uppercase">Seção {number}</p>
          <h2 className="mt-1 font-serif text-xl text-on-surface md:text-2xl">{title}</h2>
          {hint ? <p className="mt-1 text-[11px] tracking-wide text-secondary uppercase">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
