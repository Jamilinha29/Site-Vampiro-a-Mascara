export const MAX_LORE_SUMMARY_LINES = 3
export const MAX_LORE_SUMMARY_CHARS = 150
export const LORE_SUMMARY_CHARS_PER_LINE = 50

export const MAX_LORE_LINES = 26
export const MAX_LORE_CHARS = 2200
export const LORE_CHARS_PER_LINE = 95

export function countVisualLines(text: string, charsPerLine: number): number {
  if (!text) return 0
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const cpl = Math.max(1, Math.floor(charsPerLine))
  let total = 0
  for (const line of normalized.split('\n')) {
    total += line.length === 0 ? 1 : Math.ceil(line.length / cpl)
  }
  return total
}
