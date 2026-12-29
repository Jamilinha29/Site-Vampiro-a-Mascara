import {
  getSpeciesTraitsForCharacter,
  LEVEL_PROGRESSION_TABLE,
} from '../../lib/rpgRulesEngine'
import { resolveCharacterClass } from '../../lib/characterOptions'
import { formatSpeciesDisplay } from '../../lib/characterSheetKind'
import type { ProfileCharacterSummary } from '../../types/profile'

type Props = {
  character: ProfileCharacterSummary
}

export function SpeciesTraitsPanel({ character }: Props) {
  const resolvedClass = resolveCharacterClass(character)
  const traits = getSpeciesTraitsForCharacter({
    species: character.species,
    characterClass: resolvedClass,
    subclass: character.subclass,
    secondarySubclass: character.secondarySubclass,
    clan: character.clan,
    otherSpeciesType: character.identity?.otherSpeciesType ?? null,
  })
  const unlockedSet = new Set<number>(character.unlockedSpeciesTraitTiers ?? [])
  const raceLabel =
    traits[0]?.raceLabel ??
    (formatSpeciesDisplay(character.species, character.identity?.otherSpeciesType) || character.species)

  return (
    <div className="space-y-4">
      <section className="card-surface space-y-3 p-5">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-label-sm text-[10px] text-secondary uppercase">Traços de Espécie — Graus 1 a 4</p>
              <span className="rounded border border-secondary/40 bg-secondary/10 px-2 py-0.5 text-[10px] font-semibold text-secondary uppercase">
                Espécie e Classe
              </span>
            </div>
            <h2 className="mt-1 font-serif text-xl text-on-surface">
              {raceLabel}
              {resolvedClass ? ` · ${resolvedClass}` : ''}
            </h2>
          </div>
          <span className="rounded-full border border-secondary/40 bg-secondary/10 px-3 py-0.5 text-xs text-secondary">
            Nível atual · {character.level} de 20
          </span>
        </header>

        <div className="grid gap-3 md:grid-cols-2">
          {traits.map((trait) => {
            const unlocked = unlockedSet.has(trait.tier) || character.level >= trait.unlockLevel
            return (
              <article
                key={trait.tier}
                className={`flex h-full flex-col justify-between gap-2 rounded-lg border p-4 transition ${
                  unlocked
                    ? 'border-secondary/50 bg-secondary/10'
                    : 'border-outline-variant/35 bg-surface-container-low/30 opacity-75'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-label-sm text-[10px] tracking-wider text-secondary uppercase">
                      Grau {trait.tier} · Nível {trait.unlockLevel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        unlocked
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {!unlocked ? (
                        <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                          lock
                        </span>
                      ) : null}
                      {unlocked ? 'Desbloqueado' : `Libera no Nível ${trait.unlockLevel}`}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-serif text-base text-on-surface">{trait.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">{trait.baseEffect}</p>
                </div>

                {trait.classSynergyTitle && trait.classSynergyEffect ? (
                  <div className="mt-1 rounded border border-secondary/35 bg-surface/65 px-3 py-2">
                    <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                      Sinergia Espécie e Classe · {trait.classSynergyTitle}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-on-surface">{trait.classSynergyEffect}</p>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      </section>

      <section className="card-surface space-y-2 p-5">
        <h3 className="font-label-sm text-xs text-secondary uppercase">
          Linha de Progressão Oficial — Nível 0 ao 20
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-outline-variant/40 text-[10px] uppercase text-on-surface-variant">
              <tr>
                <th className="py-1.5 pr-3">Nível</th>
                <th className="py-1.5 pr-3">Recompensa 1</th>
                <th className="py-1.5">Recompensa 2 — Marco</th>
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
