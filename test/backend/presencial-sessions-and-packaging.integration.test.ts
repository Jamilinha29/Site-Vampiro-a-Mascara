import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, ensureReady } from '../../backend/src/index.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { hydrateCampaignExtras } from '../../backend/src/services/campaignBackupsAndSecrets.js'
import { resetCreationRollTokensForTests } from '../../backend/src/services/creationRollToken.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetRateLimitsForTests } from '../../backend/src/services/rateLimitStore.js'
import { creditCoins, getCourtWallet } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { recordOperation } from '../../backend/src/services/operationLog.js'
import { getCharacter, publicPlayerId, upsertCharacter } from '../../backend/src/services/profileStore.js'
import { setDeleteAuthUserForTests } from '../../backend/src/services/supabaseAuth.js'
import { setDeleteStoredMediaForTests } from '../../backend/src/services/mediaStorage.js'
import { purchaseItem, remainingStock } from '../../backend/src/services/shopStore.js'
import { resetPendingRefundsForTests } from '../../backend/src/services/shopPurchase.js'
import { resetPresencialResultsForTests } from '../../backend/src/services/presencialResults.js'
import {
  restoreWorkshopOrdersDurable,
  snapshotWorkshopOrders,
  type WorkshopOrder,
} from '../../backend/src/services/workshopOrders.js'

const ADMIN_EMAIL = 'admin.rev@beladona.test'
const NARRATOR_EMAIL = 'narrador.rev@beladona.test'
const PLAYER_EMAIL = 'elvaris@beladona.test'

function authHeader(email: string, name: string) {
  return `Bearer ${signDevToken(email, name).accessToken}`
}

describe('Beladona Revision Integration (R02–R13 & R37–R44)', () => {
  const adminAuth = authHeader(ADMIN_EMAIL, 'Admin Beladona')
  const narratorAuth = authHeader(NARRATOR_EMAIL, 'Narrador Beladona')
  const playerAuth = authHeader(PLAYER_EMAIL, 'Jogador Elvaris')

  beforeEach(async () => {
    await ensureReady()
    resetRateLimitsForTests()
    resetPendingRefundsForTests()
    resetPresencialResultsForTests()
  })

  afterEach(() => {
    setDeleteAuthUserForTests(null)
    setDeleteStoredMediaForTests(null)
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
  })

  it('R01: scripts/pack-clean.mjs --dry-run exclui .env*, dumps, readme_local2.md e artefatos fora da allowlist', async () => {
    const packClean = (await import('../../scripts/pack-clean.mjs')) as {
      isAllowedRelativePath: (relPosix: string) => boolean
      collectFiles: () => string[]
      validateEntries: (entries: string[]) => void
      validateFileContents: (entries: string[]) => void
    }

    const forbiddenSamples = [
      '.env',
      '.env.local',
      '.env.production',
      'backend/.env',
      'frontend/.env.local',
      'dump.sql',
      'backup_prod.sql',
      'valdombra.dump',
      'beladona-backup-2026.json',
      'readme_local2.md',
      'readme_local.md',
      'AGENTS.md',
      'release/pacote-temporario.zip',
      'backend/data/state-profiles.json',
      'node_modules/vitest/index.js',
      'dist/index.js',
      '.git/HEAD',
      '../.env',
      'C:/secret/config.json',
    ]
    for (const sample of forbiddenSamples) {
      expect(packClean.isAllowedRelativePath(sample), `Esperado bloqueado: ${sample}`).toBe(false)
    }

    const allowedSamples = [
      '.env.example',
      'backend/.env.example',
      'frontend/.env.example',
      'package.json',
      'README.md',
      'scripts/pack-clean.mjs',
    ]
    for (const sample of allowedSamples) {
      expect(packClean.isAllowedRelativePath(sample), `Esperado permitido: ${sample}`).toBe(true)
    }

    const collected = packClean.collectFiles()
    expect(() => packClean.validateEntries(collected)).not.toThrow()
    expect(() => packClean.validateFileContents(collected)).not.toThrow()
    expect(collected).toContain('package.json')
    expect(collected).toContain('.env.example')
    expect(collected).toContain('README.md')
    expect(collected.some((f) => /(^|\/)\.env(?!\.example$)/i.test(f))).toBe(false)
    expect(collected.some((f) => /(^|\/)readme_local[^/]*\.md$/i.test(f))).toBe(false)
    expect(collected.some((f) => /\.zip$/i.test(f))).toBe(false)
    expect(collected.some((f) => /\.(?:dump|bak|sqlite|db)$/i.test(f) || /(^|\/)(?:backup|dump)[^/]*\.sql$/i.test(f))).toBe(false)
    expect(collected.some((f) => /^backend\/data\//i.test(f))).toBe(false)

    const stdout = execFileSync(
      process.execPath,
      [path.resolve(process.cwd(), 'scripts/pack-clean.mjs'), '--dry-run'],
      { encoding: 'utf8' },
    )
    expect(stdout).toMatch(
      /\[pack:clean\] Dry-run OK: \d+ arquivos permitidos, 0 arquivos sensíveis, 0 caminhos proibidos, 0 segredos em conteúdo\./,
    )
  })

  it('R06 + R22: pontos de restauração incluem shop e workshopOrders e bloqueiam pontos legados incoerentes', async () => {
    const itemRes = await request(app)
      .post('/api/v1/admin/chronicle/entities')
      .set('Authorization', narratorAuth)
      .send({
        kind: 'consumable',
        name: 'Tônico de Beladona R06',
        description: 'Elixir de teste para coerência econômica.',
        shopCategory: 'consumables',
        priceCopper: 5,
        stockTotal: 5,
      })
    expect(itemRes.status).toBe(201)
    const entityId = itemRes.body.id as string
    await request(app)
      .post(`/api/v1/admin/chronicle/entities/${entityId}/publish`)
      .set('Authorization', narratorAuth)

    const sampleOrder: WorkshopOrder = {
      id: 'wo-r06-1',
      sessionId: 'sess-r06',
      email: PLAYER_EMAIL,
      characterId: 'char-r06',
      characterName: 'Forjador R06',
      artisanType: 'npc',
      artisanName: 'Mestre Ferreiro',
      craftKey: 'ferreiro',
      recipeId: 'rec-r06',
      recipeVersion: 1,
      recipeSnapshot: {
        outputEntityId: entityId,
        outputName: 'Adaga Forjada',
        outputKind: 'equipment',
        rarity: 'comum',
        originalRarityLabel: 'Comum',
        weightKg: 1,
        durabilityMax: 20,
        description: 'Teste R06',
        requiredCrafts: ['ferreiro'],
        requiredMasteryLevel: 1,
        attributeKey: 'forca',
        difficulty: 12,
        failurePolicy: 'consume_materials',
      },
      status: 'in_progress',
      durationMinutes: 30,
      durationMs: 1_800_000,
      elapsedActiveMs: 0,
      activeSinceIso: new Date().toISOString(),
      reservedMaterials: [],
      materialsConsumed: true,
      reservedFee: { coin: 'copper', amount: 10 },
      feeRefunded: false,
      rollOutcome: null,
      cancelPolicy: 'refund_before_ready',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    await restoreWorkshopOrdersDurable([sampleOrder])
    expect(remainingStock(entityId)).toBe(5)
    expect(snapshotWorkshopOrders()).toHaveLength(1)

    const createdRp = await request(app)
      .post('/api/v1/admin/chronicle/restore-points')
      .set('Authorization', adminAuth)
      .send({ name: 'Ponto Econômico R06' })
    expect(createdRp.status).toBe(201)
    expect(createdRp.body.economicCoherent).toBe(true)
    expect(createdRp.body.counts?.workshopOrders).toBe(1)
    expect(typeof createdRp.body.counts?.shopSoldUnits).toBe('number')
    expect(Array.isArray(createdRp.body.coverage?.included)).toBe(true)
    expect(Array.isArray(createdRp.body.coverage?.excluded)).toBe(true)

    // Mutar estoque da loja e pedidos da oficina depois do ponto
    const bought = await purchaseItem(PLAYER_EMAIL, entityId, 2)
    expect(bought.ok).toBe(true)
    await restoreWorkshopOrdersDurable([])
    expect(remainingStock(entityId)).toBe(3)
    expect(snapshotWorkshopOrders()).toHaveLength(0)

    // Restaurar ponto devolve shop e workshopOrders coerentes
    const restored = await request(app)
      .post(`/api/v1/admin/chronicle/restore-points/${createdRp.body.id}/restore`)
      .set('Authorization', adminAuth)
    expect(restored.status).toBe(200)
    expect(restored.body.shopRestored).toBe(true)
    expect(restored.body.workshopOrders).toBe(1)
    expect(remainingStock(entityId)).toBe(5)
    expect(snapshotWorkshopOrders()).toHaveLength(1)

    // Injetar ponto legado incoerente (sem shop nem workshopOrders) via documento remoto
    const legacyRestorePoint = {
      id: 'rp-legacy-r06',
      name: 'Ponto Legado Sem Economia',
      createdAt: '2026-01-01T00:00:00.000Z',
      operatorEmail: ADMIN_EMAIL,
      counts: { profiles: 1, characters: 1, sessions: 0, wallets: 1 },
      snapshot: {
        schemaVersion: '1.0',
        exportedAt: '2026-01-01T00:00:00.000Z',
        profiles: [],
        sessions: [],
        handouts: [],
        wallets: {},
      },
    }
    setRemoteDocumentBackendForTests({
      load: async (id) =>
        id === 'visual-restore-points'
          ? { updatedAt: '2026-12-22T00:00:00.000Z', revision: 99, body: [legacyRestorePoint] }
          : null,
      loadRevision: async (id) => (id === 'visual-restore-points' ? 99 : 0),
      save: async (_id, env) => env,
    })
    await hydrateCampaignExtras()

    const listLegacy = await request(app)
      .get('/api/v1/admin/chronicle/restore-points')
      .set('Authorization', adminAuth)
    expect(listLegacy.status).toBe(200)
    expect(listLegacy.body[0]?.id).toBe('rp-legacy-r06')
    expect(listLegacy.body[0]?.economicCoherent).toBe(false)

    const blockedRestore = await request(app)
      .post('/api/v1/admin/chronicle/restore-points/rp-legacy-r06/restore')
      .set('Authorization', adminAuth)
    expect(blockedRestore.status).toBe(400)
    expect(String(blockedRestore.body.error?.message ?? '')).toMatch(/estoque da loja|pedidos da oficina/i)
  })

  it('R10: draftRollToken expirado/evictado retorna 410 ROLL_TOKEN_EXPIRED', async () => {
    const rollRes = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', playerAuth)
      .send({
        species: 'Mortal',
        characterClass: 'Cavaleiro',
        target: 'hp',
        attributes: { vigor: 2, inteligencia: 2, destreza: 2 },
      })
    expect(rollRes.status).toBe(200)
    const token = rollRes.body.draftRollToken as string

    resetCreationRollTokensForTests()

    const expiredConvert = await request(app)
      .post('/api/v1/me/characters/creation-roll/convert')
      .set('Authorization', playerAuth)
      .send({
        draftRollToken: token,
        species: 'Mortal',
        characterClass: 'Elementalista',
        attributes: { vigor: 2, inteligencia: 2, destreza: 2 },
      })
    expect(expiredConvert.status).toBe(410)
    expect(expiredConvert.body.error?.code).toBe('ROLL_TOKEN_EXPIRED')
  })

  it('R04 + R12: rules optimistic concurrency returns 409 on stale expectedVersion and catalog minLevel tracks allowLevelZero', async () => {
    const firstRules = await request(app)
      .get('/api/v1/admin/chronicle/rules')
      .set('Authorization', adminAuth)
    expect(firstRules.status).toBe(200)
    const v1 = Number(firstRules.body.version ?? 1)

    const saveOk = await request(app)
      .post('/api/v1/admin/chronicle/rules')
      .set('Authorization', adminAuth)
      .send({
        expectedVersion: v1,
        maxLevel: 20,
        subclassLevel: 4,
        allowLevelZero: false,
        decision: 'keep-existing',
      })
    expect(saveOk.status).toBe(200)
    const v2 = Number(saveOk.body.rules.version)
    expect(v2).toBeGreaterThan(v1)

    const catalogRes = await request(app).get('/api/v1/catalog/progression')
    expect(catalogRes.status).toBe(200)
    expect(catalogRes.body.rules.allowLevelZero).toBe(false)
    expect(catalogRes.body.minLevel).toBe(1)

    const staleSave = await request(app)
      .post('/api/v1/admin/chronicle/rules')
      .set('Authorization', adminAuth)
      .send({
        expectedVersion: v1,
        maxLevel: 15,
        subclassLevel: 4,
        allowLevelZero: true,
        decision: 'keep-existing',
      })
    expect(staleSave.status).toBe(409)

    // Restaurar regras padrão para não vazar estado entre suítes em singleThread
    const restoreRes = await request(app)
      .post('/api/v1/admin/chronicle/rules')
      .set('Authorization', adminAuth)
      .send({
        expectedVersion: v2,
        maxLevel: 20,
        subclassLevel: 5,
        allowLevelZero: true,
        decision: 'keep-existing',
      })
    expect(restoreRes.status).toBe(200)
  })

  it('R09: creation roll token converts classes cleanly from base roll without rounding drift', async () => {
    const rollHp = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', playerAuth)
      .send({
        species: 'Mortal',
        characterClass: 'Cavaleiro',
        target: 'hp',
        attributes: { vigor: 3, inteligencia: 2, destreza: 2 },
      })
    expect(rollHp.status).toBe(200)
    const token = rollHp.body.draftRollToken as string
    const originalHpRoll = rollHp.body.hpRoll as number
    expect(token).toBeTruthy()

    const toMage = await request(app)
      .post('/api/v1/me/characters/creation-roll/convert')
      .set('Authorization', playerAuth)
      .send({
        draftRollToken: token,
        species: 'Mortal',
        characterClass: 'Elementalista',
        attributes: { vigor: 3, inteligencia: 2, destreza: 2 },
      })
    expect(toMage.status).toBe(200)

    const backToWarrior = await request(app)
      .post('/api/v1/me/characters/creation-roll/convert')
      .set('Authorization', playerAuth)
      .send({
        draftRollToken: token,
        species: 'Mortal',
        characterClass: 'Cavaleiro',
        attributes: { vigor: 3, inteligencia: 2, destreza: 2 },
      })
    expect(backToWarrior.status).toBe(200)
    // Voltando à classe original a partir do baseRoll, zero deriva de arredondamento!
    expect(backToWarrior.body.hpRoll).toBe(originalHpRoll)
  })

  it('R08: GET /me/export?allOperations=1 returns full operation history beyond 200 without truncation', async () => {
    const expEmail = 'export-lgpd@beladona.test'
    const expAuth = authHeader(expEmail, 'Titular LGPD')
    for (let i = 0; i < 215; i += 1) {
      await recordOperation({
        email: expEmail,
        actorEmail: expEmail,
        kind: 'action',
        summary: `Evento LGPD #${i + 1}`,
      })
    }

    const res = await request(app)
      .get('/api/v1/me/export?allOperations=1')
      .set('Authorization', expAuth)
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.operations)).toBe(true)
    expect(res.body.operations.length).toBeGreaterThanOrEqual(215)
    expect(res.body.operationsMeta?.hasMore).toBe(false)
    expect(res.body.operationsMeta?.total).toBeGreaterThanOrEqual(215)
  })

  it('R05: DELETE /me/account fails with 502 ACCOUNT_DELETION_INCOMPLETE on auth provider error and resumes cleanly on retry', async () => {
    const delEmail = 'delete-resume@beladona.test'
    const delAuth = authHeader(delEmail, 'Conta Removível')

    // Garantir que o perfil existe
    const prof = await request(app).get('/api/v1/me/profile').set('Authorization', delAuth)
    expect(prof.status).toBe(200)

    // Simular falha no provedor de autenticação na 1ª tentativa
    setDeleteAuthUserForTests(async () => {
      throw new Error('Auth provider offline')
    })

    const firstTry = await request(app)
      .delete('/api/v1/me/account')
      .set('Authorization', delAuth)
      .send({ confirm: 'excluir-minha-conta' })
    expect(firstTry.status).toBe(502)
    expect(firstTry.body.error?.code).toBe('ACCOUNT_DELETION_INCOMPLETE')
    expect(firstTry.body.error?.details?.pendingSteps).toContain('authProvider')

    // 2ª tentativa com provedor restaurado conclui apenas o que faltou
    setDeleteAuthUserForTests(async () => undefined)
    const retry = await request(app)
      .delete('/api/v1/me/account')
      .set('Authorization', delAuth)
      .send({ confirm: 'excluir-minha-conta' })
    expect(retry.status).toBe(200)
    expect(retry.body.ok).toBe(true)
  })

  it('R37–R44 (Caso Elvaris Val’Mour — O Sino da Abadia): presencial vs online, sem cura dupla, idempotência, conflito, retificação e comércio online', async () => {
    // 1) Criar item de loja com estoque 5 (para validar que presencial NÃO mexe no estoque e online SIM)
    const shopItemRes = await request(app)
      .post('/api/v1/admin/chronicle/entities')
      .set('Authorization', narratorAuth)
      .send({
        kind: 'consumable',
        name: 'Lanterna de Óleo Sagrado',
        description: 'Ilumina catacumbas.',
        shopCategory: 'consumables',
        priceCopper: 10,
        stockTotal: 5,
      })
    expect(shopItemRes.status).toBe(201)
    const shopItemId = shopItemRes.body.id as string
    await request(app)
      .post(`/api/v1/admin/chronicle/entities/${shopItemId}/publish`)
      .set('Authorization', narratorAuth)

    // 2) Criar ficha de Elvaris Val'Mour: 18/20 HP, 2 Poções menores, 0 chaves, 85 XP total, 40 bronze
    const elvaris = await upsertCharacter(PLAYER_EMAIL, {
      id: 'char-elvaris-abadia',
      name: "Elvaris Val'Mour",
      species: 'Mortal',
      clan: 'Casa Val’Mour',
      level: 2,
      hp: { current: 18, max: 20 },
      will: { current: 4, max: 5 },
      xp: { current: 35, toNext: 100, total: 85 },
      vitals: { caValue: 12, locked: true },
      inventory: [
        {
          id: 'item-pocao-menor',
          name: 'Poção menor',
          category: 'elixir',
          rarity: 'comum',
          weightKg: 0.3,
          quantity: 2,
          healHp: 2,
          description: 'Restaura 2 de HP.',
        },
      ],
      startingBronzeGranted: true,
    })
    // Ajustar carteira inicial para exatamente 40 bronze
    const initialWallet = getCourtWallet(PLAYER_EMAIL, elvaris.id)
    if (initialWallet.copper < 40) {
      await creditCoins(PLAYER_EMAIL, 'copper', 40 - initialWallet.copper, 'Saldo inicial teste Elvaris', {
        characterId: elvaris.id,
      })
    }
    const walletBefore = getCourtWallet(PLAYER_EMAIL, elvaris.id)
    expect(walletBefore.copper).toBe(40)

    // 3) R40: Equipar/descartar/consumir fora de sessão online aberta deve ser bloqueado
    const outsideAction = await request(app)
      .post(`/api/v1/me/characters/${elvaris.id}/items/item-pocao-menor/action`)
      .set('Authorization', playerAuth)
      .send({ action: 'consume' })
    expect([403, 409]).toContain(outsideAction.status)

    // 4) R37 + R39: Criar sessão presencial retroativa ("O Sino da Abadia") sem abrir sala virtual
    const retroRes = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions/retroactive-presencial')
      .set('Authorization', narratorAuth)
      .send({
        title: 'O Sino da Abadia',
        chronicleName: 'Valdombra 1242',
        occurredAt: new Date(Date.now() - 86_400_000).toISOString(),
        effectiveParticipants: [
          {
            participantEmail: PLAYER_EMAIL,
            participantId: publicPlayerId(PLAYER_EMAIL),
            displayName: 'Jogador Elvaris',
            characterId: elvaris.id,
            characterName: elvaris.name,
            role: 'player',
            attended: true,
          },
        ],
      })
    expect(retroRes.status).toBe(201)
    expect(retroRes.body.modalidade).toBe('presencial')
    expect(retroRes.body.status).toBe('closed')
    const presencialSessionId = retroRes.body.id as string

    // 5) R43: Tentativa de compra na loja com sessão presencial bloqueada; estoque e moedas intactos
    const blockedBuy = await request(app)
      .post('/api/v1/wallets/shop/buy')
      .set('Authorization', playerAuth)
      .send({
        entityId: shopItemId,
        characterId: elvaris.id,
        sessionId: presencialSessionId,
        quantity: 1,
      })
    expect([403, 409]).toContain(blockedBuy.status)
    expect(remainingStock(shopItemId)).toBe(5)
    expect(getCourtWallet(PLAYER_EMAIL, elvaris.id).copper).toBe(40)

    // 6) Jogador envia proposta presencial: 6 de dano + 2 de cura já refletidos no HP final = 14,
    //    consumo de 1 Poção menor (alreadyReflectedInFinalResources: true), espólio de 1 Chave da abadia, +10 XP, +5 bronze
    const proposalPayload = {
      characterId: elvaris.id,
      resources: { hpFinal: 14, note: 'Sofreu 6 de dano e tomou 1 poção menor (+2 HP)' },
      xpGain: 10,
      xpOrigin: 'O Sino da Abadia',
      currencyAdjustments: [{ kind: 'reward', coin: 'copper', amount: 5, reason: 'Oferenda encontrada no claustro' }],
      inventoryChanges: [
        {
          action: 'consumo',
          itemId: 'item-pocao-menor',
          itemName: 'Poção menor',
          quantity: 1,
          origin: 'Consumida no pátio da abadia',
          alreadyReflectedInFinalResources: true,
        },
        {
          action: 'espolio',
          itemName: 'Chave da abadia',
          quantity: 1,
          origin: 'Encontrada no altar rachado',
        },
      ],
    }

    const submitRes = await request(app)
      .post(`/api/v1/me/sessions/${presencialSessionId}/presencial-proposal`)
      .set('Authorization', playerAuth)
      .send(proposalPayload)
    expect(submitRes.status).toBe(200)
    expect(submitRes.body.record.status).toBe('submitted')

    // 7) Enquanto em proposta/rascunho, a ficha oficial e carteira NÃO mudam!
    const midChar = getCharacter(PLAYER_EMAIL, elvaris.id)!
    expect(midChar.hp.current).toBe(18)
    expect(midChar.xp?.total).toBe(85)
    expect(midChar.inventory?.find((i) => i.name === 'Poção menor')?.quantity).toBe(2)
    expect(midChar.inventory?.find((i) => i.name === 'Chave da abadia')).toBeUndefined()
    expect(getCourtWallet(PLAYER_EMAIL, elvaris.id).copper).toBe(40)

    // 8) Narrador devolve para ajuste -> estado 'returned' com motivo
    const returnRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${presencialSessionId}/presencial-record/return`)
      .set('Authorization', narratorAuth)
      .send({ reason: 'Confirme a origem da chave da abadia', characterId: elvaris.id })
    expect(returnRes.status).toBe(200)
    expect(returnRes.body.record.status).toBe('returned')

    // Jogador reenvia e narrador aprova item inédito ("Chave da abadia")
    const resubmit = await request(app)
      .post(`/api/v1/me/sessions/${presencialSessionId}/presencial-proposal`)
      .set('Authorization', playerAuth)
      .send(proposalPayload)
    expect(resubmit.status).toBe(200)

    const fetchedAdmin = await request(app)
      .get(`/api/v1/admin/chronicle/sessions/${presencialSessionId}/presencial-record`)
      .set('Authorization', narratorAuth)
    expect(fetchedAdmin.status).toBe(200)
    const entry0 = fetchedAdmin.body.record.entries[0]

    // Tentar confirmar antes de revisar item inédito deve bloquear
    const unreviewedConfirm = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${presencialSessionId}/presencial-record/confirm`)
      .set('Authorization', narratorAuth)
      .send({ recordVersion: fetchedAdmin.body.record.recordVersion })
    expect(unreviewedConfirm.status).toBe(400)

    // Narrador aprova item inédito no rascunho
    const approvedEntries = [
      {
        characterId: elvaris.id,
        resources: entry0.resources,
        xpGain: entry0.xpGain,
        xpOrigin: entry0.xpOrigin,
        currencyAdjustments: entry0.currencyAdjustments,
        inventoryChanges: entry0.inventoryChanges.map((ic: Record<string, unknown>) => ({
          ...ic,
          pendingCatalogReview: false,
          resolvedCategory: 'other',
        })),
      },
    ]
    const savedDraft = await request(app)
      .put(`/api/v1/admin/chronicle/sessions/${presencialSessionId}/presencial-record`)
      .set('Authorization', narratorAuth)
      .send({ entries: approvedEntries })
    expect(savedDraft.status).toBe(200)
    const revToConfirm = savedDraft.body.record.recordVersion as number

    // 9) Confirmar DUAS vezes (idempotência — R44)
    const confirm1 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${presencialSessionId}/presencial-record/confirm`)
      .set('Authorization', narratorAuth)
      .send({ recordVersion: revToConfirm, reason: 'Confirmação oficial — O Sino da Abadia' })
    expect(confirm1.status).toBe(200)
    expect(confirm1.body.replayed).toBe(false)
    expect(confirm1.body.receipts).toHaveLength(1)

    const confirm2 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${presencialSessionId}/presencial-record/confirm`)
      .set('Authorization', narratorAuth)
      .send({ recordVersion: revToConfirm, reason: 'Confirmação oficial — O Sino da Abadia' })
    expect(confirm2.status).toBe(200)
    expect(confirm2.body.replayed).toBe(true)
    expect(confirm2.body.receipts).toHaveLength(1)
    expect(confirm2.body.receipts[0].id).toBe(confirm1.body.receipts[0].id)

    // 10) Conferir estado final exato de Elvaris Val'Mour!
    const finalChar = getCharacter(PLAYER_EMAIL, elvaris.id)!
    expect(finalChar.hp.current).toBe(14) // NÃO 16 (sem cura dupla!)
    expect(finalChar.hp.max).toBe(20)
    expect(finalChar.inventory?.find((i) => i.name === 'Poção menor')?.quantity).toBe(1)
    expect(finalChar.inventory?.find((i) => i.name === 'Chave da abadia')?.quantity).toBe(1)
    expect(finalChar.xp?.total).toBe(95) // 85 + 10
    expect(getCourtWallet(PLAYER_EMAIL, elvaris.id).copper).toBe(45) // 40 + 5
    // Estoque da loja permanece intacto em 5!
    expect(remainingStock(shopItemId)).toBe(5)

    // 10.5) R44: Conflito de versão (409) detectado se ficha mudar entre rascunho e confirmação
    const conflictRetro = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions/retroactive-presencial')
      .set('Authorization', narratorAuth)
      .send({
        title: 'Vigília da Ponte (Conflito)',
        chronicleName: 'Valdombra 1242',
        occurredAt: new Date(Date.now() - 43_200_000).toISOString(),
        effectiveParticipants: [
          {
            participantEmail: PLAYER_EMAIL,
            participantId: publicPlayerId(PLAYER_EMAIL),
            displayName: 'Jogador Elvaris',
            characterId: elvaris.id,
            characterName: elvaris.name,
            role: 'player',
            attended: true,
          },
        ],
      })
    expect(conflictRetro.status).toBe(201)
    const conflictSessionId = conflictRetro.body.id as string
    const conflictSub = await request(app)
      .post(`/api/v1/me/sessions/${conflictSessionId}/presencial-proposal`)
      .set('Authorization', playerAuth)
      .send({
        characterId: elvaris.id,
        xpGain: 5,
        xpOrigin: 'Vigília da Ponte',
      })
    expect(conflictSub.status).toBe(200)
    // Edição concorrente altera sheetRevision da ficha oficial antes da confirmação
    const currentBeforeConflict = getCharacter(PLAYER_EMAIL, elvaris.id)!
    await upsertCharacter(PLAYER_EMAIL, {
      ...currentBeforeConflict,
      hp: { current: 14, max: 20 },
      sheetRevision: (currentBeforeConflict.sheetRevision ?? 1) + 1,
    })
    const conflictConfirm = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${conflictSessionId}/presencial-record/confirm`)
      .set('Authorization', narratorAuth)
      .send({ recordVersion: conflictSub.body.record.recordVersion })
    expect(conflictConfirm.status).toBe(409)
    expect(conflictConfirm.body.error?.details?.code).toBe('VERSION_CONFLICT')

    // 11) R44: Retificação pós-confirmação vinculada ao recibo original (aplica somente o delta +1 HP)
    const rectRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${presencialSessionId}/presencial-record/rectify`)
      .set('Authorization', narratorAuth)
      .send({
        originalReceiptId: confirm1.body.receipts[0].id,
        justification: 'Anotação de papel tinha 1 HP a mais de resistência',
        delta: { hpDelta: 1 },
      })
    expect(rectRes.status).toBe(200)
    expect(rectRes.body.receipt.isRectification).toBe(true)
    expect(rectRes.body.receipt.rectificationOfReceiptId).toBe(confirm1.body.receipts[0].id)
    expect(getCharacter(PLAYER_EMAIL, elvaris.id)!.hp.current).toBe(15)

    // 12) R43: Sessão ONLINE aberta permite compra 1x com idempotência e baixa estoque 5 -> 4
    const onlineRes = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorAuth)
      .send({
        title: 'Mesa Online da Corte',
        chronicleName: 'Valdombra 1242',
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        listing: 'public',
        modalidade: 'online',
      })
    expect(onlineRes.status).toBe(201)
    const onlineSessionId = onlineRes.body.id as string
    const onlineCode = onlineRes.body.accessCode as string

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${onlineSessionId}/open`)
      .set('Authorization', narratorAuth)
    await request(app)
      .post(`/api/v1/me/sessions/${onlineSessionId}/presence`)
      .set('Authorization', playerAuth)
      .send({ accessCode: onlineCode })
    const joined = await request(app)
      .post(`/api/v1/me/sessions/${onlineSessionId}/join`)
      .set('Authorization', playerAuth)
      .send({ accessCode: onlineCode, characterId: elvaris.id })
    expect(joined.status).toBe(200)

    const opId = 'op-elvaris-buy-online-1'
    const buyOnline1 = await request(app)
      .post('/api/v1/wallets/shop/buy')
      .set('Authorization', playerAuth)
      .send({
        entityId: shopItemId,
        characterId: elvaris.id,
        sessionId: onlineSessionId,
        quantity: 1,
        operationId: opId,
      })
    expect(buyOnline1.status).toBe(200)
    expect(buyOnline1.body.replayed).not.toBe(true)

    const buyOnline2 = await request(app)
      .post('/api/v1/wallets/shop/buy')
      .set('Authorization', playerAuth)
      .send({
        entityId: shopItemId,
        characterId: elvaris.id,
        sessionId: onlineSessionId,
        quantity: 1,
        operationId: opId,
      })
    expect(buyOnline2.status).toBe(200)
    expect(buyOnline2.body.replayed).toBe(true)
    expect(remainingStock(shopItemId)).toBe(4)
    expect(getCourtWallet(PLAYER_EMAIL, elvaris.id).copper).toBe(35) // 45 - 10
  })
})
