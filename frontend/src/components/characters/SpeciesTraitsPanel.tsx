import {
  getSpeciesTraitsForCharacter,
  LEVEL_PROGRESSION_TABLE,
} from '../../lib/valdombraRules'
import type { ProfileCharacterSummary } from '../../types/profile'

type Props = {
  character: ProfileCharacterSummary
}

export function SpeciesTraitsPanel({ character }: Props) {
  const traits = getSpeciesTraitsForCharacter(character.species)
  const unlockedSet = new Set<number>(character.unlockedSpeciesTraitTiers ?? [])
  const raceLabel = traits[0]?.raceLabel ?? character.species

  return (
    <div className="space-y-4">
      <section className="card-surface space-y-3 p-5">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Traços de Espécie (Graus 1 a 4)</p>
            <h2 className="font-serif text-xl text-on-surface">{raceLabel}</h2>
          </div>
          <span className="rounded-full border border-secondary/40 bg-secondary/10 px-3 py-0.5 text-xs text-secondary">
            Nível atual: {character.level} / 20
          </span>
        </header>

        <div className="grid gap-3 md:grid-cols-2">
          {traits.map((trait) => {
            const unlocked = unlockedSet.has(trait.tier) || character.level >= trait.unlockLevel
            return (
              <article
                key={trait.tier}
                className={`rounded-lg border p-4 transition ${
                  unlocked
                    ? 'border-secondary/50 bg-secondary/10'
                    : 'border-outline-variant/35 bg-surface-container-low/30 opacity-70'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label-sm text-[10px] tracking-wider text-secondary uppercase">
                    Grau {trait.tier} · Nível {trait.unlockLevel}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      unlocked
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {unlocked ? 'Desbloqueado' : `Libera no Nv. ${trait.unlockLevel}`}
                  </span>
                </div>
                <h3 className="mt-1.5 font-serif text-base text-on-surface">{trait.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">{trait.summary}</p>
              </article>
            )
          })}
        </div>
      </section>

      <section className="card-surface space-y-2 p-5">
        <h3 className="font-label-sm text-xs text-secondary uppercase">
          Linha de Progressão Oficial (Nível 0 ao 20)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-outline-variant/40 text-[10px] uppercase text-on-surface-variant">
              <tr>
                <th className="py-1.5 pr-3">Nível</th>
                <th className="py-1.5 pr-3">Recompensa 1</th>
                <th className="py-1.5">Recompensa 2 (Marco)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/20">
              {LEVEL_PROGRESSION_TABLE.map((row) => {
                const reached = character.level >= row.level
                return (
                  <tr key={row.level} className={reached ? 'text-on-surface' : 'text-on-surface-variant/75'}>
                    <td className="py-1.5 pr-3 font-semibold">
                      Nv. {row.level} {character.level === row.level ? '• Atual' : ''}
                    </td>
                    <td className="py-1.5 pr-3">{row.reward1Label}</td>
                    <td className="py-1.5">{row.reward2Label ?? '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
