import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { resetCampaignExtrasForTests } from '../../backend/src/services/campaignBackupsAndSecrets.js'
import {
  createScheduledSession,
  ensureHandoutForScheduledSession,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import {
  applyConditionToCharacter,
  getCharacter,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests, upsertReference } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'
import {
  evaluateVampireHunger,
  scaleCraftIncomeBySpecialtyLevel,
} from '../../backend/src/services/rpgRulesEngine.js'

const gmEmail = 'mestre.func2@ci.local'
const pEmail = 'jogadora.func2@ci.local'

describe('Funcionalidades Avançadas — Etapa 2: Espécies, Grimório/Rituais, Descanso, Maestria 0–5 e Crafting', () => {
  let gmToken: string
  let pToken: string

  beforeEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetCampaignExtrasForTests()
    resetIdempotencyStoreForTests()
    resetOperationsForTests()
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetShopForTests()
    resetReferenceCatalogForTests()
    resetRulesForTests()
    gmToken = signDevToken(gmEmail, 'Narrador F2', 'narrator').accessToken
    pToken = signDevToken(pEmail, 'Jogadora F2', 'player').accessToken
  })

  it('2.1 & 2.2: alerta de Fome Vampírica + Consumir Reserva de Sangue + bloqueio/conjuração de ritual com componentes', async () => {
    await upsertReference({
      kind: 'magic',
      itemKey: 'rito_vinculo_lunar',
      name: 'Rito do Vínculo Lunar',
      groupName: 'Rituais',
      description: 'Ritual que exige componentes e recitação exata (sal e velas). Custo: 2.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    })

    const vamp = await upsertCharacter(pEmail, {
      name: 'Carmilla Toreador',
      species: 'Vampiro',
      clan: 'Toreador',
      level: 2,
      isPrimary: true,
      hp: { current: 14, max: 14 },
      blood: { current: 2, max: 10 },
      mana: { current: 6, max: 10 },
      balanceStats: { inteligencia: 3, raciocinio: 2, vigor: 2 },
      inventory: [
        {
          id: 'vial-1',
          name: 'Frasco de Sangue Preservado',
          category: 'elixir',
          rarity: 'comum',
          weightKg: 0.2,
          quantity: 1,
        },
      ],
    })

    // Alerta automático de Fome Vampírica quando blood.current <= floor(max/3) = 3
    expect(evaluateVampireHunger({ species: vamp.species, blood: vamp.blood }).hungry).toBe(true)

    // Fora da mesa aberta, ação de reserva de sangue é bloqueada (Etapa 11)
    const outFeed = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/species-action`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ action: 'consume_blood_reserve' })
    expect(outFeed.status).toBe(403)

    const ritualSession = await createScheduledSession({
      title: 'Círculo de Sangue',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(ritualSession.id, {
      status: 'open',
      seats: [
        { email: pEmail, displayName: 'Jogadora F2', characterId: vamp.id, characterName: vamp.name, joinedAt: new Date().toISOString() },
      ],
    })

    // Consome Reserva de Sangue direto na barra de sangue dentro de mesa aberta
    const feedRes = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/species-action`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ action: 'consume_blood_reserve' })
    expect(feedRes.status).toBe(200)
    expect(feedRes.body.character.blood.current).toBe(4)
    expect(feedRes.body.character.inventory).toHaveLength(0)

    // Ritual bloqueado sem Componentes rituais no inventário
    const blockedCast = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/cast-ritual`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ spellId: 'rito_vinculo_lunar' })
    expect(blockedCast.status).toBe(400)

    // Com componente ritual no inventário, conjura, consome 1 unidade e desconta Mana inteira
    await upsertCharacter(pEmail, {
      ...getCharacter(pEmail, vamp.id)!,
      inventory: [
        {
          id: 'comp-1',
          name: 'Sal e Velas Rituais',
          description: 'Componentes rituais para círculos arcanos.',
          category: 'ritual',
          rarity: 'comum',
          weightKg: 0.3,
          quantity: 2,
        },
      ],
    })

    const castOk = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/cast-ritual`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ spellId: 'rito_vinculo_lunar' })
    expect(castOk.status).toBe(200)
    expect(castOk.body.character.mana.current).toBe(4)
    expect(Number.isInteger(castOk.body.roll.total)).toBe(true)
    expect(castOk.body.consumedComponentName).toBe('Sal e Velas Rituais')
    expect(castOk.body.character.inventory[0].quantity).toBe(1)
  })

  it('2.3: Descanso Curto, Descanso Longo (consumo de Rações/Água + alerta de falta) e Entre Atos com Renda de Ofício escalada', async () => {
    const hero = await upsertCharacter(pEmail, {
      name: 'Gideon Ferreiro',
      species: 'Mortais',
      level: 3,
      isPrimary: true,
      hp: { current: 5, max: 20 },
      mana: { current: 2, max: 10 },
      will: { current: 1, max: 5 },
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
            competenceKey: 'oficios',
            role: 'primary',
            specialtyLevel: 2,
            knowledgePoints: 5,
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        { id: 'r1', name: 'Ração de Viagem', category: 'other', rarity: 'comum', weightKg: 0.5, quantity: 1 },
        { id: 'w1', name: 'Cantil de Água', category: 'other', rarity: 'comum', weightKg: 0.5, quantity: 2 },
      ],
    })

    const session = await createScheduledSession({
      title: 'Acampamento na Estrada',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        { email: pEmail, displayName: 'Jogadora F2', characterId: hero.id, characterName: hero.name, joinedAt: new Date().toISOString() },
      ],
    })
    await ensureHandoutForScheduledSession(session.id)

    await applyConditionToCharacter({
      email: pEmail,
      characterId: hero.id,
      conditionKey: 'fatigado',
      name: 'Fatigado',
      durationRounds: 2,
      actorEmail: gmEmail,
      sessionId: session.id,
    })

    // Descanso Curto (25% de 20 HP = +5 -> 10; 25% de 10 Mana = +2 -> 4; limpa condição de 2 turnos)
    const shortRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/rest`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ mode: 'short', shortRestPercent: 25 })
    expect(shortRes.status).toBe(200)
    expect(shortRes.body.results[0].hpGain).toBe(5)
    expect(shortRes.body.results[0].manaGain).toBe(2)
    expect(shortRes.body.results[0].clearedConditions).toBe(1)
    expect(Number.isInteger(shortRes.body.results[0].hpGain)).toBe(true)

    // Descanso Longo: consome Ração + 1 Água, alerta falta de Combustível, recupera HP/Mana/Will cheios
    const longRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/rest`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ mode: 'long', consumeSupplies: true })
    expect(longRes.status).toBe(200)
    expect(longRes.body.results[0].consumedSupplies).toEqual(['Ração de Viagem', 'Cantil de Água'])
    expect(longRes.body.results[0].missingSupplies).toEqual(['Combustível'])
    const afterLong = getCharacter(pEmail, hero.id)!
    expect(afterLong.hp.current).toBe(20)
    expect(afterLong.mana?.current).toBe(10)
    expect(afterLong.will?.current).toBe(5)
    expect(afterLong.inventory.find((i) => i.id === 'r1')).toBeUndefined()
    expect(afterLong.inventory.find((i) => i.id === 'w1')?.quantity).toBe(1)

    // Entre Atos com Renda de Ofício escalada pelo Nível 2 (140% de 15..30 Bronze => 21..42 Bronze inteiros)
    expect(scaleCraftIncomeBySpecialtyLevel(15, 2)).toBe(21)
    expect(Number.isInteger(scaleCraftIncomeBySpecialtyLevel(17, 2))).toBe(true)
    const betweenRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/rest`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ mode: 'between_acts', creditCraftIncome: true })
    expect(betweenRes.status).toBe(200)
    expect(betweenRes.body.results[0].craftIncome).toBeTruthy()
    expect(betweenRes.body.results[0].craftIncome.amount).toBeGreaterThanOrEqual(21)
    expect(Number.isInteger(betweenRes.body.results[0].craftIncome.amount)).toBe(true)
    const wallet = getCourtWallet(pEmail)
    expect(wallet.copper).toBe(betweenRes.body.results[0].craftIncome.amount)
  })

  it('2.4 & 2.5: Maestria de Especialidade 0–5 bloqueia armas/venenos/Incomum no Nv.0, permite reparo +1 e chá, e desbloqueia após treino com NPC Mentor', async () => {
    const novice = await upsertCharacter(pEmail, {
      name: 'Bram Aprendiz',
      species: 'Mortais',
      level: 0,
      isPrimary: true,
      hp: { current: 10, max: 10 },
      balanceStats: { destreza: 3, inteligencia: 3, oficios: 3, medicina: 3 },
      effects: [
        {
          id: 'craft-bench-focus',
          name: 'Foco de Oficina',
          description: 'Ferramentas alinhadas concedem +1 na Bancada.',
          category: 'ritual',
          visibility: 'public',
          modifier: 1,
          remainingTurns: null,
          expiresAt: null,
          persistent: false,
        },
      ],
      identity: {
        patrons: [],
        craftKey: 'herbalista',
        craftName: 'Herbalista',
        craftFamilies: ['Saúde e Herbalismo', 'Metalurgia e Armamento'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Saúde e Herbalismo',
            craftKey: 'herbalista',
            craftName: 'Herbalista',
            competenceKey: 'medicina',
            role: 'primary',
            // Sem specialtyLevel explícito -> retrocompatível: inicia no Nível 0 (Iniciante)
          },
          {
            oficioOrigemId: 'Metalurgia e Armamento',
            craftKey: 'ferreiro',
            craftName: 'Ferreiro',
            competenceKey: 'oficios',
            role: 'secondary',
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        {
          id: 'sword-1',
          name: 'Espada Curta Comum',
          category: 'weapon',
          rarity: 'comum',
          weightKg: 1.2,
          durability: { current: 2, max: 5 },
          status: 'ok',
        },
        {
          id: 'herb-1',
          name: 'Planta Comum (Camomila)',
          category: 'material',
          rarity: 'comum',
          weightKg: 0.1,
          quantity: 2,
        },
        {
          id: 'pois-1',
          name: 'Beladona Silvestre',
          category: 'material',
          rarity: 'incomum',
          weightKg: 0.1,
          quantity: 2,
        },
        {
          id: 'iron-1',
          name: 'Lingote de Ferro',
          category: 'material',
          rarity: 'comum',
          weightKg: 1,
          quantity: 2,
        },
      ],
    })

    // Sessão aberta e material exigido antes de usar a Bancada de Ofício (Etapas 5 e 15)
    const session = await createScheduledSession({
      title: 'Oficina de Valdombra',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        { email: pEmail, displayName: 'Jogadora F2', characterId: novice.id, characterName: novice.name, joinedAt: new Date().toISOString() },
      ],
    })
    await ensureHandoutForScheduledSession(session.id)

    // Sem material compatível o reparo simples também é bloqueado (400)
    const withoutIron = getCharacter(pEmail, novice.id)!
    await upsertCharacter(pEmail, {
      ...withoutIron,
      inventory: withoutIron.inventory.filter((i) => i.id !== 'iron-1'),
    })
    const missingMat = await request(app)
      .post(`/api/v1/me/characters/${novice.id}/craft`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ recipeKey: 'reparo_simples_comum', targetItemId: 'sword-1' })
    expect(missingMat.status).toBe(400)

    // Com material compatível (1 unidade), executa reparo e remove item ao zerar quantidade
    await upsertCharacter(pEmail, {
      ...getCharacter(pEmail, novice.id)!,
      inventory: [
        ...getCharacter(pEmail, novice.id)!.inventory,
        {
          id: 'iron-1',
          name: 'Lingote de Ferro',
          category: 'material',
          rarity: 'comum',
          weightKg: 1,
          quantity: 1,
        },
      ],
    })
    const minorRepair = await request(app)
      .post(`/api/v1/me/characters/${novice.id}/craft`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ craftKey: 'ferreiro', recipeKey: 'reparo_simples_comum', targetItemId: 'sword-1', materialItemId: 'iron-1' })
    expect(minorRepair.status).toBe(200)
    expect(minorRepair.body.succeeded).toBe(true)
    expect(minorRepair.body.outcomeItem.durability.current).toBe(3)
    expect(minorRepair.body.knowledgePoints).toBe(1)
    expect(minorRepair.body.character.inventory.find((i: { id: string }) => i.id === 'iron-1')).toBeUndefined()

    // Receita fora das famílias do personagem é estritamente bloqueada (403)
    const outsideCraft = await request(app)
      .post(`/api/v1/me/characters/${novice.id}/craft`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ recipeKey: 'selo_ritualistico' })
    expect(outsideCraft.status).toBe(403)

    // Nível 0 CONSEGUE preparar chá de Planta Comum (cada ofício soma seu próprio knowledgePoints)
    const teaRes = await request(app)
      .post(`/api/v1/me/characters/${novice.id}/craft`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ recipeKey: 'cha_planta_comum', materialItemId: 'herb-1' })
    expect(teaRes.status).toBe(200)
    expect(teaRes.body.succeeded).toBe(true)
    expect(teaRes.body.knowledgePoints).toBe(1)

    // Nível 0 é BLOQUEADO no backend ao tentar fabricar arma inteira, veneno, Incomum ou Raro
    for (const blockedKey of ['forja_arma_comum', 'veneno_intermediario', 'evoluir_incomum', 'evoluir_raro']) {
      const blocked = await request(app)
        .post(`/api/v1/me/characters/${novice.id}/craft`)
        .set('Authorization', `Bearer ${pToken}`)
        .send({ recipeKey: blockedKey, targetItemId: 'sword-1', materialItemId: 'iron-1' })
      expect(blocked.status).toBe(403)
    }

    // Personagem Nível 0 NÃO pode subir especialidade para Nv.1 (exige Personagem Nível 1+)
    const failLevelUp = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/mentor-training`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: novice.id,
        craftKey: 'herbalista',
        mentorName: 'Mestre Alquimista Corvus',
        action: 'level_up',
      })
    expect(failLevelUp.status).toBe(400)

    // Personagem alcança Nível 3 -> Mentor sobe Nv.0 -> Nv.1 -> Nv.2 (Oficial)
    await upsertCharacter(pEmail, { ...getCharacter(pEmail, novice.id)!, level: 3 })
    const up1 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/mentor-training`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: novice.id,
        craftKey: 'herbalista',
        mentorNpcId: 'npc-corvus',
        mentorName: 'Mestre Alquimista Corvus',
        action: 'level_up',
      })
    expect(up1.status).toBe(200)
    expect(up1.body.specialization.specialtyLevel).toBe(1)

    const up2 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/mentor-training`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: novice.id,
        craftKey: 'herbalista',
        mentorNpcId: 'npc-corvus',
        mentorName: 'Mestre Alquimista Corvus',
        action: 'level_up',
      })
    expect(up2.status).toBe(200)
    expect(up2.body.specialization.specialtyLevel).toBe(2)
    expect(up2.body.specialization.lastMentorName).toBe('Mestre Alquimista Corvus')

    // Agora no Nível 2 (Oficial), Veneno Intermediário é LIBERADO (não retorna mais 403)!
    const poisonOk = await request(app)
      .post(`/api/v1/me/characters/${novice.id}/craft`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ recipeKey: 'veneno_intermediario', materialItemId: 'pois-1' })
    expect(poisonOk.status).toBe(200)
    expect(poisonOk.body.roll.specialtyBonus).toBe(2)
  })
})
