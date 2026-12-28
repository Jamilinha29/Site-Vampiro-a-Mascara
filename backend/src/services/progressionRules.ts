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
 * Fórmula linear (+25 XP por nível): 0 -> 1 = 25, 1 -> 2 = 50, ..., 19 -> 20 = 500; nível 20 = 0 (máximo).
 */
export function xpRequiredToAdvance(level: number, maxLevel = MAX_CHARACTER_LEVEL): number {
  const safeLevel = Math.trunc(level)
  if (safeLevel < MIN_CHARACTER_LEVEL || safeLevel >= maxLevel) return 0
  return (safeLevel + 1) * 25
}
