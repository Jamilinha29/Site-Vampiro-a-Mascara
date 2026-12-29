import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  ensureProfile,
  getCharacter,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import {
  mergeReferenceKind,
  resetReferenceCatalogForTests,
} from '../../backend/src/services/compendiumCatalogStore.js'
import {
  evaluateSubclassesForCharacter,
  isReligionCompatible,
  parseAttributeRequirements,
  parseFocusAttributes,
} from '../../backend/src/services/subclassCatalog.js'

describe('Dynamic Subclass Engine (Class + Attributes + Religion)', () => {
  beforeEach(() => {
    resetProfilesForTests()
    resetReferenceCatalogForTests()
  })

  it('parses focus attributes, numeric attribute requirements, and religion compatibility accurately', () => {
    expect(parseFocusAttributes('Força e Vigor')).toEqual(['forca', 'vigor'])
    expect(parseFocusAttributes('Inteligência, Percepção / Raciocínio')).toEqual([
      'inteligencia',
      'percepcao',
      'raciocinio',
    ])

    expect(parseAttributeRequirements('Força 3 e Vigor 2')).toEqual([
      { key: 'forca', label: 'Força', min: 3 },
      { key: 'vigor', label: 'Vigor', min: 2 },
    ])
    expect(parseAttributeRequirements('Destreza >= 4, 2 em Percepção')).toEqual([
      { key: 'destreza', label: 'Destreza', min: 4 },
      { key: 'percepcao', label: 'Percepção', min: 2 },
    ])

    expect(isReligionCompatible('Qualquer', null)).toBe(true)
    expect(isReligionCompatible('Qualquer', 'Trevas · Culto Abissal')).toBe(true)
    expect(isReligionCompatible('Luz', 'Luz · Catedral de Prata')).toBe(true)
    expect(isReligionCompatible('Branca', 'Luz · Catedral de Prata')).toBe(true)
    expect(isReligionCompatible('Catedral de Prata', 'Luz · Catedral de Prata')).toBe(true)
    expect(isReligionCompatible('Trevas', 'Luz · Catedral de Prata')).toBe(false)
    expect(isReligionCompatible('Luz', null)).toBe(false)
  })

  it('returns rich sorted subclass objects, marks focused list by invested attributes + religion, and enforces eligibility on PATCH /api/v1/me/characters/:id', async () => {
    await mergeReferenceKind('subclass', [
      {
        name: 'Paladino Solar',
        className: 'Cavaleiro',
        description: 'Campeão sagrado da aurora.',
        metadata: {
          type: 'Combate',
          role: 'Vanguarda sagrada',
          religion: 'Luz',
          focusAttributes: 'Força e Vigor',
          requirements: 'Força 3 e Vigor 2',
          unlockLevel: '5',
          milestone: 'Voto da Aurora na Catedral',
          specialization: 'Escudo Consagrado',
          skills: 'Golpe Radiante, Égide de Prata',
        },
      },
      {
        name: 'Lanceiro Errante',
        className: 'Cavaleiro',
        description: 'Combatente ágil das estradas.',
        metadata: {
          type: 'Combate',
          role: 'Investida',
          religion: 'Qualquer',
          focusAttributes: 'Força e Destreza',
          requirements: 'Força 2',
          unlockLevel: '5',
          milestone: 'Duelo de Fronteira',
          specialization: 'Carga Montada',
          skills: 'Perfuração Veloz',
        },
      },
      {
        name: 'Estrategista da Corte',
        className: 'Cavaleiro',
        description: 'Comandante tático de campanhas.',
        metadata: {
          type: 'Estratégia',
          role: 'Comando',
          religion: 'Qualquer',
          focusAttributes: 'Inteligência e Carisma',
          requirements: 'Inteligência 3 e Carisma 2',
          unlockLevel: '5',
          milestone: 'Conselho de Guerra',
          specialization: 'Tática de Cerco',
          skills: 'Ordem Coordenada',
        },
      },
      {
        name: 'Cavaleiro da Peste',
        className: 'Cavaleiro',
        description: 'Arauto profano das trevas.',
        metadata: {
          type: 'Combate',
          role: 'Corrupção',
          religion: 'Trevas',
          focusAttributes: 'Força e Vigor',
          requirements: 'Força 3 e Vigor 2',
          unlockLevel: '5',
          milestone: 'Juramento Profano',
          specialization: 'Lâmina Corrupta',
          skills: 'Aura Necrótica',
        },
      },
      {
        name: 'Marechal Imortal',
        className: 'Cavaleiro',
        description: 'Líder lendário de nível avançado.',
        metadata: {
          type: 'Elite',
          role: 'Comandante Supremo',
          religion: 'Qualquer',
          focusAttributes: 'Força e Vigor',
          requirements: 'Força 3 e Vigor 2',
          unlockLevel: '7',
          milestone: 'Vitória de Beladona',
          specialization: 'Estandarte de Sangue',
          skills: 'Grito Inabalável',
        },
      },
    ])

    const attributes = { forca: 4, vigor: 3, destreza: 1, inteligencia: 0, carisma: 0 }
    const direct = await evaluateSubclassesForCharacter({
      className: 'Cavaleiro',
      attributes,
      faith: 'Luz · Catedral de Prata',
      level: 5,
    })

    // Focused eligible subclasses sorted by highest matchedScore first
    expect(direct[0]).toMatchObject({
      name: 'Paladino Solar',
      className: 'Cavaleiro',
      religion: 'Luz',
      focusAttributes: ['forca', 'vigor'],
      requirements: 'Força 3 e Vigor 2',
      unlockLevel: 5,
      marco: 'Voto da Aurora na Catedral',
      specialization: 'Escudo Consagrado',
      skills: 'Golpe Radiante, Égide de Prata',
      matchedScore: 7,
      focused: true,
      eligible: true,
      missingRequirements: [],
    })
    expect(direct[1]).toMatchObject({
      name: 'Lanceiro Errante',
      matchedScore: 5,
      focused: true,
      eligible: true,
    })

    const strategist = direct.find((s) => s.name === 'Estrategista da Corte')!
    expect(strategist.focused).toBe(false)
    expect(strategist.eligible).toBe(false)
    expect(strategist.missingRequirements).toEqual([
      'Inteligência 3 (atual: 0)',
      'Carisma 2 (atual: 0)',
    ])

    const plagueKnight = direct.find((s) => s.name === 'Cavaleiro da Peste')!
    expect(plagueKnight.focused).toBe(false)
    expect(plagueKnight.eligible).toBe(false)
    expect(plagueKnight.missingRequirements).toContain('Requer Religião: Trevas')

    const marshalAt5 = direct.find((s) => s.name === 'Marechal Imortal')!
    expect(marshalAt5.eligible).toBe(false)
    expect(marshalAt5.missingRequirements).toContain('Requer Nível 7 (atual: 5)')

    // HTTP GET /api/v1/catalog/subclasses returns the same rich objects
    const apiRes = await request(app)
      .get('/api/v1/catalog/subclasses')
      .query({
        class: 'Cavaleiro',
        faith: 'Luz · Catedral de Prata',
        level: '5',
        attributes: JSON.stringify(attributes),
      })
      .expect(200)
    expect(apiRes.body).toHaveLength(5)
    expect(apiRes.body[0].name).toBe('Paladino Solar')
    expect(apiRes.body[0].focused).toBe(true)

    // Create a level-5 Cavaleiro with Luz faith and Força 4 / Vigor 3
    const email = 'subclasse-engine@ci.local'
    const token = signDevToken(email, 'Cavaleiro Teste', 'player').accessToken
    await ensureProfile(email, 'Cavaleiro Teste', 'player')

    const created = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Sir Galahad',
        species: 'Caçadores',
        clan: 'Inquisidores',
        faith: 'Luz · Catedral de Prata',
        characterClass: 'Cavaleiro',
        hp: { current: 10, max: 10 },
        balanceStats: { forca: 4, vigor: 2 },
      })
      .expect(201)

    // Advance character to level 5 with developed attributes (Força 4, Vigor 3)
    const ch = getCharacter(email, created.body.id)!
    await upsertCharacter(email, {
      ...ch,
      level: 5,
      balanceStats: { ...(ch.balanceStats ?? {}), forca: 4, vigor: 3, destreza: 1 },
    })

    // Blocked by religion mismatch (Trevas vs Luz)
    const wrongReligion = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ subclass: 'Cavaleiro da Peste' })
    expect(wrongReligion.status).toBe(400)
    expect(wrongReligion.body.error?.message).toMatch(/Requer Religião: Trevas/i)

    // Blocked by missing attribute requirements (Inteligência 3 e Carisma 2)
    const missingAttrs = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ subclass: 'Estrategista da Corte' })
    expect(missingAttrs.status).toBe(400)
    expect(missingAttrs.body.error?.message).toMatch(/Inteligência 3/i)

    // Blocked by unlockLevel 7 at level 5
    const tooLowUnlock = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ subclass: 'Marechal Imortal' })
    expect(tooLowUnlock.status).toBe(400)
    expect(tooLowUnlock.body.error?.message).toMatch(/Nível 7/i)

    // Allowed: eligible focused subclass (Paladino Solar)
    const okSub1 = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ subclass: 'Paladino Solar' })
      .expect(200)
    expect(okSub1.body.subclass).toBe('Paladino Solar')

    // At level 10, Marechal Imortal becomes eligible as Subclasse II
    const ch5 = getCharacter(email, created.body.id)!
    await upsertCharacter(email, { ...ch5, level: 10 })
    const okSub2 = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ secondarySubclass: 'Marechal Imortal' })
      .expect(200)
    expect(okSub2.body.secondarySubclass).toBe('Marechal Imortal')
  })
})
