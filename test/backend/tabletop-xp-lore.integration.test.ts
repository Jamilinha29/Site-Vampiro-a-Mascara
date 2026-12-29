import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import {
  createScheduledSession,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import {
  creditCoins,
  getCourtWallet,
  listCourtLedger,
  requestFriend,
  resetCourtForTests,
} from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import {
  listNotificationsForUser,
  listSentNotices,
  resetNoticesForTests,
} from '../../backend/src/services/notificationStore.js'
import { listOperationsFor, resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import {
  applyCharacterXp,
  ensureProfile,
  getCharacter,
  listCharacterRevisions,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { xpRequiredToAdvance } from '../../backend/src/services/progressionRules.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'

const PLAYER_EMAIL = 'tabletop.player@ci.local'
const NARRATOR_EMAIL = 'narrador.tabletop@ci.local'

describe('Blocos 3, 4 e 5 — Curva Linear de XP, Limites de Lore e Atualização Presencial Sem Sessão', () => {
  let playerToken: string
  let narratorToken: string

  beforeEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetIdempotencyStoreForTests()
    resetOperationsForTests()
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetNoticesForTests()
    resetReferenceCatalogForTests()
    resetRulesForTests()
    playerToken = `Bearer ${signDevToken(PLAYER_EMAIL, 'Jogadora Mesa', 'player').accessToken}`
    narratorToken = `Bearer ${signDevToken(NARRATOR_EMAIL, 'Mestre Valdombra', 'narrator').accessToken}`
  })

  it('Bloco 4: aplica regra linear (+25 XP por nível) a partir do nível 0 em todos os cenários obrigatórios', async () => {
    expect(xpRequiredToAdvance(0)).toBe(25)
    expect(xpRequiredToAdvance(1)).toBe(50)
    expect(xpRequiredToAdvance(2)).toBe(75)
    expect(xpRequiredToAdvance(19)).toBe(500)
    expect(xpRequiredToAdvance(20)).toBe(0)

    const scenarios = [
      { grant: 25, level: 1, current: 0, toNext: 50, total: 25 },
      { grant: 40, level: 1, current: 15, toNext: 50, total: 40 },
      { grant: 80, level: 2, current: 5, toNext: 75, total: 80 },
      { grant: 150, level: 3, current: 0, toNext: 100, total: 150 },
    ] as const

    for (const sc of scenarios) {
      const ch = await upsertCharacter(PLAYER_EMAIL, {
        name: `Novato +${sc.grant}`,
        species: 'Mortal',
        characterClass: 'Assassino',
        level: 0,
        isPrimary: false,
        hp: { current: 10, max: 10 },
        // Mesmo que venha um toNext legado/errado (ex.: 100), applyCharacterXp deve recalcular para 25!
        xp: { current: 0, toNext: 100, total: 0 },
      })
      expect(ch.xp?.toNext).toBe(25)
      const after = await applyCharacterXp(PLAYER_EMAIL, ch.id, sc.grant)
      expect(after?.level).toBe(sc.level)
      expect(after?.xp).toEqual({ current: sc.current, toNext: sc.toNext, total: sc.total })
    }
  })

  it('Bloco 3: valida loreSummary (3 linhas / 150 chars) e lore (26 linhas / 2200 chars) preservando fichas legadas', async () => {
    const legacyLongLore = 'Memórias antigas de Valdombra em 1242. '.repeat(90) // > 2200 chars
    const ch = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Valthor Legado',
      species: 'Outras espécies · Licantropo · Hereditário',
      characterClass: 'Assassino',
      level: 0,
      isPrimary: true,
      hp: { current: 10, max: 10 },
      identity: {
        lore: legacyLongLore,
        loreSummary: null,
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
    })

    // Leitura preserva lore legada integralmente (> 2200 chars)
    const getRes = await request(app).get('/api/v1/me/profile').set('Authorization', playerToken)
    expect(getRes.status).toBe(200)
    const fetched = getRes.body.characters.find((c: { id: string }) => c.id === ch.id)
    expect(fetched.identity.lore.length).toBeGreaterThan(2200)

    // Rejeita loreSummary > 3 linhas
    const badSummaryLines = await request(app)
      .patch(`/api/v1/me/characters/${ch.id}`)
      .set('Authorization', playerToken)
      .send({ identityPatch: { loreSummary: 'L1\nL2\nL3\nL4' } })
    expect(badSummaryLines.status).toBe(400)

    // Rejeita loreSummary > 150 chars
    const badSummaryChars = await request(app)
      .patch(`/api/v1/me/characters/${ch.id}`)
      .set('Authorization', playerToken)
      .send({ identityPatch: { loreSummary: 'x'.repeat(151) } })
    expect(badSummaryChars.status).toBe(400)

    // Rejeita nova lore > 2200 chars ou > 26 linhas
    const badLore = await request(app)
      .patch(`/api/v1/me/characters/${ch.id}`)
      .set('Authorization', playerToken)
      .send({ identityPatch: { lore: 'z'.repeat(2201) } })
    expect(badLore.status).toBe(400)

    // Aceita atualizar apenas loreSummary sem perder a lore legada
    const okSummary = await request(app)
      .patch(`/api/v1/me/characters/${ch.id}`)
      .set('Authorization', playerToken)
      .send({
        identityPatch: {
          loreSummary: 'Assassino licantropo das vielas de Valdombra.',
        },
      })
    expect(okSummary.status).toBe(200)
    expect(okSummary.body.identity.loreSummary).toBe('Assassino licantropo das vielas de Valdombra.')
    expect(okSummary.body.identity.lore).toBe(legacyLongLore)
  })

  it('Bloco 5: bloqueia autoedição do jogador, permite encaminhar ficha já aprovada e aplica atualização parcial pelo mestre sem sessionId com idempotência, auditoria e extrato', async () => {
    const ch = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Valthor Presencial',
      species: 'Outras espécies · Licantropo · Hereditário',
      characterClass: 'Assassino',
      level: 0,
      approval: 'approved',
      isPrimary: true,
      hp: { current: 12, max: 12 },
      will: { current: 4, max: 4 },
      xp: { current: 0, toNext: 25, total: 0 },
      balanceStats: { forca: 2, destreza: 3, esportes: 2, humanidade: 7 },
      inventory: [
        {
          id: 'potion-1',
          name: 'Poção de Cura',
          category: 'elixir',
          rarity: 'comum',
          quantity: 3,
          weightKg: 0.2,
        },
      ],
      identity: {
        craftFamilies: ['Erudição e Escrita'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Erudição e Escrita',
            craftKey: 'escriba',
            craftName: 'Escriba arcano',
            competenceKey: 'academicos',
            role: 'primary',
            specialtyLevel: 0,
            knowledgePoints: 0,
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
    })
    await creditCoins(PLAYER_EMAIL, 'silver', 10, 'Reserva inicial', { characterId: ch.id })

    // 1. Jogador segue bloqueado de editar atributos/XP diretamente (PATCH e POST /xp)
    const blockedPatch = await request(app)
      .patch(`/api/v1/me/characters/${ch.id}`)
      .set('Authorization', playerToken)
      .send({ balanceStats: { forca: 5 } })
    expect(blockedPatch.status).toBe(403)

    const blockedXp = await request(app)
      .post(`/api/v1/me/characters/${ch.id}/xp`)
      .set('Authorization', playerToken)
      .send({ amount: 25 })
    expect(blockedXp.status).toBe(403)
    expect(blockedXp.body.error.message).toContain('ficha presencial')

    // 2. Jogador encaminha ficha já aprovada ao mestre com nota da sessão presencial
    const submitRes = await request(app)
      .post(`/api/v1/me/characters/${ch.id}/submit`)
      .set('Authorization', playerToken)
      .send({ note: 'Mesa de sábado: ganhei +80 XP, +1 Destreza, 1 adaga e 2 moedas de ouro.' })
    expect(submitRes.status).toBe(200)
    expect(submitRes.body.approval).toBe('submitted')
    expect(submitRes.body.pendingUpdateRequest).toContain('Mesa de sábado')

    // Narrador recebe notificação direcionada (também via GET /api/v1/notifications) sem vazar no mural público
    const narratorNotifsRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', narratorToken)
    expect(narratorNotifsRes.status).toBe(200)
    expect(
      narratorNotifsRes.body.some((n: { title: string }) => n.title.includes('Valthor Presencial')),
    ).toBe(true)
    expect(listSentNotices().some((n) => n.title.includes('Valthor Presencial'))).toBe(false)

    // Narrador fora da corte/mesa continua bloqueado por canInspectPlayer (403)
    const blockedRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ xpGain: 25 })
    expect(blockedRes.status).toBe(403)

    // Vincula mestre e jogador na corte (sem nenhuma sessão criada no sistema)
    await requestFriend(NARRATOR_EMAIL, PLAYER_EMAIL, true)

    // 3. Mestre lista revisões e vê pedido pendente + carteira
    const reviewsRes = await request(app)
      .get('/api/v1/admin/chronicle/character-reviews')
      .set('Authorization', narratorToken)
    expect(reviewsRes.status).toBe(200)
    const reviewRow = reviewsRes.body.find((r: { characterId: string }) => r.characterId === ch.id)
    expect(reviewRow).toBeTruthy()
    expect(reviewRow.pendingUpdateRequest).toContain('Mesa de sábado')
    expect(reviewRow.wallet.silver).toBe(10)

    // 4. Conflito 409 com expectedRevision desatualizada
    const staleRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ expectedRevision: 999, xpGain: 25 })
    expect(staleRes.status).toBe(409)

    // 4b. Validação atômica de tier de ofício: Nível 2 de ofício exige personagem Nível 3+ (não pode mutar XP se rejeitar!)
    const invalidTierRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({
        xpGain: 80,
        craftEvolutions: [{ craftKey: 'escriba', targetLevel: 2 }],
      })
    expect(invalidTierRes.status).toBe(400)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.level).toBe(0)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.xp?.total).toBe(0)

    // 5. Atualização parcial oficial pelo mestre SEM sessionId
    const opId = 'mesa-presencial-2026-12-27-01'
    const currentRev = getCharacter(PLAYER_EMAIL, ch.id)?.sheetRevision ?? 0
    const updatePayload = {
      operationId: opId,
      expectedRevision: currentRev,
      xpGain: 80,
      attributes: { destreza: 4 },
      specialties: { furtividade: ['Sombra Imóvel'] },
      craftEvolutions: [
        { craftKey: 'escriba', targetLevel: 1, knowledgeDelta: 3, unlockRecipeName: 'Pergaminho de Selo' },
      ],
      skillAdditions: [
        {
          name: 'Passo Fantasma',
          die: '1d8',
          attribute: 'Destreza',
          attributeMod: 4,
          howItWorks: 'Move-se sem emitir som por 1 turno.',
          resourceName: 'Usos por Cena',
          maxCharges: 2,
          currentCharges: 2,
        },
      ],
      inventoryAdditions: [
        {
          name: 'Adaga Rúnica',
          category: 'weapon',
          rarity: 'incomum',
          quantity: 1,
          weightKg: 0.4,
          equipped: true,
          durabilityMax: 12,
          durabilityCurrent: 12,
          statsLabel: '1d6+1',
        },
      ],
      inventoryRemovals: [{ itemId: 'potion-1', quantity: 1 }],
      currencyAdjustments: [
        { coin: 'gold', action: 'credit', amount: 2, reason: 'Recompensa do contrato' },
        { coin: 'silver', action: 'debit', amount: 4, reason: 'Estalagem' },
      ],
      vitals: { caValue: 14 },
      identityUpdates: { faith: 'Irmandade da Noite', loreSummary: 'Lobo das vielas de Valdombra.' },
      favorAdditions: [{ churchName: 'Abadia de São Vitor', objective: 'Recuperar o cálice perdido', difficulty: 'Alta' }],
      note: 'Sessão presencial #12 aplicada.',
    }

    const applyRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send(updatePayload)
    expect(applyRes.status).toBe(200)

    const updated = applyRes.body.character
    // XP linear: 0 -> 1 (25) -> 2 (50) => 5 / 75 XP, total 80
    expect(updated.level).toBe(2)
    expect(updated.xp).toEqual({ current: 5, toNext: 75, total: 80 })
    // Atualização parcial: destreza foi para 4, forca (2) e esportes (2) intocados!
    expect(updated.balanceStats.destreza).toBe(4)
    expect(updated.balanceStats.forca).toBe(2)
    expect(updated.balanceStats.esportes).toBe(2)
    expect(updated.balanceStats.humanidade).toBe(7)
    // Especialidade, habilidade, vitais.caValue, identidade e favores aplicados
    expect(updated.identity.specialties.furtividade).toContain('Sombra Imóvel')
    expect(updated.identity.faith).toBe('Irmandade da Noite')
    expect(updated.identity.loreSummary).toBe('Lobo das vielas de Valdombra.')
    expect(updated.vitals.caValue).toBe(14)
    expect(updated.createdSkills.some((s: { name: string }) => s.name === 'Passo Fantasma')).toBe(true)
    expect(updated.churchFavors.some((f: { churchName: string }) => f.churchName === 'Abadia de São Vitor')).toBe(true)
    expect(updated.history[0].title).toBe('Atualização de ficha presencial pelo mestre')
    // Ofício evoluído para nível 1 (Aprendiz) + pontos de conhecimento + receita desbloqueada
    const craft = updated.identity.craftSpecializations.find((s: { craftKey: string }) => s.craftKey === 'escriba')
    expect(craft.specialtyLevel).toBe(1)
    expect(craft.knowledgePoints).toBeGreaterThanOrEqual(4)
    expect(craft.unlockedRecipes).toContain('Pergaminho de Selo')
    // Inventário: Adaga adicionada (equipada, durab 12/12), Poção reduzida de 3 -> 2
    const dagger = updated.inventory.find((i: { name: string }) => i.name === 'Adaga Rúnica')
    expect(dagger).toBeTruthy()
    expect(dagger.equipped).toBe(true)
    expect(dagger.durability).toEqual({ current: 12, max: 12 })
    expect(updated.inventory.find((i: { id: string }) => i.id === 'potion-1')?.quantity).toBe(2)
    // Aprovação volta para approved e pendingUpdateRequest limpo
    expect(updated.approval).toBe('approved')
    expect(updated.pendingUpdateRequest).toBeNull()

    // Moedas & ExtratoCarteira
    const wallet = getCourtWallet(PLAYER_EMAIL, ch.id)
    expect(wallet.gold).toBe(2)
    expect(wallet.silver).toBe(6)
    const ledger = listCourtLedger(PLAYER_EMAIL)
    expect(ledger.some((e) => e.label.includes('Recompensa do contrato'))).toBe(true)
    expect(ledger.some((e) => e.label.includes('Estalagem'))).toBe(true)

    // RevisoesPersonagem + AuditoriaOperacoes + notificação ao jogador
    const revisions = listCharacterRevisions(PLAYER_EMAIL, ch.id)
    expect(revisions.length).toBeGreaterThanOrEqual(2)
    const ops = listOperationsFor(PLAYER_EMAIL, { email: NARRATOR_EMAIL, role: 'narrator' })
    expect(ops.some((o) => o.kind === 'adjustment' && o.summary.includes('Atualização presencial'))).toBe(true)
    const playerNotifs = listNotificationsForUser(PLAYER_EMAIL, undefined, 'player')
    expect(playerNotifs.some((n) => n.title.includes('Ficha atualizada: Valthor Presencial'))).toBe(true)

    // 6. Replay idempotente com mesmo operationId não duplica XP, moedas nem itens!
    const replayRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send(updatePayload)
    expect(replayRes.status).toBe(200)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.xp?.total).toBe(80)
    expect(getCourtWallet(PLAYER_EMAIL, ch.id).gold).toBe(2)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.inventory?.find((i) => i.id === 'potion-1')?.quantity).toBe(2)
  })

  it('Separação Presencial × Ao Vivo: bloqueia solicitação e atualização presencial com 409 Conflict em mesa online aberta, preservando 100% as ações ao vivo no sistema', async () => {
    const ch = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Lyra Online',
      species: 'Mortal',
      characterClass: 'Cavaleiro',
      level: 0,
      approval: 'approved',
      isPrimary: true,
      hp: { current: 14, max: 14 },
      xp: { current: 0, toNext: 25, total: 0 },
      balanceStats: { forca: 2, destreza: 2, esportes: 1 },
    })
    await requestFriend(NARRATOR_EMAIL, PLAYER_EMAIL, true)

    // Abre uma sessão online ao vivo e senta o personagem
    const session = await createScheduledSession(
      {
        title: 'Cerco de Morvain (Ao Vivo)',
        scheduledAt: new Date(Date.now() - 5_000).toISOString(),
        narratorEmail: NARRATOR_EMAIL,
        chronicleName: 'Beladona',
        modalidade: 'online',
      },
      { email: NARRATOR_EMAIL, displayName: 'Mestre Valdombra', role: 'narrator' },
    )
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email: PLAYER_EMAIL,
          displayName: 'Jogadora Mesa',
          characterId: ch.id,
          characterName: ch.name,
          joinedAt: new Date().toISOString(),
          mode: 'player',
        },
      ],
    })

    // 1. Jogador NÃO pode solicitar atualização presencial enquanto está na mesa online aberta (409 Conflict)
    const blockedSubmit = await request(app)
      .post(`/api/v1/me/characters/${ch.id}/submit`)
      .set('Authorization', playerToken)
      .send({ note: 'Tentativa presencial durante mesa ao vivo' })
    expect(blockedSubmit.status).toBe(409)

    // 2. Mestre NÃO pode aplicar atualização presencial manual enquanto está na mesa online aberta (409 Conflict)
    const blockedMasterUpdate = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ xpGain: 25, attributes: { forca: 3 } })
    expect(blockedMasterUpdate.status).toBe(409)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.xp?.total ?? 0).toBe(0)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.balanceStats?.forca).toBe(2)

    // 3. Listagem de revisões sinaliza isActiveInTable = true
    const reviewsRes = await request(app)
      .get('/api/v1/admin/chronicle/character-reviews')
      .set('Authorization', narratorToken)
    expect(reviewsRes.status).toBe(200)
    const row = reviewsRes.body.find((r: { characterId: string }) => r.characterId === ch.id)
    expect(row?.isActiveInTable).toBe(true)
    expect(row?.activeTableSessionId).toBe(session.id)

    // 4. Fluxo normal ao vivo no sistema (concessão na mesa + jogador gastando recompensa de nível) continua 100% funcional!
    const liveXpRes = await request(app)
      .post('/api/v1/admin/chronicle/award-xp')
      .set('Authorization', narratorToken)
      .send({
        sessionId: session.id,
        participantDisplayName: 'Jogadora Mesa',
        characterId: ch.id,
        amount: 25,
      })
    expect(liveXpRes.status).toBe(200)
    const afterLiveXp = getCharacter(PLAYER_EMAIL, ch.id)
    expect(afterLiveXp?.level).toBe(1)
    expect((afterLiveXp?.pendingRewards?.aptitudePoints ?? 0)).toBeGreaterThanOrEqual(1)

    const spendRes = await request(app)
      .post(`/api/v1/me/characters/${ch.id}/spend-reward`)
      .set('Authorization', playerToken)
      .send({ kind: 'aptitude', aptitudeKey: 'esportes' })
    expect(spendRes.status).toBe(200)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.balanceStats?.esportes).toBe(2)

    // 5. Ao encerrar a mesa online, o fluxo presencial volta a funcionar normalmente (200)
    await updateScheduledSession(session.id, { status: 'closed' })
    const okSubmitAfterClose = await request(app)
      .post(`/api/v1/me/characters/${ch.id}/submit`)
      .set('Authorization', playerToken)
      .send({ note: 'Pós-sessão presencial seguinte' })
    expect(okSubmitAfterClose.status).toBe(200)
    expect(okSubmitAfterClose.body.approval).toBe('submitted')

    const okMasterAfterClose = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ xpGain: 50, note: 'Atualização presencial pós-mesa' })
    expect(okMasterAfterClose.status).toBe(200)
    expect(okMasterAfterClose.body.character.level).toBe(2)
  })

  it('Atomicidade, limites de lore e cobertura dos demais blocos de apply-sheet-update (nível direto, subclasses, traços, cargas/equipado, favores, condições e óbito)', async () => {
    const ch = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Kaelen Presencial',
      species: 'Outras espécies · Elfo · Silvestre',
      characterClass: 'Guerreiro',
      level: 1,
      approval: 'approved',
      isPrimary: true,
      hp: { current: 16, max: 16 },
      xp: { current: 10, toNext: 50, total: 35 },
      balanceStats: { forca: 3, destreza: 2, armasBrancas: 2, humanidade: 10 },
      createdSkills: [
        {
          id: 'sk-1',
          name: 'Corte Silvestre',
          die: '1d8',
          attribute: 'Destreza',
          attributeMod: 2,
          howItWorks: 'Golpe rápido.',
          maxCharges: 3,
          currentCharges: 3,
          origin: 'player',
        },
        {
          id: 'sk-rm',
          name: 'Técnica Antiga',
          die: '1d6',
          attribute: 'Força',
          attributeMod: 1,
          howItWorks: 'Substituída.',
          origin: 'gm',
        },
      ],
      inventory: [
        {
          id: 'sword-1',
          name: 'Lâmina Élfica',
          category: 'weapon',
          rarity: 'incomum',
          quantity: 1,
          weightKg: 1.2,
          equipped: false,
        },
      ],
      churchFavors: [
        {
          id: 'fav-1',
          churchName: 'Ordem da Floresta',
          objective: 'Proteger a clareira',
          difficulty: 'Média',
          status: 'open',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'fav-rm',
          churchName: 'Capela Velha',
          objective: 'Entregar missiva',
          difficulty: 'Baixa',
          status: 'open',
          createdAt: new Date().toISOString(),
        },
      ],
    })
    await requestFriend(NARRATOR_EMAIL, PLAYER_EMAIL, true)
    await creditCoins(PLAYER_EMAIL, 'silver', 5, 'Saldo inicial Kaelen', ch.id)

    // 1. Rejeita xpGain + level simultâneos com 400 sem alterar XP nem nível
    const bothXpAndLevel = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ xpGain: 50, level: 4 })
    expect(bothXpAndLevel.status).toBe(400)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.level).toBe(1)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.xp?.total).toBe(35)

    // 2. Pré-validação atômica de aptidão inválida: NÃO pode mutar XP nem moedas se aptitudes tiver chave inexistente!
    const invalidApt = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({
        xpGain: 50,
        currencyAdjustments: [{ coin: 'gold', action: 'credit', amount: 3 }],
        aptitudes: { aptidaoInventadaInexistente: 3 },
      })
    expect(invalidApt.status).toBe(400)
    expect(getCharacter(PLAYER_EMAIL, ch.id)?.xp?.total).toBe(35)
    expect(getCourtWallet(PLAYER_EMAIL, ch.id).gold).toBe(0)

    // 3. Valida limites de loreSummary (3 linhas / 150 chars) e lore (26 linhas / 2200 chars) no apply-sheet-update
    const overLoreLines = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({
        identityUpdates: {
          loreSummary: 'Linha 1\nLinha 2\nLinha 3\nLinha 4',
        },
      })
    expect(overLoreLines.status).toBe(400)

    // 4. Aplica ajuste direto de nível, subclasses I/II, traços desbloqueados, skillUpdates/Removals, inventoryUpdates, favorUpdates/Removals e condições
    const fullSyncRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({
        level: 5,
        subclass: 'Mestre de Armas',
        secondarySubclass: 'Guardião',
        specialties: { armasBrancas: ['Lâminas Élficas'] },
        unlockedSpeciesTraitTiers: [1, 2],
        skillUpdates: [{ id: 'sk-1', currentCharges: 1, maxCharges: 4 }],
        skillRemovals: ['sk-rm'],
        inventoryUpdates: [{ itemId: 'sword-1', equipped: true, durabilityCurrent: 9, durabilityMax: 12 }],
        favorUpdates: [{ id: 'fav-1', status: 'settled' }],
        favorRemovals: ['fav-rm'],
        conditions: [{ action: 'add', name: 'Foco Silvestre', effectText: '+1 em Percepção', remainingTurns: 3 }],
        identityUpdates: {
          loreSummary: 'Guardião élfico das matas de Valdombra.',
          lore: 'Serviu nas fronteiras antigas antes de jurar proteger o vale.',
        },
      })
    expect(fullSyncRes.status).toBe(200)
    const synced = fullSyncRes.body.character
    expect(synced.level).toBe(5)
    expect(synced.xp.toNext).toBe(150) // (5 + 1) * 25
    expect(synced.subclass).toBe('Mestre de Armas')
    expect(synced.secondarySubclass).toBe('Guardião')
    expect(synced.identity.specialties.armasBrancas).toEqual(['Lâminas Élficas'])
    expect(synced.unlockedSpeciesTraitTiers).toEqual([1, 2])
    expect(synced.createdSkills.find((s: { id: string }) => s.id === 'sk-rm')).toBeUndefined()
    expect(synced.createdSkills.find((s: { id: string }) => s.id === 'sk-1')?.currentCharges).toBe(1)
    expect(synced.createdSkills.find((s: { id: string }) => s.id === 'sk-1')?.maxCharges).toBe(4)
    const sword = synced.inventory.find((i: { id: string }) => i.id === 'sword-1')
    expect(sword?.equipped).toBe(true)
    expect(sword?.durability).toEqual({ current: 9, max: 12 })
    expect(synced.churchFavors.find((f: { id: string }) => f.id === 'fav-rm')).toBeUndefined()
    expect(synced.churchFavors.find((f: { id: string }) => f.id === 'fav-1')?.status).toBe('settled')
    expect(synced.effects.some((e: { name: string }) => e.name === 'Foco Silvestre')).toBe(true)

    // 5. Personagem falecido (deceased) bloqueia apply-sheet-update com 409 Conflict
    await upsertCharacter(PLAYER_EMAIL, { ...synced, id: ch.id, deceased: true })
    const deceasedRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${ch.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ note: 'Tentativa em personagem morto' })
    expect(deceasedRes.status).toBe(409)
  })

  it('Level-up por XP e por ajuste direto de nível restauram vitais ao máximo, aplicam recompensas da tabela e ack-review-note limpa a nota do mestre', async () => {
    // 1. Subida de nível por XP: personagem ferido e com Mana/Vontade/Essência gastos recebe restauração total + ganhos de nível
    const fae = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Sylphira Ferida',
      species: 'Outras espécies · Feérico · Fada do Outro Lado',
      characterClass: 'Arcanista',
      level: 0,
      approval: 'approved',
      isPrimary: true,
      hp: { current: 2, max: 12 },
      mana: { current: 1, max: 10 },
      will: { current: 1, max: 5 },
      dreamEssence: { current: 2, max: 10 },
      xp: { current: 0, toNext: 25, total: 0 },
      balanceStats: { vigor: 2, inteligencia: 3 },
      vitals: { hpDie: '1d8', hpRoll: 6, manaDie: '1d10', manaRoll: 7, locked: true },
    })
    await requestFriend(NARRATOR_EMAIL, PLAYER_EMAIL, true)

    // 75 XP no nível 0 -> sobe Nv. 0 -> 1 (25) -> 2 (50) = Nv. 2 com 0 / 75 XP
    const xpLevelRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${fae.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ xpGain: 75, note: 'Parabéns pela sessão presencial!' })
    expect(xpLevelRes.status).toBe(200)
    const afterXp = xpLevelRes.body.character
    expect(afterXp.level).toBe(2)
    expect(afterXp.hp.max).toBeGreaterThan(12)
    expect(afterXp.hp.current).toBe(afterXp.hp.max) // Restauração total de HP!
    expect(afterXp.mana.max).toBeGreaterThan(10)
    expect(afterXp.mana.current).toBe(afterXp.mana.max) // Restauração total de Mana/Glamour!
    expect(afterXp.will.current).toBe(afterXp.will.max) // Restauração total de Força de Vontade!
    expect(afterXp.dreamEssence.current).toBe(afterXp.dreamEssence.max) // Restauração total de Essência!
    expect(afterXp.pendingRewards.aptitudePoints).toBe(1) // Nv. 1 ímpar => +1 Aptidão
    expect(afterXp.unlockedSpeciesTraitTiers).toContain(1) // Nv. 1 => Traço Grau 1
    expect(afterXp.reviewNote).toBe('Parabéns pela sessão presencial!')

    // 2. Jogador visualiza a ficha -> POST /me/characters/:id/ack-review-note limpa a nota do mestre
    const ackRes = await request(app)
      .post(`/api/v1/me/characters/${fae.id}/ack-review-note`)
      .set('Authorization', playerToken)
    expect(ackRes.status).toBe(200)
    expect(ackRes.body).toEqual({ ok: true, reviewNote: null })
    expect(getCharacter(PLAYER_EMAIL, fae.id)?.reviewNote).toBeNull()

    // 3. Ajuste direto de nível (sem XP): Nv. 2 -> Nv. 5 com personagem novamente ferido também aplica HP/Mana, restauração total e recompensas (Nv. 3 = +1 Apt +1 Atr; Nv. 5 = +1 Apt + 1ª Subclasse)
    await upsertCharacter(PLAYER_EMAIL, {
      ...getCharacter(PLAYER_EMAIL, fae.id)!,
      id: fae.id,
      hp: { current: 3, max: afterXp.hp.max },
      mana: { current: 2, max: afterXp.mana.max },
      will: { current: 1, max: afterXp.will.max },
      dreamEssence: { current: 1, max: afterXp.dreamEssence.max },
    })
    const directRes = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(PLAYER_EMAIL)}/${fae.id}/apply-sheet-update`)
      .set('Authorization', narratorToken)
      .send({ level: 5 })
    expect(directRes.status).toBe(200)
    const afterDirect = directRes.body.character
    expect(afterDirect.level).toBe(5)
    expect(afterDirect.xp.toNext).toBe(150) // (5 + 1) * 25
    expect(afterDirect.hp.max).toBeGreaterThan(afterXp.hp.max)
    expect(afterDirect.hp.current).toBe(afterDirect.hp.max) // Restauração total de HP!
    expect(afterDirect.mana.max).toBeGreaterThan(afterXp.mana.max)
    expect(afterDirect.mana.current).toBe(afterDirect.mana.max) // Restauração total de Mana!
    expect(afterDirect.will.current).toBe(afterDirect.will.max) // Restauração total de Vontade!
    expect(afterDirect.dreamEssence.current).toBe(afterDirect.dreamEssence.max) // Restauração total de Essência!
    // Recompensas acumuladas dos níveis 1, 3 e 5 (sem duplicar Nv. 1 já resgatado!): 3 aptidões + 1 atributo (Nv. 3) + 1ª subclasse (Nv. 5)
    expect(afterDirect.pendingRewards.aptitudePoints).toBe(3)
    expect(afterDirect.pendingRewards.attributePoints).toBe(1)
    expect(afterDirect.pendingRewards.pendingPrimarySubclass).toBe(true)
    expect(afterDirect.claimedRewardLevels).toEqual([1, 2, 3, 4, 5])
  })

  it('Unicidade case-insensitive de displayName (bloqueia Jamili/jamili duplicado, permite jamili1/jamili2) e gráfico ADM inclui todos os cadastrados (inclusive com 0 fichas)', async () => {
    const adminToken = `Bearer ${signDevToken('admin@ci.local', 'Mestre Supremo', 'admin').accessToken}`

    // 1. Primeiro cadastro "Jamili" aceito
    const reg1 = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Jamili',
      email: 'jamili.a@ci.local',
      password: 'SenhaForte123',
      termsAccepted: true,
    })
    expect(reg1.status).toBe(201)

    // 2. Tentativas duplicadas variando maiúsculas/minúsculas/espaços são bloqueadas com 409
    for (const dupName of ['jamili', 'JAMILI', '  Jamili  ']) {
      const dupRes = await request(app).post('/api/v1/auth/register').send({
        displayName: dupName,
        email: `dup.${dupName.trim().toLowerCase()}@ci.local`,
        password: 'SenhaForte123',
        termsAccepted: true,
      })
      expect(dupRes.status).toBe(409)
    }

    // 3. Variantes com sufixo numérico (jamili1, Jamili2) são permitidas normalmente
    const reg2 = await request(app).post('/api/v1/auth/register').send({
      displayName: 'jamili1',
      email: 'jamili.b@ci.local',
      password: 'SenhaForte123',
      termsAccepted: true,
    })
    expect(reg2.status).toBe(201)

    const reg3 = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Jamili2',
      email: 'jamili.c@ci.local',
      password: 'SenhaForte123',
      termsAccepted: true,
    })
    expect(reg3.status).toBe(201)

    // 4. Edição de perfil também bloqueia colisão case-insensitive, mas permite a própria conta mudar capitalização
    const tokB = `Bearer ${signDevToken('jamili.b@ci.local', 'jamili1', 'player').accessToken}`
    const renameCollision = await request(app)
      .patch('/api/v1/me/profile/settings')
      .set('Authorization', tokB)
      .send({ displayName: 'JAMILI' })
    expect(renameCollision.status).toBe(409)

    const renameSelfCase = await request(app)
      .patch('/api/v1/me/profile/settings')
      .set('Authorization', tokB)
      .send({ displayName: 'Jamili1' })
    expect(renameSelfCase.status).toBe(200)
    expect(renameSelfCase.body.displayName).toBe('Jamili1')

    // 5. Auto-provisionamento (ex.: OAuth) desambigua automaticamente sem duplicar
    const oauthProfile = await ensureProfile('jamili.oauth@ci.local', 'Jamili', 'player')
    expect(oauthProfile.displayName).toBe('Jamili3')

    // 6. Gráfico de pizza do ADM inclui TODOS os 4 jogadores cadastrados (2 com ficha + 2 sem ficha)
    await upsertCharacter('jamili.a@ci.local', {
      name: 'Vampira A',
      species: 'Vampiro',
      level: 1,
      isPrimary: true,
      hp: { current: 14, max: 14 },
    })
    await upsertCharacter('jamili.b@ci.local', {
      name: 'Caçadora B',
      species: 'Mortal',
      level: 1,
      isPrimary: true,
      hp: { current: 14, max: 14 },
    })

    const pieRes = await request(app)
      .get('/api/v1/admin/chronicle/analytics/player-characters')
      .set('Authorization', adminToken)
    expect(pieRes.status).toBe(200)
    expect(pieRes.body).toHaveLength(4)
    const names = pieRes.body.map((r: { label: string }) => r.label)
    expect(names).toEqual(expect.arrayContaining(['Jamili', 'Jamili1', 'Jamili2', 'Jamili3']))
    const zeroRows = pieRes.body.filter((r: { count: number }) => r.count === 0)
    expect(zeroRows).toHaveLength(2)
    expect(pieRes.body.every((r: { id?: string }) => Boolean(r.id))).toBe(true)
  })
})
