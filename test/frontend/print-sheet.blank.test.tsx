// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CharacterPrintDialog,
  CharacterPrintSheet,
} from '../../frontend/src/components/characters/CharacterPrintSheet'
import { downloadCharacterSheetFile } from '../../frontend/src/components/characters/downloadCharacterSheet'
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
  xp: { current: 12, toNext: 20 },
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

  it('preenche só a identificação e deixa pontuação e histórico vazios', () => {
    const { container } = render(<CharacterPrintSheet character={vampire} playerName="jamill" theme="white" />)
    expect(container.querySelectorAll('.gothic-page')).toHaveLength(2)
    expect(screen.getAllByText('VAMPÍRICO').length).toBeGreaterThan(0)
    expect(screen.getByText('Sharam')).toBeTruthy()
    expect(screen.getByText('jamill')).toBeTruthy()
    expect(screen.getByText('Beladona')).toBeTruthy()
    expect(screen.getByText('Visionário')).toBeTruthy()
    expect(screen.getByText('Malkavian')).toBeTruthy()
    expect(screen.getByText('Diplomata')).toBeTruthy()
    expect(screen.queryByText('Sessão secreta')).toBeNull()
    expect(screen.queryByText('Igreja')).toBeNull()
    expect(screen.queryByText('12')).toBeNull()
    expect(container.querySelector('.g-dot.on, .g-sq.on, .g-drop.on')).toBeNull()
    expect(screen.getByText('CA:')).toBeTruthy()
    expect(screen.getByText('XP:')).toBeTruthy()
    expect(screen.getByText('Próximo nível:')).toBeTruthy()
  })

  it('não coloca sangue numa ficha mortal e troca o tipo da folha', () => {
    render(
      <CharacterPrintSheet
        character={{ ...vampire, species: 'Mortal', clan: 'Ordem da Luz' }}
        playerName="jamill"
        theme="beige"
      />,
    )
    expect(screen.getAllByText('MORTAL').length).toBeGreaterThan(0)
    expect(screen.queryByText('PONTOS DE SANGUE')).toBeNull()
    expect(screen.getByText('Mana')).toBeTruthy()
  })

  it('CharacterPrintDialog exibe ação principal Baixar ficha e opção secundária Salvar em PDF', () => {
    const onDownload = vi.fn()
    const onPrint = vi.fn()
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
        onPrint={onPrint}
        onClose={onClose}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Baixar ficha' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Baixar ficha/i }))
    expect(onDownload).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /Salvar em PDF/i }))
    expect(onPrint).toHaveBeenCalledTimes(1)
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
})
