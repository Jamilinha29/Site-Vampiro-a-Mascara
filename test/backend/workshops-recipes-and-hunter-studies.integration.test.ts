import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import {
  closeScheduledSession,
  confirmSessionPresence,
  createEntity,
  createScheduledSession,
  openScheduledSession,
  publishEntity,
  resetEntitiesForTests,
  resetSessionsForTests,
  setMesaRestMode,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  ensureProfile,
  getCharacter,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { mergeReferenceKind, resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetWorkshopRecipesForTests } from '../../backend/src/services/workshopRecipes.js'
import { resetWorkshopOrdersForTests } from '../../backend/src/services/workshopOrders.js'
import { resetHunterStudiesForTests } from '../../backend/src/services/hunterStudies.js'
import { migrateCharacterSheet } from '../../backend/src/services/characterMigration.js'
import { normalizeRarity } from '../../backend/src/services/catalogSync.js'
import { normalizeRarityWithOriginal } from '../../backend/src/services/rpgRulesEngine.js'

const gmEmail = 'mestre.fase4@ci.local'
const p1Email = 'jog1.fase4@ci.local'
const p2Email = 'jog2.fase4@ci.local'

const gmActor = { email: gmEmail, role: 'admin' }

async function setupSeatedOpenSession(characterId: string, characterName: string, playerEmail = p1Email) {
  const session = await createScheduledSession({
    title: 'Sessão Fase 4',
    scheduledAt: new Date(Date.now() - 60_000).toISOString(),
    chronicleName: 'Valdombra 1242',
    narratorEmail: gmEmail,
    narratorName: 'Mestre',
    listing: 'public',
  })
  await openScheduledSession(session.id, gmActor)
  await confirmSessionPresence(session.id, { email: playerEmail, displayName: 'Jogador' })
  await updateScheduledSession(session.id, {
    seats: [
      {
        email: playerEmail,
        displayName: 'Jogador',
        characterId,
        characterName,
        joinedAt: new Date().toISOString(),
      },
    ],
  })
  return session
}

describe('Fase 4 — Ferreiro, Oficinas, Revisão de Receitas e Estudos dos Caçadores', () => {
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

  it('6.1: diferencia cliente comum (NPC), ferreiro exato, armeiro, martelo, nome e maestria separada por ofício', async () => {
    await ensureProfile(gmEmail, 'Mestre', 'admin')
    await ensureProfile(p1Email, 'Jogadora 1', 'player')
    const gmToken = signDevToken(gmEmail, 'Mestre', 'admin').accessToken
    const p1Token = signDevToken(p1Email, 'Jogadora 1', 'player').accessToken

    // Materiais, equipamentos e NPC ferreiro explicitamente habilitado
    const lingote = await createEntity({
      kind: 'equipment',
      name: 'Lingote de ferro',
      description: 'Barra de ferro.',
      visibility: 'published',
      shopCategory: 'materials',
      rarity: 'comum',
      weightKg: 0.5,
      ownerEmail: gmEmail,
    })
    const erva = await createEntity({
      kind: 'equipment',
      name: 'Raiz de valeriana',
      description: 'Insumo alquímico.',
      visibility: 'published',
      shopCategory: 'materials',
      rarity: 'comum',
      weightKg: 0.1,
      ownerEmail: gmEmail,
    })
    const espada = await createEntity({
      kind: 'equipment',
      name: 'Espada Longa Temperada',
      description: 'Lâmina forjada.',
      visibility: 'published',
      shopCategory: 'gear',
      rarity: 'comum',
      priceGold: 2,
      priceSilver: 0,
      priceCopper: 0,
      weightKg: 1.5,
      craftName: 'Ferreiro',
      ownerEmail: gmEmail,
    })
    const elixir = await createEntity({
      kind: 'consumable',
      name: 'Elixir de Foco Superior',
      description: 'Preparado alquímico avançado.',
      visibility: 'published',
      shopCategory: 'consumables',
      rarity: 'incomum',
      weightKg: 0.2,
      craftName: 'Alquimista',
      ownerEmail: gmEmail,
    })
    const npcFerreiro = await createEntity({
      kind: 'npc',
      name: 'Mestre Borin',
      description: 'Ferreiro da forja central.',
      visibility: 'published',
      ownerEmail: gmEmail,
      extraMetadata: {
        workshopEnabled: 'sim',
        workshopCrafts: 'ferreiro',
        workshopFeeAmount: '15',
        workshopFeeCoin: 'silver',
      },
    })

    // Aprova receita de Espada (Ferreiro Nv 2) e Elixir (Alquimista Nv 2)
    const rSword = await request(app)
      .put('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        outputEntityId: espada.id,
        requiredCrafts: ['ferreiro'],
        requiredMasteryLevel: 2,
        ingredientGroups: [{ id: 'g1', mode: 'all', items: [{ materialEntityId: lingote.id, materialName: lingote.name, quantity: 1 }] }],
        status: 'approved',
        npcFee: { coin: 'silver', amount: 15 },
      })
    expect(rSword.status).toBe(200)

    const rElixir = await request(app)
      .put('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        outputEntityId: elixir.id,
        requiredCrafts: ['alquimista'],
        requiredMasteryLevel: 2,
        ingredientGroups: [{ id: 'g1', mode: 'all', items: [{ materialEntityId: erva.id, materialName: erva.name, quantity: 1 }] }],
        status: 'approved',
      })
    expect(rElixir.status).toBe(200)

    // 1) Armeiro com martelo na bolsa e "Ferreiro" no nome NÃO recebe acesso à ferraria
    const fakeSmith = await upsertCharacter(p1Email, {
      name: 'João Ferreiro',
      species: 'Mortal',
      characterClass: 'Guerreiro',
      level: 2,
      hp: { current: 10, max: 10 },
      identity: {
        patrons: [],
        craftKey: 'armeiro',
        craftName: 'Armeiro',
        craftFamilies: ['Metalurgia e Armamento'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Metalurgia e Armamento',
            craftKey: 'armeiro',
            craftName: 'Armeiro',
            role: 'primary',
            specialtyLevel: 3,
            knowledgePoints: 10,
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        { id: 'ham-1', name: 'Martelo de Ferreiro', category: 'other', rarity: 'comum', weightKg: 1 },
        { id: 'mat-1', sourceEntityId: lingote.id, name: 'Lingote de ferro', category: 'material', rarity: 'comum', weightKg: 0.5, quantity: 2 },
      ],
    })
    await creditCoins(p1Email, 'silver', 50, 'Saldo inicial')
    const session = await setupSeatedOpenSession(fakeSmith.id, fakeSmith.name)

    const ferrRes = await request(app)
      .get(`/api/v1/court/sessions/${session.id}/ferreiro?characterId=${fakeSmith.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(ferrRes.status).toBe(200)
    expect(ferrRes.body.canAccessOwnForge).toBe(false)

    // Tentar usar ferraria própria falha com 403
    const deniedSelf = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: fakeSmith.id,
        recipeId: rSword.body.recipe.id,
        artisanType: 'self',
        craftKey: 'ferreiro',
      })
    expect(deniedSelf.status).toBe(403)

    // Encomendar no NPC habilitado cobra taxa de serviço (15 prata, distinta do preço pronto 2 ouro)
    const npcOrder = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: fakeSmith.id,
        recipeId: rSword.body.recipe.id,
        artisanType: 'npc',
        artisanNpcId: npcFerreiro.id,
      })
    expect(npcOrder.status).toBe(201)
    expect(npcOrder.body.order.reservedFee).toEqual({ coin: 'silver', amount: 15 })
    expect(getCourtWallet(p1Email).silver).toBe(35)

    // 2) Personagem com Ferreiro Nv 3 + Alquimista Nv 1 usa maestria estritamente separada
    const dualCraft = await upsertCharacter(p1Email, {
      name: 'Mestra Clara',
      species: 'Mortal',
      characterClass: 'Artífice',
      level: 3,
      hp: { current: 10, max: 10 },
      identity: {
        patrons: [],
        craftKey: 'ferreiro',
        craftName: 'Ferreiro',
        craftFamilies: ['Metalurgia e Armamento', 'Sobrenatural e Oculto'],
        craftSpecializations: [
          { oficioOrigemId: 'Metalurgia e Armamento', craftKey: 'ferreiro', craftName: 'Ferreiro', role: 'primary', specialtyLevel: 3, knowledgePoints: 10 },
          { oficioOrigemId: 'Sobrenatural e Oculto', craftKey: 'alquimista', craftName: 'Alquimista', role: 'secondary', specialtyLevel: 1, knowledgePoints: 2 },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        { id: 'mat-f', sourceEntityId: lingote.id, name: 'Lingote de ferro', category: 'material', rarity: 'comum', weightKg: 0.5, quantity: 2 },
        { id: 'mat-e', sourceEntityId: erva.id, name: 'Raiz de valeriana', category: 'material', rarity: 'comum', weightKg: 0.1, quantity: 2 },
      ],
    })
    await updateScheduledSession(session.id, {
      seats: [{ email: p1Email, displayName: 'Jogadora 1', characterId: dualCraft.id, characterName: dualCraft.name, joinedAt: new Date().toISOString() }],
    })

    const ferrDual = await request(app)
      .get(`/api/v1/court/sessions/${session.id}/ferreiro?characterId=${dualCraft.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(ferrDual.body.canAccessOwnForge).toBe(true)

    // Pode forjar Espada (Ferreiro Nv 3 >= 2) sem NPC
    const ownForge = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: dualCraft.id,
        recipeId: rSword.body.recipe.id,
        artisanType: 'self',
        craftKey: 'ferreiro',
      })
    expect(ownForge.status).toBe(201)

    // NÃO pode fabricar Elixir (Alquimista Nv 1 < 2), mesmo tendo Ferreiro Nv 3
    const deniedAlchemy = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: dualCraft.id,
        recipeId: rElixir.body.recipe.id,
        artisanType: 'self',
        craftKey: 'alquimista',
      })
    expect(deniedAlchemy.status).toBe(403)
  })

  it('6.2: receita texto livre bloqueia consumo até revisão, respeita alternativas, ferramentas, item de missão, concorrência, snapshot v1 e raridades', async () => {
    // Raridades preservam Incomum antes de Comum e rótulo original
    expect(normalizeRarity('Incomum')).toBe('incomum')
    expect(normalizeRarity('Comum')).toBe('comum')
    expect(normalizeRarity('Ritualístico')).toBe('raro')
    expect(normalizeRarity('Épico')).toBe('proibido')
    expect(normalizeRarityWithOriginal('Incomum')).toMatchObject({ internal: 'incomum', originalLabel: 'Incomum', rarityKey: 'incomum' })
    expect(normalizeRarityWithOriginal('Ritualístico')).toMatchObject({ internal: 'raro', originalLabel: 'Ritualístico', rarityKey: 'ritualistico' })
    expect(normalizeRarityWithOriginal('Épico')).toMatchObject({ internal: 'proibido', originalLabel: 'Épico', rarityKey: 'epico' })

    await ensureProfile(gmEmail, 'Mestre', 'admin')
    await ensureProfile(p1Email, 'Jogadora 1', 'player')
    const gmToken = signDevToken(gmEmail, 'Mestre', 'admin').accessToken
    const p1Token = signDevToken(p1Email, 'Jogadora 1', 'player').accessToken

    // Simula Equipamentos!B39/T39 com texto livre
    const sabre = await createEntity({
      kind: 'equipment',
      name: 'Sabre de Prata',
      description: 'Lâmina rara.',
      visibility: 'published',
      shopCategory: 'gear',
      rarity: 'raro',
      weightKg: 1.4,
      craftName: 'Ferreiro',
      materialsText: 'Lingote de ferro + pedra de amolar',
      ownerEmail: gmEmail,
      extraMetadata: { originalRarity: 'Raro' },
    })
    const adagaComum = await createEntity({
      kind: 'equipment',
      name: 'Adaga de Campo',
      description: 'Adaga simples.',
      visibility: 'published',
      shopCategory: 'gear',
      rarity: 'comum',
      weightKg: 0.4,
      craftName: 'Ferreiro',
      ownerEmail: gmEmail,
      extraMetadata: { originalRarity: 'Comum' },
    })
    const minerioVirgem = await createEntity({
      kind: 'equipment',
      name: 'Minério de Ferro Virgem',
      description: 'Minério bruto.',
      visibility: 'published',
      shopCategory: 'materials',
      rarity: 'comum',
      weightKg: 1,
      ownerEmail: gmEmail,
    })

    const smith = await upsertCharacter(p1Email, {
      name: 'Ferreira Helena',
      species: 'Mortal',
      characterClass: 'Artífice',
      level: 2,
      hp: { current: 10, max: 10 },
      identity: {
        patrons: [],
        craftKey: 'ferreiro',
        craftName: 'Ferreiro',
        craftFamilies: ['Metalurgia e Armamento'],
        craftSpecializations: [
          { oficioOrigemId: 'Metalurgia e Armamento', craftKey: 'ferreiro', craftName: 'Ferreiro', role: 'primary', specialtyLevel: 3, knowledgePoints: 8 },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        { id: 'mv-1', sourceEntityId: minerioVirgem.id, name: 'Minério de Ferro Virgem', category: 'material', rarity: 'comum', weightKg: 1, quantity: 3 },
      ],
    })
    const session = await setupSeatedOpenSession(smith.id, smith.name)

    // Texto livre fica em review_required e NÃO consome Minério de Ferro Virgem
    const reviewCheck = await request(app)
      .get('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
    const sabreDraft = reviewCheck.body.recipes.find((r: { outputEntityId: string }) => r.outputEntityId === sabre.id)
    expect(sabreDraft.status).toBe('review_required')
    expect(sabreDraft.sourceMaterialsText).toBe('Lingote de ferro + pedra de amolar')

    const blockedOrder = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: smith.id, recipeId: sabreDraft.id, artisanType: 'self', craftKey: 'ferreiro' })
    expect(blockedOrder.status).toBe(400)
    expect(getCharacter(p1Email, smith.id)?.inventory?.find((i) => i.id === 'mv-1')?.quantity).toBe(3)

    // Narrador cria materiais faltantes e estrutura receita com alternativa (T25) e ferramenta reutilizável
    const matLingote = await request(app)
      .post('/api/v1/admin/chronicle/workshop-recipes/create-material')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ name: 'Lingote de ferro', rarity: 'Comum', weightKg: 0.5 })
    const matPedra = await request(app)
      .post('/api/v1/admin/chronicle/workshop-recipes/create-material')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ name: 'Pedra de amolar', rarity: 'Comum', weightKg: 0.3 })
    const matCaboMadeira = await request(app)
      .post('/api/v1/admin/chronicle/workshop-recipes/create-material')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ name: 'Cabo de madeira', rarity: 'Comum', weightKg: 0.2 })

    const approvedSabre = await request(app)
      .put('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        outputEntityId: sabre.id,
        requiredCrafts: ['ferreiro'],
        requiredMasteryLevel: 1,
        ingredientGroups: [
          {
            id: 'mandatory',
            mode: 'all',
            items: [{ materialEntityId: matLingote.body.material.id, materialName: 'Lingote de ferro', quantity: 1 }],
          },
          {
            id: 'alt-t25',
            mode: 'any',
            items: [
              { materialEntityId: matPedra.body.material.id, materialName: 'Pedra de amolar', quantity: 1 },
              { materialEntityId: matCaboMadeira.body.material.id, materialName: 'Cabo de madeira', quantity: 1 },
            ],
          },
        ],
        reusableTools: [{ name: 'Martelo de ferreiro' }],
        status: 'approved',
      })
    expect(approvedSabre.status).toBe(200)

    const approvedAdaga = await request(app)
      .put('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        outputEntityId: adagaComum.id,
        requiredCrafts: ['ferreiro'],
        requiredMasteryLevel: 0,
        ingredientGroups: [
          { id: 'm1', mode: 'all', items: [{ materialEntityId: matLingote.body.material.id, materialName: 'Lingote de ferro', quantity: 1 }] },
        ],
        status: 'approved',
      })
    expect(approvedAdaga.status).toBe(200)

    // Item de missão protegido NÃO pode ser usado como insumo
    await upsertCharacter(p1Email, {
      ...getCharacter(p1Email, smith.id)!,
      inventory: [
        { id: 'tool-1', name: 'Martelo de ferreiro', category: 'other', rarity: 'comum', weightKg: 1, quantity: 1 },
        { id: 'quest-ingot', sourceEntityId: matLingote.body.material.id, name: 'Lingote de ferro', category: 'material', rarity: 'comum', weightKg: 0.5, quantity: 1, missionProtected: true },
        { id: 'cabo-1', sourceEntityId: matCaboMadeira.body.material.id, name: 'Cabo de madeira', category: 'material', rarity: 'comum', weightKg: 0.2, quantity: 1 },
      ],
    })
    const missionBlocked = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: smith.id, recipeId: approvedSabre.body.recipe.id, artisanType: 'self', craftKey: 'ferreiro' })
    expect(missionBlocked.status).toBe(400)

    // Adiciona 1 lingote normal -> 1º pedido passa (Raro = 120 min), 2º competindo pelo mesmo lingote falha
    await upsertCharacter(p1Email, {
      ...getCharacter(p1Email, smith.id)!,
      inventory: [
        ...(getCharacter(p1Email, smith.id)!.inventory ?? []),
        { id: 'norm-ingot', sourceEntityId: matLingote.body.material.id, name: 'Lingote de ferro', category: 'material', rarity: 'comum', weightKg: 0.5, quantity: 1 },
      ],
    })
    const order1 = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: smith.id,
        recipeId: approvedSabre.body.recipe.id,
        artisanType: 'self',
        craftKey: 'ferreiro',
        selectedAlternatives: { 'alt-t25': matCaboMadeira.body.material.id },
      })
    expect(order1.status).toBe(201)
    expect(order1.body.order.durationMinutes).toBe(120)
    expect(order1.body.order.recipeVersion).toBe(1)

    // Ferramenta reutilizável não é consumida nem reservada
    const toolAfter = getCharacter(p1Email, smith.id)?.inventory?.find((i) => i.id === 'tool-1')
    expect(toolAfter?.quantity).toBe(1)
    expect(toolAfter?.reservedQuantity ?? 0).toBe(0)

    // Segundo pedido disputando o mesmo único lingote falha sem duplicar consumo
    const competing = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: smith.id, recipeId: approvedAdaga.body.recipe.id, artisanType: 'self', craftKey: 'ferreiro' })
    expect(competing.status).toBe(400)

    // Alterar receita para v2 no meio da produção mantém snapshot v1 do pedido aberto
    await request(app)
      .put('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        outputEntityId: sabre.id,
        requiredCrafts: ['ferreiro'],
        requiredMasteryLevel: 1,
        ingredientGroups: [
          { id: 'mandatory', mode: 'all', items: [{ materialEntityId: matLingote.body.material.id, materialName: 'Lingote de ferro', quantity: 2 }] },
        ],
        durationMinutes: 180,
        status: 'approved',
      })
    const ordersAfterEdit = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${gmToken}`)
    expect(ordersAfterEdit.body.orders[0].recipeVersion).toBe(1)
    expect(ordersAfterEdit.body.orders[0].durationMinutes).toBe(120)

    // Duas raridades distintas (Comum 30m vs Raro 120m) geram prazos distintos
    expect(approvedAdaga.body.recipe.durationMinutes).toBeNull()
    const listAdmin = await request(app)
      .get('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
    const adagaRow = listAdmin.body.recipes.find((r: { outputEntityId: string }) => r.outputEntityId === adagaComum.id)
    expect(adagaRow.effectiveDurationMinutes).toBe(30)
  })

  it('6.1/6.4: relógio pausa/retoma com sessão, cancela devolvendo reserva, valida bolsa cheia, retira idempotentemente e lista atalhos de outros ofícios', async () => {
    await ensureProfile(gmEmail, 'Mestre', 'admin')
    await ensureProfile(p1Email, 'Jogadora 1', 'player')
    const gmToken = signDevToken(gmEmail, 'Mestre', 'admin').accessToken
    const p1Token = signDevToken(p1Email, 'Jogadora 1', 'player').accessToken

    const matErva = await createEntity({
      kind: 'equipment',
      name: 'Erva Doce',
      description: 'Folhas.',
      visibility: 'published',
      shopCategory: 'materials',
      rarity: 'comum',
      weightKg: 0.1,
      ownerEmail: gmEmail,
    })
    const pocao = await createEntity({
      kind: 'consumable',
      name: 'Poção de Vigor',
      description: 'Restaura vigor.',
      visibility: 'published',
      shopCategory: 'consumables',
      rarity: 'comum',
      weightKg: 5,
      craftName: 'Alquimista',
      ownerEmail: gmEmail,
    })

    const recRes = await request(app)
      .put('/api/v1/admin/chronicle/workshop-recipes')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        outputEntityId: pocao.id,
        requiredCrafts: ['alquimista'],
        requiredMasteryLevel: 0,
        ingredientGroups: [{ id: 'g1', mode: 'all', items: [{ materialEntityId: matErva.id, materialName: matErva.name, quantity: 1 }] }],
        difficulty: 0, // garante sucesso determinístico no teste de retirada
        status: 'approved',
      })

    const alchemist = await upsertCharacter(p1Email, {
      name: 'Alquimista Ivo',
      species: 'Mortal',
      characterClass: 'Alquimista',
      level: 2,
      hp: { current: 10, max: 10 },
      carryCapacityKg: 6,
      identity: {
        patrons: [],
        craftKey: 'alquimista',
        craftName: 'Alquimista',
        craftFamilies: ['Sobrenatural e Oculto', 'Alimentação'],
        craftSpecializations: [
          { oficioOrigemId: 'Sobrenatural e Oculto', craftKey: 'alquimista', craftName: 'Alquimista', role: 'primary', specialtyLevel: 1, knowledgePoints: 0 },
          { oficioOrigemId: 'Alimentação', craftKey: 'cozinheiro', craftName: 'Cozinheiro', role: 'secondary', specialtyLevel: 0, knowledgePoints: 0 },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        { id: 'erva-1', sourceEntityId: matErva.id, name: 'Erva Doce', category: 'material', rarity: 'comum', weightKg: 0.1, quantity: 2 },
        { id: 'pedra-pesada', name: 'Pedra Pesada', category: 'other', rarity: 'comum', weightKg: 5, quantity: 1 },
      ],
    })
    const session = await setupSeatedOpenSession(alchemist.id, alchemist.name)

    // 6.4: Atalhos retornam apenas ofícios possuídos
    const wsAlq = await request(app)
      .get(`/api/v1/court/sessions/${session.id}/workshops?craftKey=alquimista&characterId=${alchemist.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(wsAlq.status).toBe(200)
    expect(wsAlq.body.hasOwnWorkshopAccess).toBe(true)
    expect(wsAlq.body.shortcuts.map((s: { shortcutLabel: string }) => s.shortcutLabel)).toEqual([
      'Acessar seu laboratório',
      'Acessar sua cozinha',
    ])

    const wsHerb = await request(app)
      .get(`/api/v1/court/sessions/${session.id}/workshops?craftKey=herbalista&characterId=${alchemist.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(wsHerb.body.hasOwnWorkshopAccess).toBe(false)

    // Cria pedido e testa pausa ao fechar sessão e retomada ao reabrir
    const created = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id, recipeId: recRes.body.recipe.id, artisanType: 'self', craftKey: 'alquimista' })
    expect(created.status).toBe(201)
    const orderId = created.body.order.id

    // Pausa ao entrar em descanso e retoma ao sair do descanso
    await setMesaRestMode(session.id, true, gmActor)
    const pausedCheck = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${gmToken}`)
    expect(pausedCheck.body.orders[0].status).toBe('paused')

    await setMesaRestMode(session.id, false, gmActor)
    const resumedCheck = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${gmToken}`)
    expect(resumedCheck.body.orders[0].status).toBe('in_progress')

    // Narrador conclui agora com motivo
    const completeNow = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/workshop-orders/${orderId}/intervene`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ action: 'complete_now', reason: 'Salto narrativo de uma hora' })
    expect(completeNow.status).toBe(200)
    expect(completeNow.body.order.status).toBe('ready')

    // Bolsa cheia (5.2 kg + 5 kg = 10.2 > 6 kg): recusa com 409 e mantém pedido Pronto
    const fullBag = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders/${orderId}/withdraw`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id })
    expect(fullBag.status).toBe(409)
    const stillReady = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${gmToken}`)
    expect(stillReady.body.orders[0].status).toBe('ready')

    // Libera espaço na bolsa e retira 2x (idempotência)
    await upsertCharacter(p1Email, {
      ...getCharacter(p1Email, alchemist.id)!,
      carryCapacityKg: 20,
    })
    const w1 = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders/${orderId}/withdraw`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id })
    expect(w1.status).toBe(200)
    expect(w1.body.replayed).toBe(false)
    expect(w1.body.item?.name).toBe('Poção de Vigor')

    const w2 = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders/${orderId}/withdraw`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id })
    expect(w2.status).toBe(200)
    expect(w2.body.replayed).toBe(true)

    const charAfter = getCharacter(p1Email, alchemist.id)!
    expect((charAfter.inventory ?? []).filter((i) => i.name === 'Poção de Vigor')).toHaveLength(1)
    expect(charAfter.identity?.craftSpecializations?.[0]?.knowledgePoints).toBe(1)

    // Testa cancelamento antes de pronto devolvendo insumo
    const order2 = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id, recipeId: recRes.body.recipe.id, artisanType: 'self', craftKey: 'alquimista' })
    expect(order2.status).toBe(201)
    expect(getCharacter(p1Email, alchemist.id)?.inventory?.find((i) => i.id === 'erva-1')?.reservedQuantity).toBe(1)

    const cancelled = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders/${order2.body.order.id}/cancel`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id })
    expect(cancelled.status).toBe(200)
    expect(cancelled.body.order.status).toBe('cancelled')
    expect(getCharacter(p1Email, alchemist.id)?.inventory?.find((i) => i.id === 'erva-1')?.reservedQuantity ?? 0).toBe(0)

    // Fechar sessão pausa pedido aberto e bloqueia novos pedidos fora de sessão aberta (zero consumo)
    const order3 = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id, recipeId: recRes.body.recipe.id, artisanType: 'self', craftKey: 'alquimista' })
    expect(order3.status).toBe(201)
    await closeScheduledSession(session.id, gmActor)
    const closedOrders = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${gmToken}`)
    expect(closedOrders.body.orders.find((o: { id: string }) => o.id === order3.body.order.id)?.status).toBe('paused')
    const closedCreate = await request(app)
      .post(`/api/v1/court/sessions/${session.id}/workshop-orders`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ characterId: alchemist.id, recipeId: recRes.body.recipe.id, artisanType: 'self', craftKey: 'alquimista' })
    expect(closedCreate.status).toBe(409)
  })

  it('7: Estudos dos caçadores — ordem mortal vs clã, presas revisáveis, fila do narrador, recompensa, fallback, teto, idempotência, migração e sigilo', async () => {
    await ensureProfile(gmEmail, 'Mestre', 'admin')
    await ensureProfile(p1Email, 'Caçadora 1', 'player')
    await ensureProfile(p2Email, 'Jogador 2', 'player')
    const gmToken = signDevToken(gmEmail, 'Mestre', 'admin').accessToken
    const p1Token = signDevToken(p1Email, 'Caçadora 1', 'player').accessToken
    const p2Token = signDevToken(p2Email, 'Jogador 2', 'player').accessToken

    await mergeReferenceKind('mortal_order', [
      {
        name: 'Ordem dos Exorcistas',
        itemKey: 'ordem_dos_exorcistas',
        description: 'Expurga demônios.',
        metadata: { race: 'Humano', prey: 'Demônios e possessões' },
      },
      {
        name: 'Alcateia da Lua',
        itemKey: 'alcateia_da_lua',
        description: 'Ordem lupina.',
        metadata: { race: 'Lupino', prey: 'Monstros' },
      },
      {
        name: 'Vigias Gerais',
        itemKey: 'vigias_gerais',
        description: 'Presas genéricas.',
        metadata: { race: 'Humano', prey: 'Monstros' },
      },
    ])

    // Monstros no bestiário (um alvo da ordem, outro fora da ordem) com nota secreta do narrador
    const demonio = await createEntity({
      kind: 'monster',
      name: 'Íncubo das Cinzas',
      description: 'Demônio sombrio.',
      creatureType: 'Demônio',
      visibility: 'published',
      bestiaryTier: 'known',
      weaknesses: 'Sal consagrado e prata',
      resistances: 'Fogo mundano',
      secretNote: 'SEGREDO_MESTRE_NAO_EXPOR',
      narratorNotes: 'NOTA_SECRETA_NARRADOR',
      ownerEmail: gmEmail,
    })
    await publishEntity(demonio.id)

    const lobo = await createEntity({
      kind: 'monster',
      name: 'Lobo Atroz',
      description: 'Fera da floresta.',
      creatureType: 'Fera',
      visibility: 'published',
      bestiaryTier: 'known',
      ownerEmail: gmEmail,
    })
    await publishEntity(lobo.id)

    // Criação mortal com ordem de raça incompatível (Lupino) é recusada pelo servidor
    const badOrderCreate = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        name: 'Caçador Inválido',
        species: 'Mortal',
        clan: 'Alcateia da Lua',
        characterClass: 'Guerreiro',
        hp: { current: 10, max: 10 },
        identityPatch: {
          hunterOrderKey: 'alcateia_da_lua',
          hunterOrderName: 'Alcateia da Lua',
        },
      })
    expect(badOrderCreate.status).toBe(400)

    // Migração reconcilia ordem mortal sem tocar em clã vampírico
    const migVamp = migrateCharacterSheet(
      {
        id: 'v1',
        name: 'Vampiro',
        species: 'Vampiro',
        clan: 'Lasombra',
        level: 1,
        hp: { current: 10, max: 10 },
      },
      { mortalOrders: [{ itemKey: 'ordem_dos_exorcistas', name: 'Ordem dos Exorcistas' }] },
    )
    expect(migVamp.clan).toBe('Lasombra')
    expect(migVamp.identity?.hunterOrderKey).toBeUndefined()

    const migLegacyHunter = migrateCharacterSheet(
      {
        id: 'h-legacy',
        name: 'Caçador Legado',
        species: 'Mortal',
        clan: 'Ordem dos Exorcistas',
        level: 1,
        hp: { current: 10, max: 10 },
      },
      { mortalOrders: [{ itemKey: 'ordem_dos_exorcistas', name: 'Ordem dos Exorcistas' }] },
    )
    expect(migLegacyHunter.identity?.hunterOrderKey).toBe('ordem_dos_exorcistas')

    // Genérico "Monstros" gera alerta de revisão e NÃO abre todos os monstros automaticamente
    const cfgBefore = await request(app)
      .get('/api/v1/admin/chronicle/hunter-studies/config')
      .set('Authorization', `Bearer ${gmToken}`)
    const vigiasCfg = cfgBefore.body.preyConfigs.find((c: { orderKey: string }) => c.orderKey === 'vigias_gerais')
    expect(vigiasCfg.approved).toBe(false)
    expect(vigiasCfg.suggestions.warnings.length).toBeGreaterThan(0)
    expect(vigiasCfg.suggestions.suggestedMonsterIds).toEqual([])

    // Narrador aprova vínculo de presas para Ordem dos Exorcistas (somente demonio + pista possessoes)
    const preySave = await request(app)
      .put('/api/v1/admin/chronicle/hunter-studies/prey-map')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        orderKey: 'ordem_dos_exorcistas',
        orderName: 'Ordem dos Exorcistas',
        sourcePreyText: 'Demônios e possessões',
        allowedMonsterIds: [demonio.id],
        allowedCategories: ['Demônio'],
        clueTargets: [{ key: 'possessao', label: 'Possessões', kind: 'condition' }],
        approved: true,
      })
    expect(preySave.status).toBe(200)

    // Cria estudos: 1 válido (demônio com 3 marcos) + 1 fora das presas (lobo)
    const defValid = await request(app)
      .put('/api/v1/admin/chronicle/hunter-studies/definitions')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        orderKey: 'ordem_dos_exorcistas',
        targetKind: 'monster',
        targetId: demonio.id,
        targetLabel: demonio.name,
        stages: [
          {
            milestoneId: 'm_apt',
            title: 'Análise de vestígios',
            acceptedSources: ['tomo', 'rastros'],
            pointsAmount: 1,
            relatedAptitudeKey: 'investigacao',
            fallbackAttributeKey: 'raciocinio',
            revealFields: ['resistances'],
          },
          {
            milestoneId: 'm_fallback',
            title: 'Observação de rito',
            acceptedSources: ['observacao'],
            pointsAmount: 1,
            relatedAptitudeKey: 'ocultismo',
            fallbackAttributeKey: 'raciocinio',
            revealFields: ['description'],
          },
          {
            milestoneId: 'm_unknown',
            title: 'Código desconhecido',
            acceptedSources: ['relatos'],
            pointsAmount: 1,
            relatedAptitudeKey: 'aptidao_inexistente_xyz',
            fallbackAttributeKey: 'percepcao',
          },
        ],
      })
    expect(defValid.status).toBe(200)

    const defOutOfPrey = await request(app)
      .put('/api/v1/admin/chronicle/hunter-studies/definitions')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        orderKey: 'ordem_dos_exorcistas',
        targetKind: 'monster',
        targetId: lobo.id,
        targetLabel: lobo.name,
        stages: [{ milestoneId: 'm_lobo', title: 'Rastros', acceptedSources: ['rastros'], pointsAmount: 1 }],
      })
    expect(defOutOfPrey.status).toBe(200)

    // Cria caçadora com Investigação 2, Ocultismo 0, Raciocínio 1, Percepção 1
    const hunter = await upsertCharacter(p1Email, {
      name: 'Irmã Beatriz',
      species: 'Mortal',
      clan: 'Ordem dos Exorcistas',
      characterClass: 'Investigador',
      level: 1,
      hp: { current: 10, max: 10 },
      balanceStats: {
        forca: 1,
        destreza: 1,
        vigor: 1,
        carisma: 0,
        manipulacao: 0,
        aparencia: 0,
        percepcao: 1,
        inteligencia: 1,
        raciocinio: 1,
        investigacao: 2,
        ocultismo: 0,
      },
      identity: {
        patrons: [],
        hunterOrderKey: 'ordem_dos_exorcistas',
        hunterOrderName: 'Ordem dos Exorcistas',
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
    })
    const otherPlayerChar = await upsertCharacter(p2Email, {
      name: 'Outro Caçador',
      species: 'Mortal',
      clan: 'Ordem dos Exorcistas',
      characterClass: 'Guerreiro',
      level: 1,
      hp: { current: 10, max: 10 },
      identity: {
        patrons: [],
        hunterOrderKey: 'ordem_dos_exorcistas',
        hunterOrderName: 'Ordem dos Exorcistas',
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
    })

    const session = await setupSeatedOpenSession(hunter.id, hunter.name, p1Email)

    // Alvo fora das presas é recusado
    const outBlocked = await request(app)
      .post(`/api/v1/me/sessions/${session.id}/studies/evidence`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: hunter.id,
        studyId: defOutOfPrey.body.definition.id,
        milestoneId: 'm_lobo',
        sourceType: 'rastros',
        note: 'Pegadas de lobo',
        submitToNarrator: true,
      })
    expect(outBlocked.status).toBe(403)

    // 1) Marco com aptidão possuída (Investigação 2 -> 3)
    const ev1 = await request(app)
      .post(`/api/v1/me/sessions/${session.id}/studies/evidence`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: hunter.id,
        studyId: defValid.body.definition.id,
        milestoneId: 'm_apt',
        sourceType: 'tomo',
        note: 'Consultei o códice demonológico da abadia.',
        submitToNarrator: true,
      })
    expect(ev1.status).toBe(201)

    // Rejeição não dá ponto
    const rej = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/hunter-studies/${ev1.body.entry.id}/review`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'reject', feedback: 'Precisa confirmar em campo.' })
    expect(rej.status).toBe(200)
    expect(getCharacter(p1Email, hunter.id)?.balanceStats?.investigacao).toBe(2)

    // Reenvia e aprova -> Investigação sobe para 3, sem ponto genérico em pendingRewards
    await request(app)
      .post(`/api/v1/me/sessions/${session.id}/studies/evidence`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: hunter.id,
        studyId: defValid.body.definition.id,
        milestoneId: 'm_apt',
        sourceType: 'rastros',
        note: 'Cinzas sulfurosas coletadas na cripta.',
        submitToNarrator: true,
      })
    const app1 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/hunter-studies/${ev1.body.entry.id}/review`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'approve', feedback: 'Excelente pesquisa.' })
    expect(app1.status).toBe(200)
    expect(app1.body.replayed).toBe(false)
    expect(getCharacter(p1Email, hunter.id)?.balanceStats?.investigacao).toBe(3)
    expect(getCharacter(p1Email, hunter.id)?.pendingRewards?.aptitudePoints ?? 0).toBe(0)
    expect(getCharacter(p1Email, hunter.id)?.pendingRewards?.attributePoints ?? 0).toBe(0)

    // Repetir aprovação é idempotente (mantém 3, não soma novamente)
    const app1Again = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/hunter-studies/${ev1.body.entry.id}/review`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'approve' })
    expect(app1Again.body.replayed).toBe(true)
    expect(getCharacter(p1Email, hunter.id)?.balanceStats?.investigacao).toBe(3)

    // 2) Marco SEM aptidão possuída (Ocultismo 0) -> fallback em Percepção configurada pelo narrador (1 -> 2)
    const ev2 = await request(app)
      .post(`/api/v1/me/sessions/${session.id}/studies/evidence`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: hunter.id,
        studyId: defValid.body.definition.id,
        milestoneId: 'm_fallback',
        sourceType: 'observacao',
        note: 'Observei o padrão da invocação.',
        submitToNarrator: true,
      })
    const app2 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/hunter-studies/${ev2.body.entry.id}/review`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'approve', fallbackAttributeKeyOverride: 'percepcao' })
    expect(app2.status).toBe(200)
    expect(getCharacter(p1Email, hunter.id)?.balanceStats?.percepcao).toBe(2)
    expect(getCharacter(p1Email, hunter.id)?.balanceStats?.raciocinio).toBe(1)

    // 3) Chave de aptidão desconhecida -> pending_review sem somar ponto extra
    const ev3 = await request(app)
      .post(`/api/v1/me/sessions/${session.id}/studies/evidence`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        characterId: hunter.id,
        studyId: defValid.body.definition.id,
        milestoneId: 'm_unknown',
        sourceType: 'relatos',
        note: 'Relato de testemunha.',
        submitToNarrator: true,
      })
    const app3 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/hunter-studies/${ev3.body.entry.id}/review`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'approve' })
    expect(app3.status).toBe(200)
    expect(app3.body.grant.status).toBe('pending_review')
    expect(getCharacter(p1Email, hunter.id)?.balanceStats?.percepcao).toBe(2)

    // Migração posterior respeita pontos ganhos por estudo (6 iniciais + 1 de estudo = 7, não rebaixa)
    const reMigrated = migrateCharacterSheet(getCharacter(p1Email, hunter.id)!)
    expect(reMigrated.balanceStats?.percepcao).toBe(2)
    expect(reMigrated.balanceStats?.investigacao).toBe(3)

    // Sigilo: Jogador 2 NÃO vê descobertas individuais de Jogador 1 nem notas secretas do narrador
    const wsP1 = await request(app)
      .get(`/api/v1/me/characters/${hunter.id}/studies`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(wsP1.status).toBe(200)
    expect(JSON.stringify(wsP1.body)).not.toContain('SEGREDO_MESTRE_NAO_EXPOR')
    expect(JSON.stringify(wsP1.body)).not.toContain('NOTA_SECRETA_NARRADOR')
    expect(wsP1.body.entries.length).toBe(3)

    const wsP2 = await request(app)
      .get(`/api/v1/me/characters/${otherPlayerChar.id}/studies`)
      .set('Authorization', `Bearer ${p2Token}`)
    expect(wsP2.status).toBe(200)
    expect(wsP2.body.entries).toEqual([])
  })
})
