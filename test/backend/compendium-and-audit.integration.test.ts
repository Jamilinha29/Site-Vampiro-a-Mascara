import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../../backend/src/index.js'
import { resetEntitiesForTests, resetSessionsForTests } from '../../backend/src/services/sessionsAndCatalogStore.js'
import { COMPENDIUM_SCREENS, COMPENDIUM_SEED_ENTRIES } from '../../backend/src/services/compendiumSeed.js'
import { ensureProfile, getProfile, resetProfilesForTests } from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { writeRules } from '../../backend/src/services/campaignRulesConfig.js'
import { resolveResourceProfile } from '../../frontend/src/lib/characterSheetKind.js'
import {
  extractSheetRows,
  parseMultilineCsv,
  parseSingleKindCsv,
} from '../../frontend/src/lib/compendiumWorkbookParser.js'

function devToken(email: string) {
  return `dev-${Buffer.from(email).toString('base64url')}`
}

describe('Beladona Compendium medieval seed, spreadsheet parser, relic linking & live table state', () => {
  let tmpDir: string | null = null

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beladona-comp-'))
    process.env.BELADONA_DATA_DIR = tmpDir
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetReferenceCatalogForTests()
    writeRules({
      maxLevel: 10,
      subclassLevel: 5,
      secondarySubclassLevel: 7,
      startingXp: 0,
      shopBudgetCopper: 0,
      version: 1,
      era: 'medieval',
      allowEpochDependent: false,
      allowLevelZero: false,
      enabledOptionalGroups: [],
    })
  })

  afterEach(() => {
    delete process.env.BELADONA_DATA_DIR
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
    tmpDir = null
  })

  it('exposes clean medieval compendium seed without modern/naval terms and parses multi-line CSV', async () => {
    expect(COMPENDIUM_SEED_ENTRIES).toHaveLength(397)
    expect(COMPENDIUM_SCREENS).toHaveLength(28)

    const forbiddenKeys = new Set([
      'computadores',
      'armasFogo',
      'conducao',
      'impressor',
      'carpinteiro_naval',
      'piloto_naval',
      'veleiro',
      'marinheiro',
      'estivador',
      'barqueiro',
      'navegacao',
      'navegacao_maritima',
      'pilotagem_fluvial',
      'embarcacao',
      'fera_baixo_escalao',
    ])
    expect(COMPENDIUM_SEED_ENTRIES.some((e) => e.itemKey && forbiddenKeys.has(e.itemKey))).toBe(false)

    const counts = {
      attribute: COMPENDIUM_SEED_ENTRIES.filter((e) => e.kind === 'attribute').length,
      ability: COMPENDIUM_SEED_ENTRIES.filter((e) => e.kind === 'ability').length,
      craft: COMPENDIUM_SEED_ENTRIES.filter((e) => e.kind === 'craft').length,
      resource: COMPENDIUM_SEED_ENTRIES.filter((e) => e.kind === 'resource').length,
      condition: COMPENDIUM_SEED_ENTRIES.filter((e) => e.kind === 'condition').length,
    }
    expect(counts).toEqual({
      attribute: 9,
      ability: 78,
      craft: 130,
      resource: 68,
      condition: 112,
    })

    // Jogador não recebe includeProposed. Narrador autenticado ainda vê o conjunto medieval completo.
    const medievalRes = await request(app).get('/api/v1/catalog/compendium?includeProposed=1').expect(200)
    expect(medievalRes.body.attributes).toHaveLength(9)
    expect(medievalRes.body.abilities.length).toBeLessThanOrEqual(73)
    expect(medievalRes.body.screens).toHaveLength(28)
    const narratorTok = devToken('narrador.comp@ci.local')
    await ensureProfile('narrador.comp@ci.local', 'Narrador Compêndio', 'narrator')
    const narratorRes = await request(app)
      .get('/api/v1/catalog/compendium?includeProposed=1')
      .set('Authorization', `Bearer ${narratorTok}`)
      .expect(200)
    expect(narratorRes.body.abilities).toHaveLength(73)
    expect(narratorRes.body.crafts).toHaveLength(116)
    expect(narratorRes.body.resources).toHaveLength(68)
    expect(narratorRes.body.conditions).toHaveLength(112)

    // Enabling era='todas' exposes all 78 abilities and 130 crafts
    writeRules({
      maxLevel: 10,
      subclassLevel: 5,
      secondarySubclassLevel: 7,
      startingXp: 0,
      shopBudgetCopper: 0,
      version: 2,
      era: 'todas',
      allowEpochDependent: false,
    })
    const fullRes = await request(app)
      .get('/api/v1/catalog/compendium?includeProposed=1')
      .set('Authorization', `Bearer ${narratorTok}`)
      .expect(200)
    expect(fullRes.body.abilities).toHaveLength(78)
    expect(fullRes.body.crafts).toHaveLength(130)

    // RFC-4180 multi-line quoted CSV parsing
    const csv = [
      'chave;nome;grupo;descricao;status',
      'ferreiro;Ferreiro;metalurgia;"Forja espadas,\nlanças e armaduras.";ativo',
    ].join('\n')
    const parsedRows = parseMultilineCsv(csv)
    expect(parsedRows).toHaveLength(2)
    expect(parsedRows[1][1]).toBe('Ferreiro')
    expect(parsedRows[1][3]).toContain('Forja espadas,\nlanças')
    const kindParsed = parseSingleKindCsv('craft', 'compendium', csv)
    expect(kindParsed.rows[0].itemKey).toBe('ferreiro')
    expect(kindParsed.rows[0].name).toBe('Ferreiro')

    await ensureProfile('admin.comp@ci.local', 'Admin Compêndio', 'admin')
    const adminTok = devToken('admin.comp@ci.local')
    const previewRes = await request(app)
      .post('/api/v1/admin/reference/import-workbook')
      .set('Authorization', `Bearer ${adminTok}`)
      .send({
        preview: true,
        sheets: {
          oficios: [
            {
              itemKey: 'armeiro_real',
              name: 'Armeiro Real',
              groupName: 'armaria',
              description: 'Mestre das armaduras da coroa.',
              status: 'approved',
            },
          ],
        },
      })
      .expect(200)
    expect(previewRes.body.preview).toBe(true)
    expect(previewRes.body.added).toBe(1)

    // Parser v13: pula linhas de título/subtítulo/vazia (cabeçalho na linha 4), preserva famílias de Ofícios,
    // mapeia Religiões (Branca→luz / Negra→trevas), Habilidades vinculadas à Aptidão e NPCs + Arquétipos
    const faithGrid = [
      ['CATÁLOGO UNIFICADO VALDOMBRA 1242'],
      ['Religiões e Cultos — Versão 13'],
      [''],
      ['Alinhamento', 'Religião', 'Divindade', 'Poder', 'Região', 'Perfil', 'Descrição'],
      ['Branca', 'Ordem do Sol', 'Sol Invictus', 'Chama Sagrada', 'Valdombra', 'Devotos', 'Culto luminoso.'],
      ['Negra', 'Culto da Cinza', 'Noctis', 'Sombras', 'Criptas', 'Ocultistas', 'Ritos noturnos.'],
    ]
    const parsedFaith = extractSheetRows(faithGrid, 'faith', 'Religiões')
    expect(parsedFaith.sheets.faith).toHaveLength(2)
    expect(parsedFaith.sheets.faith[0]).toMatchObject({ name: 'Ordem do Sol', faithPath: 'luz' })
    expect(parsedFaith.sheets.faith[1]).toMatchObject({ name: 'Culto da Cinza', faithPath: 'trevas' })

    const npcGrid = [
      ['CATÁLOGO UNIFICADO — NPCS'],
      ['Personagens de campanha e arquétipos'],
      [''],
      ['NPC', 'Facção', 'Função', 'Região', 'Descrição'],
      ['Conde Vencel', 'Corte', 'Regente', 'Buda', 'Nobre antigo da cidadela.'],
      [''],
      ['CLASSIFICAÇÃO E ARQUÉTIPOS DE NPCS'],
      ['Arquétipo', 'Classificação', 'Função', 'Comportamento', 'Descrição'],
      ['Guarda da Muralha', 'Militar', 'Sentinela', 'Vigilante', 'Patrulha os portões noturnos.'],
    ]
    const parsedNpcs = extractSheetRows(npcGrid, 'npc', 'NPCs')
    expect(parsedNpcs.sheets.npc).toHaveLength(2)
    expect(parsedNpcs.sheets.npc[0].metadata?.npcSection).toBe('campanha')
    expect(parsedNpcs.sheets.npc[1]).toMatchObject({
      name: 'Guarda da Muralha',
      groupName: 'Militar',
      metadata: expect.objectContaining({ npcSection: 'arquetipo' }),
    })

    const craftGrid = [
      ['CATÁLOGO UNIFICADO — OFÍCIOS'],
      ['16 famílias consolidadas'],
      [''],
      ['Ofício', 'Família', 'Competência', 'Descrição'],
      ['Caçador de Feras', 'Campo, Caça e Extração', 'sobrevivencia', 'Rastreia bestas na floresta.'],
    ]
    const parsedCrafts = extractSheetRows(craftGrid, 'craft', 'Ofícios')
    expect(parsedCrafts.sheets.craft[0].groupName).toBe('Campo, Caça e Extração')

    const abilityGrid = [
      ['CATÁLOGO UNIFICADO — HABILIDADES'],
      ['Vinculadas às Aptidões'],
      [''],
      ['Aptidão', 'Habilidade', 'Tipo', 'Dado', 'Requisito', 'Efeito', 'Atributo'],
      ['Armas Brancas', 'Estocada Precisa', 'Especialidade', 'd10', 'Armas Brancas 1', 'Perfura frestas da armadura.', 'Destreza'],
    ]
    const parsedAbilities = extractSheetRows(abilityGrid, 'ability', 'Habilidades e Especialidades')
    expect(parsedAbilities.sheets.ability[0]).toMatchObject({
      name: 'Estocada Precisa',
      parentKey: 'armas_brancas',
      status: 'specialty',
      metadata: expect.objectContaining({ aptitudeName: 'Armas Brancas', die: 'd10', suggestedAttribute: 'Destreza' }),
    })

    // Sync via API HTTP grava Equipamentos (com categorias Relíquia e Magia) e mantém fallback de leitura em /reference/magic e /reference/relic
    const syncRes = await request(app)
      .post('/api/v1/admin/reference/import-workbook')
      .set('Authorization', `Bearer ${adminTok}`)
      .send({
        preview: false,
        syncMode: 'sync',
        sheets: {
          Equipamentos: [
            { name: 'Orbe das Chamas', groupName: 'Magia', description: 'Foco arcano.', metadata: { category: 'Magia' } },
            { name: 'Coroa de Ferro', groupName: 'Relíquia', description: 'Relíquia ancestral.', metadata: { category: 'Relíquia' } },
          ],
          'Clãs Vampíricos': [
            { name: 'Lasombra', groupName: 'Alto Clã', description: 'Mestres das sombras.', metadata: { epithet: 'Guardiões', disciplines: 'Dominação, Tenebrosidade' } },
          ],
        },
      })
      .expect(200)
    expect(syncRes.body.added).toBe(3)
    expect(syncRes.body.syncMode).toBe('sync')

    const legacyMagic = await request(app).get('/api/v1/catalog/reference/magic').expect(200)
    expect(legacyMagic.body.some((r: { name: string }) => r.name === 'Orbe das Chamas')).toBe(true)

    const legacyRelic = await request(app).get('/api/v1/catalog/reference/relic').expect(200)
    expect(legacyRelic.body.some((r: { name: string }) => r.name === 'Coroa de Ferro')).toBe(true)

    const clansRes = await request(app).get('/api/v1/catalog/clans').expect(200)
    expect(clansRes.body).toEqual([
      expect.objectContaining({ name: 'Lasombra', groupName: 'Alto Clã' }),
    ])
  })

  it('supports Feérico Glamour + Essência dos Sonhos, Noble sire validation, and campaign startingXp', async () => {
    const feyProfile = resolveResourceProfile('Outras espécies · Feérico · Sidhe')
    expect(feyProfile.manaLabel).toBe('Glamour')
    expect(feyProfile.showMana).toBe(true)
    expect(feyProfile.showDreamEssence).toBe(true)

    writeRules({
      maxLevel: 10,
      subclassLevel: 5,
      secondarySubclassLevel: 7,
      startingXp: 25,
      shopBudgetCopper: 0,
      version: 2,
      era: 'fantasia_medieval',
    })

    const playerTok = devToken('feerico@ci.local')

    // Nobre without sire must return 400
    await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerTok}`)
      .send({
        name: 'Lorde Sem Sire',
        species: 'Vampiro',
        hp: { current: 10, max: 10 },
        identityPatch: { socialRank: 'Nobre', sire: '' },
      })
      .expect(400)

    const created = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerTok}`)
      .send({
        name: 'Lyra Sidhe',
        species: 'Outras espécies · Feérico · Sidhe',
        hp: { current: 8, max: 8 },
        mana: { current: 7, max: 7 },
        dreamEssence: { current: 6, max: 6 },
        characterClass: 'Místico',
        identityPatch: {
          craftKey: 'ourives',
          craftName: 'Ourives',
          socialRank: 'Nobre',
          sire: 'Rainha Mab',
          specialties: { ocultismo: ['Contratos Feéricos'] },
        },
      })
      .expect(201)

    expect(created.body.xp.current).toBe(25)
    expect(created.body.dreamEssence).toEqual({ current: 6, max: 6 })
    expect(created.body.identity?.craftName).toBe('Ourives')
    expect(created.body.identity?.specialties?.ocultismo).toEqual(['Contratos Feéricos'])
  })

  it('links published archive relics to character inventory and executes item actions', async () => {
    await ensureProfile('mestre.rel@ci.local', 'Mestre Relíquia', 'narrator')
    await ensureProfile('jog.rel@ci.local', 'Jogador Relíquia', 'player')
    const narTok = devToken('mestre.rel@ci.local')
    const playTok = devToken('jog.rel@ci.local')

    const charRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playTok}`)
      .send({
        name: 'Sor Tristan',
        species: 'Mortal',
        hp: { current: 4, max: 12 },
        mana: { current: 5, max: 8 },
      })
      .expect(201)

    const entityRes = await request(app)
      .post('/api/v1/admin/chronicle/entities')
      .set('Authorization', `Bearer ${narTok}`)
      .send({
        kind: 'archive',
        name: 'Cálice de São Lourenço',
        description: 'Relíquia ancestral.',
        archiveCategory: 'relics',
        classification: 'relic',
        rarity: 'ancestral',
        statsText: '+5 HP',
        narratorScope: null,
      })
      .expect(201)

    // Draft relic cannot be linked before publishing (400 ValidationError)
    await request(app)
      .post(`/api/v1/me/characters/${charRes.body.id}/link-archive`)
      .set('Authorization', `Bearer ${playTok}`)
      .send({ entityId: entityRes.body.id })
      .expect(400)

    await request(app)
      .post(`/api/v1/admin/chronicle/entities/${entityRes.body.id}/publish`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    const linkRes = await request(app)
      .post(`/api/v1/me/characters/${charRes.body.id}/link-archive`)
      .set('Authorization', `Bearer ${playTok}`)
      .send({ entityId: entityRes.body.id })
      .expect(201)

    expect(linkRes.body.character.inventory.some((i: { name: string }) => i.name === 'Cálice de São Lourenço')).toBe(true)

    // Duplicate link is rejected cleanly with 409
    await request(app)
      .post(`/api/v1/me/characters/${charRes.body.id}/link-archive`)
      .set('Authorization', `Bearer ${playTok}`)
      .send({ entityId: entityRes.body.id })
      .expect(409)

    // Consuming item requires an open live table where the character is seated
    const linkedItemId = linkRes.body.item.id
    await request(app)
      .post(`/api/v1/me/characters/${charRes.body.id}/items/${linkedItemId}/action`)
      .set('Authorization', `Bearer ${playTok}`)
      .send({ action: 'consume' })
      .expect(403)

    const consumeSess = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narTok}`)
      .send({
        title: 'Mesa do Cálice',
        chronicleName: 'Beladona',
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        listing: 'public',
      })
      .expect(201)
    const consumeAccessCode = consumeSess.body.accessCode as string
    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${consumeSess.body.id}/open`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)
    await request(app)
      .post(`/api/v1/me/sessions/${consumeSess.body.id}/presence`)
      .set('Authorization', `Bearer ${playTok}`)
      .expect(200)
    await request(app)
      .post(`/api/v1/me/sessions/${consumeSess.body.id}/join`)
      .set('Authorization', `Bearer ${playTok}`)
      .send({ accessCode: consumeAccessCode, characterId: charRes.body.id })
      .expect(200)

    // Consume action heals +5 HP and removes single-use item inside open session
    const consumeRes = await request(app)
      .post(`/api/v1/me/characters/${charRes.body.id}/items/${linkedItemId}/action`)
      .set('Authorization', `Bearer ${playTok}`)
      .send({ action: 'consume' })
      .expect(200)

    expect(consumeRes.body.hp.current).toBe(9)
    expect(consumeRes.body.inventory.some((i: { id: string }) => i.id === linkedItemId)).toBe(false)
  })

  it('persists live round/turn across reloads, ticks scene conditions, and expires/pauses on session close', async () => {
    await ensureProfile('narrador.mesa@ci.local', 'Narrador Mesa', 'narrator')
    await ensureProfile('jogador.mesa@ci.local', 'Jogador Mesa', 'player')
    const narTok = devToken('narrador.mesa@ci.local')
    const playTok = devToken('jogador.mesa@ci.local')

    const charRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playTok}`)
      .send({ name: 'Valeria', species: 'Vampiro', hp: { current: 10, max: 10 }, blood: { current: 8, max: 10 } })
      .expect(201)

    const pastIso = new Date(Date.now() - 60_000).toISOString()
    const sessRes = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narTok}`)
      .send({ title: 'Ato da Catedral', chronicleName: 'Beladona', scheduledAt: pastIso, listing: 'public' })
      .expect(201)

    const sessionId = sessRes.body.id as string
    const accessCode = sessRes.body.accessCode as string

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${sessionId}/open`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/presence`)
      .set('Authorization', `Bearer ${playTok}`)
      .expect(200)

    await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/join`)
      .set('Authorization', `Bearer ${playTok}`)
      .send({ accessCode, characterId: charRes.body.id })
      .expect(200)

    // Apply turn-based condition (2 turns) and timed condition (30 min)
    await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sessionId}/conditions`)
      .set('Authorization', `Bearer ${narTok}`)
      .send({
        targetType: 'character',
        targetId: charRes.body.id,
        conditionKey: 'sangrando',
        remainingTurns: 2,
        visibility: 'public',
      })
      .expect(201)

    await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sessionId}/conditions`)
      .set('Authorization', `Bearer ${narTok}`)
      .send({
        targetType: 'character',
        targetId: charRes.body.id,
        conditionKey: 'amaldiçoado',
        name: 'Maldição Lunar',
        durationMinutes: 30,
        visibility: 'public',
      })
      .expect(201)

    // Advance round -> round becomes 2, turn-based condition ticks from 2 -> 1
    const advRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sessionId}/advance-turn`)
      .set('Authorization', `Bearer ${narTok}`)
      .send({ advanceRound: true })
      .expect(200)

    expect(advRes.body.round).toBe(2)

    // Verify round=2 persists on both narrator handout and player live-state
    const handoutRes = await request(app)
      .get(`/api/v1/admin/chronicle/scheduled-sessions/${sessionId}/handout`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)
    expect(handoutRes.body.round).toBe(2)

    const liveRes = await request(app)
      .get(`/api/v1/content/sessions/${sessionId}/live-state`)
      .set('Authorization', `Bearer ${playTok}`)
      .expect(200)
    expect(liveRes.body.liveBrief?.round).toBe(2)
    const bleedEffect = liveRes.body.myEffects?.find((e: { conditionKey?: string }) => e.conditionKey === 'sangrando')
    expect(bleedEffect?.remainingTurns).toBe(1)

    // Close session -> turn-based condition expires, minute-based condition pauses, act recorded in character history
    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    const updatedChar = getProfile('jogador.mesa@ci.local')?.characters.find((c) => c.id === charRes.body.id)
    expect(updatedChar?.effects?.some((e) => e.conditionKey === 'sangrando')).toBe(false)
    const timedEffect = updatedChar?.effects?.find((e) => e.name === 'Maldição Lunar')
    expect(timedEffect?.pausedAt).toBeTruthy()
    expect(updatedChar?.history?.some((h) => h.kind === 'session' && h.sessionId === sessionId)).toBe(true)
  })
})
