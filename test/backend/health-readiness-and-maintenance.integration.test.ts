import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import {
  closeScheduledSession,
  confirmSessionPresence,
  createEntity,
  createScheduledSession,
  openScheduledSession,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  ensureProfile,
  getCharacter,
  resetProfilesForTests,
  upsertCharacter,
  wearCharacterWeapon,
} from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetWorkshopRecipesForTests } from '../../backend/src/services/workshopRecipes.js'
import { resetWorkshopOrdersForTests } from '../../backend/src/services/workshopOrders.js'
import { resetHunterStudiesForTests } from '../../backend/src/services/hunterStudies.js'
import { migrateCharacterSheet } from '../../backend/src/services/characterMigration.js'

const GM_EMAIL = 'narrador.fase67@ci.local'
const PLAYER_EMAIL = 'cacador.fase67@ci.local'
const GM_ACTOR = { email: GM_EMAIL, role: 'admin' as const }

function sha256File(relPath: string): string {
  const fullPath = path.resolve(process.cwd(), relPath)
  const content = fs.readFileSync(fullPath)
  return crypto.createHash('sha256').update(content).digest('hex')
}

async function openSeatedSession(characterId: string, characterName: string, title = 'Mesa Prova Fase 7') {
  const session = await createScheduledSession({
    title,
    scheduledAt: new Date(Date.now() - 60_000).toISOString(),
    chronicleName: 'Valdombra 1242',
    narratorEmail: GM_EMAIL,
    narratorName: 'Mestra',
    listing: 'public',
  })
  await openScheduledSession(session.id, GM_ACTOR)
  await confirmSessionPresence(session.id, { email: PLAYER_EMAIL, displayName: 'Caçador' })
  await updateScheduledSession(session.id, {
    seats: [
      {
        email: PLAYER_EMAIL,
        displayName: 'Caçador',
        characterId,
        characterName,
        joinedAt: new Date().toISOString(),
      },
    ],
  })
  return session
}

describe('Fase 6 & 7 — Paridade, /ready, Prova de Integração na Mesa e Prova de Manutenção', () => {
  beforeEach(() => {
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetReferenceCatalogForTests()
    resetWorkshopRecipesForTests()
    resetWorkshopOrdersForTests()
    resetHunterStudiesForTests()
  })

  it('Seção 18: garante equivalência SHA-256 exata entre rpgRulesEngine.ts do backend e frontend', () => {
    const backendHash = sha256File('backend/src/services/rpgRulesEngine.ts')
    const frontendHash = sha256File('frontend/src/lib/rpgRulesEngine.ts')
    expect(backendHash).toBe(frontendHash)
  })

  it('Seção 18: /ready responde pronto sem expor nomes de tabelas ou colunas privadas do banco', async () => {
    const res = await request(app).get('/ready')
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
    expect(res.body.checks).toEqual({
      storage: 'local',
      catalog: 'local',
      operations: 'local',
    })
    const serialized = JSON.stringify(res.body)
    expect(serialized).not.toContain('EntidadesCronica')
    expect(serialized).not.toContain('DocumentosCampanha')
    expect(serialized).not.toContain('CatalogoReferencia')
    expect(serialized).not.toContain('AuditoriaOperacoes')
  })

  it('Seção 19 (Prova de integração na mesa): monstro com pista pública/privada, estudo único, encomenda com 2 materiais, cura grátis + favor, fecha e reabre sem vazamento', async () => {
    await ensureProfile(GM_EMAIL, 'Mestra', 'admin')
    await ensureProfile(PLAYER_EMAIL, 'Irmão Caçador', 'player')
    const gmToken = signDevToken(GM_EMAIL, 'Mestra', 'admin').accessToken
    const playerToken = signDevToken(PLAYER_EMAIL, 'Irmão Caçador', 'player').accessToken

    // 1. Monstro sintético com pista pública e anotação reservada
    const monstro = await createEntity({
      kind: 'monster',
      name: 'Corvo da Cripta',
      description: 'Pista pública: recua diante de incenso de mirra.',
      weaknesses: 'Fogo sagrado e prata benzida',
      secretNote: 'SEGREDO_MESTRA_CORVO_NUNCA_EXPOR',
      hiddenAffiliation: 'Culto Secreto do Abismo',
      visibility: 'published',
      bestiaryTier: 'known',
      creatureType: 'Demônio',
      hpMax: 40,
      ownerEmail: GM_EMAIL,
    })

    // 2. Dois ingredientes cadastrados + peça resultante + NPC Ferreiro + NPC Curador de Igreja
    const barraFerro = await createEntity({
      kind: 'equipment',
      name: 'Barra de Ferro Consagrado',
      description: 'Metal forjado para lâminas.',
      visibility: 'published',
      shopCategory: 'materials',
      rarity: 'comum',
      weightKg: 0.5,
      ownerEmail: GM_EMAIL,
    })
    const couroCurtido = await createEntity({
      kind: 'equipment',
      name: 'Couro Curtido de Lobato',
      description: 'Empunhadura resistente.',
      visibility: 'published',
      shopCategory: 'materials',
      rarity: 'comum',
      weightKg: 0.3,
      ownerEmail: GM_EMAIL,
    })
    const adagaPrata = await createEntity({
      kind: 'equipment',
      name: 'Adaga de Caça da Abadia',
      description: 'Lâmina forjada com dois insumos.',
      visibility: 'published',
      shopCategory: 'gear',
      rarity: 'incomum',
      weightKg: 0.8,
      craftName: 'Ferreiro',
      extraMetadata: { durabilidade: '10' },
      ownerEmail: GM_EMAIL,
    })
    const npcFerreiro = await createEntity({
      kind: 'npc',
      name: 'Ferreiro Alaric',
      description: 'Forjador da cidadela.',
      visibility: 'published',
      ownerEmail: GM_EMAIL,
      extraMetadata: {
        workshopEnabled: 'sim',
        workshopCrafts: 'ferreiro',
        workshopFeeAmount: '10',
        workshopFeeCoin: 'silver',
      },
    })
    const npcCurador = await createEntity({
      kind: 'npc',
      name: 'Padre Severino',
      description: 'Curador da abadia.',
      visibility: 'published',
      ownerEmail: GM_EMAIL,
      extraMetadata: {
        careEnabled: 'sim',
        careSpecialty: 'Igreja',
        careChurch: 'Igreja de São Lázaro',
        careTariffBaixaAmount: '5',
        careTariffBaixaCoin: 'copper',
      },
    })

    // Receita aprovada com 2 materiais cadastrados
    const recipeRes = await request(app)
      .put('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        outputEntityId: adagaPrata.id,
        requiredCrafts: ['ferreiro'],
        requiredMasteryLevel: 1,
        ingredientGroups: [
          {
            id: 'g-two-mats',
            mode: 'all',
            items: [
              { materialEntityId: barraFerro.id, materialName: barraFerro.name, quantity: 1 },
              { materialEntityId: couroCurtido.id, materialName: couroCurtido.name, quantity: 1 },
            ],
          },
        ],
        status: 'approved',
        npcFee: { coin: 'silver', amount: 10 },
      })
    expect(recipeRes.status).toBe(200)

    // Configura presas da ordem e definição de estudo autorizado
    const preyMapRes = await request(app)
      .put('/api/v1/admin/chronicle/hunter-studies/prey-map')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        orderKey: 'ordem_dos_exorcistas',
        orderName: 'Ordem dos Exorcistas',
        allowedMonsterIds: [monstro.id],
        allowedCategories: ['Demônio'],
        approved: true,
      })
    expect(preyMapRes.status).toBe(200)

    const studyDefRes = await request(app)
      .put('/api/v1/admin/chronicle/hunter-studies/definitions')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        orderKey: 'ordem_dos_exorcistas',
        targetKind: 'monster',
        targetId: monstro.id,
        targetLabel: monstro.name,
        stages: [
          {
            milestoneId: 'm_corvo_1',
            title: 'Análise de penas e mirra',
            acceptedSources: ['tomo', 'rastros'],
            pointsAmount: 1,
            relatedAptitudeKey: 'investigacao',
            fallbackAttributeKey: 'raciocinio',
          },
        ],
      })
    expect(studyDefRes.status).toBe(200)

    // Personagem caçador ferido (HP 6/10) com os 2 materiais na bolsa e moedas para taxa do ferreiro
    const hunter = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Irmão Gaspar',
      species: 'Mortal',
      clan: 'Ordem dos Exorcistas',
      characterClass: 'Investigador',
      level: 2,
      hp: { current: 6, max: 10 },
      balanceStats: { investigacao: 2, raciocinio: 2, forca: 2 },
      identity: {
        patrons: [],
        hunterOrderKey: 'ordem_dos_exorcistas',
        hunterOrderName: 'Ordem dos Exorcistas',
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        {
          id: 'mat-ferro-1',
          sourceEntityId: barraFerro.id,
          name: barraFerro.name,
          category: 'material',
          rarity: 'comum',
          weightKg: 0.5,
          quantity: 1,
        },
        {
          id: 'mat-couro-1',
          sourceEntityId: couroCurtido.id,
          name: couroCurtido.name,
          category: 'material',
          rarity: 'comum',
          weightKg: 0.3,
          quantity: 1,
        },
      ],
    })
    await creditCoins(PLAYER_EMAIL, 'silver', 30, 'Saldo inicial prova')

    const session1 = await openSeatedSession(hunter.id, hunter.name, 'Sessão Prova 1')

    // Jogador consulta bestiário: vê pista pública e NUNCA recebe anotação reservada
    const bestiaryRes = await request(app)
      .get(`/api/v1/content/bestiary?tier=known&sessionId=${session1.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
    expect(bestiaryRes.status).toBe(200)
    const serializedBestiary = JSON.stringify(bestiaryRes.body)
    expect(serializedBestiary).toContain('incenso de mirra')
    expect(serializedBestiary).not.toContain('SEGREDO_MESTRA_CORVO_NUNCA_EXPOR')
    expect(serializedBestiary).not.toContain('Culto Secreto do Abismo')

    // Estudo autorizado concluído uma única vez (+1 Investigação: 2 -> 3)
    const evRes = await request(app)
      .post(`/api/v1/me/sessions/${session1.id}/studies/evidence`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        characterId: hunter.id,
        studyId: studyDefRes.body.definition.id,
        milestoneId: 'm_corvo_1',
        sourceType: 'tomo',
        note: 'Registrada reação do Corvo da Cripta ao incenso de mirra.',
        submitToNarrator: true,
      })
    expect(evRes.status).toBe(201)

    const approve1 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session1.id}/hunter-studies/${evRes.body.entry.id}/review`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'approve', feedback: 'Estudo validado.' })
    expect(approve1.status).toBe(200)
    expect(getCharacter(PLAYER_EMAIL, hunter.id)?.balanceStats?.investigacao).toBe(3)

    // Repetição da aprovação é idempotente e não concede segundo ponto
    const approve2 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session1.id}/hunter-studies/${evRes.body.entry.id}/review`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'approve', feedback: 'Reenvio.' })
    expect(approve2.status).toBe(200)
    expect(approve2.body.replayed).toBe(true)
    expect(getCharacter(PLAYER_EMAIL, hunter.id)?.balanceStats?.investigacao).toBe(3)

    // Encomenda ao ferreiro usando 2 ingredientes cadastrados + entrega imediata via intervenção + retirada
    const orderRes = await request(app)
      .post(`/api/v1/court/sessions/${session1.id}/workshop-orders`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        characterId: hunter.id,
        recipeId: recipeRes.body.recipe.id,
        artisanType: 'npc',
        artisanNpcId: npcFerreiro.id,
        craftKey: 'ferreiro',
        operationId: 'order-two-mats-1',
      })
    expect(orderRes.status).toBe(201)

    const readyRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session1.id}/workshop-orders/${orderRes.body.order.id}/intervene`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ action: 'complete_now', reason: 'Forja concluída no ato.' })
    expect(readyRes.status).toBe(200)

    const withdrawRes = await request(app)
      .post(`/api/v1/court/sessions/${session1.id}/workshop-orders/${orderRes.body.order.id}/withdraw`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ characterId: hunter.id })
    expect(withdrawRes.status).toBe(200)

    // Atendimento grátis com curador habilitado da igreja (HP 6->8, sem débito de moedas, abre favor)
    const walletBeforeCare = getCourtWallet(PLAYER_EMAIL)
    const optRes = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session1.id}/npc-care/options`)
      .query({ characterId: hunter.id, npcId: npcCurador.id, careType: 'gratis' })
      .set('Authorization', `Bearer ${gmToken}`)
    expect(optRes.status).toBe(200)
    expect(optRes.body.quote?.amount).toBe(0)

    const careRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session1.id}/npc-care`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: hunter.id,
        npcId: npcCurador.id,
        careType: 'gratis',
        conditionIds: [],
        quoteVersion: optRes.body.quote.quoteVersion,
        operationId: 'free-church-care-1',
      })
    expect(careRes.status).toBe(200)
    expect(careRes.body.hpCurrent).toBe(8)
    expect(careRes.body.favor?.churchName).toBe('Igreja de São Lázaro')
    const walletAfterCare = getCourtWallet(PLAYER_EMAIL)
    expect(walletAfterCare.silver).toBe(walletBeforeCare.silver)
    expect(walletAfterCare.copper).toBe(walletBeforeCare.copper)

    // Encerra sessão 1 e abre sessão 2
    await closeScheduledSession(session1.id, GM_ACTOR)
    const session2 = await openSeatedSession(hunter.id, hunter.name, 'Sessão Prova 2')

    const persistedChar = getCharacter(PLAYER_EMAIL, hunter.id)!
    expect(persistedChar.inventory?.some((i) => i.name === 'Adaga de Caça da Abadia' && i.durability?.max === 10)).toBe(true)
    expect(persistedChar.balanceStats?.investigacao).toBe(3)
    expect((persistedChar.studyGrants ?? []).length).toBe(1)
    expect((persistedChar.churchFavors ?? []).some((f) => f.churchName === 'Igreja de São Lázaro' && f.status === 'open')).toBe(true)

    const briefAfterReopen = await request(app)
      .get(`/api/v1/content/sessions/${session2.id}/live-brief`)
      .set('Authorization', `Bearer ${playerToken}`)
    expect(briefAfterReopen.status).toBe(200)
    expect(JSON.stringify(briefAfterReopen.body)).not.toContain('SEGREDO_MESTRA_CORVO_NUNCA_EXPOR')
  })

  it('Seção 19 (Prova de manutenção): última durabilidade em combate, reparo de 1 cópia + desmontagem concorrente da 2ª e integridade após remigração', async () => {
    await ensureProfile(GM_EMAIL, 'Mestra', 'admin')
    await ensureProfile(PLAYER_EMAIL, 'Ferreiro Jogador', 'player')
    const playerToken = signDevToken(PLAYER_EMAIL, 'Ferreiro Jogador', 'player').accessToken

    const lingote = await createEntity({
      kind: 'equipment',
      name: 'Barra de Ferro',
      description: 'Material de reparo.',
      visibility: 'published',
      shopCategory: 'materials',
      rarity: 'comum',
      weightKg: 0.5,
      ownerEmail: GM_EMAIL,
    })
    const espadaCatalogo = await createEntity({
      kind: 'equipment',
      name: 'Gládio de Ferro',
      description: 'Espada forjada.',
      visibility: 'published',
      shopCategory: 'gear',
      rarity: 'comum',
      durabilityMax: 10,
      craftName: 'Ferreiro',
      weightKg: 1.4,
      extraMetadata: {
        repairCraft: 'ferreiro',
        repairMaterials: 'Barra de Ferro',
        dismantleMaterials: 'Barra de Ferro',
      },
      ownerEmail: GM_EMAIL,
    })

    const smith = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Mestre Ulric',
      species: 'Mortal',
      characterClass: 'Guerreiro',
      level: 3,
      hp: { current: 15, max: 15 },
      balanceStats: { forca: 3, oficios: 3 },
      identity: {
        patrons: [],
        craftKey: 'ferreiro',
        craftName: 'Ferreiro',
        craftFamilies: ['Metalurgia e Armamento'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Metalurgia e Armamento',
            craftKey: 'ferreiro',
            craftName: 'Ferreiro',
            role: 'primary',
            specialtyLevel: 2,
            knowledgePoints: 5,
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        {
          id: 'gladio-copy-1',
          sourceEntityId: espadaCatalogo.id,
          name: 'Gládio de Ferro',
          category: 'equipment',
          slot: 'hands',
          equipped: true,
          rarity: 'comum',
          weightKg: 1.4,
          quantity: 1,
          durability: { current: 1, max: 10 },
          repairCraft: 'ferreiro',
          repairMaterials: ['Barra de Ferro'],
        },
        {
          id: 'gladio-copy-2',
          sourceEntityId: espadaCatalogo.id,
          name: 'Gládio de Ferro',
          category: 'equipment',
          slot: 'hands',
          equipped: false,
          status: 'broken',
          rarity: 'comum',
          weightKg: 1.4,
          quantity: 1,
          durability: { current: 0, max: 10 },
          repairCraft: 'ferreiro',
          repairMaterials: ['Barra de Ferro'],
          salvageReturns: [{ name: 'Barra de Ferro', quantity: 1, sourceEntityId: lingote.id }],
        },
        {
          id: 'mat-barra-1',
          sourceEntityId: lingote.id,
          name: 'Barra de Ferro',
          category: 'material',
          rarity: 'comum',
          weightKg: 0.5,
          quantity: 2,
        },
      ],
    })

    const session = await openSeatedSession(smith.id, smith.name, 'Mesa Manutenção')

    // Perda da última unidade de durabilidade em combate (1/10 -> 0/10, quebrado e desequipado)
    const wearResult = await wearCharacterWeapon(PLAYER_EMAIL, smith.id, 'gladio-copy-1')
    expect(wearResult).toBeTruthy()
    const brokenCopy = (wearResult?.inventory ?? []).find((i) => i.id === 'gladio-copy-1')
    expect(brokenCopy?.status).toBe('broken')
    expect(brokenCopy?.durability?.current).toBe(0)
    expect(brokenCopy?.durability?.max).toBe(10)
    expect(brokenCopy?.equipped).toBe(false)

    // Concorrência: repara cópia 1 e desmonta cópia 2 simultaneamente
    const [repairRes, dismantleRes] = await Promise.all([
      request(app)
        .post(`/api/v1/me/characters/${smith.id}/craft`)
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          craftKey: 'ferreiro',
          recipeKey: 'reparo_simples_comum',
          targetItemId: 'gladio-copy-1',
          materialItemId: 'mat-barra-1',
          sessionId: session.id,
        }),
      request(app)
        .post(`/api/v1/me/characters/${smith.id}/items/gladio-copy-2/action`)
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
          action: 'dismantle',
          sessionId: session.id,
          operationId: 'dismantle-copy-2',
        }),
    ])
    expect(repairRes.status).toBe(200)
    expect(dismantleRes.status).toBe(200)

    // Simula nova migração / reconexão sobre o personagem persistido
    const afterConcurrent = getCharacter(PLAYER_EMAIL, smith.id)!
    const migrated = migrateCharacterSheet(afterConcurrent)

    const repairedCopy = (migrated.inventory ?? []).find((i) => i.id === 'gladio-copy-1')
    const removedCopy = (migrated.inventory ?? []).find((i) => i.id === 'gladio-copy-2')
    expect(repairedCopy).toBeDefined()
    expect(repairedCopy!.durability!.current).toBeGreaterThanOrEqual(1)
    expect(repairedCopy!.durability!.max).toBe(10)
    expect(removedCopy).toBeUndefined()

    // Material consumido no reparo + material recuperado na desmontagem permanecem consistentes
    const ironMaterials = (migrated.inventory ?? []).filter(
      (i) => i.category === 'material' && /ferro/i.test(i.name),
    )
    const totalIronQty = ironMaterials.reduce((sum, item) => sum + (item.quantity ?? 1), 0)
    expect(totalIronQty).toBeGreaterThanOrEqual(1)
  })
})
