import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { resetCampaignExtrasForTests } from '../../backend/src/services/campaignBackupsAndSecrets.js'
import {
  addSceneThreat,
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
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import {
  applyCharacterXp,
  applyConditionToCharacter,
  applyLevelUpRewardsToCharacter,
  ensureProfile,
  getCharacter,
  resetProfilesForTests,
  trainCharacterSpecialtyWithMentor,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import {
  MAX_CHARACTER_LEVEL,
  MIN_CHARACTER_LEVEL,
  SECOND_SUBCLASS_CHOICE_LEVEL,
  SUBCLASS_CHOICE_LEVEL,
  xpRequiredToAdvance,
} from '../../backend/src/services/progressionRules.js'
import { mergeReferenceKind, resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'
import {
  LEVEL_PROGRESSION_TABLE,
  SPECIES_TRAIT_CATALOG,
  computeDefendedDamage,
  computeMaxEnemyReactions,
  evaluatePlayerSkillLimit,
  getMaxPlayerSkills,
  getSpeciesTraitsForCharacter,
  isPersistentCondition,
} from '../../backend/src/services/rpgRulesEngine.js'

const gmEmail = 'mestre.f2v2@ci.local'

function makeSkill(id: string, name: string, origin: 'player' | 'item' | 'gm' = 'player') {
  return {
    id,
    name,
    die: '1d8',
    attribute: 'forca',
    attributeMod: 1,
    howItWorks: `Executa ${name}.`,
    origin,
  }
}

describe('Funcionalidades 2 — Progressão 0–20, Limite de Habilidades, Traços de Espécie, Combate em Fases e Condições Persistentes', () => {
  let gmToken: string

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
    gmToken = signDevToken(gmEmail, 'Narrador Valdombra', 'narrator').accessToken
  })

  it('1. Limite de Habilidades: fórmula 2 + floor(nv/2), bloqueio backend, isenção item/gm e preservação de legado', async () => {
    expect(getMaxPlayerSkills(0)).toBe(2)
    expect(getMaxPlayerSkills(1)).toBe(2)
    expect(getMaxPlayerSkills(2)).toBe(3)
    expect(getMaxPlayerSkills(10)).toBe(7)
    expect(getMaxPlayerSkills(20)).toBe(12)
    for (let lv = 0; lv <= 20; lv++) {
      expect(Number.isInteger(getMaxPlayerSkills(lv))).toBe(true)
    }

    const pEmail = 'limite.skills@ci.local'
    const pToken = signDevToken(pEmail, 'Jogador Limite', 'player').accessToken
    await ensureProfile(pEmail, 'Jogador Limite', 'player')

    // POST bloqueia criação com 3 habilidades de jogador no Nível 0 (limite = 2)
    const overOnCreate = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${pToken}`)
      .send({
        name: 'Aventureiro Excesso',
        species: 'Humano',
        characterClass: 'Guerreiro',
        level: 0,
        hp: { current: 14, max: 14 },
        createdSkills: [
          makeSkill('s1', 'Golpe 1', 'player'),
          makeSkill('s2', 'Golpe 2', 'player'),
          makeSkill('s3', 'Golpe 3', 'player'),
        ],
      })
    expect(overOnCreate.status).toBe(400)

    // Criação válida com 2 habilidades de jogador (servidor força origin='player' contra falsificação para 'item'/'gm')
    const spoofOriginAttempt = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${pToken}`)
      .send({
        name: 'Aventureiro Tentativa Spoof',
        species: 'Humano',
        characterClass: 'Guerreiro',
        level: 0,
        hp: { current: 14, max: 14 },
        createdSkills: [
          makeSkill('s1', 'Golpe 1', 'player'),
          makeSkill('s2', 'Golpe 2', 'player'),
          makeSkill('s-item', 'Fulgor da Relíquia', 'item'),
          makeSkill('s-gm', 'Bênção do Mestre', 'gm'),
        ],
      })
    expect(spoofOriginAttempt.status).toBe(400)

    const validCreate = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${pToken}`)
      .send({
        name: 'Aventureiro Correto',
        species: 'Humano',
        characterClass: 'Guerreiro',
        level: 0,
        hp: { current: 14, max: 14 },
        createdSkills: [
          makeSkill('s1', 'Golpe 1', 'player'),
          makeSkill('s2', 'Golpe 2', 'player'),
        ],
      })
    expect(validCreate.status).toBe(201)
    const charId = validCreate.body.id as string

    // Concessão legítima no servidor adiciona habilidades de item/mestre isentas do teto do jogador
    await upsertCharacter(pEmail, {
      ...getCharacter(pEmail, charId)!,
      createdSkills: [
        ...validCreate.body.createdSkills,
        makeSkill('s-item', 'Fulgor da Relíquia', 'item'),
        makeSkill('s-gm', 'Bênção do Mestre', 'gm'),
      ],
    })

    // PATCH bloqueia adicionar uma 3ª habilidade origin='player' no nível 0
    const blockedPatch = await request(app)
      .patch(`/api/v1/me/characters/${charId}`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({
        createdSkills: [
          makeSkill('s1', 'Golpe 1', 'player'),
          makeSkill('s2', 'Golpe 2', 'player'),
          makeSkill('s3', 'Golpe Extra', 'player'),
          makeSkill('s-item', 'Fulgor da Relíquia', 'item'),
          makeSkill('s-gm', 'Bênção do Mestre', 'gm'),
        ],
      })
    expect(blockedPatch.status).toBe(400)

    // Ficha legada acima do limite (4 habilidades de jogador no Nv 0): preservada sem deletar
    const legacy = await upsertCharacter(pEmail, {
      name: 'Veterano Legado',
      species: 'Humano',
      characterClass: 'Guerreiro',
      level: 0,
      hp: { current: 14, max: 14 },
      createdSkills: [
        makeSkill('l1', 'Legado 1', 'player'),
        makeSkill('l2', 'Legado 2', 'player'),
        makeSkill('l3', 'Legado 3', 'player'),
        makeSkill('l4', 'Legado 4', 'player'),
      ],
    })
    const limitState = evaluatePlayerSkillLimit(legacy.level, legacy.createdSkills)
    expect(limitState).toMatchObject({
      used: 4,
      max: 2,
      isLegacyOverCap: true,
      canAddPlayerSkill: false,
      label: '4 de 2 — legado',
    })

    // Editar outra propriedade (ex.: nome) mantém as 4 habilidades intactas
    const keepLegacy = await request(app)
      .patch(`/api/v1/me/characters/${legacy.id}`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ name: 'Veterano Legado II' })
    expect(keepLegacy.status).toBe(200)
    expect(keepLegacy.body.createdSkills).toHaveLength(4)

    // Tentar adicionar uma 5ª habilidade de jogador em ficha legada é bloqueado
    const addFifthLegacy = await request(app)
      .patch(`/api/v1/me/characters/${legacy.id}`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({
        createdSkills: [...legacy.createdSkills!, makeSkill('l5', 'Legado 5', 'player')],
      })
    expect(addFifthLegacy.status).toBe(400)
  })

  it('2. Tabela 0–20 travada: ímpares=+1 Aptidão, pares=+1 Habilidade, máx 2 recompensas/nível, nunca 2 níveis seguidos com 2 recompensas e zero floats', () => {
    expect(MIN_CHARACTER_LEVEL).toBe(0)
    expect(MAX_CHARACTER_LEVEL).toBe(20)
    expect(SUBCLASS_CHOICE_LEVEL).toBe(5)
    expect(SECOND_SUBCLASS_CHOICE_LEVEL).toBe(10)
    expect(LEVEL_PROGRESSION_TABLE).toHaveLength(21)

    const oddAptitudeLevels: number[] = []
    const evenSkillLevels: number[] = []
    const attributeLevels: number[] = []
    const traitLevels: number[] = []
    const subclassLevels: number[] = []

    let prevHadTwo = false
    for (let level = 0; level <= 20; level++) {
      const row = LEVEL_PROGRESSION_TABLE[level]!
      expect(row.level).toBe(level)
      const xpReq = xpRequiredToAdvance(level)
      expect(Number.isInteger(xpReq)).toBe(true)
      if (level === 20) expect(xpReq).toBe(0)
      else expect(xpReq).toBeGreaterThan(0)

      if (level === 0) {
        expect(row.rewardCount).toBe(0)
        prevHadTwo = false
        continue
      }

      if (level % 2 === 1) {
        expect(row.aptitudePoints).toBe(1)
        expect(row.skillSlots).toBe(0)
        oddAptitudeLevels.push(level)
      } else {
        expect(row.skillSlots).toBe(1)
        expect(row.aptitudePoints).toBe(0)
        evenSkillLevels.push(level)
      }

      if (row.attributePoints > 0) attributeLevels.push(level)
      if (row.speciesTraitTier) traitLevels.push(level)
      if (row.unlocksPrimarySubclass || row.unlocksSecondarySubclass) subclassLevels.push(level)

      expect(row.rewardCount).toBeGreaterThanOrEqual(1)
      expect(row.rewardCount).toBeLessThanOrEqual(2)
      if (row.rewardCount === 2) {
        expect(prevHadTwo).toBe(false)
      }
      prevHadTwo = row.rewardCount === 2
    }

    expect(oddAptitudeLevels).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17, 19])
    expect(evenSkillLevels).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20])
    expect(attributeLevels).toEqual([3, 12, 16, 20])
    expect(traitLevels).toEqual([1, 7, 14, 18])
    expect(subclassLevels).toEqual([5, 10])
    expect(Object.keys(SPECIES_TRAIT_CATALOG).sort()).toEqual([
      'anao',
      'elfo',
      'feerico',
      'humano',
      'licantropo',
      'vampiro',
    ])
  })

  it('3. Traços de Espécie (Nv 1,7,14,18), Subclasses (Nv 5 e 10), spend-reward (Vigor -> HP inteiro) e idempotência de nível', async () => {
    await mergeReferenceKind('subclass', [
      { name: 'Lâmina Carmesim', className: 'Guerreiro', description: 'Mestre em duelos sangrentos.' },
      { name: 'Guardião da Bastilha', className: 'Guerreiro', description: 'Muralha intransponível.' },
    ])

    const pEmail = 'progresso.f2@ci.local'
    const pToken = signDevToken(pEmail, 'Jogador Prog', 'player').accessToken
    await ensureProfile(pEmail, 'Jogador Prog', 'player')

    const vamp = await upsertCharacter(pEmail, {
      name: 'Vladislav',
      species: 'Vampiro',
      clan: 'Ventrue',
      characterClass: 'Guerreiro',
      level: 0,
      hp: { current: 14, max: 14 },
      blood: { current: 8, max: 10 },
      mana: { current: 6, max: 6 },
      will: { current: 5, max: 5 },
      xp: { current: 0, toNext: 25 },
      balanceStats: { forca: 2, destreza: 2, vigor: 2, armasBrancas: 1 },
    })

    let totalXpNeeded = 0
    for (let lv = 0; lv < 20; lv++) totalXpNeeded += xpRequiredToAdvance(lv)

    const leveled = await applyCharacterXp(pEmail, vamp.id, totalXpNeeded, { actorEmail: gmEmail })
    expect(leveled).not.toBeNull()
    expect(leveled!.level).toBe(20)
    expect(leveled!.claimedRewardLevels).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
    expect(leveled!.unlockedSpeciesTraitTiers).toEqual([1, 2, 3, 4])
    // Vampiro Grau 3 concede +2 blood.max (10 -> 12)
    expect(leveled!.blood?.max).toBe(12)
    expect(leveled!.pendingRewards).toMatchObject({
      attributePoints: 4,
      aptitudePoints: 10,
      pendingPrimarySubclass: true,
      pendingSecondarySubclass: true,
    })

    // Idempotência: reaplicar applyLevelUpRewardsToCharacter NÃO concede recompensas duplicadas
    const reapplied = applyLevelUpRewardsToCharacter(leveled!, 0, 20)
    expect(reapplied.claimedRewardLevels).toEqual(leveled!.claimedRewardLevels)
    expect(reapplied.pendingRewards).toEqual(leveled!.pendingRewards)
    expect(reapplied.blood?.max).toBe(12)

    // Gastar +1 Atributo em Vigor aumenta Vigor e recalcula HP.max como número inteiro
    const hpBefore = leveled!.hp.max
    const spendVigor = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/spend-reward`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ kind: 'attribute', attributeKey: 'vigor' })
    expect(spendVigor.status).toBe(200)
    expect(spendVigor.body.balanceStats.vigor).toBe(3)
    expect(spendVigor.body.hp.max).toBeGreaterThan(hpBefore)
    expect(Number.isInteger(spendVigor.body.hp.max)).toBe(true)
    expect(spendVigor.body.pendingRewards.attributePoints).toBe(3)

    // Chave não oficial é rejeitada; gastar +1 na aptidão oficial armasBrancas funciona
    await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/spend-reward`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ kind: 'aptitude', aptitudeKey: 'armas_brancas' })
      .expect(400)

    const spendApt = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/spend-reward`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ kind: 'aptitude', aptitudeKey: 'armasBrancas' })
    expect(spendApt.status).toBe(200)
    expect(spendApt.body.balanceStats.armasBrancas).toBe(2)
    expect(spendApt.body.pendingRewards.aptitudePoints).toBe(9)

    // 1ª Subclasse (Nv 5) e bloqueio de duplicata na 2ª Subclasse (Nv 10)
    const pickSub1 = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/spend-reward`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ kind: 'primary_subclass', subclass: 'Lâmina Carmesim' })
    expect(pickSub1.status).toBe(200)
    expect(pickSub1.body.subclass).toBe('Lâmina Carmesim')
    expect(pickSub1.body.subclasses?.primary).toBe('Lâmina Carmesim')
    expect(pickSub1.body.pendingRewards.pendingPrimarySubclass).toBe(false)

    const dupSub2 = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/spend-reward`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ kind: 'secondary_subclass', subclass: 'Lâmina Carmesim' })
    expect(dupSub2.status).toBe(400)

    const pickSub2 = await request(app)
      .post(`/api/v1/me/characters/${vamp.id}/spend-reward`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ kind: 'secondary_subclass', subclass: 'Guardião da Bastilha' })
    expect(pickSub2.status).toBe(200)
    expect(pickSub2.body.secondarySubclass).toBe('Guardião da Bastilha')
    expect(pickSub2.body.subclasses).toEqual({
      primary: 'Lâmina Carmesim',
      secondary: 'Guardião da Bastilha',
    })
    expect(pickSub2.body.pendingRewards.pendingSecondarySubclass).toBe(false)

    // Bônus passivos inteiros de outras espécies: Anão G3 (+1 CA), Feérico G3 (+3 Mana), Humano G1 (+1 Vontade) & G3 (+1 mentor)
    const dwarf = await upsertCharacter(pEmail, {
      name: 'Thorin',
      species: 'Anão',
      characterClass: 'Guerreiro',
      level: 0,
      hp: { current: 16, max: 16 },
      vitals: { caBaseRoll: 10 },
    })
    const dwarf14 = applyLevelUpRewardsToCharacter(dwarf, 0, 14)
    expect(dwarf14.vitals?.caBaseRoll).toBe(10)
    expect(dwarf14.vitals?.caBaseBonus).toBe(1)
    expect(dwarf14.vitals?.caValue).toBe(6)
    expect(dwarf14.unlockedSpeciesTraitTiers).toEqual([1, 2, 3])
    expect(getSpeciesTraitsForCharacter('Anão')).toHaveLength(4)

    const fae = await upsertCharacter(pEmail, {
      name: 'Oberon',
      species: 'Feérico',
      characterClass: 'Arcanista',
      level: 0,
      hp: { current: 12, max: 12 },
      mana: { current: 10, max: 10 },
    })
    const fae14 = applyLevelUpRewardsToCharacter(fae, 0, 14)
    expect(fae14.mana?.max).toBe(13)

    const human = await upsertCharacter(pEmail, {
      name: 'Beatriz',
      species: 'Humano',
      characterClass: 'Erudito',
      level: 0,
      hp: { current: 12, max: 12 },
      will: { current: 5, max: 5 },
      identity: {
        patrons: [],
        craftFamilies: ['Saúde e Herbalismo'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Saúde e Herbalismo',
            craftKey: 'alquimista',
            craftName: 'Alquimista',
            competenceKey: 'medicina',
            role: 'primary',
            specialtyLevel: 0,
            knowledgePoints: 0,
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
    })
    const human14 = await upsertCharacter(pEmail, applyLevelUpRewardsToCharacter(human, 0, 14))
    expect(human14.will?.max).toBe(6)
    const trained = await trainCharacterSpecialtyWithMentor({
      email: pEmail,
      characterId: human14.id,
      craftKey: 'alquimista',
      mentorName: 'Mestre Corvus',
      action: 'knowledge',
      knowledgeDelta: 2,
    })
    // 2 pontos base + 1 bônus Humano Grau 3 (Adaptação de Veterano) = 3 pontos
    expect(trained.specialization.knowledgePoints).toBe(3)
  })

  it('4. Combate por Rounds em Fases (6 jogadores + Boss): área, Defender=floor(dano/2), Rebater+contra-ataque, bloqueio com 0 reações e recarga ao virar round', async () => {
    expect(computeMaxEnemyReactions('common', 6)).toBe(1)
    expect(computeMaxEnemyReactions('elite', 6)).toBe(2)
    expect(computeMaxEnemyReactions('mini_boss', 6)).toBe(3)
    expect(computeMaxEnemyReactions('boss', 6)).toBe(3)
    expect(computeMaxEnemyReactions('boss', 6, 1)).toBe(4)
    expect(computeDefendedDamage(7)).toBe(3)
    expect(computeDefendedDamage(1)).toBe(0)
    expect(Number.isInteger(computeDefendedDamage(9))).toBe(true)

    const session = await createScheduledSession({
      title: 'Cerco ao Dragão de Valdombra',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })

    // 6 jogadores sentados à mesa
    const players: Array<{ email: string; token: string; charId: string; name: string }> = []
    for (let i = 1; i <= 6; i++) {
      const email = `heroi${i}.f2@ci.local`
      const name = `Herói ${i}`
      const token = signDevToken(email, name, 'player').accessToken
      await ensureProfile(email, name, 'player')
      const char = await upsertCharacter(email, {
        name,
        species: 'Humano',
        characterClass: 'Guerreiro',
        level: 4,
        hp: { current: 24, max: 24 },
        balanceStats: { forca: 6, armasBrancas: 5 },
        vitals: { caBaseRoll: 12 },
      })
      players.push({ email, token, charId: char.id, name })
    }

    await updateScheduledSession(session.id, {
      status: 'open',
      presence: players.map((p) => ({
        email: p.email,
        displayName: p.name,
        confirmedAt: new Date().toISOString(),
      })),
      seats: players.map((p) => ({
        email: p.email,
        displayName: p.name,
        characterId: p.charId,
        characterName: p.name,
        joinedAt: new Date().toISOString(),
      })),
    })
    await ensureHandoutForScheduledSession(session.id)

    // Cria Boss com Fase 2 na cena
    const bossEntity = await createEntity({
      kind: 'monster',
      name: 'Senhor das Cinzas',
      description: 'Boss ancestral com duas fases.',
      visibility: 'published',
      hp: 80,
      mana: 20,
      defense: 12,
      threatLevel: 'boss',
      phasesCount: 2,
      phase2Summary: 'Forma flamejante final.',
    })
    const added = await addSceneThreat(session.id, bossEntity.id, {
      email: gmEmail,
      role: 'narrator',
    })
    expect(added.ok).toBe(true)
    const threatId = added.ok ? (added.handout.sceneThreats?.[0]?.id ?? '') : ''
    expect(threatId).toBeTruthy()

    // Inicia combate por rounds em fases (Round 1, threat_phase, Boss com 3 reações para 6 jogadores)
    const startRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/start`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ initialPhase: 'threat_phase' })
    expect(startRes.status).toBe(201)
    expect(startRes.body.phasedCombat.round).toBe(1)
    expect(startRes.body.phasedCombat.phase).toBe('threat_phase')
    expect(startRes.body.phasedCombat.playerOrder).toHaveLength(6)
    expect(startRes.body.phasedCombat.threatReactions[threatId]).toMatchObject({ current: 3, max: 3, tier: 'boss' })

    // Fase da Ameaça: Ataque em Área acerta múltiplos jogadores (todos os 6)
    const areaRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/threat-attack`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        threatId,
        mode: 'area',
        attackLabel: 'Sopro das Cinzas',
        attackRoll: 18,
        attackBonus: 4,
        damageBase: 4,
        applyDamageNow: true,
      })
    expect(areaRes.status).toBe(200)
    expect(areaRes.body.batch.targets).toHaveLength(6)
    expect(getCharacter(players[0]!.email, players[0]!.charId)?.hp.current).toBe(20)
    expect(getCharacter(players[5]!.email, players[5]!.charId)?.hp.current).toBe(20)

    // Encerra Fase da Ameaça -> entra na Fase dos Jogadores (Herói 1)
    const endThreatRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/end-threat-phase`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({})
    expect(endThreatRes.status).toBe(200)
    expect(endThreatRes.body.phasedCombat.phase).toBe('players_phase')
    expect(endThreatRes.body.phasedCombat.activePlayerIndex).toBe(0)

    // Herói 1 rola acerto -> entra em Aguardando Reação (sem vazar e-mails privados dos jogadores)
    const p1Atk = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/attack-roll`)
      .set('Authorization', `Bearer ${players[0]!.token}`)
      .send({ targetThreatId: threatId, weaponName: 'Espada Longa', hitRoll: 15, hitBonus: 2 })
    expect(p1Atk.status).toBe(201)
    expect(p1Atk.body.pendingAttack.status).toBe('awaiting_reaction')
    expect(p1Atk.body.pendingAttack.attackerEmail).toBeUndefined()
    expect(p1Atk.body.phasedCombat.playerOrder.every((slot: Record<string, unknown>) => !('email' in slot))).toBe(true)

    const liveForPlayer = await request(app)
      .get(`/api/v1/content/sessions/${session.id}/live-state`)
      .set('Authorization', `Bearer ${players[1]!.token}`)
    expect(liveForPlayer.status).toBe(200)
    expect(liveForPlayer.body.liveBrief?.phasedCombat?.pendingAttack?.attackerEmail).toBeUndefined()
    expect(
      (liveForPlayer.body.liveBrief?.phasedCombat?.playerOrder ?? []).every(
        (slot: Record<string, unknown>) => !('email' in slot),
      ),
    ).toBe(true)

    // Narrador escolhe DEFENDER (sucesso: 18 >= 17) -> gasta 1 reação (3 -> 2) e marca damageHalf=true
    const defendRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/resolve-reaction`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'defend', reactionRoll: 16, reactionBonus: 2, autoSuccess: true })
    expect(defendRes.status).toBe(200)
    expect(defendRes.body.pendingAttack.status).toBe('ready_for_damage')
    expect(defendRes.body.pendingAttack.damageHalf).toBe(true)
    expect(defendRes.body.phasedCombat.threatReactions[threatId].current).toBe(2)

    // Narrador aplica dano ímpar (7) -> Defender aplica Math.floor(7 / 2) = 3 (inteiro!)
    // Jogador não pode forjar rawDamage arbitrário: servidor calcula pela ficha/arma/habilidade
    const p1Dmg = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/roll-damage`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ rawDamage: 7, skillName: 'Estocada' })
    expect(p1Dmg.status).toBe(200)
    expect(p1Dmg.body.finalDamage).toBe(3)
    expect(Number.isInteger(p1Dmg.body.finalDamage)).toBe(true)

    // Herói 1 conclui sua vez -> passa para Herói 2
    const p1End = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/end-player-turn`)
      .set('Authorization', `Bearer ${players[0]!.token}`)
      .send({})
    expect(p1End.status).toBe(200)
    expect(p1End.body.roundCompleted).toBe(false)
    expect(p1End.body.phasedCombat.activePlayerIndex).toBe(1)

    // Herói 2 ataca -> Narrador escolhe REBATER (sucesso) -> contra-ataque imediato causa 5 de dano em Herói 2!
    const hpP2Before = getCharacter(players[1]!.email, players[1]!.charId)!.hp.current
    const p2Atk = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/attack-roll`)
      .set('Authorization', `Bearer ${players[1]!.token}`)
      .send({ targetThreatId: threatId, weaponName: 'Machado', hitRoll: 13, hitBonus: 1 })
    expect(p2Atk.status).toBe(201)

    const counterRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/resolve-reaction`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'counter', reactionRoll: 17, reactionBonus: 2, counterDamage: 5, autoSuccess: true })
    expect(counterRes.status).toBe(200)
    expect(counterRes.body.pendingAttack.status).toBe('negated')
    expect(counterRes.body.pendingAttack.counterAttack?.damage).toBe(5)
    expect(getCharacter(players[1]!.email, players[1]!.charId)!.hp.current).toBe(hpP2Before - 5)
    expect(counterRes.body.phasedCombat.threatReactions[threatId].current).toBe(1)

    // Conclui vez do Herói 2 -> Herói 3 gasta última reação com Desviar (1 -> 0)
    await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/end-player-turn`)
      .set('Authorization', `Bearer ${players[1]!.token}`)
      .send({})
    await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/attack-roll`)
      .set('Authorization', `Bearer ${players[2]!.token}`)
      .send({ targetThreatId: threatId, hitRoll: 12, hitBonus: 2 })
    const dodgeRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/resolve-reaction`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'dodge', reactionRoll: 18, reactionBonus: 0, autoSuccess: true })
    expect(dodgeRes.status).toBe(200)
    expect(dodgeRes.body.phasedCombat.threatReactions[threatId].current).toBe(0)

    await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/end-player-turn`)
      .set('Authorization', `Bearer ${players[2]!.token}`)
      .send({})

    // Herói 4 ataca com 0 reações restantes -> tentativa de reagir (dodge/defend/counter) bloqueada com 409!
    await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/attack-roll`)
      .set('Authorization', `Bearer ${players[3]!.token}`)
      .send({ targetThreatId: threatId, hitRoll: 15, hitBonus: 2 })
    const noReactBlocked = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/resolve-reaction`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'dodge', reactionRoll: 19, reactionBonus: 2 })
    expect(noReactBlocked.status).toBe(409)

    // Aceitar o golpe continua funcionando com 0 reações
    const acceptRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/combat/resolve-reaction`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ decision: 'accept' })
    expect(acceptRes.status).toBe(200)
    expect(acceptRes.body.pendingAttack.status).toBe('ready_for_damage')

    // Conclui turnos dos Heróis 4, 5 e 6 -> Round 1 encerra, vai para Round 2 (threat_phase) e RECARREGA reações (0 -> 3)
    await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/end-player-turn`)
      .set('Authorization', `Bearer ${players[3]!.token}`)
      .send({})
    await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/end-player-turn`)
      .set('Authorization', `Bearer ${players[4]!.token}`)
      .send({})
    const wrapRes = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/combat/end-player-turn`)
      .set('Authorization', `Bearer ${players[5]!.token}`)
      .send({})
    expect(wrapRes.status).toBe(200)
    expect(wrapRes.body.roundCompleted).toBe(true)
    expect(wrapRes.body.phasedCombat.round).toBe(2)
    expect(wrapRes.body.phasedCombat.phase).toBe('threat_phase')
    expect(wrapRes.body.phasedCombat.threatReactions[threatId]).toMatchObject({ current: 3, max: 3 })

    // Ativar Fase 2 do Boss soma +1 Reação máxima e atual automaticamente (3 -> 4)
    const phase2Res = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/threats/${threatId}/phase-2`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({})
    expect(phase2Res.status).toBe(200)
    expect(phase2Res.body.handout.phasedCombat.threatReactions[threatId]).toMatchObject({ current: 4, max: 4 })
  })

  it('5. Condições Persistentes: Descanso Curto/Longo não limpa + bloqueio de remoção manual + remoção validada por Habilidade de Aliado, Consumível e NPC Especialista', async () => {
    expect(isPersistentCondition({ conditionKey: 'envenenado' })).toBe(true)
    expect(isPersistentCondition({ conditionKey: 'sangrando' })).toBe(true)
    expect(isPersistentCondition({ conditionKey: 'amaldicoado' })).toBe(true)
    expect(isPersistentCondition({ conditionKey: 'caido' })).toBe(false)

    const session = await createScheduledSession({
      title: 'Santuário da Purificação',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })

    const targetEmail = 'paciente.f2@ci.local'
    const healerEmail = 'curandeiro.f2@ci.local'
    const targetToken = signDevToken(targetEmail, 'Paciente', 'player').accessToken
    const healerToken = signDevToken(healerEmail, 'Curandeiro', 'player').accessToken

    await ensureProfile(targetEmail, 'Paciente', 'player')
    await ensureProfile(healerEmail, 'Curandeiro', 'player')
    await creditCoins(targetEmail, 'silver', 30, 'Bolsa inicial')

    const patient = await upsertCharacter(targetEmail, {
      name: 'Aldric',
      species: 'Humano',
      characterClass: 'Guerreiro',
      level: 3,
      hp: { current: 8, max: 20 },
      mana: { current: 2, max: 10 },
      will: { current: 2, max: 6 },
      inventory: [
        {
          id: 'antidote-1',
          name: 'Antídoto de Beladona',
          description: 'Remove veneno do organismo.',
          category: 'elixir',
          rarity: 'comum',
          weightKg: 0.2,
          quantity: 2,
          removesConditions: ['envenenado'],
        },
      ],
    })

    const healer = await upsertCharacter(healerEmail, {
      name: 'Frei Mateus',
      species: 'Humano',
      characterClass: 'Sacerdote',
      level: 3,
      hp: { current: 16, max: 16 },
      createdSkills: [
        {
          ...makeSkill('skill-estancar', 'Sutura Consagrada', 'player'),
          removesConditions: ['sangrando'],
        },
      ],
    })

    await updateScheduledSession(session.id, {
      status: 'open',
      presence: [
        { email: targetEmail, displayName: 'Paciente', confirmedAt: new Date().toISOString() },
        { email: healerEmail, displayName: 'Curandeiro', confirmedAt: new Date().toISOString() },
      ],
      seats: [
        { email: targetEmail, displayName: 'Paciente', characterId: patient.id, characterName: patient.name, joinedAt: new Date().toISOString() },
        { email: healerEmail, displayName: 'Curandeiro', characterId: healer.id, characterName: healer.name, joinedAt: new Date().toISOString() },
      ],
    })
    await ensureHandoutForScheduledSession(session.id)

    // Aplica 3 condições persistentes (Envenenado, Sangrando, Amaldiçoado) + 1 estado momentâneo (Caído)
    const condVeneno = await applyConditionToCharacter({
      email: targetEmail,
      characterId: patient.id,
      conditionKey: 'envenenado',
      name: 'Envenenado',
      persistent: true,
      actorEmail: gmEmail,
      sessionId: session.id,
    })
    const condSangue = await applyConditionToCharacter({
      email: targetEmail,
      characterId: patient.id,
      conditionKey: 'sangrando',
      name: 'Sangrando',
      persistent: true,
      actorEmail: gmEmail,
      sessionId: session.id,
    })
    const condMaldicao = await applyConditionToCharacter({
      email: targetEmail,
      characterId: patient.id,
      conditionKey: 'amaldicoado',
      name: 'Amaldiçoado',
      persistent: true,
      actorEmail: gmEmail,
      sessionId: session.id,
    })
    const condCaido = await applyConditionToCharacter({
      email: targetEmail,
      characterId: patient.id,
      conditionKey: 'caido',
      name: 'Caído',
      persistent: false,
      actorEmail: gmEmail,
      sessionId: session.id,
    })

    // Descanso Curto NÃO remove condições persistentes e emite mensagem exata no log
    const shortRest = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/rest`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ mode: 'short', characterIds: [patient.id] })
    expect(shortRest.status).toBe(200)
    expect(shortRest.body.persistedLogs).toEqual(
      expect.arrayContaining([
        'Aldric descansou, mas permanece Envenenado — requer habilidade de aliado, consumível ou atendimento de NPC',
        'Aldric descansou, mas permanece Sangrando — requer habilidade de aliado, consumível ou atendimento de NPC',
        'Aldric descansou, mas permanece Amaldiçoado — requer habilidade de aliado, consumível ou atendimento de NPC',
      ]),
    )
    expect(getCharacter(targetEmail, patient.id)!.effects?.filter((e) => e.persistent)).toHaveLength(3)

    // Descanso Longo TAMBÉM NÃO remove condições persistentes (mas recupera HP/Mana)
    const longRest = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/rest`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ mode: 'long', characterIds: [patient.id] })
    expect(longRest.status).toBe(200)
    const afterLong = getCharacter(targetEmail, patient.id)!
    expect(afterLong.hp.current).toBe(afterLong.hp.max)
    expect(afterLong.effects?.filter((e) => e.persistent)).toHaveLength(3)

    // Remoção manual direta é bloqueada (403 no DELETE; 403 no scene_physical para persistente)
    const manualDelete = await request(app)
      .delete(`/api/v1/me/characters/${patient.id}/conditions/${condVeneno.effect.id}`)
      .set('Authorization', `Bearer ${targetToken}`)
    expect(manualDelete.status).toBe(403)

    const fakePhysical = await request(app)
      .post(`/api/v1/me/characters/${patient.id}/remove-condition`)
      .set('Authorization', `Bearer ${targetToken}`)
      .send({ conditionId: condVeneno.effect.id, method: 'scene_physical' })
    expect(fakePhysical.status).toBe(403)

    // Estado momentâneo (Caído) pode ser removido via scene_physical
    const okPhysical = await request(app)
      .post(`/api/v1/me/characters/${patient.id}/remove-condition`)
      .set('Authorization', `Bearer ${targetToken}`)
      .send({ conditionId: condCaido.effect.id, method: 'scene_physical' })
    expect(okPhysical.status).toBe(200)

    // Caminho 1 — Habilidade de Aliado remove Sangrando
    const allyCure = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/treat-ally`)
      .set('Authorization', `Bearer ${healerToken}`)
      .send({
        targetCharacterId: patient.id,
        conditionId: condSangue.effect.id,
        method: 'ally_skill',
        skillId: 'skill-estancar',
      })
    expect(allyCure.status).toBe(200)
    expect(allyCure.body.removed).toHaveLength(1)
    expect(getCharacter(targetEmail, patient.id)!.effects?.some((e) => e.id === condSangue.effect.id)).toBe(false)

    // Caminho 2 — Consumível compatível remove Envenenado e desconta 1 unidade (2 -> 1)
    const itemCure = await request(app)
      .post(`/api/v1/me/characters/${patient.id}/remove-condition`)
      .set('Authorization', `Bearer ${targetToken}`)
      .send({
        conditionId: condVeneno.effect.id,
        method: 'consumable',
        itemId: 'antidote-1',
      })
    expect(itemCure.status).toBe(200)
    expect(itemCure.body.consumedItemName).toBe('Antídoto de Beladona')
    const afterItem = getCharacter(targetEmail, patient.id)!
    expect(afterItem.effects?.some((e) => e.id === condVeneno.effect.id)).toBe(false)
    expect(afterItem.inventory?.find((i) => i.id === 'antidote-1')?.quantity).toBe(1)

    // Caminho 3 — Atendimento por NPC habilitado (tarifa configurada de 10 prata) remove Amaldiçoado
    const carer = await createEntity({
      kind: 'npc',
      name: 'Irmã Beatrix',
      description: 'Curadora habilitada na prova.',
      visibility: 'draft',
      ownerEmail: gmEmail,
      extraMetadata: {
        careEnabled: 'sim',
        careSpecialty: 'Purificação e exorcismo',
        careConditions: 'amaldicoado',
        careTariffCompletaAmount: '10',
        careTariffCompletaCoin: 'silver',
      },
    })
    const quote = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care/options`)
      .query({ characterId: patient.id, npcId: carer.id, careType: 'completa', conditionIds: condMaldicao.effect.id })
      .set('Authorization', `Bearer ${gmToken}`)
    expect(quote.status).toBe(200)
    const npcCure = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/npc-care`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: patient.id,
        npcId: carer.id,
        careType: 'completa',
        conditionIds: [condMaldicao.effect.id],
        quoteVersion: quote.body.quote.quoteVersion,
        operationId: 'npc-care-beatrix-maldicao',
      })
    expect(npcCure.status).toBe(200)
    expect(npcCure.body.removed).toHaveLength(1)
    expect(getCharacter(targetEmail, patient.id)!.effects ?? []).toHaveLength(0)
    expect(getCourtWallet(targetEmail).silver).toBe(20)
  })
})
