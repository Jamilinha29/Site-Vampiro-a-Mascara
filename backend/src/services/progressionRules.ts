/**
 * Contrato único de progressão da crônica no backend (Valdombra 1242):
 * - Níveis 0 a 20
 * - Subclasse I desbloqueada no nível 5
 * - Subclasse II (adicional) desbloqueada no nível 10
 */
export const MIN_CHARACTER_LEVEL = 0
export const MAX_CHARACTER_LEVEL = 20
export const SUBCLASS_CHOICE_LEVEL = 5
export const SECOND_SUBCLASS_CHOICE_LEVEL = 10
export const STARTING_CHARACTER_XP = 0
export const VITALS_PER_LEVEL = 5

/**
 * XP necessário para sair do nível `level` e ir para `level + 1`.
 * Nível 0 -> 1 = 25; níveis 1..19 = Math.trunc(50 * L * (L + 1) / 2); nível 20 = 0 (máximo).
 */
export function xpRequiredToAdvance(level: number): number {
  const safeLevel = Math.trunc(level)
  if (safeLevel < MIN_CHARACTER_LEVEL || safeLevel >= MAX_CHARACTER_LEVEL) return 0
  if (safeLevel === 0) return 25
  return Math.trunc((50 * safeLevel * (safeLevel + 1)) / 2)
}
