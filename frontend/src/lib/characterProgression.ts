export const MIN_CHARACTER_LEVEL = 0
export const MAX_CHARACTER_LEVEL = 20
export const SUBCLASS_CHOICE_LEVEL = 5
export const SECOND_SUBCLASS_CHOICE_LEVEL = 10
export const STARTING_CHARACTER_XP = 0
export const VITALS_PER_LEVEL = 5

/**
 * Mesmo cálculo do servidor (`progressionRules.ts`):
 * - Nível 0 -> 1: 25 XP
 * - Níveis 1..19: Math.trunc(50 * nível * (nível + 1) / 2)
 * - Nível 20: 0 XP (nível máximo)
 */
export function xpRequiredToAdvance(level: number, maxLevel = MAX_CHARACTER_LEVEL): number {
  const safeLevel = Math.trunc(level)
  if (safeLevel < MIN_CHARACTER_LEVEL || safeLevel >= maxLevel) return 0
  if (safeLevel === 0) return 25
  return Math.trunc((50 * safeLevel * (safeLevel + 1)) / 2)
}

export function needsSubclassChoice(
  character: {
    level: number
    subclass?: string | null
    characterClass?: string | null
    identity?: { house?: string | null } | null
  },
  subclassChoiceLevel = SUBCLASS_CHOICE_LEVEL,
): boolean {
  const hasClass = Boolean(character.characterClass || character.identity?.house)
  return character.level >= subclassChoiceLevel && !character.subclass && hasClass
}

export function needsSecondarySubclassChoice(
  character: {
    level: number
    secondarySubclass?: string | null
    characterClass?: string | null
    identity?: { house?: string | null } | null
  },
  secondarySubclassChoiceLevel = SECOND_SUBCLASS_CHOICE_LEVEL,
): boolean {
  const hasClass = Boolean(character.characterClass || character.identity?.house)
  return character.level >= secondarySubclassChoiceLevel && !character.secondarySubclass && hasClass
}

export function normalizeProgression(
  input: {
    level: number
    xp?: { current?: number; toNext?: number } | null
    subclass?: string | null
    secondarySubclass?: string | null
    characterClass?: string | null
    identity?: { house?: string | null } | null
  },
  rules?: {
    maxLevel?: number
    subclassLevel?: number
    secondarySubclassLevel?: number
  },
) {
  const maxLevel = rules?.maxLevel ?? MAX_CHARACTER_LEVEL
  const sub1 = rules?.subclassLevel ?? SUBCLASS_CHOICE_LEVEL
  const sub2 = rules?.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL
  const level = Math.max(
    MIN_CHARACTER_LEVEL,
    Math.min(maxLevel, Math.floor(input.level ?? MIN_CHARACTER_LEVEL)),
  )
  const toNext = xpRequiredToAdvance(level, maxLevel)
  const current = Math.max(0, Math.floor(input.xp?.current ?? 0))
  const hasClass = input.characterClass !== undefined || input.identity !== undefined
    ? Boolean(input.characterClass || input.identity?.house)
    : true
  return {
    level,
    xp: { current, toNext },
    needsSubclassChoice: level >= sub1 && !input.subclass && hasClass,
    needsSecondarySubclassChoice: level >= sub2 && !input.secondarySubclass && hasClass,
  }
}
