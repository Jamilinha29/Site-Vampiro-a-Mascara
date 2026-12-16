import { describe, expect, it } from 'vitest'
import {
  CHARACTER_CLASS_OPTIONS,
  CRAFT_FAMILIES_V13,
  classArmorDie,
  resolveCharacterClass,
} from '../../frontend/src/lib/characterOptions'

describe('resolveCharacterClass & 19 official v13 classes', () => {
  it('prefers explicit characterClass field', () => {
    expect(resolveCharacterClass({ characterClass: 'Alquimista', identity: { house: 'Nobre · Cavaleiro' } })).toBe(
      'Alquimista',
    )
  })

  it('recovers class from identity.house trail', () => {
    expect(resolveCharacterClass({ identity: { house: 'Servo · Caçador' } })).toBe('Caçador')
  })

  it('exposes the exact 19 official v13 classes with armor dice defined for every class', () => {
    const expected19 = [
      'Alquimista',
      'Artífice',
      'Assassino',
      'Bardo',
      'Berserker',
      'Cavaleiro',
      'Caçador',
      'Clérigo',
      'Diplomata',
      'Druida',
      'Duelista',
      'Elementalista',
      'Erudito',
      'Exorcista',
      'Ladino',
      'Necromante',
      'Rastreador',
      'Runista',
      'Xamã',
    ]
    expect([...CHARACTER_CLASS_OPTIONS]).toEqual(expected19)
    for (const cls of expected19) {
      expect(classArmorDie(cls)).toMatch(/^D(4|6|8|10|12)$/)
    }
  })

  it('defines all 16 consolidated v13 craft families without truncation', () => {
    expect(CRAFT_FAMILIES_V13).toHaveLength(16)
    expect(CRAFT_FAMILIES_V13).toContain('Campo, Caça e Extração')
    expect(CRAFT_FAMILIES_V13).toContain('Metalurgia e Armamento')
    expect(CRAFT_FAMILIES_V13).toContain('Sobrenatural e Oculto')
  })
})
