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
 * Limites de pontos de aptidão por nível.
 * Na criação inicial (Seção 11), não há cota por grupo nem trava de 1 ponto por opção:
 * vale apenas o teto individual de 5 pontos por aptidão e o orçamento global de 6 pontos.
 */
export function abilitySlotLimits(_level: number): AbilitySlotLimits {
  return {
    Talentos: 99,
    Perícias: 99,
    Conhecimentos: 99,
    maxDotsAtPick: MAX_APTITUDE_DOTS,
    maxDotsEvolved: MAX_APTITUDE_DOTS,
  }
}

/** Referência de faixa para textos de ajuda. */
export function abilityBandAllotment(level: number): AbilitySlotLimits {
  return abilitySlotLimits(level)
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
  /** Na criação inicial usa teto individual de 5 por aptidão e orçamento global de 6 pontos. */
  creationMode?: boolean
  allAbilityKeys?: ReadonlyArray<{ key: string }>
}) {
  const limits = abilitySlotLimits(opts.level)
  const maxDots = opts.creationMode ? limits.maxDotsAtPick : limits.maxDotsEvolved
  if (opts.nextValue < 0 || opts.nextValue > maxDots) return false

  const current = opts.abilities[opts.abilityKey] ?? 0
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
