import { createHash, randomUUID } from 'node:crypto'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import {
  getEntity,
  getScheduledSession,
  requireSessionManager,
  updateHandout,
  ensureHandoutForScheduledSession,
  type EffectiveParticipantRecord,
  type ScheduledSession,
} from './sessionsAndCatalogStore.js'
import {
  creditCoins,
  debitCoins,
  getCourtWallet,
  listCourtLedger,
  syncCourtIfStale,
  type Coin,
} from './alliancesWalletsAndAuctionsStore.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import { recordOperation } from './operationLog.js'
import {
  addItemToCharacterInventory,
  applyCharacterXp,
  applyConditionToCharacter,
  commitProfileIfExists,
  getCharacter,
  getProfile,
  publicPlayerId,
  removeConditionFromCharacter,
  restoreSingleProfile,
  syncProfilesIfStale,
  type CharacterInventoryItem,
  type ProfileCharacter,
} from './profileStore.js'
import { computeArmorClassFromState, foldLookup, totalBronzeFromCoins, COIN_CONVERSION } from './rpgRulesEngine.js'

export type PresencialRecordStatus = 'draft' | 'submitted' | 'returned' | 'confirmed'

export type PresencialInventoryAction =
  | 'espolio'
  | 'recompensa'
  | 'consumo'
  | 'perda'
  | 'desgaste'
  | 'equipamento'

export type PresencialInventoryChange = {
  id: string
  action: PresencialInventoryAction
  itemId?: string | null
  entityId?: string | null
  itemName: string
  quantity: number
  origin: string
  justification?: string
  /** R41: quando true em consumo, a cura/efeito já foi somada no HP/recurso final anotado no papel — reduz só a quantidade. */
  alreadyReflectedInFinalResources?: boolean
  durabilityDelta?: number
  equipState?: boolean
  pendingCatalogReview?: boolean
  resolvedCategory?: CharacterInventoryItem['category']
  resolvedRarity?: CharacterInventoryItem['rarity']
  resolvedWeightKg?: number
  resolvedDefenseBonus?: number
  resolvedDescription?: string
}

export type PresencialConditionChange = {
  action: 'add' | 'remove'
  name: string
  effectText?: string
  remainingTurns?: number | null
}

export type PresencialMissionProgress = {
  title: string
  status: 'progress' | 'completed' | 'failed'
  note?: string
}

export type PresencialCurrencyAdjustment = {
  kind: 'reward' | 'narrative_loss'
  coin: Coin
  amount: number
  reason: string
}

export type PresencialResourcePatch = {
  /** Valor final anotado no papel OU delta relativo (não aplica cura de poção duplicada). */
  hpFinal?: number | null
  hpDelta?: number | null
  bloodFinal?: number | null
  bloodDelta?: number | null
  willFinal?: number | null
  willDelta?: number | null
  manaFinal?: number | null
  manaDelta?: number | null
  dreamEssenceFinal?: number | null
  dreamEssenceDelta?: number | null
  note?: string
}

export type PresencialCharacterSnapshot = {
  sheetRevision: number
  walletRevision: string
  level: number
  hp: { current: number; max: number }
  blood?: { current: number; max: number }
  will?: { current: number; max: number }
  mana?: { current: number; max: number }
  dreamEssence?: { current: number; max: number }
  xp: { current: number; toNext: number; total: number }
  coins: { gold: number; silver: number; bronze: number }
  caValue: number | null
  inventorySummary: Array<{ id: string; name: string; quantity: number; equipped: boolean; durabilityCurrent?: number }>
}

export type PresencialCharacterProposal = {
  characterId: string
  participantEmail: string
  participantId: string
  participantDisplayName: string
  characterName: string
  status: PresencialRecordStatus
  submittedBy?: string | null
  submittedAt?: string | null
  returnReason?: string | null
  baseSnapshot: PresencialCharacterSnapshot
  resources: PresencialResourcePatch
  conditions: PresencialConditionChange[]
  missions: PresencialMissionProgress[]
  xpGain: number
  xpOrigin: string
  currencyAdjustments: PresencialCurrencyAdjustment[]
  inventoryChanges: PresencialInventoryChange[]
  notes?: string
  updatedAt: string
}

export type PresencialReceipt = {
  id: string
  idempotencyKey: string
  sessionId: string
  campaignId: string
  characterId: string
  characterName: string
  participantEmail: string
  participantId: string
  recordVersion: number
  confirmedAt: string
  confirmedBy: string
  reason: string
  before: PresencialCharacterSnapshot
  after: PresencialCharacterSnapshot
  summaryLines: string[]
  rectificationOfReceiptId?: string | null
  isRectification?: boolean
}

export type PresencialSessionRecord = {
  sessionId: string
  campaignId: string
  recordVersion: number
  status: PresencialRecordStatus
  returnReason?: string | null
  entries: PresencialCharacterProposal[]
  receipts: PresencialReceipt[]
  createdAt: string
  updatedAt: string
}

const DOC_ID = 'presencial-results'
const records = new Map<string, PresencialSessionRecord>()

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

function sameEmail(a?: string | null, b?: string | null) {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase())
}

function computeWalletRevision(email: string, characterId: string): string {
  const wallet = getCourtWallet(email, characterId)
  const ledger = listCourtLedger(email, { limit: 200, offset: 0 })
  const ch = getCharacter(email, characterId)
  const raw = JSON.stringify({
    g: wallet.gold,
    s: wallet.silver,
    c: wallet.copper,
    charLedgerLen: ch?.walletLedger?.length ?? 0,
    courtLedgerTop: ledger[0]?.id ?? null,
    courtLedgerLen: ledger.length,
  })
  return createHash('sha256').update(raw).digest('hex').slice(0, 16)
}

export function captureCharacterSnapshot(email: string, character: ProfileCharacter): PresencialCharacterSnapshot {
  const wallet = getCourtWallet(email, character.id)
  const caCalc = computeArmorClassFromState({
    caBaseRoll: character.vitals?.caBaseRoll ?? null,
    caValue: character.vitals?.caValue ?? null,
    caBaseBonus: character.vitals?.caBaseBonus ?? null,
    level: character.level,
    inventory: character.inventory,
  })
  return {
    sheetRevision: character.sheetRevision ?? 0,
    walletRevision: computeWalletRevision(email, character.id),
    level: character.level,
    hp: { ...character.hp },
    ...(character.blood ? { blood: { ...character.blood } } : {}),
    ...(character.will ? { will: { ...character.will } } : {}),
    ...(character.mana ? { mana: { ...character.mana } } : {}),
    ...(character.dreamEssence ? { dreamEssence: { ...character.dreamEssence } } : {}),
    xp: {
      current: character.xp?.current ?? 0,
      toNext: character.xp?.toNext ?? 0,
      total: character.xp?.total ?? character.xp?.current ?? 0,
    },
    coins: {
      gold: wallet.gold,
      silver: wallet.silver,
      bronze: wallet.copper,
    },
    caValue: caCalc.total ?? character.vitals?.caValue ?? null,
    inventorySummary: (character.inventory ?? []).map((it) => ({
      id: it.id,
      name: it.name,
      quantity: Math.max(1, Math.floor(it.quantity ?? 1)),
      equipped: Boolean(it.equipped),
      ...(it.durability ? { durabilityCurrent: it.durability.current } : {}),
    })),
  }
}

export async function hydratePresencialResults(): Promise<void> {
  const doc = await loadDocument<PresencialSessionRecord[]>(DOC_ID)
  if (!doc || !Array.isArray(doc.body)) return
  records.clear()
  for (const row of doc.body) {
    if (row?.sessionId) records.set(row.sessionId, row)
  }
}

export async function syncPresencialResultsIfStale(opts?: { fresh?: boolean }): Promise<void> {
  const rev = await checkRemoteDocumentRevision(DOC_ID, opts)
  if (rev > getLoadedDocumentRevision(DOC_ID)) {
    await hydratePresencialResults()
  }
}

async function commitPresencialResults(): Promise<void> {
  await commitDocument(DOC_ID, [...records.values()])
}

export function resetPresencialResultsForTests(): void {
  records.clear()
}

function eligibleEffectiveParticipants(session: ScheduledSession): EffectiveParticipantRecord[] {
  const explicit = (session.effectiveParticipants ?? []).filter(
    (p) => p.attended && p.role === 'player' && Boolean(p.characterId),
  )
  if (explicit.length > 0) return explicit
  // Fallback seguro apenas para assentos ativos não-espectadores (nunca inclui ausentes/espectadores)
  const seen = new Set<string>()
  const fromSeats: EffectiveParticipantRecord[] = []
  for (const s of session.seats ?? []) {
    if (s.mode === 'spectator' || !s.characterId) continue
    const key = `${s.email.trim().toLowerCase()}::${s.characterId}`
    if (seen.has(key)) continue
    seen.add(key)
    fromSeats.push({
      id: `seat:${key}`,
      campaignId: session.chronicleName || session.tableMeta?.campaignName || 'beladona',
      sessionId: session.id,
      participantId: publicPlayerId(s.email),
      participantEmail: s.email,
      displayName: s.displayName,
      characterId: s.characterId,
      characterName: s.characterName,
      role: 'player',
      attended: true,
      joinedAt: s.joinedAt,
      leftAt: s.leftAt ?? null,
    })
  }
  return fromSeats
}

function ensurePresencialSessionAllowed(session: ScheduledSession): void {
  if (session.modalidade !== 'presencial') {
    throw new ConflictError(
      'O registro pós-sessão presencial só se aplica a sessões com modalidade Presencial.',
    )
  }
}

function buildEmptyProposalForParticipant(
  p: EffectiveParticipantRecord,
): PresencialCharacterProposal {
  const ch = getCharacter(p.participantEmail, p.characterId)
  if (!ch) {
    throw new NotFoundError(`Ficha vinculada não encontrada para ${p.displayName} (${p.characterId}).`)
  }
  const snap = captureCharacterSnapshot(p.participantEmail, ch)
  return {
    characterId: ch.id,
    participantEmail: p.participantEmail,
    participantId: p.participantId || publicPlayerId(p.participantEmail),
    participantDisplayName: p.displayName,
    characterName: ch.name,
    status: 'draft',
    baseSnapshot: snap,
    resources: {},
    conditions: [],
    missions: [],
    xpGain: 0,
    xpOrigin: '',
    currencyAdjustments: [],
    inventoryChanges: [],
    updatedAt: new Date().toISOString(),
  }
}

function resolveResourceAfter(
  base: { current: number; max: number },
  finalVal?: number | null,
  deltaVal?: number | null,
): { current: number; max: number } {
  if (typeof finalVal === 'number' && Number.isFinite(finalVal)) {
    return {
      current: Math.max(0, Math.min(base.max, Math.floor(finalVal))),
      max: base.max,
    }
  }
  if (typeof deltaVal === 'number' && Number.isFinite(deltaVal)) {
    return {
      current: Math.max(0, Math.min(base.max, Math.floor(base.current + deltaVal))),
      max: base.max,
    }
  }
  return { ...base }
}

function validateCurrencyAdjustments(list: PresencialCurrencyAdjustment[]): void {
  for (const adj of list) {
    if (!Number.isFinite(adj.amount) || Math.floor(adj.amount) <= 0) {
      throw new ValidationError('O valor de moedas no registro presencial deve ser inteiro positivo.')
    }
    const reason = (adj.reason ?? '').trim()
    if (!reason) {
      throw new ValidationError('Informe a origem ou justificativa de cada ajuste de moedas.')
    }
    if (/\b(?:compra|comprei|comprado|loja|mercado|leil[aã]o)\b/i.test(reason) && adj.kind === 'narrative_loss') {
      throw new ValidationError(
        'Compras e lances são exclusivos de sessão online aberta; o registro presencial aceita apenas ganhos legítimos ou perdas narrativas justificadas.',
      )
    }
  }
}

export type PresencialEntryPreview = {
  characterId: string
  characterName: string
  participantDisplayName: string
  status: PresencialRecordStatus
  before: PresencialCharacterSnapshot
  projected: {
    hp: { current: number; max: number }
    blood?: { current: number; max: number }
    will?: { current: number; max: number }
    mana?: { current: number; max: number }
    dreamEssence?: { current: number; max: number }
    xpTotal: number
    xpGain: number
    coins: { gold: number; silver: number; bronze: number }
    pendingNovelItems: string[]
    occurrences: string[]
  }
  hasVersionConflict: boolean
  currentSnapshot: PresencialCharacterSnapshot | null
}

export function buildPresencialPreview(entry: PresencialCharacterProposal): PresencialEntryPreview {
  const ch = getCharacter(entry.participantEmail, entry.characterId)
  const currentSnap = ch ? captureCharacterSnapshot(entry.participantEmail, ch) : null
  const base = entry.baseSnapshot
  const nextHp = resolveResourceAfter(base.hp, entry.resources.hpFinal, entry.resources.hpDelta)
  const nextBlood = base.blood
    ? resolveResourceAfter(base.blood, entry.resources.bloodFinal, entry.resources.bloodDelta)
    : undefined
  const nextWill = base.will
    ? resolveResourceAfter(base.will, entry.resources.willFinal, entry.resources.willDelta)
    : undefined
  const nextMana = base.mana
    ? resolveResourceAfter(base.mana, entry.resources.manaFinal, entry.resources.manaDelta)
    : undefined
  const nextDreamEssence = base.dreamEssence
    ? resolveResourceAfter(base.dreamEssence, entry.resources.dreamEssenceFinal, entry.resources.dreamEssenceDelta)
    : undefined

  // Aplica cura de consumível na prévia SOMENTE quando alreadyReflectedInFinalResources === false
  for (const item of entry.inventoryChanges) {
    if (item.action !== 'consumo' || item.alreadyReflectedInFinalResources !== false) continue
    const bagTarget =
      (item.itemId ? ch?.inventory.find((i) => i.id === item.itemId) : null) ??
      ch?.inventory.find((i) => foldLookup(i.name) === foldLookup(item.itemName))
    if (!bagTarget) continue
    const qty = Math.max(1, Math.floor(item.quantity || 1))
    if (typeof bagTarget.healHp === 'number' && bagTarget.healHp > 0) {
      nextHp.current = Math.min(nextHp.max, nextHp.current + Math.floor(bagTarget.healHp) * qty)
    }
    if (nextMana && typeof bagTarget.healMana === 'number' && bagTarget.healMana > 0) {
      nextMana.current = Math.min(nextMana.max, nextMana.current + Math.floor(bagTarget.healMana) * qty)
    }
    if (nextBlood && typeof bagTarget.healBlood === 'number' && bagTarget.healBlood > 0) {
      nextBlood.current = Math.min(nextBlood.max, nextBlood.current + Math.floor(bagTarget.healBlood) * qty)
    }
  }

  const coins = { ...base.coins }
  const occurrences: string[] = []
  if (nextHp.current !== base.hp.current) {
    occurrences.push(`HP: ${base.hp.current}/${base.hp.max} → ${nextHp.current}/${nextHp.max}`)
  }
  if (nextBlood && base.blood && nextBlood.current !== base.blood.current) {
    occurrences.push(`Sangue: ${base.blood.current}/${base.blood.max} → ${nextBlood.current}/${nextBlood.max}`)
  }
  if (nextWill && base.will && nextWill.current !== base.will.current) {
    occurrences.push(`Vontade: ${base.will.current}/${base.will.max} → ${nextWill.current}/${nextWill.max}`)
  }
  if (nextMana && base.mana && nextMana.current !== base.mana.current) {
    occurrences.push(`Mana: ${base.mana.current}/${base.mana.max} → ${nextMana.current}/${nextMana.max}`)
  }
  if (nextDreamEssence && base.dreamEssence && nextDreamEssence.current !== base.dreamEssence.current) {
    occurrences.push(`Essência: ${base.dreamEssence.current}/${base.dreamEssence.max} → ${nextDreamEssence.current}/${nextDreamEssence.max}`)
  }
  if (entry.xpGain > 0) {
    occurrences.push(`XP: +${entry.xpGain}${entry.xpOrigin ? ` (${entry.xpOrigin})` : ''}`)
  }
  for (const adj of entry.currencyAdjustments) {
    const sign = adj.kind === 'reward' ? 1 : -1
    const coinKey = adj.coin === 'copper' ? 'bronze' : adj.coin
    coins[coinKey] = Math.max(0, coins[coinKey] + sign * Math.floor(adj.amount))
    occurrences.push(
      `${adj.kind === 'reward' ? '+' : '-'}${adj.amount} ${adj.coin === 'gold' ? 'Ouro' : adj.coin === 'silver' ? 'Prata' : 'Bronze'} (${adj.reason})`,
    )
  }
  const pendingNovelItems: string[] = []
  for (const item of entry.inventoryChanges) {
    if (item.pendingCatalogReview) pendingNovelItems.push(item.itemName)
    occurrences.push(
      `${item.action}: ${item.itemName} ×${item.quantity}${item.origin ? ` (${item.origin})` : ''}${item.alreadyReflectedInFinalResources ? ' [efeito já no valor final]' : ''}`,
    )
  }
  for (const cond of entry.conditions) {
    occurrences.push(`${cond.action === 'add' ? 'Condição aplicada' : 'Condição removida'}: ${cond.name}`)
  }
  for (const mission of entry.missions ?? []) {
    const label =
      mission.status === 'completed' ? 'Missão concluída' : mission.status === 'failed' ? 'Missão falhada' : 'Progresso de missão'
    occurrences.push(`${label}: ${mission.title}${mission.note ? ` (${mission.note})` : ''}`)
  }
  const hasVersionConflict = Boolean(
    currentSnap &&
      (currentSnap.sheetRevision !== base.sheetRevision || currentSnap.walletRevision !== base.walletRevision),
  )

  return {
    characterId: entry.characterId,
    characterName: entry.characterName,
    participantDisplayName: entry.participantDisplayName,
    status: entry.status,
    before: base,
    projected: {
      hp: nextHp,
      blood: nextBlood,
      will: nextWill,
      mana: nextMana,
      ...(nextDreamEssence ? { dreamEssence: nextDreamEssence } : {}),
      xpTotal: base.xp.total + Math.max(0, Math.floor(entry.xpGain || 0)),
      xpGain: Math.max(0, Math.floor(entry.xpGain || 0)),
      coins,
      pendingNovelItems,
      occurrences,
    },
    hasVersionConflict,
    currentSnapshot: currentSnap,
  }
}

export async function getOrInitPresencialRecord(sessionId: string): Promise<{
  record: PresencialSessionRecord
  previews: PresencialEntryPreview[]
}> {
  await Promise.all([
    syncPresencialResultsIfStale({ fresh: true }),
    syncProfilesIfStale({ fresh: true }),
    syncCourtIfStale({ fresh: true }),
  ])
  const session = getScheduledSession(sessionId)
  if (!session) throw new NotFoundError('Sessão não encontrada.')
  ensurePresencialSessionAllowed(session)

  const existing = records.get(sessionId)
  const eligible = eligibleEffectiveParticipants(session)
  const campaignId = session.chronicleName || session.tableMeta?.campaignName || 'beladona'
  const nowIso = new Date().toISOString()

  if (!existing) {
    const entries = eligible
      .filter((p) => Boolean(getCharacter(p.participantEmail, p.characterId)))
      .map((p) => buildEmptyProposalForParticipant(p))
    const draft: PresencialSessionRecord = {
      sessionId,
      campaignId,
      recordVersion: 1,
      status: 'draft',
      entries,
      receipts: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    return {
      record: draft,
      previews: draft.entries.map(buildPresencialPreview),
    }
  }

  // Acrescenta eventuais participantes efetivos ainda não presentes no rascunho
  const knownIds = new Set(existing.entries.map((e) => e.characterId))
  const mergedEntries = [...existing.entries]
  for (const p of eligible) {
    if (!knownIds.has(p.characterId) && getCharacter(p.participantEmail, p.characterId)) {
      mergedEntries.push(buildEmptyProposalForParticipant(p))
    }
  }
  const view: PresencialSessionRecord = { ...clone(existing), entries: clone(mergedEntries) }
  return {
    record: view,
    previews: view.entries.map(buildPresencialPreview),
  }
}

export function getPresencialReceiptsForSession(sessionId: string): PresencialReceipt[] {
  return clone(records.get(sessionId)?.receipts ?? [])
}

export type PresencialEntryInput = {
  characterId: string
  resources?: PresencialResourcePatch
  conditions?: PresencialConditionChange[]
  missions?: PresencialMissionProgress[]
  xpGain?: number
  xpOrigin?: string
  currencyAdjustments?: PresencialCurrencyAdjustment[]
  inventoryChanges?: Array<Omit<PresencialInventoryChange, 'id'> & { id?: string }>
  notes?: string
}

function normalizeInventoryChanges(
  raw: Array<Omit<PresencialInventoryChange, 'id'> & { id?: string }>,
  character: ProfileCharacter,
  isNarrator: boolean,
): PresencialInventoryChange[] {
  return raw.map((item) => {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1))
    const name = (item.itemName ?? '').trim()
    if (!name) throw new ValidationError('Informe o nome do item no registro presencial.')
    const bagItem =
      (item.itemId ? character.inventory.find((i) => i.id === item.itemId) : null) ??
      character.inventory.find((i) => foldLookup(i.name) === foldLookup(name)) ??
      null
    const catalogEntity = item.entityId ? getEntity(item.entityId) : null

    const isAddition = item.action === 'espolio' || item.action === 'recompensa'
    const isNovel = isAddition && !bagItem && !catalogEntity && !item.resolvedCategory
    const pendingCatalogReview = isNovel
      ? true
      : isNarrator
        ? Boolean(item.pendingCatalogReview)
        : Boolean(item.pendingCatalogReview || isNovel)

    return {
      id: item.id?.trim() || randomUUID(),
      action: item.action,
      itemId: bagItem?.id ?? item.itemId ?? null,
      entityId: catalogEntity?.id ?? item.entityId ?? null,
      itemName: catalogEntity?.name ?? bagItem?.name ?? name,
      quantity: qty,
      origin: (item.origin ?? '').trim() || 'Registro presencial',
      justification: item.justification?.trim() || undefined,
      alreadyReflectedInFinalResources:
        item.action === 'consumo' ? item.alreadyReflectedInFinalResources !== false : false,
      durabilityDelta: typeof item.durabilityDelta === 'number' ? Math.trunc(item.durabilityDelta) : undefined,
      equipState: typeof item.equipState === 'boolean' ? item.equipState : undefined,
      pendingCatalogReview,
      resolvedCategory: item.resolvedCategory,
      resolvedRarity: item.resolvedRarity,
      resolvedWeightKg: item.resolvedWeightKg,
      resolvedDefenseBonus: item.resolvedDefenseBonus,
      resolvedDescription: item.resolvedDescription,
    }
  })
}

/**
 * R39: Jogador envia proposta SOMENTE para a ficha com que participou efetivamente.
 * Nunca altera a ficha oficial nem a carteira.
 */
export async function submitPlayerPresencialProposal(params: {
  sessionId: string
  playerEmail: string
  entry: PresencialEntryInput
}): Promise<{ record: PresencialSessionRecord; preview: PresencialEntryPreview }> {
  return runExclusive(`presencial:${params.sessionId}`, async () => {
    await Promise.all([
      syncPresencialResultsIfStale({ fresh: true }),
      syncProfilesIfStale({ fresh: true }),
      syncCourtIfStale({ fresh: true }),
    ])
    const session = getScheduledSession(params.sessionId)
    if (!session) throw new NotFoundError('Sessão não encontrada.')
    ensurePresencialSessionAllowed(session)
    if (session.status !== 'closed') {
      throw new ConflictError('A proposta pós-sessão só pode ser enviada após o encerramento da partida presencial.')
    }

    const eligible = eligibleEffectiveParticipants(session)
    const participation = eligible.find(
      (p) => sameEmail(p.participantEmail, params.playerEmail) && p.characterId === params.entry.characterId,
    )
    if (!participation) {
      throw new ForbiddenError(
        'Você só pode enviar anotações presenciais para o personagem com que participou efetivamente desta sessão.',
      )
    }

    const ch = getCharacter(params.playerEmail, params.entry.characterId)
    if (!ch) throw new NotFoundError('Personagem não encontrado.')

    const currencyAdjustments = params.entry.currencyAdjustments ?? []
    validateCurrencyAdjustments(currencyAdjustments)
    const xpGain = Math.max(0, Math.floor(Number(params.entry.xpGain ?? 0) || 0))
    const inventoryChanges = normalizeInventoryChanges(params.entry.inventoryChanges ?? [], ch, false)

    const nowIso = new Date().toISOString()
    const campaignId = session.chronicleName || session.tableMeta?.campaignName || 'beladona'
    const currentRecord = records.get(params.sessionId) ?? {
      sessionId: params.sessionId,
      campaignId,
      recordVersion: 1,
      status: 'draft' as PresencialRecordStatus,
      entries: [],
      receipts: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    }

    if (currentRecord.status === 'confirmed') {
      throw new ConflictError('Os resultados desta sessão presencial já foram confirmados pela narradora.')
    }

    const existingIdx = currentRecord.entries.findIndex((e) => e.characterId === ch.id)
    const baseSnapshot =
      existingIdx >= 0
        ? currentRecord.entries[existingIdx].baseSnapshot
        : captureCharacterSnapshot(params.playerEmail, ch)

    const updatedEntry: PresencialCharacterProposal = {
      characterId: ch.id,
      participantEmail: participation.participantEmail,
      participantId: participation.participantId || publicPlayerId(participation.participantEmail),
      participantDisplayName: participation.displayName,
      characterName: ch.name,
      status: 'submitted',
      submittedBy: params.playerEmail,
      submittedAt: nowIso,
      returnReason: null,
      baseSnapshot,
      resources: params.entry.resources ?? {},
      conditions: params.entry.conditions ?? [],
      missions: params.entry.missions ?? [],
      xpGain,
      xpOrigin: (params.entry.xpOrigin ?? '').trim(),
      currencyAdjustments,
      inventoryChanges,
      notes: params.entry.notes?.trim() || undefined,
      updatedAt: nowIso,
    }

    if (existingIdx >= 0) currentRecord.entries[existingIdx] = updatedEntry
    else currentRecord.entries.push(updatedEntry)
    currentRecord.status = 'submitted'
    currentRecord.returnReason = null
    currentRecord.updatedAt = nowIso

    records.set(params.sessionId, currentRecord)
    await commitPresencialResults()
    return {
      record: clone(currentRecord),
      preview: buildPresencialPreview(updatedEntry),
    }
  })
}

/**
 * R39: Mestra responsável cria/edita o rascunho de resultados presenciais (não altera ficha oficial).
 */
export async function saveNarratorPresencialDraft(params: {
  sessionId: string
  user: { email: string; role: string }
  entries: PresencialEntryInput[]
}): Promise<{ record: PresencialSessionRecord; previews: PresencialEntryPreview[] }> {
  return runExclusive(`presencial:${params.sessionId}`, async () => {
    await Promise.all([
      syncPresencialResultsIfStale({ fresh: true }),
      syncProfilesIfStale({ fresh: true }),
      syncCourtIfStale({ fresh: true }),
    ])
    const session = requireSessionManager(params.sessionId, params.user)
    ensurePresencialSessionAllowed(session)
    if (session.status !== 'closed') {
      throw new ConflictError('Encerre a sessão presencial antes de registrar os resultados oficiais.')
    }

    const eligible = eligibleEffectiveParticipants(session)
    if (eligible.length === 0) {
      throw new ValidationError('Registre ao menos um participante efetivo (presente, não espectador) antes de salvar resultados.')
    }

    const nowIso = new Date().toISOString()
    const campaignId = session.chronicleName || session.tableMeta?.campaignName || 'beladona'
    const currentRecord = records.get(params.sessionId) ?? {
      sessionId: params.sessionId,
      campaignId,
      recordVersion: 1,
      status: 'draft' as PresencialRecordStatus,
      entries: [],
      receipts: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    if (currentRecord.status === 'confirmed') {
      throw new ConflictError('Os resultados desta sessão já foram confirmados. Use o fluxo de retificação para corrigir diferenças.')
    }

    for (const inputEntry of params.entries) {
      const part = eligible.find((p) => p.characterId === inputEntry.characterId)
      if (!part) {
        throw new ValidationError(
          `O personagem ${inputEntry.characterId} não consta entre os participantes efetivos desta sessão presencial.`,
        )
      }
      const ch = getCharacter(part.participantEmail, part.characterId)
      if (!ch) throw new NotFoundError(`Personagem ${part.characterName} não encontrado.`)
      const currencyAdjustments = inputEntry.currencyAdjustments ?? []
      validateCurrencyAdjustments(currencyAdjustments)
      const xpGain = Math.max(0, Math.floor(Number(inputEntry.xpGain ?? 0) || 0))
      const inventoryChanges = normalizeInventoryChanges(inputEntry.inventoryChanges ?? [], ch, true)

      const existingIdx = currentRecord.entries.findIndex((e) => e.characterId === ch.id)
      const baseSnapshot =
        existingIdx >= 0
          ? currentRecord.entries[existingIdx].baseSnapshot
          : captureCharacterSnapshot(part.participantEmail, ch)

      const nextEntry: PresencialCharacterProposal = {
        characterId: ch.id,
        participantEmail: part.participantEmail,
        participantId: part.participantId || publicPlayerId(part.participantEmail),
        participantDisplayName: part.displayName,
        characterName: ch.name,
        status: currentRecord.status === 'submitted' ? 'submitted' : 'draft',
        submittedBy: existingIdx >= 0 ? currentRecord.entries[existingIdx].submittedBy : params.user.email,
        submittedAt: existingIdx >= 0 ? currentRecord.entries[existingIdx].submittedAt : null,
        returnReason: null,
        baseSnapshot,
        resources: inputEntry.resources ?? {},
        conditions: inputEntry.conditions ?? [],
        missions: inputEntry.missions ?? [],
        xpGain,
        xpOrigin: (inputEntry.xpOrigin ?? '').trim(),
        currencyAdjustments,
        inventoryChanges,
        notes: inputEntry.notes?.trim() || undefined,
        updatedAt: nowIso,
      }
      if (existingIdx >= 0) currentRecord.entries[existingIdx] = nextEntry
      else currentRecord.entries.push(nextEntry)
    }

    currentRecord.updatedAt = nowIso
    records.set(params.sessionId, currentRecord)
    await commitPresencialResults()
    return {
      record: clone(currentRecord),
      previews: currentRecord.entries.map(buildPresencialPreview),
    }
  })
}

export async function returnPresencialForAdjustment(params: {
  sessionId: string
  user: { email: string; role: string }
  reason: string
  characterId?: string
}): Promise<PresencialSessionRecord> {
  return runExclusive(`presencial:${params.sessionId}`, async () => {
    await syncPresencialResultsIfStale({ fresh: true })
    const session = requireSessionManager(params.sessionId, params.user)
    ensurePresencialSessionAllowed(session)
    const rec = records.get(params.sessionId)
    if (!rec) throw new NotFoundError('Nenhum registro presencial iniciado para esta sessão.')
    if (rec.status === 'confirmed') {
      throw new ConflictError('Resultados já confirmados não podem ser devolvidos; utilize retificação.')
    }
    const cleanReason = params.reason.trim()
    if (!cleanReason) throw new ValidationError('Informe o motivo da devolução para ajuste.')
    const nowIso = new Date().toISOString()
    rec.status = 'returned'
    rec.returnReason = cleanReason
    rec.updatedAt = nowIso
    for (const entry of rec.entries) {
      if (!params.characterId || entry.characterId === params.characterId) {
        entry.status = 'returned'
        entry.returnReason = cleanReason
        entry.updatedAt = nowIso
      }
    }
    records.set(params.sessionId, rec)
    await commitPresencialResults()
    return clone(rec)
  })
}

function validateEntryBeforeConfirm(entry: PresencialCharacterProposal): void {
  const chBefore = getCharacter(entry.participantEmail, entry.characterId)
  if (!chBefore) throw new NotFoundError(`Personagem ${entry.characterName} não encontrado.`)

  validateCurrencyAdjustments(entry.currencyAdjustments ?? [])

  // Validar itens pendentes, quantidades acumuladas por item, reservas e itens protegidos ANTES de qualquer mutação
  const requiredByItemId = new Map<string, { item: CharacterInventoryItem; needed: number }>()
  for (const inv of entry.inventoryChanges) {
    if (inv.pendingCatalogReview) {
      throw new ValidationError(
        `O item inédito "${inv.itemName}" está pendente de definição pela mestra antes da confirmação.`,
      )
    }
    if (inv.action === 'consumo' || inv.action === 'perda' || inv.action === 'desgaste' || inv.action === 'equipamento') {
      const target =
        (inv.itemId ? chBefore.inventory.find((i) => i.id === inv.itemId) : null) ??
        chBefore.inventory.find((i) => foldLookup(i.name) === foldLookup(inv.itemName))
      if (!target) {
        throw new ValidationError(`Item "${inv.itemName}" não está na bolsa de ${chBefore.name}.`)
      }
      if (inv.action === 'perda' && target.missionProtected) {
        throw new ValidationError(`O item "${target.name}" está protegido por missão e não pode ser perdido.`)
      }
      if (inv.action === 'consumo' || inv.action === 'perda') {
        const cur = requiredByItemId.get(target.id) ?? { item: target, needed: 0 }
        cur.needed += Math.max(1, Math.floor(inv.quantity ?? 1))
        requiredByItemId.set(target.id, cur)
      }
    }
  }
  for (const { item: target, needed } of requiredByItemId.values()) {
    const totalQty = Math.max(1, Math.floor(target.quantity ?? 1))
    const reserved = Math.max(0, Math.floor(target.reservedQuantity ?? 0))
    const available = Math.max(0, totalQty - reserved)
    if (needed > available) {
      throw new ValidationError(
        `Quantidade insuficiente de "${target.name}" na bolsa de ${chBefore.name} (disponível: ${available}, solicitado: ${needed}).`,
      )
    }
  }

  // Validar saldo suficiente (incluindo recompensas anteriores na sequência) antes de aplicar perdas narrativas
  const walletNow = getCourtWallet(entry.participantEmail, entry.characterId)
  let simBronze = totalBronzeFromCoins({
    gold: walletNow.gold,
    silver: walletNow.silver,
    bronze: walletNow.copper,
  })
  const coinFactor: Record<Coin, number> = {
    gold: COIN_CONVERSION.bronzePerGold,
    silver: COIN_CONVERSION.bronzePerSilver,
    copper: 1,
  }
  for (const adj of entry.currencyAdjustments ?? []) {
    const deltaBronze = Math.floor(adj.amount) * coinFactor[adj.coin]
    if (adj.kind === 'reward') {
      simBronze += deltaBronze
    } else {
      if (simBronze < deltaBronze) {
        throw new ValidationError(
          `Saldo insuficiente para perda narrativa de ${adj.amount} ${adj.coin} em ${chBefore.name}.`,
        )
      }
      simBronze -= deltaBronze
    }
  }
}

async function applyEntryMutationsToCharacter(params: {
  session: ScheduledSession
  entry: PresencialCharacterProposal
  actorEmail: string
  reason: string
}): Promise<{ before: PresencialCharacterSnapshot; after: PresencialCharacterSnapshot; summaryLines: string[] }> {
  const { session, entry, actorEmail } = params
  const email = entry.participantEmail
  const chBefore = getCharacter(email, entry.characterId)
  if (!chBefore) throw new NotFoundError(`Personagem ${entry.characterName} não encontrado.`)

  validateEntryBeforeConfirm(entry)

  const before = captureCharacterSnapshot(email, chBefore)
  const summaryLines: string[] = []

  // Backup completo do perfil para rollback atômico em caso de erro no meio
  const profileBackup = getProfile(email) ? clone(getProfile(email)!) : null

  try {
    // 1) Recursos vitais (Antes -> Depois): poções com alreadyReflectedInFinalResources NÃO curam novamente!
    const chLive = getCharacter(email, entry.characterId)!
    const nextHp = resolveResourceAfter(chLive.hp, entry.resources.hpFinal, entry.resources.hpDelta)
    if (nextHp.current !== chLive.hp.current) {
      summaryLines.push(`Vida: ${chLive.hp.current}/${chLive.hp.max} → ${nextHp.current}/${nextHp.max}`)
      chLive.hp = nextHp
    }
    if (chLive.blood) {
      const nextBlood = resolveResourceAfter(chLive.blood, entry.resources.bloodFinal, entry.resources.bloodDelta)
      if (nextBlood.current !== chLive.blood.current) {
        summaryLines.push(`Sangue: ${chLive.blood.current}/${chLive.blood.max} → ${nextBlood.current}/${nextBlood.max}`)
        chLive.blood = nextBlood
      }
    }
    if (chLive.will) {
      const nextWill = resolveResourceAfter(chLive.will, entry.resources.willFinal, entry.resources.willDelta)
      if (nextWill.current !== chLive.will.current) {
        summaryLines.push(`Vontade: ${chLive.will.current}/${chLive.will.max} → ${nextWill.current}/${nextWill.max}`)
        chLive.will = nextWill
      }
    }
    if (chLive.mana) {
      const nextMana = resolveResourceAfter(chLive.mana, entry.resources.manaFinal, entry.resources.manaDelta)
      if (nextMana.current !== chLive.mana.current) {
        summaryLines.push(`Mana: ${chLive.mana.current}/${chLive.mana.max} → ${nextMana.current}/${nextMana.max}`)
        chLive.mana = nextMana
      }
    }
    if (chLive.dreamEssence) {
      const nextEss = resolveResourceAfter(
        chLive.dreamEssence,
        entry.resources.dreamEssenceFinal,
        entry.resources.dreamEssenceDelta,
      )
      if (nextEss.current !== chLive.dreamEssence.current) {
        summaryLines.push(`Essência: ${chLive.dreamEssence.current}/${chLive.dreamEssence.max} → ${nextEss.current}/${nextEss.max}`)
        chLive.dreamEssence = nextEss
      }
    }

    // 2) Inventário presencial (sem débito de moedas e sem baixa de estoque na loja!)
    for (const inv of entry.inventoryChanges) {
      if (inv.action === 'espolio' || inv.action === 'recompensa') {
        const entity = inv.entityId ? getEntity(inv.entityId) : null
        const existingStack = chLive.inventory.find(
          (i) =>
            (inv.entityId && i.sourceEntityId === inv.entityId) ||
            foldLookup(i.name) === foldLookup(inv.itemName),
        )
        if (existingStack && !entity?.defense && existingStack.category !== 'weapon' && existingStack.category !== 'armor') {
          existingStack.quantity = Math.max(1, Math.floor(existingStack.quantity ?? 1)) + inv.quantity
        } else {
          chLive.inventory.push({
            id: randomUUID(),
            name: entity?.name ?? inv.itemName,
            description: inv.resolvedDescription ?? entity?.description ?? `Obtido em sessão presencial (${inv.origin}).`,
            category: inv.resolvedCategory ?? (entity?.kind === 'consumable' ? 'elixir' : 'other'),
            rarity: inv.resolvedRarity ?? entity?.rarity ?? 'comum',
            weightKg: inv.resolvedWeightKg ?? entity?.weightKg ?? 0.2,
            equipped: false,
            status: 'ok',
            quantity: inv.quantity,
            ...(typeof inv.resolvedDefenseBonus === 'number'
              ? { defenseBonus: inv.resolvedDefenseBonus }
              : typeof entity?.defense === 'number'
                ? { defenseBonus: entity.defense }
                : {}),
            ...(entity ? { sourceEntityId: entity.id } : {}),
          })
        }
        summaryLines.push(`${inv.action === 'espolio' ? 'Espólio' : 'Recompensa'}: +${inv.quantity} ${inv.itemName} (${inv.origin})`)
      } else if (inv.action === 'consumo' || inv.action === 'perda') {
        const idx = chLive.inventory.findIndex(
          (i) => (inv.itemId && i.id === inv.itemId) || foldLookup(i.name) === foldLookup(inv.itemName),
        )
        if (idx >= 0) {
          const target = chLive.inventory[idx]
          let appliedHealNote = ''
          if (inv.action === 'consumo' && inv.alreadyReflectedInFinalResources === false) {
            const qty = Math.max(1, Math.floor(inv.quantity || 1))
            const healParts: string[] = []
            if (typeof target.healHp === 'number' && target.healHp > 0) {
              const prev = chLive.hp.current
              chLive.hp = { ...chLive.hp, current: Math.min(chLive.hp.max, prev + Math.floor(target.healHp) * qty) }
              if (chLive.hp.current > prev) healParts.push(`+${chLive.hp.current - prev} HP`)
            }
            if (chLive.mana && typeof target.healMana === 'number' && target.healMana > 0) {
              const prev = chLive.mana.current
              chLive.mana = { ...chLive.mana, current: Math.min(chLive.mana.max, prev + Math.floor(target.healMana) * qty) }
              if (chLive.mana.current > prev) healParts.push(`+${chLive.mana.current - prev} Mana`)
            }
            if (chLive.blood && typeof target.healBlood === 'number' && target.healBlood > 0) {
              const prev = chLive.blood.current
              chLive.blood = { ...chLive.blood, current: Math.min(chLive.blood.max, prev + Math.floor(target.healBlood) * qty) }
              if (chLive.blood.current > prev) healParts.push(`+${chLive.blood.current - prev} Sangue`)
            }
            if (healParts.length > 0) appliedHealNote = ` (aplicado ${healParts.join(', ')})`
          }
          const curQty = Math.max(1, Math.floor(target.quantity ?? 1))
          const nextQty = curQty - inv.quantity
          if (nextQty <= 0) chLive.inventory.splice(idx, 1)
          else target.quantity = nextQty
          summaryLines.push(
            `${inv.action === 'consumo' ? 'Consumo' : 'Perda'}: -${inv.quantity} ${target.name}${
              inv.alreadyReflectedInFinalResources
                ? ' (baixa de quantidade; efeito já no HP/recurso final)'
                : appliedHealNote
            }`,
          )
        }
      } else if (inv.action === 'desgaste') {
        const target = chLive.inventory.find(
          (i) => (inv.itemId && i.id === inv.itemId) || foldLookup(i.name) === foldLookup(inv.itemName),
        )
        if (target && target.durability) {
          const delta = inv.durabilityDelta ?? -inv.quantity
          target.durability.current = Math.max(0, Math.min(target.durability.max, target.durability.current + delta))
          if (target.durability.current === 0) target.status = 'broken'
          summaryLines.push(`Desgaste: ${target.name} (${target.durability.current}/${target.durability.max})`)
        }
      } else if (inv.action === 'equipamento') {
        const target = chLive.inventory.find(
          (i) => (inv.itemId && i.id === inv.itemId) || foldLookup(i.name) === foldLookup(inv.itemName),
        )
        if (target) {
          target.equipped = inv.equipState ?? !target.equipped
          summaryLines.push(`Equipamento: ${target.name} ${target.equipped ? 'equipado' : 'desequipado'}`)
        }
      }
    }

    // Recalcular CA e revisão
    const caAfter = computeArmorClassFromState({
      caBaseRoll: chLive.vitals?.caBaseRoll ?? null,
      caValue: chLive.vitals?.caValue ?? null,
      caBaseBonus: chLive.vitals?.caBaseBonus ?? null,
      level: chLive.level,
      inventory: chLive.inventory,
    })
    chLive.sheetRevision = (chLive.sheetRevision ?? 0) + 1
    chLive.history = [
      {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: 'session' as const,
        title: `Resultados presenciais confirmados · ${session.title}`,
        detail: summaryLines.join(' · ') || params.reason,
        sessionId: session.id,
      },
      ...(chLive.history ?? []),
    ].slice(0, 100)
    await commitProfileIfExists(email)

    // 3) Condições
    for (const cond of entry.conditions) {
      if (cond.action === 'add') {
        await applyConditionToCharacter({
          email,
          characterId: entry.characterId,
          conditionKey: foldLookup(cond.name) || 'condicao',
          actorEmail,
          sessionId: session.id,
          name: cond.name,
          effectText: cond.effectText,
          remainingTurns: cond.remainingTurns ?? null,
          source: `Sessão presencial · ${session.title}`,
        })
        summaryLines.push(`Condição: ${cond.name}`)
      } else {
        const currentChar = getCharacter(email, entry.characterId)
        const matchedEff = (currentChar?.effects ?? []).find((e) => foldLookup(e.name) === foldLookup(cond.name))
        if (matchedEff) {
          await removeConditionFromCharacter({
            email,
            characterId: entry.characterId,
            effectIdOrKey: matchedEff.id,
            actorEmail,
            sessionId: session.id,
          })
          summaryLines.push(`Condição removida: ${cond.name}`)
        }
      }
    }

    // 4) XP (servidor calcula nível, total acumulado e saldo para próxima meta — R13 + R41!)
    if (entry.xpGain > 0) {
      await applyCharacterXp(email, entry.characterId, entry.xpGain, {
        actorEmail,
        sessionId: session.id,
      })
      summaryLines.push(`XP: +${entry.xpGain}${entry.xpOrigin ? ` (${entry.xpOrigin})` : ''}`)
    }

    // 5) Moedas (créditos legítimos ou perdas narrativas — nunca simula compra)
    for (const adj of entry.currencyAdjustments) {
      if (adj.kind === 'reward') {
        await creditCoins(email, adj.coin, adj.amount, `Presencial · ${session.title} — ${adj.reason}`, {
          actorEmail,
          sessionId: session.id,
          characterId: entry.characterId,
        })
        summaryLines.push(`+${adj.amount} ${adj.coin === 'gold' ? 'Ouro' : adj.coin === 'silver' ? 'Prata' : 'Bronze'} (${adj.reason})`)
      } else {
        const debited = await debitCoins(email, adj.coin, adj.amount, `Perda narrativa presencial · ${session.title} — ${adj.reason}`, {
          actorEmail,
          sessionId: session.id,
          characterId: entry.characterId,
        })
        if (!debited.ok) {
          throw new ValidationError(`Saldo insuficiente para perda narrativa de ${adj.amount} ${adj.coin} em ${entry.characterName}.`)
        }
        summaryLines.push(`-${adj.amount} ${adj.coin === 'gold' ? 'Ouro' : adj.coin === 'silver' ? 'Prata' : 'Bronze'} (${adj.reason})`)
      }
    }

    const chAfter = getCharacter(email, entry.characterId)!
    const after = captureCharacterSnapshot(email, chAfter)
    after.caValue = caAfter.total ?? after.caValue
    return { before, after, summaryLines }
  } catch (err) {
    if (profileBackup) {
      await restoreSingleProfile(profileBackup).catch(() => undefined)
    }
    throw err
  }
}

/**
 * R44: Confirma resultados presenciais de forma idempotente com verificação de conflito de versão.
 */
export async function confirmPresencialResults(params: {
  sessionId: string
  user: { email: string; role: string }
  recordVersion?: number
  acknowledgeConflicts?: boolean
  reason?: string
}): Promise<{
  record: PresencialSessionRecord
  receipts: PresencialReceipt[]
  replayed: boolean
}> {
  return runExclusive(`presencial:${params.sessionId}`, async () => {
    await Promise.all([
      syncPresencialResultsIfStale({ fresh: true }),
      syncProfilesIfStale({ fresh: true }),
      syncCourtIfStale({ fresh: true }),
    ])
    const session = requireSessionManager(params.sessionId, params.user)
    ensurePresencialSessionAllowed(session)
    if (session.status !== 'closed') {
      throw new ConflictError('A sessão presencial precisa estar encerrada antes de confirmar os resultados.')
    }

    const rec = records.get(params.sessionId)
    if (!rec || rec.entries.length === 0) {
      throw new ValidationError('Nenhum resultado presencial preenchido para confirmar.')
    }

    const targetVersion = params.recordVersion ?? rec.recordVersion

    // R44 Idempotência: se esta sessão já foi confirmada (mesmo após retificações que avançaram recordVersion),
    // devolve exatamente os recibos iniciais sem jamais reaplicar ganhos!
    const initialReceipts = rec.receipts.filter((r) => !r.isRectification)
    if (rec.status === 'confirmed' && initialReceipts.length > 0) {
      return {
        record: clone(rec),
        receipts: clone(initialReceipts),
        replayed: true,
      }
    }

    // R44 Conferência de conflito de versão de ficha e carteira ANTES de alterar qualquer ficha
    const conflicts: Array<{
      characterId: string
      characterName: string
      base: PresencialCharacterSnapshot
      current: PresencialCharacterSnapshot
      proposed: PresencialEntryPreview['projected']
    }> = []

    for (const entry of rec.entries) {
      const ch = getCharacter(entry.participantEmail, entry.characterId)
      if (!ch) throw new NotFoundError(`Ficha ${entry.characterName} não encontrada.`)
      const currentSnap = captureCharacterSnapshot(entry.participantEmail, ch)
      if (
        currentSnap.sheetRevision !== entry.baseSnapshot.sheetRevision ||
        currentSnap.walletRevision !== entry.baseSnapshot.walletRevision
      ) {
        conflicts.push({
          characterId: entry.characterId,
          characterName: entry.characterName,
          base: entry.baseSnapshot,
          current: currentSnap,
          proposed: buildPresencialPreview(entry).projected,
        })
      }
    }

    if (conflicts.length > 0 && !params.acknowledgeConflicts) {
      throw new ConflictError(
        'Uma ou mais fichas ou carteiras foram alteradas após o início deste registro presencial. Revise base, atual e proposto antes de confirmar.',
        {
          code: 'VERSION_CONFLICT',
          conflicts,
        },
      )
    }

    // Pré-valida TODAS as entradas antes de aplicar mutações em qualquer ficha (evita aplicação parcial multi-personagem)
    for (const entry of rec.entries) {
      validateEntryBeforeConfirm(entry)
    }

    const confirmedAt = new Date().toISOString()
    const reason = params.reason?.trim() || `Confirmação de resultados presenciais · ${session.title}`
    const newReceipts: PresencialReceipt[] = []

    for (const entry of rec.entries) {
      const idempotencyKey = `${session.id}::${entry.characterId}::v${targetVersion}`
      const alreadyReceipt = rec.receipts.find((r) => r.idempotencyKey === idempotencyKey)
      if (alreadyReceipt) {
        newReceipts.push(alreadyReceipt)
        continue
      }
      const applied = await applyEntryMutationsToCharacter({
        session,
        entry,
        actorEmail: params.user.email,
        reason,
      })
      const receipt: PresencialReceipt = {
        id: randomUUID(),
        idempotencyKey,
        sessionId: session.id,
        campaignId: rec.campaignId,
        characterId: entry.characterId,
        characterName: entry.characterName,
        participantEmail: entry.participantEmail,
        participantId: entry.participantId,
        recordVersion: targetVersion,
        confirmedAt,
        confirmedBy: params.user.email,
        reason,
        before: applied.before,
        after: applied.after,
        summaryLines: applied.summaryLines,
        rectificationOfReceiptId: null,
        isRectification: false,
      }
      rec.receipts.push(receipt)
      newReceipts.push(receipt)
      entry.status = 'confirmed'
      entry.updatedAt = confirmedAt
      await recordOperation({
        email: entry.participantEmail,
        actorEmail: params.user.email,
        kind: 'action',
        summary: `Recibo presencial (${receipt.id.slice(0, 8)}) · ${session.title}: ${applied.summaryLines.join('; ')}`,
        sessionId: session.id,
        characterId: entry.characterId,
      })
    }

    rec.status = 'confirmed'
    rec.returnReason = null
    rec.updatedAt = confirmedAt
    records.set(params.sessionId, rec)
    await commitPresencialResults()

    // Expor recibo no Handout do Histórico
    const handout = await ensureHandoutForScheduledSession(session.id)
    if (handout) {
      const receiptDigest = newReceipts
        .map((r) => `${r.characterName}: ${r.summaryLines.join(' · ') || 'Sem alterações numéricas'}`)
        .join('\n')
      await updateHandout(handout.id, {
        status: 'closed',
        narrativeSummary: handout.narrativeSummary
          ? `${handout.narrativeSummary}\n\n[Recibo presencial confirmado]\n${receiptDigest}`
          : `[Recibo presencial confirmado]\n${receiptDigest}`,
      }).catch(() => undefined)
    }

    return {
      record: clone(rec),
      receipts: clone(newReceipts),
      replayed: false,
    }
  })
}

/**
 * R44: Retificação pós-confirmação — gera recibo vinculado com justificativa obrigatória e aplica SOMENTE o delta.
 */
export async function rectifyPresencialResult(params: {
  sessionId: string
  user: { email: string; role: string }
  originalReceiptId: string
  justification: string
  delta: {
    hpDelta?: number
    xpDelta?: number
    currencyAdjustments?: PresencialCurrencyAdjustment[]
    inventoryChanges?: Array<Omit<PresencialInventoryChange, 'id'> & { id?: string }>
  }
}): Promise<{ receipt: PresencialReceipt; record: PresencialSessionRecord }> {
  return runExclusive(`presencial:${params.sessionId}`, async () => {
    await Promise.all([
      syncPresencialResultsIfStale({ fresh: true }),
      syncProfilesIfStale({ fresh: true }),
      syncCourtIfStale({ fresh: true }),
    ])
    const session = requireSessionManager(params.sessionId, params.user)
    ensurePresencialSessionAllowed(session)
    const rec = records.get(params.sessionId)
    if (!rec || rec.status !== 'confirmed') {
      throw new ConflictError('A retificação só existe após a confirmação inicial dos resultados presenciais.')
    }
    const original = rec.receipts.find((r) => r.id === params.originalReceiptId)
    if (!original) {
      throw new NotFoundError('Recibo original não encontrado para vinculação da retificação.')
    }
    const justification = params.justification.trim()
    if (justification.length < 4) {
      throw new ValidationError('Informe uma justificativa clara para a retificação.')
    }

    const ch = getCharacter(original.participantEmail, original.characterId)
    if (!ch) throw new NotFoundError('Personagem do recibo original não encontrado.')

    const currencyAdjustments = params.delta.currencyAdjustments ?? []
    validateCurrencyAdjustments(currencyAdjustments)
    const inventoryChanges = normalizeInventoryChanges(params.delta.inventoryChanges ?? [], ch, true)
    const xpGain = Math.max(0, Math.floor(Number(params.delta.xpDelta ?? 0) || 0))

    const syntheticEntry: PresencialCharacterProposal = {
      characterId: ch.id,
      participantEmail: original.participantEmail,
      participantId: original.participantId,
      participantDisplayName: ch.name,
      characterName: ch.name,
      status: 'confirmed',
      baseSnapshot: captureCharacterSnapshot(original.participantEmail, ch),
      resources: {
        hpDelta: typeof params.delta.hpDelta === 'number' ? Math.trunc(params.delta.hpDelta) : null,
      },
      conditions: [],
      missions: [],
      xpGain,
      xpOrigin: `Retificação · ${justification}`,
      currencyAdjustments,
      inventoryChanges,
      updatedAt: new Date().toISOString(),
    }

    const applied = await applyEntryMutationsToCharacter({
      session,
      entry: syntheticEntry,
      actorEmail: params.user.email,
      reason: `Retificação (${original.id.slice(0, 8)}): ${justification}`,
    })

    rec.recordVersion += 1
    const confirmedAt = new Date().toISOString()
    const rectReceipt: PresencialReceipt = {
      id: randomUUID(),
      idempotencyKey: `${session.id}::${ch.id}::rect::v${rec.recordVersion}`,
      sessionId: session.id,
      campaignId: rec.campaignId,
      characterId: ch.id,
      characterName: ch.name,
      participantEmail: original.participantEmail,
      participantId: original.participantId,
      recordVersion: rec.recordVersion,
      confirmedAt,
      confirmedBy: params.user.email,
      reason: justification,
      before: applied.before,
      after: applied.after,
      summaryLines: applied.summaryLines,
      rectificationOfReceiptId: original.id,
      isRectification: true,
    }
    rec.receipts.push(rectReceipt)
    rec.updatedAt = confirmedAt
    records.set(params.sessionId, rec)
    await commitPresencialResults()

    await recordOperation({
      email: original.participantEmail,
      actorEmail: params.user.email,
      kind: 'adjustment',
      summary: `Retificação presencial (${rectReceipt.id.slice(0, 8)} -> ${original.id.slice(0, 8)}): ${justification}`,
      sessionId: session.id,
      characterId: ch.id,
    })

    return { receipt: clone(rectReceipt), record: clone(rec) }
  })
}

export { addItemToCharacterInventory }
