// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CharacterPrintSheet } from '../../frontend/src/components/characters/CharacterPrintSheet'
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
})
