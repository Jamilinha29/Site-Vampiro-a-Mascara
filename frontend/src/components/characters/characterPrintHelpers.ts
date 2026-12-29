import type { CharacterInventoryItem, CreatedSkill } from '../../types/profile'
import type { ReferenceEntry } from '../../services/api'
import { countVisualLines, LORE_CHARS_PER_LINE } from '../../lib/loreLimits'
import { foldLookup } from '../../lib/rpgRulesEngine'

/** Altura útil (mm) do corpo de uma folha de continuação (297 - 20.5 - 17.5 - 8.5 header - 8.5 footer - margem de folga) */
export const CONTINUATION_BODY_BUDGET_MM = 224
export const PAGE_2_INVENTORY_SLOTS = 12

export function formatPositiveInt(value?: number | null): string {
  if (value == null || !Number.isFinite(value)) return ''
  const n = Math.floor(value)
  return n > 0 ? String(n) : ''
}

export function truncateAtWord(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxChars) return clean
  const slice = clean.slice(0, maxChars)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? lastSpace : maxChars
  return slice.slice(0, cut).replace(/[.,;:—–-\s]+$/, '').trim()
}

export function buildSpecialtyDescriptionsMap(
  abilities: ReadonlyArray<Pick<ReferenceEntry, 'name' | 'itemKey' | 'description' | 'status'>>,
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const entry of abilities) {
    if (entry.status !== 'specialty') continue
    const desc = (entry.description ?? '').trim()
    if (!desc) continue
    const nameKey = entry.name.trim()
    if (nameKey) {
      map[nameKey] = desc
      map[nameKey.toLowerCase()] = desc
      map[foldLookup(nameKey)] = desc
    }
    const itemKey = (entry.itemKey ?? '').trim()
    if (itemKey) {
      map[itemKey] = desc
      map[foldLookup(itemKey)] = desc
    }
  }
  return map
}

export function lookupSpecialtyDescription(
  map: Record<string, string> | undefined,
  specialtyName: string,
): string | null {
  if (!map) return null
  const trimmed = specialtyName.trim()
  if (!trimmed) return null
  return map[trimmed] ?? map[trimmed.toLowerCase()] ?? map[foldLookup(trimmed)] ?? null
}

export function formatInventoryDetails(it: CharacterInventoryItem): string {
  const rawStats = (it.statsLabel ?? '').trim()
  let cleanStats: string | null = rawStats || null
  if (cleanStats && /^\d+$/.test(cleanStats)) {
    if (it.category === 'weapon' && (cleanStats === '1' || cleanStats === '2')) {
      cleanStats = cleanStats === '1' ? '1 mão' : '2 mãos'
    } else {
      cleanStats = null
    }
  }
  return [
    it.equipped ? 'Equipado' : null,
    it.rarity || null,
    it.durability ? `Durab. ${it.durability.current}/${it.durability.max}` : null,
    cleanStats,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Estima altura real em milímetros de uma habilidade completa na página de continuação (R15). */
export function estimateSkillBlockMm(sk: CreatedSkill): number {
  const charsPerLine = 82
  const descLines = sk.description ? Math.ceil(sk.description.trim().length / charsPerLine) : 0
  const effectLines = sk.howItWorks ? Math.ceil(sk.howItWorks.trim().length / charsPerLine) : 0
  // Cabeçalho + bordas/padding (~11mm) + linhas de texto (~3.7mm cada) + gap entre cartões (2.2mm)
  return 13.5 + (descLines + effectLines) * 3.85
}

/** Estima altura real em milímetros de uma linha de inventário na tabela de continuação (R15). */
export function estimateInventoryRowMm(it: CharacterInventoryItem): number {
  const detailText = formatInventoryDetails(it)
  const nameLines = Math.max(1, Math.ceil((it.name || '').length / 32))
  const detailLines = Math.max(1, Math.ceil(detailText.length / 46))
  const lines = Math.max(nameLines, detailLines)
  return 2.6 + lines * 3.6
}

export function estimatePage2InventoryItemRows(it: CharacterInventoryItem): number {
  const detailText = formatInventoryDetails(it)
  const nameLines = Math.max(1, Math.ceil((it.name || '').length / 26))
  const detailLines = Math.max(1, Math.ceil(detailText.length / 30))
  return Math.min(3, Math.max(nameLines, detailLines))
}

/** Agrupa itens respeitando rigorosamente o orçamento de altura em mm por página (R14 & R15). */
export function paginateByHeight<T>(
  items: readonly T[],
  estimateItemMm: (item: T) => number,
  overheadMm: number,
  budgetMm = CONTINUATION_BODY_BUDGET_MM,
): T[][] {
  if (items.length === 0) return []
  const pages: T[][] = []
  let current: T[] = []
  let usedMm = overheadMm

  for (const item of items) {
    const h = Math.min(budgetMm - overheadMm, Math.max(4, estimateItemMm(item)))
    if (current.length > 0 && usedMm + h > budgetMm) {
      pages.push(current)
      current = [item]
      usedMm = overheadMm + h
    } else {
      current.push(item)
      usedMm += h
    }
  }
  if (current.length > 0) pages.push(current)
  return pages
}

function estimateLoreChunkMm(text: string, charsPerLine = LORE_CHARS_PER_LINE, lineHeightMm = 3.55): number {
  if (!text) return 0
  return countVisualLines(text, charsPerLine) * lineHeightMm
}

function splitParagraphBySentences(
  paragraph: string,
  maxMm: number,
  charsPerLine: number,
  lineHeightMm: number,
): string[] {
  const sentences = paragraph
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (sentences.length <= 1) {
    // Fallback somente se uma única frase sem pontuação exceder uma página inteira
    const out: string[] = []
    let rem = paragraph.trim()
    const approxChars = Math.max(200, Math.floor((maxMm / lineHeightMm) * charsPerLine))
    while (rem.length > approxChars && estimateLoreChunkMm(rem, charsPerLine, lineHeightMm) > maxMm) {
      let cut = rem.lastIndexOf(' ', approxChars)
      if (cut < Math.floor(approxChars * 0.5)) cut = approxChars
      out.push(rem.slice(0, cut).trim())
      rem = rem.slice(cut).trim()
    }
    if (rem) out.push(rem)
    return out
  }

  const pieces: string[] = []
  let buf = ''
  for (const sentence of sentences) {
    const candidate = buf ? `${buf} ${sentence}` : sentence
    if (buf && estimateLoreChunkMm(candidate, charsPerLine, lineHeightMm) > maxMm) {
      pieces.push(buf)
      buf = sentence
    } else {
      buf = candidate
    }
  }
  if (buf) pieces.push(buf)
  return pieces
}

export function splitLongTextIntoPages(
  text: string,
  budgetMm = CONTINUATION_BODY_BUDGET_MM,
): string[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!clean) return []
  const charsPerLine = LORE_CHARS_PER_LINE
  const lineHeightMm = 3.55
  const maxTextMm = Math.max(60, budgetMm - 14)

  if (estimateLoreChunkMm(clean, charsPerLine, lineHeightMm) <= maxTextMm) {
    return [clean]
  }

  const rawLines = clean.split('\n')
  const pages: string[] = []
  let currentLines: string[] = []

  const flushCurrent = () => {
    const joined = currentLines.join('\n').trim()
    if (joined) pages.push(joined)
    currentLines = []
  }

  for (const line of rawLines) {
    const candidateLines = [...currentLines, line]
    const candidateText = candidateLines.join('\n')
    if (estimateLoreChunkMm(candidateText, charsPerLine, lineHeightMm) <= maxTextMm) {
      currentLines = candidateLines
      continue
    }

    // Se a linha individual cabe inteira em uma página nova, quebra limpo entre parágrafos
    if (currentLines.length > 0 && estimateLoreChunkMm(line, charsPerLine, lineHeightMm) <= maxTextMm) {
      flushCurrent()
      if (line.trim().length > 0) {
        currentLines = [line]
      }
      continue
    }

    // Parágrafo grande demais: quebra em fim de frase (., !, ?)
    if (currentLines.length > 0) {
      flushCurrent()
    }
    const sentenceChunks = splitParagraphBySentences(line, maxTextMm, charsPerLine, lineHeightMm)
    for (let i = 0; i < sentenceChunks.length; i += 1) {
      const piece = sentenceChunks[i]!
      if (i < sentenceChunks.length - 1) {
        pages.push(piece)
      } else {
        currentLines = [piece]
      }
    }
  }

  flushCurrent()

  // Evita folha órfã final com 1 única frase curta se couber com pequena folga na anterior
  if (pages.length >= 2) {
    const last = pages[pages.length - 1]!
    const prev = pages[pages.length - 2]!
    const lastLines = countVisualLines(last, charsPerLine)
    const combined = `${prev}\n${last}`
    if (lastLines <= 2 && estimateLoreChunkMm(combined, charsPerLine, lineHeightMm) <= maxTextMm * 1.06) {
      pages.splice(pages.length - 2, 2, combined)
    }
  }

  return pages
}
