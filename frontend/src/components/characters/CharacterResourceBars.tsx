import { useCompendium } from '../../hooks/useCompendium'
import { resolveCharacterClass } from '../../lib/characterOptions'
import {
  SECOND_SUBCLASS_CHOICE_LEVEL,
  SUBCLASS_CHOICE_LEVEL,
  normalizeProgression,
} from '../../lib/characterProgression'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import { computeArmorClass, sumEquippedBonuses } from '../../lib/equipmentMods'
import {
  evaluateVampireHunger,
  getManaAttributeForClass,
  getOfficialClassProfile,
  OFFICIAL_ATTRIBUTE_LABELS,
} from '../../lib/valdombraRules'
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
  const resolvedClass = resolveCharacterClass(character)
  const resources = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  )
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

  const classProfile = getOfficialClassProfile(resolvedClass)
  const hpDie = !compact ? (character.vitals?.hpDie ?? classProfile?.hpDie) : undefined
  const manaDie = !compact ? (character.vitals?.manaDie ?? classProfile?.manaDie) : undefined
  const caDie = !compact ? (character.vitals?.caDie ?? classProfile?.caDie) : undefined

  const vigorMod = Math.max(0, Math.floor(character.balanceStats?.vigor ?? 0))
  const manaAttrKey = getManaAttributeForClass(resolvedClass)
  const manaAttrLabel = OFFICIAL_ATTRIBUTE_LABELS[manaAttrKey]
  const manaAttrMod = Math.max(0, Math.floor(character.balanceStats?.[manaAttrKey] ?? 0))

  const hpTooltip = [
    hpDie ? `Dado HP — ${resolvedClass ?? 'Classe'}: ${hpDie}` : null,
    character.vitals?.hpRoll != null ? `Rolagem base: ${character.vitals.hpRoll} + Vigor ${vigorMod}` : null,
    bonuses.hp ? `Equipamento: ${bonuses.hp > 0 ? `+${bonuses.hp}` : bonuses.hp}` : null,
  ]
    .filter(Boolean)
    .join(' · ') || undefined

  const manaTooltip = [
    manaDie ? `Dado ${resources.manaLabel} — ${resolvedClass ?? 'Classe'}: ${manaDie}` : null,
    character.vitals?.manaRoll != null ? `Rolagem base: ${character.vitals.manaRoll} + ${manaAttrLabel} ${manaAttrMod}` : null,
    bonuses.mana ? `Equipamento: ${bonuses.mana > 0 ? `+${bonuses.mana}` : bonuses.mana}` : null,
  ]
    .filter(Boolean)
    .join(' · ') || undefined

  const caTooltip = [
    caDie ? `Dado CA Base — ${resolvedClass ?? 'Classe'}: ${caDie}` : null,
    `CA Base: ${ca.base}`,
    ca.bonus ? `Itens defensivos equipados: ${ca.bonus > 0 ? `+${ca.bonus}` : ca.bonus}` : 'Sem itens defensivos equipados',
    `Total: ${ca.total}`,
  ]
    .filter(Boolean)
    .join(' · ')

  const gridClass = compact
    ? `grid grid-cols-2 gap-x-3 gap-y-2 ${className}`
    : `mt-4 grid max-w-xl gap-3 sm:grid-cols-2 ${className}`
  const hunger = evaluateVampireHunger({ species: character.species, blood })

  return (
    <div className={gridClass}>
      {hunger.hungry && !compact ? (
        <div
          role="alert"
          className="col-span-full rounded border border-primary/60 bg-primary/15 px-3 py-2 text-xs text-primary"
        >
          <strong>Fome Vampírica e Compulsão:</strong> Sangue em {hunger.current} de {hunger.max} — limiar até{' '}
          {hunger.threshold}. Consuma uma Reserva de Sangue para conter a Besta.
        </div>
      ) : null}
      {resources.showHp ? (
        <StatBar
          label={`HP${hpDie ? ` · ${hpDie}` : ''}`}
          current={hp.current}
          max={hp.max}
          bonus={bonuses.hp}
          tooltip={hpTooltip}
          variant="health"
        />
      ) : null}
      {resources.showMana ? (
        <StatBar
          label={`${resources.manaLabel}${manaDie ? ` · ${manaDie}` : ''}`}
          current={mana.current}
          max={mana.max}
          bonus={bonuses.mana}
          tooltip={manaTooltip}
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
        tooltip={caTooltip}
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
