import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../../backend/src/index.js'
import { resetProfilesForTests } from '../../backend/src/services/profileStore.js'

const playerToken = `dev-${Buffer.from('criar-ficha@ci.local').toString('base64url')}`

describe('POST /api/v1/me/characters', () => {
  beforeEach(() => {
    resetProfilesForTests()
  })
  it('creates a primary character for authenticated player', async () => {
    const res = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Personagem CI',
        species: 'Vampiro / Cainita',
        level: 1,
        isPrimary: true,
        hp: { current: 10, max: 10 },
        blood: { current: 10, max: 10 },
        characterClass: 'Combatente',
        vitals: { hpDie: 'D10', locked: true },
      })
    expect(res.status).toBe(201)
    expect(res.body.id).toBeTruthy()
    expect(res.body.name).toBe('Personagem CI')
  })

  it('creates character atomically with identityPatch, faith, createdSkills and supports consecutive patches cleanly', async () => {
    const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64')}`
    const created = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Aldric',
        species: 'Outras espécies · Lupino · Garou',
        clan: null,
        faith: 'Luz · Catedral de Prata · ',
        level: 1,
        isPrimary: true,
        hp: { current: 10, max: 10 },
        mana: { current: 8, max: 8 },
        will: { current: 3, max: 5 },
        characterClass: 'Guerreiro',
        vitals: { hpDie: 'D10', manaDie: 'D8', caDie: 'D10', caValue: 9, locked: true },
        balanceStats: { forca: 3, prontidao: 1, coragem: 3 },
        identityPatch: {
          concept: 'Guardião da Fronteira',
          nature: 'Autocrata',
          demeanor: 'Juiz',
          house: 'Ordem Norte · Nobre · Guerreiro',
          residence: 'Beladona',
          sire: 'Lorde Vencel',
          ambition: 'Proteger a corte',
          secretWeakness: 'Prata consagrada',
          sireRelation: 'Lealdade tensa',
        },
        createdSkills: [
          {
            id: 'skill-1',
            name: 'Corte Lunar',
            die: 'D10',
            attribute: 'Força',
            attributeMod: 2,
            howItWorks: 'Golpe amplo contra inimigos próximos.',
            manaCost: 2,
          },
        ],
      })
      .expect(201)

    expect(created.body.identity?.faith).toBe('Luz · Catedral de Prata · ')
    expect(created.body.identity?.nature).toBe('Autocrata')
    expect(created.body.identity?.ambition).toBe('Proteger a corte')
    expect(created.body.createdSkills).toHaveLength(1)
    expect(created.body.sheetRevision).toBe(0)

    const p1 = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        expectedRevision: 0,
        clan: null,
        portraitUrl: png,
        balanceStats: { forca: 4, prontidao: 1, coragem: 3 },
      })
      .expect(200)
    expect(p1.body.sheetRevision).toBe(1)
    expect(p1.body.portraitUrl).toBe(png)

    const p2 = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        expectedRevision: 1,
        identityPatch: { residence: 'Valaquia' },
      })
      .expect(200)
    expect(p2.body.sheetRevision).toBe(2)
    expect(p2.body.identity?.residence).toBe('Valaquia')

    // Stale expectedRevision returns 409 Conflict cleanly
    await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        expectedRevision: 0,
        name: 'Conflito',
      })
      .expect(409)
  })

  it('requires authentication', async () => {
    const res = await request(app).post('/api/v1/me/characters').send({
      name: 'Sem auth',
      species: 'Mortal',
      hp: { current: 1, max: 1 },
    })
    expect(res.status).toBe(401)
  })
})
