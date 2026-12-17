import type { AbilityCategory } from '../stores/characterWizardStore'
import { INITIAL_APTITUDE_POINTS, MAX_APTITUDE_DOTS } from './valdombraRules'

export { INITIAL_APTITUDE_POINTS, MAX_APTITUDE_DOTS }

export type AbilitySlotLimits = {
  Talentos: number
  Perícias: number
  Conhecimentos: number
  /** Máximo de pontos na criação inicial da faixa. */
  maxDotsAtPick: number
  /** Após evolução por sessão e desenvolvimento. */
  maxDotsEvolved: number
}

/**
 * Quantas aptidões o personagem pode ter ativas em cada categoria conforme o nível.
 * Na criação inicial do Nível 0, o orçamento total de pontos distribuídos é de 6 pontos.
 */
export function abilitySlotLimits(level: number): AbilitySlotLimits {
  const lv = Math.max(0, Math.floor(level ?? 0))
  if (lv <= 3) {
    return { Talentos: 2, Perícias: 4, Conhecimentos: 2, maxDotsAtPick: 1, maxDotsEvolved: MAX_APTITUDE_DOTS }
  }
  if (lv <= 5) {
    return { Talentos: 3, Perícias: 5, Conhecimentos: 3, maxDotsAtPick: 1, maxDotsEvolved: MAX_APTITUDE_DOTS }
  }
  if (lv <= 10) {
    return { Talentos: 5, Perícias: 7, Conhecimentos: 5, maxDotsAtPick: 2, maxDotsEvolved: MAX_APTITUDE_DOTS }
  }
  return { Talentos: 5, Perícias: 7, Conhecimentos: 5, maxDotsAtPick: 2, maxDotsEvolved: MAX_APTITUDE_DOTS }
}

/** Cota apenas da faixa atual para textos de ajuda. */
export function abilityBandAllotment(level: number): AbilitySlotLimits {
  const lv = Math.max(0, Math.floor(level ?? 0))
  if (lv <= 3) {
    return { Talentos: 2, Perícias: 4, Conhecimentos: 2, maxDotsAtPick: 1, maxDotsEvolved: MAX_APTITUDE_DOTS }
  }
  if (lv <= 5) {
    return { Talentos: 1, Perícias: 1, Conhecimentos: 1, maxDotsAtPick: 1, maxDotsEvolved: MAX_APTITUDE_DOTS }
  }
  if (lv <= 10) {
    return { Talentos: 2, Perícias: 2, Conhecimentos: 2, maxDotsAtPick: 2, maxDotsEvolved: MAX_APTITUDE_DOTS }
  }
  return { Talentos: 2, Perícias: 2, Conhecimentos: 2, maxDotsAtPick: 2, maxDotsEvolved: MAX_APTITUDE_DOTS }
}

export function countActiveAbilities(
  abilities: Record<string, number>,
  keys: readonly { key: string }[],
) {
  return keys.reduce((n, item) => n + ((abilities[item.key] ?? 0) > 0 ? 1 : 0), 0)
}

export function countTotalAbilityPoints(
  abilities: Record<string, number>,
  allKeys?: ReadonlyArray<{ key: string }>,
): number {
  if (allKeys) {
    return allKeys.reduce((sum, item) => sum + Math.max(0, Math.floor(abilities[item.key] ?? 0)), 0)
  }
  return Object.values(abilities).reduce((sum, v) => sum + Math.max(0, Math.floor(Number(v) || 0)), 0)
}

export function canRaiseAbility(opts: {
  level: number
  category: AbilityCategory
  abilities: Record<string, number>
  categoryKeys: readonly { key: string }[]
  abilityKey: string
  nextValue: number
  /** Na criação inicial usa maxDotsAtPick e teto global de 6 pontos. */
  creationMode?: boolean
  allAbilityKeys?: ReadonlyArray<{ key: string }>
}) {
  const limits = abilitySlotLimits(opts.level)
  const maxDots = opts.creationMode ? limits.maxDotsAtPick : limits.maxDotsEvolved
  if (opts.nextValue < 0 || opts.nextValue > maxDots) return false

  const current = opts.abilities[opts.abilityKey] ?? 0
  const active = countActiveAbilities(opts.abilities, opts.categoryKeys)
  const slotCap = limits[opts.category]

  if (opts.nextValue > 0 && current === 0 && active >= slotCap) return false

  if (opts.creationMode) {
    const currentTotal = countTotalAbilityPoints(opts.abilities, opts.allAbilityKeys)
    const nextTotal = currentTotal - Math.max(0, current) + opts.nextValue
    if (nextTotal > INITIAL_APTITUDE_POINTS) return false
  }
  return true
}

export const VITAL_DICE = ['D4', 'D6', 'D8', 'D10', 'D12', 'D20'] as const
export type VitalDie = (typeof VITAL_DICE)[number]

export function dieMax(die: string): number {
  const m = /^D(\d+)$/i.exec(die.trim())
  return m ? Number(m[1]) : 10
}

/** +5 HP e +5 Mana por nível ganho. */
export const VITALS_PER_LEVEL = 5
/** XP atual ao criar o personagem (barra 0 / toNext). */
export const STARTING_CHARACTER_XP = 0
