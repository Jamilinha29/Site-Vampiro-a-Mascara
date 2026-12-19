import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { app, resolveCorsOrigins } from '../../backend/src/index.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { ConflictError } from '../../backend/src/services/errors.js'
import { setCharacterSheetPdfRendererForTests } from '../../backend/src/services/characterSheetPdf.js'
import { resetProfilesForTests } from '../../backend/src/services/profileStore.js'

const playerToken = `dev-${Buffer.from('criar-ficha@ci.local').toString('base64url')}`

describe('POST /api/v1/me/characters', () => {
  beforeEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetProfilesForTests()
    setCharacterSheetPdfRendererForTests(null)
  })

  afterEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    setCharacterSheetPdfRendererForTests(null)
  })

  it('exports a PDF only for an owned character and returns the native PDF response', async () => {
    const created = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Miki',
        species: 'Vampiro / Cainita',
        level: 1,
        isPrimary: true,
        hp: { current: 8, max: 10 },
        blood: { current: 4, max: 10 },
        characterClass: 'Combatente',
        vitals: { caValue: 12, locked: true },
      })
      .expect(201)

    const renderedPdf = Buffer.from('%PDF-1.7\nsheet fixture')
    const renderer = vi.fn(async () => renderedPdf)
    setCharacterSheetPdfRendererForTests(renderer)
    const markup = `<div class="gothic-sheet" data-character-id="${created.body.id}" data-theme="white"></div>`
    const response = await request(app)
      .post(`/api/v1/me/characters/${created.body.id}/sheet-pdf`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ theme: 'white', markup, css: '.gothic-page { width: 210mm; }' })
      .expect(200)
      .expect('Content-Type', /application\/pdf/)

    expect(response.body).toEqual(renderedPdf)
    expect(response.headers['content-disposition']).toContain('ficha-miki-white.pdf')
    expect(renderer).toHaveBeenCalledWith({
      theme: 'white',
      markup,
      css: '.gothic-page { width: 210mm; }',
    })

    await request(app)
      .post('/api/v1/me/characters/not-owned/sheet-pdf')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ theme: 'white', markup, css: '.gothic-page {}' })
      .expect(404)
    expect(renderer).toHaveBeenCalledTimes(1)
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

    // Pós-criação bloqueia alteração direta de balanceStats por jogador (Etapa 8)
    await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        expectedRevision: 0,
        balanceStats: { forca: 4, prontidao: 1, coragem: 3 },
      })
      .expect(403)

    const p1 = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        expectedRevision: 0,
        clan: null,
        portraitUrl: png,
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

  it('enforces rigid 6-point initial attribute pool, automatic class virtues, and independent vampire lineage fields', async () => {
    // Rejects total attributes > 6
    const tooManyPoints = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Excesso',
        species: 'Vampiros',
        clan: 'Ventrue',
        hp: { current: 8, max: 8 },
        characterClass: 'Cavaleiro',
        balanceStats: { forca: 4, destreza: 3 },
      })
    expect(tooManyPoints.status).toBe(400)

    // Rejects single attribute > 6
    const aboveMax = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Fora do Teto',
        species: 'Vampiros',
        clan: 'Brujah',
        hp: { current: 8, max: 8 },
        characterClass: 'Berserker',
        balanceStats: { forca: 7 },
      })
    expect(aboveMax.status).toBe(400)

    // Allows 6 points concentrated in a single attribute and enforces Cavaleiro virtues (3/1/2), overriding client tampering
    const knight = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Sir Aldric',
        species: 'Vampiros',
        clan: 'Ventrue',
        hp: { current: 10, max: 10 },
        characterClass: 'Cavaleiro',
        balanceStats: {
          forca: 6,
          consciencia: 5,
          autocontrole: 5,
          coragem: 5,
        },
        identityPatch: {
          vampireStage: 'Recém-transformado',
          lineageCondition: 'Traído',
          bloodline: 'Danava',
        },
      })
      .expect(201)

    expect(knight.body.clan).toBe('Ventrue')
    expect(knight.body.identity?.vampireStage).toBe('Recém-transformado')
    expect(knight.body.identity?.lineageCondition).toBe('Traído')
    expect(knight.body.identity?.bloodline).toBe('Danava')
    expect(knight.body.balanceStats?.forca).toBe(6)
    expect(knight.body.balanceStats?.consciencia).toBe(3)
    expect(knight.body.balanceStats?.autocontrole).toBe(1)
    expect(knight.body.balanceStats?.coragem).toBe(2)
    expect(knight.body.balanceStats?.humanidade).toBe(0)

    // Enforces Assassino / Caçador / Ladino virtues (0/0/2) and zero virtues for other classes
    for (const cls of ['Assassino', 'Caçador', 'Ladino']) {
      const res = await request(app)
        .post('/api/v1/me/characters')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          name: `Teste ${cls}`,
          species: 'Caçadores',
          clan: 'Inquisidores',
          hp: { current: 8, max: 8 },
          characterClass: cls,
          balanceStats: { destreza: 4, percepcao: 2, coragem: 5, consciencia: 4 },
        })
        .expect(201)
      expect(res.body.balanceStats?.consciencia).toBe(0)
      expect(res.body.balanceStats?.autocontrole).toBe(0)
      expect(res.body.balanceStats?.coragem).toBe(2)
      expect(res.body.balanceStats?.humanidade).toBe(10)
    }

    const bard = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Trovador',
        species: 'Caçadores',
        clan: 'Sem ordem',
        hp: { current: 6, max: 6 },
        characterClass: 'Bardo',
        balanceStats: { carisma: 3, aparencia: 3, coragem: 4, consciencia: 3 },
      })
      .expect(201)
    expect(bard.body.balanceStats?.consciencia).toBe(0)
    expect(bard.body.balanceStats?.autocontrole).toBe(0)
    expect(bard.body.balanceStats?.coragem).toBe(0)
  })

  it('requires authentication', async () => {
    const res = await request(app).post('/api/v1/me/characters').send({
      name: 'Sem auth',
      species: 'Mortal',
      hp: { current: 1, max: 1 },
    })
    expect(res.status).toBe(401)
  })

  it('coerces empty characterClass to null, accepts long faith, and returns field-level Zod errors', async () => {
    const longFaith = `Caminho Iluminado · ${'Catedral da Aurora '.repeat(9).trim()}`
    const ok = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Elena',
        species: 'Outras espécies · Elfo · Alto-Elfo',
        faith: longFaith,
        hp: { current: 8, max: 8 },
        characterClass: '',
      })
      .expect(201)
    expect(ok.body.characterClass).toBeNull()
    expect(ok.body.identity?.faith).toBe(longFaith)

    const bad = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: '',
        species: 'Vampiros',
        hp: { current: 8, max: 8 },
      })
      .expect(400)
    expect(bad.body.error?.code).toBe('VALIDATION_ERROR')
    expect(bad.body.error?.message).toMatch(/name/i)
  })

  it('automatically retries character creation when profiles document hits a transient CAS conflict', async () => {
    let remoteRev = 1
    let remoteProfiles: unknown = []
    let failFirstSave = true
    setRemoteDocumentBackendForTests({
      load: async (id) => {
        if (id !== 'profiles') return null
        return { body: remoteProfiles, updatedAt: new Date().toISOString(), revision: remoteRev }
      },
      loadRevision: async (id) => (id === 'profiles' ? remoteRev : 0),
      save: async (id, envelope) => {
        if (id === 'profiles' && failFirstSave) {
          failFirstSave = false
          remoteRev += 1
          throw new ConflictError('Estado concorrente detectado ao salvar profiles.')
        }
        if (id === 'profiles') {
          remoteRev += 1
          remoteProfiles = envelope.body
          return { ...envelope, revision: remoteRev }
        }
        return envelope
      },
    })

    const res = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Lorde Concorrente',
        species: 'Vampiros',
        clan: 'Lasombra',
        hp: { current: 9, max: 9 },
        characterClass: 'Cavaleiro',
      })
      .expect(201)
    expect(res.body.name).toBe('Lorde Concorrente')
    expect(failFirstSave).toBe(false)
  })

  it('resolveCorsOrigins normalizes schemeless hosts to https and includes localhost in local dev', () => {
    const devOrigins = resolveCorsOrigins('site-vampiro-a-mascara.vercel.app', undefined, false)
    expect(devOrigins).toContain('https://site-vampiro-a-mascara.vercel.app')
    expect(devOrigins).toContain('http://localhost:5173')
    expect(devOrigins).toContain('http://127.0.0.1:5173')

    const prodOrigins = resolveCorsOrigins('site-vampiro-a-mascara.vercel.app/', 'https://beladona.app/', true)
    expect(prodOrigins).toEqual(['https://site-vampiro-a-mascara.vercel.app', 'https://beladona.app'])
  })
})
