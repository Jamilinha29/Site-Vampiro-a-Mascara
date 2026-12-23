// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CharacterPrintDialog,
  CharacterPrintSheet,
} from '../../frontend/src/components/characters/CharacterPrintSheet'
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
  afterEach(() => cleanup())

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
    // R13: XP atual/meta separado de Total acumulado
    expect(screen.getByText('XP ATUAL / META')).toBeTruthy()
    expect(container.textContent).toContain('12 / 20')
    expect(container.textContent).toContain('Total 32')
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
})
