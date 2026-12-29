import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../../backend/src/index.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { resetCampaignExtrasForTests } from '../../backend/src/services/campaignBackupsAndSecrets.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetProfilesForTests, upsertCharacter } from '../../backend/src/services/profileStore.js'
import {
  listEffectiveReference,
  mergeReferenceKind,
  resetReferenceCatalogForTests,
} from '../../backend/src/services/compendiumCatalogStore.js'
import { readRules, resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { evaluateSubclassesForCharacter } from '../../backend/src/services/subclassCatalog.js'
import {
  CRAFT_COMPETENCE_NORMALIZATION_MAP as BACKEND_COMP_MAP,
  normalizeCraftCompetenceKey as backendNormalizeComp,
  OFFICIAL_CLASS_PROFILES as BACKEND_CLASSES,
  OFFICIAL_CRAFT_FAMILIES as BACKEND_FAMILIES,
} from '../../backend/src/services/rpgRulesEngine.js'
import {
  CRAFT_COMPETENCE_NORMALIZATION_MAP as FRONTEND_COMP_MAP,
  normalizeCraftCompetenceKey as frontendNormalizeComp,
  OFFICIAL_CLASS_PROFILES as FRONTEND_CLASSES,
  OFFICIAL_CRAFT_FAMILIES as FRONTEND_FAMILIES,
} from '../../frontend/src/lib/rpgRulesEngine.js'
import { extractSheetRows } from '../../frontend/src/lib/compendiumWorkbookParser.js'

const playerToken = `dev-${Buffer.from('valdombra.s1@ci.local').toString('base64url')}`
const adminToken = signDevToken('admin.s1@ci.local', 'Admin S1', 'admin').accessToken

describe('Etapa 1 — Valdombra 1242: Fonte Única de Verdade, Catálogos e Validações', () => {
  beforeEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetProfilesForTests()
    resetReferenceCatalogForTests()
    resetRulesForTests()
    resetCampaignExtrasForTests()
  })

  it('mantém paridade exata entre backend e frontend para as 19 classes, 16 famílias e normalizações', () => {
    expect(BACKEND_CLASSES).toHaveLength(19)
    expect(BACKEND_CLASSES).toEqual(FRONTEND_CLASSES)
    expect(BACKEND_FAMILIES).toHaveLength(16)
    expect(BACKEND_FAMILIES).toEqual(FRONTEND_FAMILIES)
    expect(BACKEND_COMP_MAP).toEqual(FRONTEND_COMP_MAP)

    const byName = new Map(BACKEND_CLASSES.map((c) => [c.className, c]))
    expect(byName.get('Cavaleiro')).toMatchObject({
      type: 'Marcial',
      hpDie: '1d12',
      manaDie: '1d6',
      caDie: '1d10',
      initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
      initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
    })
    expect(byName.get('Berserker')).toMatchObject({ hpDie: '1d12', manaDie: '1d4', caDie: '1d8' })
    expect(byName.get('Duelista')).toMatchObject({
      hpDie: '1d10',
      manaDie: '1d6',
      caDie: '1d8',
      initiativeByClass: { attribute: 'destreza', bonus: 2 },
    })
    expect(byName.get('Exorcista')).toMatchObject({
      type: 'Fé e Ritos',
      hpDie: '1d10',
      manaDie: '1d10',
      caDie: '1d8',
      manaAttribute: 'raciocinio',
      initiativeByClass: { attribute: 'percepcao', bonus: 1 },
    })
    expect(byName.get('Druida')?.manaAttribute).toBe('raciocinio')
    expect(byName.get('Xamã')?.caDie).toBe('1d6')
    expect(byName.get('Runista')).toMatchObject({ hpDie: '1d8', manaDie: '1d12', caDie: '1d6' })
    expect(byName.get('Diplomata')).toMatchObject({ hpDie: '1d6', manaDie: '1d6', caDie: '1d6' })
  })

  it('normaliza todas as 28 competências oficiais de Ofícios na importação (frontend + backend)', async () => {
    const cases: Array<[string, string]> = [
      ['Ofícios artesanais', 'oficios'],
      ['Armas brancas', 'armasBrancas'],
      ['Empatia com animais', 'empatiaAnimais'],
      ['Sobrevivência', 'sobrevivencia'],
      ['Erudição', 'academicos'],
      ['Direito', 'direito'],
      ['Investigação', 'investigacao'],
      ['Liderança', 'lideranca'],
      ['Medicina', 'medicina'],
      ['Ocultismo', 'ocultismo'],
      ['Ocultismo; vigilância', 'ocultismo'],
      ['Prestidigitação', 'prestidigitacao'],
      ['Comércio', 'comercio'],
      ['Diplomacia', 'diplomacia'],
      ['diplomacia_feudal', 'diplomacia'],
      ['História', 'historia'],
      ['Teologia', 'teologia'],
      ['Montaria', 'montaria'],
      ['Astrologia', 'astrologia'],
      ['Bestiário', 'bestiario'],
      ['Inscrição rúnica', 'inscricao_runica'],
      ['Senescalia', 'senescalia'],
      ['História cainita', 'tradicoes_cainitas'],
      ['Vigilância', 'prontidao'],
      ['vigilancia', 'prontidao'],
      ['Performance', 'atuacao'],
      ['performance', 'atuacao'],
      ['instrumentos', 'musica_instrumental'],
      ['cartografia_pratica', 'cartografia'],
      ['engenharia', 'engenharia_medieval'],
      ['mineralogia', 'geologia'],
      ['disfarce_social', 'disfarce'],
    ]

    for (const [raw, expected] of cases) {
      expect(backendNormalizeComp(raw)).toBe(expected)
      expect(frontendNormalizeComp(raw)).toBe(expected)
    }

    const craftGrid = [
      ['Família', 'Ofício', 'Competência', 'Descrição'],
      ['Metalurgia e Armamento', 'Ferreiro', 'Ofícios artesanais', 'Forja armas e ferramentas'],
      ['Sobrenatural e Oculto', 'Vigia Arcano', 'Ocultismo; vigilância', 'Guarda selos'],
      ['Artes e Performance', 'Alaudista', 'instrumentos', 'Toca alaúde na corte'],
      ['Erudição e Escrita', 'Cartógrafo', 'cartografia_pratica', 'Traça mapas'],
    ]
    const parsed = extractSheetRows(craftGrid, 'craft', 'Ofícios')
    expect(parsed.sheets.craft).toHaveLength(4)
    expect(parsed.sheets.craft[0].parentKey).toBe('oficios')
    expect(parsed.sheets.craft[1].parentKey).toBe('ocultismo')
    expect(parsed.sheets.craft[2].parentKey).toBe('musica_instrumental')
    expect(parsed.sheets.craft[3].parentKey).toBe('cartografia')

    await mergeReferenceKind(
      'craft',
      parsed.sheets.craft.map((row) => ({ ...row })),
      'merge',
    )
    const effective = listEffectiveReference('craft')
    expect(effective.find((c) => c.name === 'Vigia Arcano')?.parentKey).toBe('ocultismo')
    expect(effective.find((c) => c.name === 'Alaudista')?.parentKey).toBe('musica_instrumental')
  })

  it('importa colunas Dado HP, Dado Mana, Dado CA, Iniciativa Base e Iniciativa Classe na aba Subclasses', async () => {
    const subGrid = [
      ['Classe', 'Subclasse', 'Tipo', 'Dado HP', 'Dado Mana', 'Dado CA', 'Iniciativa Base', 'Iniciativa Classe', 'Religião'],
      ['Cavaleiro', 'Paladino Solar', 'Marcial', '1d12', '1d6', '1d10', '1d20 + Raciocínio', '1d20 + Raciocínio + 1', 'Qualquer'],
      ['Cavaleiro', 'Guardião de Ferro', 'Marcial', '', '', '', '', '', 'Qualquer'],
    ]
    const parsed = extractSheetRows(subGrid, 'subclass', 'Subclasses')
    expect(parsed.sheets.subclass).toHaveLength(2)
    expect(parsed.sheets.subclass[0].metadata).toMatchObject({
      hpDie: '1d12',
      manaDie: '1d6',
      caDie: '1d10',
      initiativeBase: '1d20 + Raciocínio',
      initiativeClass: '1d20 + Raciocínio + 1',
    })

    await mergeReferenceKind('subclass', parsed.sheets.subclass, 'sync')
    const recs = await evaluateSubclassesForCharacter({ className: 'Cavaleiro', level: 5 })
    const guardian = recs.find((r) => r.name === 'Guardião de Ferro')
    expect(guardian).toMatchObject({
      hpDie: '1d12',
      manaDie: '1d6',
      caDie: '1d10',
      initiativeBase: '1d20 + Raciocínio',
      initiativeClass: '1d20 + Raciocínio + 1',
    })
  })

  it('persiste hpRoll/manaRoll/caBaseRoll separados e rejeita valores fora do dado oficial da classe', async () => {
    // Rejeita hpRoll fora do dado do Bardo (1d6)
    const badHp = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Bardo Inválido',
        species: 'Mortal',
        characterClass: 'Bardo',
        hp: { current: 9, max: 9 },
        vitals: { hpDie: '1d6', hpRoll: 7, manaDie: '1d8', manaRoll: 5, caDie: '1d6', caBaseRoll: 4 },
        balanceStats: { vigor: 2, inteligencia: 2 },
      })
    expect(badHp.status).toBe(400)

    // Rejeita manaRoll fora do dado do Berserker (1d4)
    const badMana = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Berserker Inválido',
        species: 'Mortal',
        characterClass: 'Berserker',
        hp: { current: 12, max: 12 },
        mana: { current: 6, max: 6 },
        vitals: { hpDie: '1d12', hpRoll: 10, manaDie: '1d4', manaRoll: 5, caDie: '1d8', caBaseRoll: 6 },
        balanceStats: { vigor: 2, inteligencia: 1 },
      })
    expect(badMana.status).toBe(400)

    // Rejeita caBaseRoll fora do dado do Cavaleiro (1d10)
    const badCa = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Cavaleiro CA Alta',
        species: 'Vampiros',
        characterClass: 'Cavaleiro',
        hp: { current: 14, max: 14 },
        vitals: { hpDie: '1d12', hpRoll: 12, caDie: '1d10', caBaseRoll: 11 },
        balanceStats: { vigor: 2 },
      })
    expect(badCa.status).toBe(400)

    // 1) Rejeita hpRoll/manaRoll/caBaseRoll enviados manualmente sem token oficial do servidor
    const spoofed = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Bardo Fraudado',
        species: 'Mortal',
        characterClass: 'Bardo',
        hp: { current: 6, max: 6 },
        vitals: { hpDie: '1d6', hpRoll: 6, caDie: '1d6', caBaseRoll: 6 },
        balanceStats: { vigor: 2, inteligencia: 2 },
      })
    expect(spoofed.status).toBe(400)

    // 2) Sorteio único oficial de HP, Mana e CA Base para Elementalista + trava de 1 única rolagem (409 na segunda)
    const rHp = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ vitalKind: 'hp', characterClass: 'Elementalista', species: 'Mortal' })
      .expect(200)
    await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        draftRollToken: rHp.body.draftRollToken,
        vitalKind: 'hp',
        characterClass: 'Elementalista',
        species: 'Mortal',
      })
      .expect(409)

    const rMana = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        draftRollToken: rHp.body.draftRollToken,
        vitalKind: 'mana',
        characterClass: 'Elementalista',
        species: 'Mortal',
      })
      .expect(200)

    const rCa = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        draftRollToken: rMana.body.draftRollToken,
        vitalKind: 'ca',
        characterClass: 'Elementalista',
        species: 'Mortal',
      })
      .expect(200)

    const { hpRoll, manaRoll, caBaseRoll } = rCa.body.rolls
    const expectedCaValue = Math.max(1, Math.floor(caBaseRoll / 2))

    // Rejeita tentativa de adulterar o hpRoll assinado
    await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Adulterado',
        species: 'Mortal',
        characterClass: 'Elementalista',
        hp: { current: 9, max: 9 },
        mana: { current: 9, max: 9 },
        vitals: {
          draftRollToken: rCa.body.draftRollToken,
          hpDie: '1d6',
          hpRoll: hpRoll === 6 ? 5 : 6,
          manaDie: '1d12',
          manaRoll,
          caDie: '1d6',
          caBaseRoll,
        },
        balanceStats: { vigor: 3, inteligencia: 2, forca: 1 },
      })
      .expect(403)

    // Aceita rolagens oficiais assinadas somando Vigor/Inteligência e calcula CA = floor(caBaseRoll / 2)
    const valid = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Magus Valdombra',
        species: 'Mortal',
        characterClass: 'Elementalista',
        hp: { current: hpRoll + 3, max: hpRoll + 3 },
        mana: { current: manaRoll + 2, max: manaRoll + 2 },
        vitals: {
          draftRollToken: rCa.body.draftRollToken,
          hpDie: '1d6',
          hpRoll,
          manaDie: '1d12',
          manaRoll,
          caDie: '1d6',
          caBaseRoll,
          caValue: expectedCaValue,
        },
        balanceStats: { vigor: 3, inteligencia: 2, forca: 1 },
      })
      .expect(201)

    expect(valid.body.vitals).toMatchObject({
      hpDie: '1d6',
      hpRoll,
      manaDie: '1d12',
      manaRoll,
      caDie: '1d6',
      caBaseRoll,
      caValue: expectedCaValue,
      locked: true,
    })
  })

  it('aplica trava rígida de especializações (máx. 2 no total e máx. 1 por ofício ou aptidão distinta)', async () => {
    // 1) Rejeita 2 especializações do MESMO ofício (Metalurgia e Armamento)
    const sameCraft = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Duplo Ferreiro',
        species: 'Mortal',
        characterClass: 'Artífice',
        hp: { current: 8, max: 8 },
        identityPatch: {
          craftFamilies: ['Metalurgia e Armamento', 'Saúde e Herbalismo'],
          craftSpecializations: [
            { oficioOrigemId: 'Metalurgia e Armamento', craftKey: 'ferreiro', craftName: 'Ferreiro' },
            { oficioOrigemId: 'Metalurgia e Armamento', craftKey: 'armeiro', craftName: 'Armeiro' },
          ],
        },
      })
    expect(sameCraft.status).toBe(400)
    expect(sameCraft.body.error?.message).toMatch(/1 especialização por ofício/i)

    // 2) Rejeita 3 especializações mesmo de ofícios distintos
    const threeSpecs = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Tres Oficios',
        species: 'Mortal',
        characterClass: 'Artífice',
        hp: { current: 8, max: 8 },
        identityPatch: {
          craftFamilies: ['Metalurgia e Armamento', 'Saúde e Herbalismo'],
          craftSpecializations: [
            { oficioOrigemId: 'Metalurgia e Armamento', craftKey: 'ferreiro', craftName: 'Ferreiro' },
            { oficioOrigemId: 'Saúde e Herbalismo', craftKey: 'boticario', craftName: 'Boticário' },
            { oficioOrigemId: 'Erudição e Escrita', craftKey: 'escriba', craftName: 'Escriba' },
          ],
        },
      })
    expect(threeSpecs.status).toBe(400)

    // 3) Rejeita especialização fora dos ofícios selecionados na ficha
    const outsider = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Oficio Fora',
        species: 'Mortal',
        characterClass: 'Artífice',
        hp: { current: 8, max: 8 },
        identityPatch: {
          craftFamilies: ['Metalurgia e Armamento'],
          craftSpecializations: [
            { oficioOrigemId: 'Saúde e Herbalismo', craftKey: 'boticario', craftName: 'Boticário' },
          ],
        },
      })
    expect(outsider.status).toBe(400)

    // 4) Rejeita 2 especialidades na MESMA aptidão
    const sameApt = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Mesma Aptidao',
        species: 'Mortal',
        characterClass: 'Ladino',
        hp: { current: 8, max: 8 },
        balanceStats: { labia: 1, prontidao: 1 },
        identityPatch: {
          specialties: { labia: ['Negociação', 'Disfarce social'] },
        },
      })
    expect(sameApt.status).toBe(400)

    // 5) Aceita exatamente 2 especializações de 2 ofícios distintos + 2 especialidades de 2 aptidões distintas
    const okHp = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ vitalKind: 'hp', characterClass: 'Artífice', species: 'Mortal' })
      .expect(200)
    const okCa = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ draftRollToken: okHp.body.draftRollToken, vitalKind: 'ca', characterClass: 'Artífice', species: 'Mortal' })
      .expect(200)
    const ok = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Mestre Artesão',
        species: 'Mortal',
        characterClass: 'Artífice',
        hp: { current: okCa.body.rolls.hpRoll + 2, max: okCa.body.rolls.hpRoll + 2 },
        balanceStats: { vigor: 2, inteligencia: 2, labia: 1, prontidao: 1 },
        vitals: {
          draftRollToken: okCa.body.draftRollToken,
          hpDie: okCa.body.rolls.hpDie,
          hpRoll: okCa.body.rolls.hpRoll,
          caDie: okCa.body.rolls.caDie,
          caBaseRoll: okCa.body.rolls.caBaseRoll,
        },
        identityPatch: {
          craftFamilies: ['Metalurgia e Armamento', 'Saúde e Herbalismo'],
          craftSpecializations: [
            { oficioOrigemId: 'Metalurgia e Armamento', craftKey: 'ferreiro', craftName: 'Ferreiro' },
            { oficioOrigemId: 'Saúde e Herbalismo', craftKey: 'boticario', craftName: 'Boticário' },
          ],
          specialties: { labia: ['Negociação'], prontidao: ['Vigilância'] },
        },
      })
      .expect(201)

    expect(ok.body.identity.craftFamilies).toEqual(['Metalurgia e Armamento', 'Saúde e Herbalismo'])
    expect(ok.body.identity.craftSpecializations).toHaveLength(2)
    expect(ok.body.identity.craftKey).toBe('ferreiro')
    expect(ok.body.identity.craftName).toBe('Ferreiro')
    expect(ok.body.identity.craftSpecializations[0].competenceKey).toBe('oficios')
    expect(ok.body.identity.craftSpecializations[1].competenceKey).toBe('medicina')
  })

  it('configura initiativeRule (by_class padrão e uniform) em /admin/chronicle/rules e preserva fichas legadas', async () => {
    expect(readRules().initiativeRule).toBe('by_class')

    const saved = await request(app)
      .post('/api/v1/admin/chronicle/rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maxLevel: 10,
        subclassLevel: 5,
        secondarySubclassLevel: 7,
        initiativeRule: 'uniform',
        decision: 'keep-existing',
      })
      .expect(200)

    expect(saved.body.rules.initiativeRule).toBe('uniform')

    const comp = await request(app).get('/api/v1/catalog/compendium').expect(200)
    expect(comp.body.rules.initiativeRule).toBe('uniform')
    expect(comp.body.classProfiles).toHaveLength(19)

    // Ficha legada sem hpRoll/caBaseRoll/craftSpecializations continua operando intacta
    const legacy = await upsertCharacter('valdombra.s1@ci.local', {
      name: 'Veterano Antigo',
      species: 'Vampiro',
      level: 3,
      hp: { current: 22, max: 22 },
      vitals: { hpDie: 'D10', caValue: 12, locked: true },
    })
    const patched = await request(app)
      .patch(`/api/v1/me/characters/${legacy.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ name: 'Veterano Renomeado' })
      .expect(200)
    expect(patched.body.hp).toEqual({ current: 22, max: 22 })
    expect(patched.body.vitals.caValue).toBe(12)
  })
})
