import { useCompendium } from '../../hooks/useCompendium'
import {
  SECOND_SUBCLASS_CHOICE_LEVEL,
  SUBCLASS_CHOICE_LEVEL,
  normalizeProgression,
} from '../../lib/characterProgression'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import { computeArmorClass, sumEquippedBonuses } from '../../lib/equipmentMods'
import type { ProfileCharacterSummary } from '../../types/profile'
import { StatBar } from '../domain/StatBar'

type CharacterResourceBarsProps = {
  character: ProfileCharacterSummary
  /** Modo enxuto para cartões em grade (2 colunas compactas, sem sufixos de dado). */
  compact?: boolean
  className?: string
}

export function CharacterResourceBars({
  character,
  compact = false,
  className = '',
}: CharacterResourceBarsProps) {
  const { compendium } = useCompendium()
  const resources = resolveResourceProfile(character.species)
  const progression = normalizeProgression(
    {
      level: character.level,
      xp: character.xp,
      subclass: character.subclass,
      secondarySubclass: character.secondarySubclass,
      characterClass: character.characterClass,
      identity: character.identity,
    },
    {
      maxLevel: compendium.rules.maxLevel,
      subclassLevel: compendium.rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL,
      secondarySubclassLevel: compendium.rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL,
    },
  )

  const hp = character.hp ?? { current: 10, max: 10 }
  const mana = character.mana ?? { current: 8, max: 10 }
  const will = character.will ?? { current: 4, max: 5 }
  const blood = character.blood ?? { current: 8, max: 10 }
  const bonuses = sumEquippedBonuses(character.inventory)
  const ca = computeArmorClass(character, bonuses)

  const hpDie = !compact ? character.vitals?.hpDie : undefined
  const manaDie = !compact ? character.vitals?.manaDie : undefined
  const caDie = !compact ? character.vitals?.caDie : undefined

  const gridClass = compact
    ? `grid grid-cols-2 gap-x-3 gap-y-2 ${className}`
    : `mt-4 grid max-w-xl gap-3 sm:grid-cols-2 ${className}`

  return (
    <div className={gridClass}>
      {resources.showHp ? (
        <StatBar
          label={`HP${hpDie ? ` · ${hpDie}` : ''}`}
          current={hp.current}
          max={hp.max}
          bonus={bonuses.hp}
          variant="health"
        />
      ) : null}
      {resources.showMana ? (
        <StatBar
          label={`${resources.manaLabel}${manaDie ? ` · ${manaDie}` : ''}`}
          current={mana.current}
          max={mana.max}
          bonus={bonuses.mana}
          variant="mana"
        />
      ) : null}
      {resources.showBlood ? (
        <StatBar label="Sangue" current={blood.current} max={blood.max} variant="blood" />
      ) : null}
      {resources.showWill ? (
        <StatBar label="Vontade" current={will.current} max={will.max} variant="will" />
      ) : null}
      {resources.secondaryEssenceLabel ? (
        <StatBar
          label={compact ? 'Sonhos' : resources.secondaryEssenceLabel}
          current={character.dreamEssence?.current ?? 10}
          max={character.dreamEssence?.max ?? 10}
          variant="faith"
        />
      ) : null}
      <StatBar
        label={`CA${caDie ? ` · ${caDie}` : ''}`}
        current={ca.total}
        max={Math.max(ca.total, ca.base + Math.abs(ca.bonus), 20)}
        bonus={ca.bonus}
        variant="defense"
      />
      <StatBar
        label="XP"
        current={progression.xp.current}
        max={progression.xp.toNext || Math.max(progression.xp.current, 1)}
        variant="xp"
      />
    </div>
  )
}
