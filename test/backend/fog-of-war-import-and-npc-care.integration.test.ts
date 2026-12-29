import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import { resetDocumentRevisionsForTests, setRemoteDocumentBackendForTests } from '../../backend/src/services/campaignDocuments.js'
import { resetCampaignExtrasForTests } from '../../backend/src/services/campaignBackupsAndSecrets.js'
import {
  createEntity,
  createScheduledSession,
  ensureHandoutForScheduledSession,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { referenceRowToEntityCandidate } from '../../backend/src/services/catalogSync.js'
import { ensureProfile, getCharacter, resetProfilesForTests, upsertCharacter } from '../../backend/src/services/profileStore.js'
import { mergeReferenceKind, resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'

const secret = 'SEGREDO-NARRADOR-FICTICIO'

describe('Fase 1 — sigilo, importação e atendimento', () => {
  beforeEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetCampaignExtrasForTests()
    resetIdempotencyStoreForTests()
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetReferenceCatalogForTests()
  })

  it('não devolve marcador de segredo nem publicação Não ao jogador', async () => {
    await mergeReferenceKind('monster_type', [
      {
        name: 'Lobo de teste',
        description: 'Ficha pública.',
        metadata: { publishToPlayers: 'Sim', secretNote: secret, danger: 'Médio' },
      },
      {
        name: 'Sombra reservada',
        description: secret,
        metadata: { publishToPlayers: 'Não', secretNote: secret },
      },
    ])
    const player = signDevToken('jogador.fase1@ci.local', 'Jogador', 'player').accessToken
    const res = await request(app).get('/api/v1/catalog/reference/monster_type').set('Authorization', `Bearer ${player}`)
    expect(res.status).toBe(200)
    const body = JSON.stringify(res.body)
    expect(body).not.toContain(secret)
    expect(body).not.toContain('Sombra reservada')
    expect(body).toContain('Lobo de teste')
  })

  it('material sem autorização nasce em rascunho e Não não entra no mercado', async () => {
    const hidden = referenceRowToEntityCandidate('material', {
      name: 'Minério oculto',
      description: secret,
      metadata: { publishToPlayers: 'Não', price: '1 prata' },
    })
    const legacy = await createEntity({
      kind: 'equipment',
      name: 'Lingote já publicado',
      description: 'Oferta existente.',
      visibility: 'published',
      shopCategory: 'materials',
      equipmentType: 'Material',
    })
    expect(hidden?.visibility).toBe('draft')
    const saved = await createEntity({ ...hidden!, visibility: 'published' })
    const player = signDevToken('mercado.fase1@ci.local', 'Jogador', 'player').accessToken
    await ensureProfile('mercado.fase1@ci.local', 'Jogador', 'player')
    const shop = await request(app)
      .get('/api/v1/content/shop?category=materials')
      .set('Authorization', `Bearer ${player}`)
    expect(shop.status).toBe(200)
    const names = (shop.body as Array<{ name: string }>).map((row) => row.name)
    expect(names).toContain(legacy.name)
    expect(names).not.toContain(saved.name)
    expect(JSON.stringify(shop.body)).not.toContain(secret)
  })

  it('cura baixa recupera no máximo 2 HP e não debita quando a cotação falha', async () => {
    const gm = 'mestre.fase1@ci.local'
    const playerEmail = 'paciente.fase1@ci.local'
    const gmToken = signDevToken(gm, 'Mestre', 'narrator').accessToken
    await ensureProfile(playerEmail, 'Paciente', 'player')
    await creditCoins(playerEmail, 'silver', 1, 'Bolsa')
    const patient = await upsertCharacter(playerEmail, {
      name: 'Aldric',
      species: 'Humano',
      level: 2,
      hp: { current: 3, max: 10 },
    })
    const session = await createScheduledSession({
      title: 'Enfermaria',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gm,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email: playerEmail,
          displayName: 'Paciente',
          characterId: patient.id,
          characterName: patient.name,
          joinedAt: new Date().toISOString(),
        },
      ],
    })
    await ensureHandoutForScheduledSession(session.id)
    const healer = await createEntity({
      kind: 'npc',
      name: 'Irmã da prova',
      description: 'Curadora habilitada.',
      visibility: 'draft',
      extraMetadata: {
        careEnabled: 'sim',
        careChurch: 'Igreja da Prova',
        careTariffBaixaAmount: '5',
        careTariffBaixaCoin: 'silver',
        careFavorDifficulty: 'serviço local',
        careFavorObjective: 'Ajudar na enfermaria.',
      },
    })
    const smith = await createEntity({
      kind: 'npc',
      name: 'Ferreiro sem cura',
      description: 'Ofício metálico.',
      visibility: 'published',
      roleText: 'Ferreiro',
    })
    const blocked = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care/options`)
      .query({ characterId: patient.id, npcId: smith.id, careType: 'baixa' })
      .set('Authorization', `Bearer ${gmToken}`)
    expect(blocked.status).toBeGreaterThanOrEqual(400)
    expect(getCharacter(playerEmail, patient.id)!.hp.current).toBe(3)
    expect(getCourtWallet(playerEmail).silver).toBe(1)

    const quote = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care/options`)
      .query({ characterId: patient.id, npcId: healer.id, careType: 'baixa' })
      .set('Authorization', `Bearer ${gmToken}`)
    expect(quote.status).toBe(200)
    expect(quote.body.quote.hpAfter).toBe(5)
    const broke = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: patient.id,
        npcId: healer.id,
        careType: 'baixa',
        quoteVersion: quote.body.quote.quoteVersion,
        operationId: 'fase1-baixa-sem-saldo',
      })
    expect(broke.status).toBeGreaterThanOrEqual(400)
    expect(getCharacter(playerEmail, patient.id)!.hp.current).toBe(3)
    expect(getCourtWallet(playerEmail).silver).toBe(1)

    const freeQuote = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care/options`)
      .query({ characterId: patient.id, npcId: healer.id, careType: 'gratis' })
      .set('Authorization', `Bearer ${gmToken}`)
    expect(freeQuote.status).toBe(200)
    const free = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: patient.id,
        npcId: healer.id,
        careType: 'gratis',
        quoteVersion: freeQuote.body.quote.quoteVersion,
        operationId: 'fase1-gratis-uma-vez',
      })
    expect(free.status).toBe(200)
    expect(getCharacter(playerEmail, patient.id)!.hp.current).toBe(5)
    expect(getCharacter(playerEmail, patient.id)!.churchFavors).toHaveLength(1)
    expect(getCourtWallet(playerEmail).silver).toBe(1)
    const again = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: patient.id,
        npcId: healer.id,
        careType: 'gratis',
        quoteVersion: freeQuote.body.quote.quoteVersion,
        operationId: 'fase1-gratis-uma-vez',
      })
    expect(again.status).toBe(200)
    expect(again.body.replayed).toBe(true)
    expect(getCharacter(playerEmail, patient.id)!.churchFavors).toHaveLength(1)
    expect(getCharacter(playerEmail, patient.id)!.hp.current).toBe(5)
  })
})
