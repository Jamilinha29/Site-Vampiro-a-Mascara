import { describe, expect, it } from 'vitest'
import {
  dedupeJoinedParts,
  formatFactionDisplay,
  formatSpeciesDisplay,
  formatSpeciesVariation,
} from '../../frontend/src/lib/characterSheetKind'
import {
  countVisualLines,
  enforceLineAndCharLimit,
  exceedsLineOrCharLimit,
  LORE_CHARS_PER_LINE,
  LORE_FULL_LIMIT,
  LORE_SUMMARY_CHARS_PER_LINE,
  LORE_SUMMARY_LIMIT,
  MAX_LORE_CHARS,
  MAX_LORE_LINES,
  MAX_LORE_SUMMARY_CHARS,
} from '../../frontend/src/lib/loreLimits'
import { xpRequiredToAdvance } from '../../frontend/src/lib/characterProgression'

describe('Bloco 2 — Exibição limpa de espécie, variação, origem e facção', () => {
  it('remove "Outras espécies · " e variações secundárias em formatSpeciesDisplay', () => {
    expect(formatSpeciesDisplay('Outras espécies · Licantropo · Hereditário')).toBe('Licantropo')
    expect(formatSpeciesDisplay('Outras espécies · Feérico · Changeling')).toBe('Feérico')
    expect(formatSpeciesDisplay('Outras espécies · Elfo · Silvestre')).toBe('Elfo')
    expect(formatSpeciesDisplay('Outras espécies · Anão · Rúnico')).toBe('Anão')
    expect(formatSpeciesDisplay('Vampiros')).toBe('Vampiro')
    expect(formatSpeciesDisplay('Vampiro')).toBe('Vampiro')
    expect(formatSpeciesDisplay('Caçadores')).toBe('Caçador')
    expect(formatSpeciesDisplay('Mortais')).toBe('Mortal')
    expect(formatSpeciesDisplay('Humanos')).toBe('Humano')
    expect(formatSpeciesDisplay('Outras espécies', 'Licantropo')).toBe('Licantropo')
  })

  it('extrai apenas a variação/estágio em formatSpeciesVariation', () => {
    expect(formatSpeciesVariation('Outras espécies · Licantropo · Hereditário')).toBe('Hereditário')
    expect(formatSpeciesVariation('Outras espécies · Feérico · Changeling')).toBe('Changeling')
    expect(
      formatSpeciesVariation('Vampiro', { vampireStage: 'Recém-transformado' }),
    ).toBe('Recém-transformado')
    expect(
      formatSpeciesVariation('Outras espécies · Licantropo · Hereditário', {
        otherSpeciesType: 'Outras espécies · Licantropo · Hereditário',
      }),
    ).toBe('Hereditário')
  })

  it('deduplica partes em dedupeJoinedParts e remove posição/classe repetidas em formatFactionDisplay', () => {
    expect(
      dedupeJoinedParts(['Sussurros do Abismo Profundo', 'sussurros do abismo profundo', '']),
    ).toBe('Sussurros do Abismo Profundo')
    expect(
      formatFactionDisplay('a sombra · Pessoa livre · Assassino', 'Pessoa livre', 'Assassino'),
    ).toBe('a sombra')
    expect(
      formatFactionDisplay('Pessoa livre · Assassino', 'Pessoa livre', 'Assassino'),
    ).toBe('')
  })
})

describe('Bloco 3 — Limites de loreSummary (3 linhas / 150 chars) e lore (26 linhas / 2200 chars)', () => {
  it('calcula linhas visuais e aplica limite rígido para loreSummary', () => {
    expect(countVisualLines('', LORE_SUMMARY_CHARS_PER_LINE)).toBe(0)
    expect(countVisualLines('Linha 1\nLinha 2\nLinha 3', LORE_SUMMARY_CHARS_PER_LINE)).toBe(3)
    expect(countVisualLines('Linha 1\nLinha 2\nLinha 3\nLinha 4', LORE_SUMMARY_CHARS_PER_LINE)).toBe(4)

    const fourLines = 'Linha 1\nLinha 2\nLinha 3\nLinha 4'
    const clampedLines = enforceLineAndCharLimit(fourLines, LORE_SUMMARY_LIMIT)
    expect(countVisualLines(clampedLines, LORE_SUMMARY_CHARS_PER_LINE)).toBeLessThanOrEqual(3)
    expect(clampedLines).not.toContain('Linha 4')

    const tooLong = 'a'.repeat(210)
    const clampedChars = enforceLineAndCharLimit(tooLong, LORE_SUMMARY_LIMIT)
    expect(clampedChars.length).toBeLessThanOrEqual(MAX_LORE_SUMMARY_CHARS)
    expect(exceedsLineOrCharLimit(clampedChars, LORE_SUMMARY_LIMIT)).toBe(false)
  })

  it('valida limite da lore completa (26 linhas / 2200 chars) e detecta fichas legadas acima do limite', () => {
    const validLore = Array.from({ length: 26 }, (_, i) => `Parágrafo curto ${i + 1}.`).join('\n')
    expect(exceedsLineOrCharLimit(validLore, LORE_FULL_LIMIT)).toBe(false)

    const legacyLore = 'História antiga de Valdombra. '.repeat(110) // > 2200 chars
    expect(legacyLore.length).toBeGreaterThan(MAX_LORE_CHARS)
    expect(exceedsLineOrCharLimit(legacyLore, LORE_FULL_LIMIT)).toBe(true)

    const trimmed = enforceLineAndCharLimit(legacyLore, LORE_FULL_LIMIT)
    expect(trimmed.length).toBeLessThanOrEqual(MAX_LORE_CHARS)
    expect(countVisualLines(trimmed, LORE_CHARS_PER_LINE)).toBeLessThanOrEqual(MAX_LORE_LINES)
  })
})

describe('Bloco 4 — Curva linear de XP (+25 XP por nível)', () => {
  it('calcula exatamente (level + 1) * 25 do nível 0 ao 19, 0 no nível 20 e 5250 total acumulado', () => {
    expect(xpRequiredToAdvance(0)).toBe(25)
    expect(xpRequiredToAdvance(1)).toBe(50)
    expect(xpRequiredToAdvance(2)).toBe(75)
    expect(xpRequiredToAdvance(3)).toBe(100)
    expect(xpRequiredToAdvance(4)).toBe(125)
    expect(xpRequiredToAdvance(19)).toBe(500)
    expect(xpRequiredToAdvance(20)).toBe(0)
    expect(xpRequiredToAdvance(-1)).toBe(0)

    let total = 0
    for (let lv = 0; lv < 20; lv += 1) {
      total += xpRequiredToAdvance(lv)
    }
    expect(total).toBe(5250)
  })
})
