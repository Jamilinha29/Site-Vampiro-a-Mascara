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
    expect(container.querySelectorAll('.gothic-page').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('VAMPÍRICO').length).toBeGreaterThan(0)
    expect(screen.getByText('Sharam')).toBeTruthy()
    expect(screen.getByText('jamill')).toBeTruthy()
    expect(screen.getByText('Beladona')).toBeTruthy()
    expect(screen.getByText('Visionário')).toBeTruthy()
    expect(screen.getByText('Malkavian')).toBeTruthy()
    expect(screen.getByText('Diplomata')).toBeTruthy()
    expect(screen.getByText('Servo')).toBeTruthy()
    expect(screen.getByText(/Igreja/)).toBeTruthy()
    expect(container.querySelectorAll('.g-dot.on').length).toBeGreaterThan(0)
    expect(screen.getByText('CA')).toBeTruthy()
    expect(screen.getByText('XP total')).toBeTruthy()
    expect(screen.getByText('Próximo nível')).toBeTruthy()
    expect(screen.queryByText('Diplomata da corte')).toBeNull()
    expect(screen.queryByText('Lore e História')).toBeNull()
    expect(screen.queryByText(/Grimório/)).toBeNull()
    for (const label of ['Nível', 'Conceito', 'CA', 'HP', 'XP total', 'Próximo nível']) {
      const line = Array.from(container.querySelectorAll('.g-id .g-line')).find(
        (item) => item.querySelector('.g-lab')?.textContent === label,
      )
      expect(line?.querySelector('.g-val')?.textContent).toBe('')
    }
    expect(container.querySelectorAll('.g-coin span')).toHaveLength(3)
    expect(screen.queryByText(/Nenhuma .*registrad/i)).toBeNull()
    expect(screen.queryByText(/Inventário vazio/i)).toBeNull()
  })

  it('oculta Sangue e Mana em ficha Mortal não mágica e mostra Mana em classe mágica', () => {
    render(
      <CharacterPrintSheet
        character={{ ...vampire, species: 'Mortal', clan: 'Ordem da Luz', characterClass: 'Guerreiro' }}
        playerName="jamill"
        theme="beige"
      />,
    )
    expect(screen.getAllByText('MORTAL').length).toBeGreaterThan(0)
    expect(screen.queryByText('Pontos de Sangue')).toBeNull()
    expect(screen.queryByText('Mana')).toBeNull()
    cleanup()

    render(
      <CharacterPrintSheet
        character={{ ...vampire, species: 'Mortal', clan: 'Ordem da Luz', characterClass: 'Elementalista', mana: { current: 8, max: 10 } }}
        playerName="jamill"
        theme="beige"
      />,
    )
    expect(screen.getByText('Mana')).toBeTruthy()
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
})
