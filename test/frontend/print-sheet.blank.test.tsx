// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CharacterPrintDialog,
  CharacterPrintSheet,
} from '../../frontend/src/components/characters/CharacterPrintSheet'
import {
  buildSpecialtyDescriptionsMap,
  formatInventoryDetails,
  PAGE_2_INVENTORY_SLOTS,
  splitLongTextIntoPages,
} from '../../frontend/src/components/characters/characterPrintHelpers'
import {
  downloadCharacterSheetFile,
  exportCharacterSheetPdf,
} from '../../frontend/src/components/characters/downloadCharacterSheet'
import { api } from '../../frontend/src/services/api'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

const vampire: ProfileCharacterSummary = {
  id: '1',
  name: 'Sharam',
  species: 'Vampiro',
  clan: 'Malkavian',
  level: 1,
  characterClass: 'Diplomata',
  hp: { current: 8, max: 10 },
  blood: { current: 4, max: 10 },
  will: { current: 3, max: 5 },
  xp: { current: 12, toNext: 20, total: 32 },
  vitals: { caValue: 12 },
  portraitUrl: null,
  balanceStats: { forca: 3, humanidade: 7, consciencia: 2 },
  history: [{ at: '2026-01-01', kind: 'session', title: 'Sessão secreta' }],
  identity: {
    chronicleName: 'Beladona',
    nature: 'Visionário',
    demeanor: 'Galante',
    concept: 'Diplomata da corte',
    faith: 'Igreja',
    patrons: ['Conde'],
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  },
}

describe('ficha impressa em branco', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('respeita unlockedSpeciesTraitTiers desbloqueados manualmente pelo mestre na ficha A4', () => {
    const manualTierChar: ProfileCharacterSummary = {
      ...vampire,
      level: 0,
      unlockedSpeciesTraitTiers: [1, 2],
    }
    const { container } = render(
      <CharacterPrintSheet character={manualTierChar} playerName="jamill" theme="white" />,
    )
    expect(container.textContent).toContain('Grau 2 ·')
    expect(container.textContent).toContain('2/ 4')
    cleanup()

    const manualThreeTiers: ProfileCharacterSummary = {
      ...vampire,
      level: 0,
      unlockedSpeciesTraitTiers: [1, 2, 3],
    }
    const { container: c3 } = render(
      <CharacterPrintSheet character={manualThreeTiers} playerName="jamill" theme="white" />,
    )
    expect(c3.textContent).toContain('3/ 4')
    expect(c3.textContent).toContain('Grau 3 ·')
    expect(c3.textContent).toContain('Grau 1 ·')
    expect(c3.textContent).toContain('Grau 2 ·')
  })

  it('preenche os dados registrados e deixa os campos manuais vazios na ficha A4', () => {
    const richVampire: ProfileCharacterSummary = {
      ...vampire,
      identity: {
        ...vampire.identity!,
        socialRank: 'Servo',
        craftFamilies: ['Erudição e Escrita'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Erudição e Escrita',
            craftKey: 'escriba',
            craftName: 'Escriba',
            competenceKey: 'academicos',
            role: 'primary',
            specialtyLevel: 1,
            knowledgePoints: 2,
          },
        ],
      },
    }
    const { container } = render(<CharacterPrintSheet character={richVampire} playerName="jamill" theme="white" />)
    expect(container.querySelectorAll('.gothic-page')).toHaveLength(2)
    expect(container.querySelector('.gothic-sheet')?.getAttribute('data-pages')).toBe('2')
    expect(screen.getAllByText('VALDOMBRA').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Sharam').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('jamill')).toBeTruthy()
    expect(screen.getAllByText('BELADONA').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Visionário')).toBeTruthy()
    expect(screen.getAllByText('Malkavian').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Diplomata')).toBeTruthy()
    expect(screen.getByText('Servo')).toBeTruthy()
    expect(screen.getByText(/Igreja/)).toBeTruthy()
    // XP ATUAL / META na ficha impressa A4: apenas "/" centralizado com dois espaços manuais vazios (sem números nem Total)
    expect(screen.getByText('XP ATUAL / META')).toBeTruthy()
    const xpPair = container.querySelector('.g-num-pair--xp')
    expect(xpPair?.textContent?.trim()).toBe('/')
    expect(xpPair?.querySelectorAll('.g-hand-slot--xp')).toHaveLength(2)
    expect(container.textContent).not.toContain('12 / 20')
    expect(container.textContent).not.toContain('Total 32')
    // Modelo Valdombra usa valores numéricos /6 em Atributos e /5 em Aptidões
    expect(container.querySelectorAll('.g-stat').length).toBeGreaterThanOrEqual(40)
    expect(screen.getByText('FOLHA 01 / 02')).toBeTruthy()
    expect(screen.getByText('FOLHA 02 / 02')).toBeTruthy()
    expect(screen.queryByText('Diplomata da corte')).toBeNull()
    expect(screen.queryByText(/Grimório/)).toBeNull()
    expect(container.querySelectorAll('.g-page-frame')).toHaveLength(2)
    expect(container.querySelectorAll('.g-coin span')).toHaveLength(3)
    expect(screen.queryByText(/Nenhuma .*registrad/i)).toBeNull()
    expect(screen.queryByText(/Inventário vazio/i)).toBeNull()
  })

  it('oculta Sangue e Mana em ficha Mortal não mágica e mostra Mana em classe mágica', () => {
    render(
      <CharacterPrintSheet
        character={{ ...vampire, species: 'Mortal', clan: 'Ordem da Luz', characterClass: 'Cavaleiro' }}
        playerName="jamill"
        theme="beige"
      />,
    )
    expect(screen.getAllByText('MORTAL').length).toBeGreaterThan(0)
    expect(screen.queryByText('SANGUE')).toBeNull()
    expect(screen.queryByText('MANA')).toBeNull()
    cleanup()

    render(
      <CharacterPrintSheet
        character={{
          ...vampire,
          species: 'Mortal',
          clan: 'Ordem da Luz',
          characterClass: 'Elementalista',
          mana: { current: 8, max: 10 },
        }}
        playerName="jamill"
        theme="beige"
      />,
    )
    expect(screen.getByText('MANA')).toBeTruthy()
  })

  it('R14 + R15: ficha com 1 habilidade e 1 arma cabe em exatamente 2 folhas; 9 habilidades longas paginam por altura sem truncar', () => {
    const characterWithItems: ProfileCharacterSummary = {
      ...vampire,
      clan: 'Brujah',
      createdSkills: [
        {
          id: 'skill-1',
          name: 'Rito da Aurora',
          die: '1d6',
          attribute: 'Raciocínio',
          attributeMod: 1,
          howItWorks: 'Canaliza o sangue para despertar uma memória.',
        },
      ],
      inventory: [
        {
          id: 'item-1',
          name: 'Adaga de prata',
          category: 'weapon',
          rarity: 'comum',
          weightKg: 1,
          quantity: 1,
        },
      ],
    }
    const { container } = render(
      <CharacterPrintSheet character={characterWithItems} playerName="jamill" theme="white" />,
    )
    const pages = Array.from(container.querySelectorAll<HTMLElement>('.gothic-page'))
    expect(pages).toHaveLength(2)
    expect(pages[0]?.textContent).toContain('Rito da Aurora')
    expect(pages[1]?.textContent).toContain('Adaga de prata')
    cleanup()

    // R15: 9 habilidades longas (~900 + ~900 chars cada) devem paginar por altura em múltiplas folhas de continuação
    const longSkills = Array.from({ length: 9 }, (_, i) => ({
      id: `long-sk-${i + 1}`,
      name: `Técnica Ancestral #${i + 1}`,
      die: '2d8',
      attribute: 'Força',
      attributeMod: 2,
      description: `Descrição detalhada da técnica #${i + 1}. `.repeat(24),
      howItWorks: `Efeito mecânico completo da técnica #${i + 1}. `.repeat(24),
    }))
    const { container: longContainer } = render(
      <CharacterPrintSheet
        character={{ ...characterWithItems, createdSkills: longSkills }}
        playerName="jamill"
        theme="white"
      />,
    )
    const longPages = Array.from(longContainer.querySelectorAll<HTMLElement>('.gothic-page'))
    expect(longPages.length).toBeGreaterThanOrEqual(5)
    expect(longContainer.textContent).toContain('Técnica Ancestral #9')
    expect(longContainer.textContent).toContain(`FOLHA ${String(longPages.length).padStart(2, '0')} / ${String(longPages.length).padStart(2, '0')}`)
  })

  it('mantém moldura e banner corretos nas seis espécies e abre continuação para Lore longo', () => {
    const species = [
      ['Vampiro', 'VAMPÍRICO', 'frame.png'],
      ['Humano', 'MORTAL', 'frame.png'],
      ['Licantropo', 'LICANTROPO', 'frame.png'],
      ['Feérico', 'FEÉRICO', 'frame.png'],
      ['Elfo', 'ELFO', 'frame.png'],
      ['Anão', 'ANÃO', 'frame.png'],
    ] as const
    for (const [name, banner, frame] of species) {
      const { container } = render(
        <CharacterPrintSheet character={{ ...vampire, species: name }} playerName="jamill" theme="white" />,
      )
      expect(container.querySelector('.g-banner')?.textContent).toBe(banner)
      expect(container.querySelector('.g-page-frame')?.getAttribute('src')).toContain(frame)
      cleanup()
    }

    const { container } = render(
      <CharacterPrintSheet
        character={{
          ...vampire,
          identity: { ...vampire.identity!, lore: 'História detalhada do personagem. '.repeat(12) },
        }}
        playerName="jamill"
        theme="dark"
      />,
    )
    expect(Number(container.querySelector('.gothic-sheet')?.getAttribute('data-pages'))).toBeGreaterThan(2)
    expect(container.querySelector('.g-page-frame')?.getAttribute('src')).toContain('frame-light.png')
    expect(screen.getAllByText(/História detalhada do personagem/).length).toBeGreaterThanOrEqual(1)
  })

  it('CharacterPrintDialog exibe ação principal Baixar PDF e fecha por Escape', () => {
    const onDownload = vi.fn()
    const onClose = vi.fn()
    const onTheme = vi.fn()
    render(
      <CharacterPrintDialog
        open
        theme="white"
        character={vampire}
        playerName="jamill"
        onTheme={onTheme}
        onDownload={onDownload}
        onClose={onClose}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Baixar Ficha A4' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Baixar PDF/i }))
    expect(onDownload).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('downloadCharacterSheetFile gera arquivo HTML autônomo com as duas folhas A4 góticas', async () => {
    const { container } = render(<CharacterPrintSheet character={vampire} playerName="jamill" theme="white" />)
    let capturedBlob: Blob | null = null
    let capturedDownload = ''
    const createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob
      return 'blob:sheet-test'
    })
    const revokeObjectURL = vi.fn()
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline test'))
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      capturedDownload = this.download
    })

    try {
      const filename = await downloadCharacterSheetFile(container, { characterName: 'Sharam', theme: 'white' })
      expect(filename).toBe('ficha-sharam-white.html')
      expect(capturedDownload).toBe('ficha-sharam-white.html')
      expect(capturedBlob).toBeTruthy()
      const html = await capturedBlob!.text()
      expect(html).toContain('<!doctype html>')
      expect(html).toContain('gothic-page')
      expect(html).toContain('Sharam')
      expect(html).toContain('VAMPÍRICO')
      expect(clickSpy).toHaveBeenCalledTimes(1)
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
      vi.restoreAllMocks()
    }
  })

  it('R16 + R29: envia markup enxuto sem duplicar base64 de ornamentos, inclui carimbo na 1ª exportação e baixa o PDF', async () => {
    const { container } = render(<CharacterPrintSheet character={vampire} playerName="jamill" theme="dark" />)
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' })
    const renderPdf = vi.spyOn(api, 'downloadCharacterSheetPdf').mockResolvedValue(pdf)
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf-test')
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('ficha-sharam-dark.pdf')
    })

    try {
      const filename = await exportCharacterSheetPdf(container, {
        characterId: vampire.id,
        characterName: vampire.name,
        theme: 'dark',
        stamp: '22/12/2026 21:00',
      })
      expect(filename).toBe('ficha-sharam-dark.pdf')
      expect(renderPdf).toHaveBeenCalledTimes(1)
      const [characterId, payload] = renderPdf.mock.calls[0]!
      expect(characterId).toBe(vampire.id)
      expect(payload.theme).toBe('dark')
      expect(payload.markup).toContain(`data-character-id="${vampire.id}"`)
      expect(payload.markup).toContain('g-page-frame')
      // R16: caminhos leves mantidos no payload HTTP (resolvidos no servidor em memória)
      expect(payload.markup).toContain('/Impressão_A4/frame-light.png')
      expect(payload.markup.length).toBeLessThan(80_000)
      // R29: carimbo de emissão presente logo na primeira exportação!
      expect(payload.markup).toContain('Emitida em 22/12/2026 21:00')
      expect(clickSpy).toHaveBeenCalledTimes(1)
      expect(createObjectURL).toHaveBeenCalledWith(pdf)
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('Bloco 1: CSS centraliza moldura/blocos e preserva largura mínima anti-colapso para escrita à mão (incl. Nv. + 6mm)', () => {
    const printCss = fs.readFileSync(
      path.resolve(process.cwd(), 'frontend/src/components/characters/characterPrint.css'),
      'utf8',
    )
    expect(printCss).toMatch(/\.g-frame\s*\{[^}]*padding:\s*20\.5mm 19mm 17\.5mm/s)
    expect(printCss).toMatch(/\.g-topbar\s*\{[^}]*align-items:\s*center/s)
    expect(printCss).toMatch(/\.g-vital-num\s*\{[^}]*justify-content:\s*center/s)
    expect(printCss).toMatch(/\.g-stat\s*\{[^}]*align-items:\s*center/s)
    expect(printCss).toMatch(/\.g-stat-val\s*\{[^}]*min-width:\s*11mm/s)
    expect(printCss).toMatch(/\.g-table td\s*\{[^}]*vertical-align:\s*middle/s)
    expect(printCss).toMatch(/\.g-hand-slot:empty::after\s*\{[^}]*content:\s*"\\00a0"/s)
    expect(printCss).toMatch(/\.g-hand-slot--craft\s*\{[^}]*min-width:\s*6mm/s)
    expect(printCss).toMatch(/\.g-hand-slot--xp\s*\{[^}]*min-width:\s*9mm/s)
  })

  it('Ficha A4: XP ATUAL / META renderiza apenas "/" sem números em nenhum dos lados e sem Total mesmo com xp { current: 15, toNext: 50, total: 40 }', () => {
    const filledXpChar: ProfileCharacterSummary = {
      ...vampire,
      level: 1,
      xp: { current: 15, toNext: 50, total: 40 },
    }
    for (const theme of ['white', 'beige', 'dark'] as const) {
      const { container } = render(
        <CharacterPrintSheet character={filledXpChar} playerName="Mili" theme={theme} />,
      )
      const xpPair = container.querySelector('.g-num-pair--xp')
      expect(xpPair).toBeTruthy()
      expect(xpPair?.textContent?.trim()).toBe('/')
      const slots = Array.from(xpPair?.querySelectorAll('.g-hand-slot--xp') ?? [])
      expect(slots).toHaveLength(2)
      expect(slots[0]?.textContent).toBe('')
      expect(slots[1]?.textContent).toBe('')
      expect(container.textContent).not.toContain('15 / 50')
      expect(container.textContent).not.toContain('/ 50')
      expect(container.textContent).not.toContain('Total 40')
      cleanup()
    }
  })

  it('Bloco 1 + 2: remove dígito 0 mantendo rótulos (Nv., /6, /5, /20, /4, /10, /3, /2), limpa espécie/origem/facção e exibe descrições de especialidades', () => {
    const valthorLike: ProfileCharacterSummary = {
      id: 'valthor-1',
      name: 'Valthor',
      species: 'Outras espécies · Licantropo · Hereditário',
      clan: 'Sussurros do Abismo Profundo',
      level: 0,
      characterClass: 'Assassino',
      hp: { current: 0, max: 12 },
      will: { current: 0, max: 5 },
      xp: { current: 0, toNext: 25, total: 0 },
      vitals: { caValue: 13 },
      balanceStats: {
        forca: 2,
        destreza: 3,
        vigor: 0,
        carisma: 0,
        manipulacao: 0,
        aparencia: 0,
        percepcao: 2,
        inteligencia: 0,
        raciocinio: 0,
        esportes: 2,
        furtividade: 0,
        humanidade: 0,
        consciencia: 0,
        recursos: 0,
      },
      createdSkills: [
        {
          id: 'sk-1',
          name: 'Ataque Furtivo',
          die: '1d8',
          attribute: 'Destreza',
          attributeMod: 3,
          howItWorks: 'Golpe preciso nas sombras.',
          resourceName: 'Pontos de Emboscada',
          currentCharges: 0,
          maxCharges: 3,
        },
        {
          id: 'sk-2',
          name: 'Passo Silencioso',
          die: '1d6',
          attribute: 'Destreza',
          attributeMod: 3,
          howItWorks: 'Deslocamento sem ruído.',
          resourceName: 'Usos por Cena',
          currentCharges: 0,
          maxCharges: 2,
        },
      ],
      inventory: [
        {
          id: 'w1',
          name: 'Punhal das Vielas de Nocturnia',
          category: 'weapon',
          rarity: 'incomum',
          quantity: 1,
          weightKg: 0.5,
          durability: { current: 10, max: 10 },
          statsLabel: '1',
        },
        {
          id: 'e1',
          name: 'Manto de Sombra',
          category: 'equipment',
          rarity: 'comum',
          quantity: 0,
          weightKg: 1,
          statsLabel: '1',
        },
      ],
      identity: {
        chronicleName: 'Beladona',
        house: 'a sombra · Pessoa livre · Assassino',
        socialRank: 'Pessoa livre',
        bloodline: 'Sussurros do Abismo Profundo',
        loreSummary: 'Caçador das vielas noturnas de Valdombra marcado pelo sangue licantropo.',
        lore: 'Caçador das vielas noturnas de Valdombra marcado pelo sangue licantropo.',
        craftFamilies: ['Erudição e Escrita'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Erudição e Escrita',
            craftKey: 'escriba',
            craftName: 'Escriba arcano',
            competenceKey: 'academicos',
            role: 'primary',
            specialtyLevel: 0,
            knowledgePoints: 0,
          },
          {
            oficioOrigemId: 'Forja',
            craftKey: 'ferreiro',
            craftName: 'Ferreiro de lâminas',
            competenceKey: 'oficios',
            role: 'secondary',
            specialtyLevel: 2,
            knowledgePoints: 4,
          },
        ],
        specialties: {
          esportes: ['Salto dos Telhados'],
          furtividade: ['Sombra Imóvel'],
        },
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
    }

    const specMap = buildSpecialtyDescriptionsMap([
      {
        name: 'Salto dos Telhados',
        itemKey: 'salto_telhados',
        description: 'Concede +1 dado ao saltar entre telhados, beirais e parapeitos urbanos em perseguições.',
        status: 'specialty',
      },
      {
        name: 'Sombra Imóvel',
        itemKey: 'sombra_imovel',
        description: 'Permanece indetectável enquanto não se mover em penumbra ou escuridão completa.',
        status: 'specialty',
      },
    ])

    const { container } = render(
      <CharacterPrintSheet
        character={valthorLike}
        playerName="Mili"
        theme="white"
        specialtyDescriptions={specMap}
      />,
    )

    // Exatamente 2 folhas (loreSummary === lore não gera folha extra; 2 itens <= 12 não geram folha extra)
    expect(container.querySelectorAll('.gothic-page')).toHaveLength(2)
    expect(container.querySelector('.g-banner')?.textContent).toBe('LICANTROPO')

    // Espécie, forma atual, origem deduplicada e facção limpa
    expect(container.textContent).not.toContain('Outras espécies')
    expect(container.textContent).toContain('Licantropo')
    expect(container.textContent).toContain('Hereditário')
    expect(container.textContent).not.toContain('Sussurros do Abismo Profundo · Sussurros do Abismo Profundo')
    expect(container.textContent).toContain('a sombra')
    expect(container.textContent).not.toContain('a sombra · Pessoa livre · Assassino')

    // Zero removido em stats, nível, XP, Total 0, grau, oportunidades, cargas de habilidade e moedas
    expect(container.textContent).not.toMatch(/\b0\s*\/\s*(?:5|6|10|20|25|4|3|2)\b/)
    expect(container.textContent).not.toContain('Total 0')
    expect(container.textContent).not.toContain('0/3')
    expect(container.textContent).not.toContain('0/2')
    expect(container.textContent).toContain('Pontos de Emboscada')
    expect(container.textContent).toContain('/3')
    expect(container.textContent).toContain('Usos por Cena')
    expect(container.textContent).toContain('/2')
    expect(container.querySelectorAll('.g-hand-slot--stat').length).toBeGreaterThanOrEqual(40)
    expect(container.querySelectorAll('.g-hand-slot--charge').length).toBe(2)
    for (const coin of Array.from(container.querySelectorAll('.g-coin'))) {
      expect(coin.textContent).not.toContain('0')
    }

    // OFÍCIO 1 (level 0): mantém "Nv." + span 6mm vazio (nunca Nv.0); OFÍCIO 2 (level 2): mostra "Nv." + "2"
    const craftSlots = Array.from(container.querySelectorAll('.g-hand-slot--craft'))
    expect(craftSlots).toHaveLength(2)
    expect(craftSlots[0]?.textContent).toBe('')
    expect(craftSlots[1]?.textContent).toBe('2')
    const craftLvlContainers = Array.from(container.querySelectorAll('.g-craft-lvl'))
    expect(craftLvlContainers[0]?.textContent).toContain('Nv.')
    expect(craftLvlContainers[0]?.textContent).not.toContain('0')
    expect(craftLvlContainers[1]?.textContent).toContain('Nv.')
    expect(craftLvlContainers[1]?.textContent).toContain('2')

    // formatInventoryDetails limpa "1" isolado
    expect(formatInventoryDetails(valthorLike.inventory![0]!)).toBe('incomum · Durab. 10/10 · 1 mão')
    expect(formatInventoryDetails(valthorLike.inventory![1]!)).toBe('comum')
    expect(container.textContent).toContain('Durab. 10/10 · 1 mão')

    // QTD. 0 não imprime dígito 0
    const page2InvRows = Array.from(container.querySelectorAll('.g-table--inv tbody tr'))
    expect(page2InvRows.length).toBeGreaterThanOrEqual(8)
    expect(page2InvRows[1]?.querySelectorAll('td')[1]?.textContent).toBe('')

    // Especialidades com descrição resumida compacta
    const specDescs = container.querySelectorAll('.g-spec-desc')
    expect(specDescs).toHaveLength(2)
    expect(specDescs[0]?.textContent).toContain('Concede +1 dado')
  })

  it('Bloco 1: até 12 itens de inventário ficam nas 2 folhas sem folha extra; 13º item abre continuação; PASSADO e splitLongTextIntoPages não cortam frases', () => {
    const twelveItems = Array.from({ length: PAGE_2_INVENTORY_SLOTS }, (_, i) => ({
      id: `item-${i + 1}`,
      name: `Item ${i + 1}`,
      category: 'trinket' as const,
      rarity: 'comum',
      quantity: 1,
      weightKg: 0.1,
    }))
    const { container } = render(
      <CharacterPrintSheet character={{ ...vampire, inventory: twelveItems }} playerName="Mili" theme="white" />,
    )
    expect(container.querySelectorAll('.gothic-page')).toHaveLength(2)
    expect(container.textContent).toContain('Item 12')
    cleanup()

    const thirteenItems = [
      ...twelveItems,
      { id: 'item-13', name: 'Item 13 Extra', category: 'trinket' as const, rarity: 'comum', quantity: 1, weightKg: 0.1 },
    ]
    const { container: c13 } = render(
      <CharacterPrintSheet character={{ ...vampire, inventory: thirteenItems }} playerName="Mili" theme="white" />,
    )
    expect(c13.querySelectorAll('.gothic-page')).toHaveLength(3)
    expect(c13.textContent).toContain('Item 13 Extra')
    cleanup()

    // PASSADO fallback truncado com sufixo limpo "(ver cont.)" quando não há loreSummary
    const longLore = Array.from(
      { length: 24 },
      (_, idx) => `Parágrafo ${idx + 1}: Nascido sob a névoa de Valdombra, sobreviveu ao cerco antigo com astúcia.`,
    ).join('\n')
    expect(longLore.length).toBeLessThanOrEqual(2200)
    const lorePages = splitLongTextIntoPages(longLore)
    // 24 parágrafos curtos (~24 linhas / <= 2200 chars) cabem em exatamente 1 única folha de continuação!
    expect(lorePages).toHaveLength(1)

    // Texto bem maior (> 1 página) quebra em fim de frase/parágrafo sem cortar frase no meio
    const hugeLore = Array.from(
      { length: 110 },
      (_, idx) => `Sentença completa número ${idx + 1} da crônica de Valdombra nas noites de 1242.`,
    ).join(' ')
    const multiPages = splitLongTextIntoPages(hugeLore)
    expect(multiPages.length).toBeGreaterThanOrEqual(2)
    for (const pageText of multiPages) {
      expect(pageText.trim().endsWith('.')).toBe(true)
    }

    const { container: cLore } = render(
      <CharacterPrintSheet
        character={{ ...vampire, identity: { ...vampire.identity!, loreSummary: null, lore: longLore } }}
        playerName="Mili"
        theme="white"
      />,
    )
    expect(cLore.querySelector('.g-passado-text')?.textContent).toContain('… (ver cont.)')
    expect(cLore.querySelectorAll('.gothic-page')).toHaveLength(3)
  })
})
