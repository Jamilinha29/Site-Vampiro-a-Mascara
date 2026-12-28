export const MAX_LORE_SUMMARY_LINES = 3
export const MAX_LORE_SUMMARY_CHARS = 150
export const LORE_SUMMARY_CHARS_PER_LINE = 50

export const MAX_LORE_LINES = 26
export const MAX_LORE_CHARS = 2200
export const LORE_CHARS_PER_LINE = 95

export type TextLimitConfig = {
  maxLines: number
  maxChars: number
  charsPerLine: number
}

export const LORE_SUMMARY_LIMIT: TextLimitConfig = {
  maxLines: MAX_LORE_SUMMARY_LINES,
  maxChars: MAX_LORE_SUMMARY_CHARS,
  charsPerLine: LORE_SUMMARY_CHARS_PER_LINE,
}

export const LORE_FULL_LIMIT: TextLimitConfig = {
  maxLines: MAX_LORE_LINES,
  maxChars: MAX_LORE_CHARS,
  charsPerLine: LORE_CHARS_PER_LINE,
}

/**
 * Conta o número estimado de linhas visuais considerando quebras manuais (`\n`)
 * e quebras automáticas aproximadas por largura (`charsPerLine`).
 */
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

export function exceedsLineOrCharLimit(text: string, config: TextLimitConfig): boolean {
  if (!text) return false
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  return (
    normalized.length > config.maxChars ||
    countVisualLines(normalized, config.charsPerLine) > config.maxLines
  )
}

/**
 * Garante que digitação ou colagem nunca ultrapasse `maxChars` nem `maxLines`.
 */
export function enforceLineAndCharLimit(rawText: string, config: TextLimitConfig): string {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const clipped = normalized.slice(0, config.maxChars)
  if (countVisualLines(clipped, config.charsPerLine) <= config.maxLines) {
    return clipped
  }
  let low = 0
  let high = clipped.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (countVisualLines(clipped.slice(0, mid), config.charsPerLine) <= config.maxLines) {
      low = mid
    } else {
      high = mid - 1
    }
  }
  return clipped.slice(0, low)
}
