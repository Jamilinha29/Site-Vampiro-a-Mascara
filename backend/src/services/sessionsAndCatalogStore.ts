import { randomInt, randomUUID } from 'node:crypto'
import { dbDeleteEntity, dbLoadEntities, dbLoadGrimoireSpells, dbUpsertEntity } from './catalogEntitiesDb.js'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  documentWeight,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import {
  DEFAULT_TIME_ZONE,
  formatShortDayMonthBR,
  nextEveningInTimeZone,
  zonedDayStart,
  zonedMondayWeekStart,
  zonedMonthStart,
} from './dateFormat.js'
import {
  addItemToCharacterInventory,
  adjustCharacterHp,
  advanceTurnEffects,
  appendCharacterHistoryEvent,
  applyCharacterXp,
  creditCharacterPurse,
  grantCharacterCraftDiscount,
  wearCharacterWeapon,
  applyConditionToCharacter,
  getProfile,
  pauseEffectsForSeats,
  removeConditionFromCharacter,
  restoreCharacterVitalsSnapshot,
  resumeEffectsForSeats,
  transferCharacterInheritance,
  type ActiveEffect,
  type ConditionTickEvent,
} from './profileStore.js'
import { listEffectiveReference, listReference } from './compendiumCatalogStore.js'
import { readRules } from './campaignRulesConfig.js'
import { publishSessionEvent } from './sessionRealtime.js'
import { readJsonFile, writeJsonFile } from './localJsonStorage.js'
import { parseLootGrants, resolveD5Prize, type LootGrant } from './encounterD5Loot.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import { getSupabaseAdmin, isSharedDeploymentEnvironment } from './supabaseClient.js'
import {
  CRAFT_DISCOUNT_BASE_PERCENT,
  CRAFT_DISCOUNT_MAX_AFFINITY,
  CRAFT_DISCOUNT_MAX_PERCENT,
  DEFAULT_TURN_ECONOMY,
  FOG_OF_WAR_MONSTER_FIELDS,
  FOG_OF_WAR_NPC_FIELDS,
  buildCombatTurnOrder,
  computeArmorClassFromState,
  computeDefendedDamage,
  computeEncounterXp,
  computeInitiativeSpec,
  computeMaxEnemyReactions,
  defaultBaseXpForThreatLevel,
  evaluateConditionDomainForTarget,
  foldLookup,
  formatInitiativeDisplay,
  inferConditionMechanics,
  inferEnemyReactionTier,
  isConditionHidden,
  isCraftFamilyDiscountEligible,
  monsterHasTwoPhases,
  normalizeActorEconomyKey,
  normalizeConditionVisibility,
  parseIntegerFromText,
  parseMonsterLootList,
  resolveCanonicalCraftFamily,
  shouldAlertPhase2,
  sumConditionRollModifiers,
  type CombatInitiativeParticipant,
  type CombatTurnOrderMode,
  type ConditionTickTrigger,
  type ConditionVisibility,
  type CraftDiscountEligibleFamily,
  type EncounterMultiplierKey,
  type EnemyReactionTier,
  type FogOfWarFieldKey,
  type InitiativeRuleMode,
  type NpcAttitude,
  type NpcCombatAlignment,
  type NpcNarrativeRole,
  type ReactionDecisionKind,
  type SubclassDiceOverride,
  type TurnEconomyState,
} from './rpgRulesEngine.js'

export type EntityKind = 'npc' | 'monster' | 'equipment' | 'consumable' | 'archive' | 'download'

export type ArchiveCategory = 'chronicles' | 'relics' | 'rituals'
export type ShopCategory = 'gear' | 'consumables' | 'food' | 'materials' | 'services'
export type DownloadCategory = 'rules' | 'sheets' | 'handouts'
export type BestiaryTier = 'known' | 'classified' | 'rumors'
export type MissionPriority = 'baixa' | 'media' | 'alta'

export type AttributeMod = { attr: string; value: number }

export type ChronicleEntity = {
  id: string
  kind: EntityKind
  name: string
  description: string
  visibility: 'draft' | 'published'
  archiveCategory?: ArchiveCategory
  shopCategory?: ShopCategory
  downloadCategory?: DownloadCategory
  clan?: string
  sheetType?: string
  craftKey?: string
  craftName?: string
  bestiaryTier?: BestiaryTier
  classification?: 'grimoire' | 'amulet' | 'relic' | 'monster'
  creatureType?: string
  threatLevel?: 'inofensivo' | 'comum' | 'perigoso' | 'letal' | 'cataclismico'
  threatLevelLabel?: string
  rarity?: 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'
  weightKg?: number
  imageUrl?: string
  hpMax?: number
  manaMax?: number
  defense?: number
  abilities?: string[]
  weapons?: string[]
  lifeStatus?: 'alive' | 'dead'
  location?: string
  attributeMods?: AttributeMod[]
  relicAmuletType?: string
  magicType?: string
  cooldownText?: string
  equipmentType?: string
  serviceType?: string
  consumableKind?: 'daily' | 'food'
  healHp?: number
  healMana?: number
  healBlood?: number
  bonusAttribute?: string
  bonusValue?: number
  restrictionText?: string
  handsText?: string
  sizeText?: string
  storageText?: string
  evolutionText?: string
  materialsText?: string
  suggestedClass?: string
  roleText?: string
  regionText?: string
  habitatText?: string
  originText?: string
  extraMetadata?: Record<string, string>
  stockTotal?: number
  statsText?: string
  priceGold?: number
  priceSilver?: number
  priceCopper?: number
  priceText?: string
  consultationOnly?: boolean
  fileName?: string
  fileUrl?: string
  creatureSize?: string
  creatureSpeed?: string
  creatureSenses?: string
  defenseNote?: string
  primaryAttackName?: string
  primaryAttackDesc?: string
  secondaryAttackName?: string
  secondaryAttackDesc?: string
  sceneTrigger?: string
  narratorNotes?: string
  phasesCount?: number
  phase2Name?: string
  phase2TriggerText?: string
  phase2Abilities?: string[]
  phase2Resistances?: string
  phase2HpBonus?: number
  lootTable?: string[]
  baseXp?: number
  signs?: string
  weaknesses?: string
  resistances?: string
  isCraftMentor?: boolean
  mentorSpecialties?: string[]
  secretNote?: string
  hiddenAffiliation?: string
  revealedFields?: string[]
  chronicleScope?: string | null
  narratorScope?: string | null
  ownerEmail?: string | null
  creatureStats?: { for: number; des: number; vig: number; int: number; sab: number; car: number }
  passiveTraits?: string[]
  createdAt: string
  updatedAt: string
}

export type HandoutReward = {
  type: 'equipment' | 'consumable' | 'currency' | 'xp'
  label: string
  entityId?: string
  gold?: number
  silver?: number
  xp?: number
}

export type PartyTreasuryItem = {
  id: string
  label: string
  quantity: number
  category?: 'weapon' | 'armor' | 'elixir' | 'food' | 'ritual' | 'material' | 'trinket' | 'other'
  rarity?: 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'
  source?: string
  addedAt: string
}

export type PartyTreasuryContractRecord = {
  id: string
  characterId: string
  characterName: string
  npcName: string
  npcType: string
  contractType: string
  description: string
  createdAt: string
  createdBy: string
}

export type PartyTreasuryState = {
  gold: number
  silver: number
  copper: number
  bloodCoins: number
  sealedContracts: number
  items: PartyTreasuryItem[]
  contracts?: PartyTreasuryContractRecord[]
}

export const DEFAULT_PARTY_TREASURY: PartyTreasuryState = {
  gold: 0,
  silver: 0,
  copper: 0,
  bloodCoins: 0,
  sealedContracts: 0,
  items: [],
  contracts: [],
}

export type GroupJournalEntry = {
  id: string
  category: 'pessoas' | 'criaturas' | 'locais' | 'pistas'
  entityId?: string
  title: string
  fieldKey?: string
  fieldLabel?: string
  detailId?: string
  content: string
  revealedAt: string
  revealedBy: string
}

export type SessionUndoEntry = {
  id: string
  at: string
  actorEmail: string
  label: string
  kind: 'threat_delta' | 'condition_apply' | 'condition_remove' | 'xp_grant' | 'coin_grant'
  payload: Record<string, unknown>
}

export type PendingAttackReaction = {
  id: string
  round: number
  attackerCharacterId: string
  attackerEmail: string
  attackerName: string
  targetThreatId: string
  targetThreatName: string
  weaponName: string
  weaponId?: string | null
  weaponType?: string | null
  hitRoll: number
  hitAttribute: string
  hitBonus: number
  hitTotal: number
  targetCa: number
  status: 'awaiting_reaction' | 'ready_for_damage' | 'negated' | 'resolved'
  reactionDecision?: ReactionDecisionKind | null
  reactionRoll?: number | null
  reactionBonus?: number | null
  reactionTotal?: number | null
  reactionSucceeded?: boolean | null
  damageHalf?: boolean
  counterAttack?: {
    roll: number
    bonus: number
    total: number
    targetCa: number
    hit: boolean
    damage: number
    summary: string
  } | null
  damageRolled?: number | null
  finalDamageApplied?: number | null
  summary?: string
  createdAt: string
}

export type ThreatAttackBatchLog = {
  id: string
  round: number
  at: string
  threatId: string
  threatName: string
  mode: 'single' | 'area'
  attackLabel: string
  attackRoll: number
  attackTotal: number
  damageBase: number
  targets: Array<{
    characterId: string
    characterName: string
    targetCa: number
    hit: boolean
    damage: number
    reactionAvailable: boolean
  }>
}

export type PhasedCombatState = {
  active: boolean
  round: number
  phase: 'threat_phase' | 'players_phase'
  playerOrder: Array<{
    characterId: string
    email: string
    characterName: string
    displayName: string
    done: boolean
  }>
  activePlayerIndex: number
  threatReactions: Record<string, { current: number; max: number; tier: EnemyReactionTier }>
  pendingAttack: PendingAttackReaction | null
  threatAttackLogs: ThreatAttackBatchLog[]
  updatedAt: string
}

export type SessionHandout = {
  id: string
  title: string
  status: 'pending_close' | 'closed'
  narrativeSummary: string
  narratorWhisper?: string
  scheduledSessionId?: string
  chronicleName?: string
  narratorEmail?: string
  npcIds: string[]
  monstersSlain: Array<{ entityId: string; name: string; statsText?: string }>
  participants: Array<{
    displayName: string
    characterName: string
    rewards: HandoutReward[]
  }>
  missions: Array<{ title: string; priority: MissionPriority }>
  npcMissions?: NpcMissionOffer[]
  theaterDraftText?: string
  theaterPrivateNotes?: string
  theaterPublishedText?: string
  theaterPublishedAt?: string
  initiativeRound?: CombatInitiativeRound | null
  sceneThreats: SceneThreat[]
  sceneNpcs: SceneNpc[]
  chronicleAmbience: ChronicleAmbience
  restMode: boolean
  round?: number
  activeTurnIndex?: number
  initiativeOrder?: string[]
  turnEconomy?: Record<string, TurnEconomyState>
  partyTreasury?: PartyTreasuryState
  allowPlayerTreasuryTransfer?: boolean
  revealedFields?: Record<string, string[]>
  revealedExcerpts?: Record<string, Array<{ fieldKey: string; detailId: string; content: string }>>
  narratorRevealLog?: GroupJournalEntry[]
  settledThreatIds?: string[]
  d5Rights?: D5Right[]
  groupJournal?: GroupJournalEntry[]
  undoStack?: SessionUndoEntry[]
  phasedCombat?: PhasedCombatState | null
  publishedToPlayers: boolean
  createdAt: string
  closedAt?: string
}

export type D5Right = {
  id: string
  threatId: string
  threatName: string
  characterId: string
  email: string
  twoPhases: boolean
  lootGrants: LootGrant[]
  face?: number
  status: 'open' | 'pending_config' | 'pending_delivery' | 'delivered'
  resultLabel?: string
}

export type SceneCondition = {
  id: string
  conditionKey: string
  name: string
  effectText?: string
  removalRule?: string
  remainingTurns: number | null
  durationRounds?: number | null
  visibility?: ConditionVisibility
  tickTrigger?: ConditionTickTrigger
  rollModifier?: number | null
  recurringDamage?: number | null
  damageType?: string | null
  startedAt: string
}

export type SceneThreat = {
  id: string
  entityId: string
  name: string
  hpCurrent: number
  hpMax: number
  manaCurrent: number
  manaMax: number
  threatLevel?: ChronicleEntity['threatLevel']
  baseXp?: number
  lootItems?: string[]
  lootGrants?: LootGrant[]
  hasPhase2?: boolean
  phase2BonusApplied?: boolean
  activePhase?: 1 | 2
  phase2Name?: string
  phase2TriggerText?: string
  phase2Abilities?: string[]
  phase2Resistances?: string
  phase2HpBonus?: number
  conditions?: SceneCondition[]
}

export type NpcMissionOffer = {
  id: string
  npcId?: string
  npcName: string
  title: string
  objective?: string
  description: string
  difficulty?: string
  deadlineText?: string
  rewardSummary?: string
  rewardXp?: number
  rewardBronze?: number
  rewardSilver?: number
  rewardGold?: number
  rewardDiscountFamily?: CraftDiscountEligibleFamily
  rewardDiscountBasePercent?: number
  rewardDiscountAffinity?: number
  targetCharacterIds?: string[]
  status: 'offered' | 'accepted' | 'declined' | 'completed'
  offeredAt: string
  respondedAt?: string
  respondedBy?: string
  acceptedByCharacterIds?: string[]
  declinedByCharacterIds?: string[]
  completedAt?: string
  settledCharacterIds?: string[]
}

export type CombatInitiativeRound = {
  roundId: string
  ruleMode: InitiativeRuleMode
  turnOrderMode: CombatTurnOrderMode
  entries: CombatInitiativeParticipant[]
  orderedIds: string[]
  updatedAt: string
}

export type SceneNpc = {
  id: string
  entityId: string
  name: string
  description: string
  narrativeRole?: NpcNarrativeRole
  attitude?: NpcAttitude
  combatAlignment?: NpcCombatAlignment
  services?: string[]
  privateNotes?: string
  conditions?: SceneCondition[]
}

export type ChronicleAmbience = {
  environment: string
  climate: string
  moon: string
  atmosphere: string
}

export const DEFAULT_CHRONICLE_AMBIENCE: ChronicleAmbience = {
  environment: 'Interior urbano',
  climate: 'Névoa espessa',
  moon: 'Lua minguante',
  atmosphere: 'Máscara rígida',
}

export type SessionPresence = {
  email: string
  displayName: string
  confirmedAt: string
}

export type SessionSeat = {
  email: string
  displayName: string
  characterId: string
  characterName: string
  joinedAt: string
  leftAt?: string
  mode?: 'player' | 'spectator'
}

export type SessionTableMeta = {
  rpgTitle: string
  campaignName: string
  sessionLabel: string
  arcTitle: string
  missionTitle: string
  playerGroup: string
  targetDuration: string
  recommendedLevels: string
  sessionOrdinal?: number
}

export type SessionModality = 'online' | 'presencial'

export type EffectiveParticipantRecord = {
  id: string
  campaignId: string
  sessionId: string
  participantId: string
  participantEmail: string
  displayName: string
  characterId: string
  characterName: string
  role: 'player' | 'spectator'
  attended: boolean
  joinedAt?: string
  leftAt?: string | null
  recordedBy?: string
}

export type ScheduledSession = {
  id: string
  title: string
  scheduledAt: string
  timeZone?: string
  chronicleName?: string
  narratorEmail?: string
  allowCoNarrator?: boolean
  coNarratorEmails?: string[]
  tableMeta?: SessionTableMeta
  accessCode: string
  accessCodeRotatedAt?: string
  unlockedUsers?: string[]
  listing?: 'public' | 'private'
  /** R37: Modalidade independente da visibilidade (Online | Presencial). */
  modalidade?: SessionModality
  /** R37: Sessão legada ainda ativa que exige escolha explícita de modalidade pela responsável. */
  needsModalityChoice?: boolean
  /** R39: Sessão presencial retroativa criada já encerrada sem abrir mesa virtual. */
  retroactivePresencial?: boolean
  /** R38: Participação efetiva por (campanha, sessão, participante, ficha), separada da confirmação de presença. */
  effectiveParticipants?: EffectiveParticipantRecord[]
  status: 'scheduled' | 'open' | 'closed'
  startedAt?: string
  endedAt?: string
  lastOpenedAt?: string
  activeDurationMs: number
  presence: SessionPresence[]
  seats: SessionSeat[]
  createdAt: string
}

export type SessionActionEntry = {
  id: string
  sessionId: string
  actorEmail: string
  characterId?: string
  characterName: string
  kind: 'declaration' | 'skill' | 'damage' | 'potion' | 'turn_end' | 'round_end' | 'system'
  summary: string
  detail: string
  createdAt: string
}

/** Projeção pública segura: sem accessCode e sem e-mails internos (C01). */
export type PublicSessionDTO = {
  id: string
  title: string
  scheduledAt: string
  timeZone?: string
  chronicleName?: string
  tableMeta?: SessionTableMeta
  listing: 'public' | 'private'
  modalidade: SessionModality
  needsModalityChoice?: boolean
  retroactivePresencial?: boolean
  status: 'scheduled' | 'open' | 'closed'
  startedAt?: string
  endedAt?: string
  activeDurationMs: number
  narratorName: string
  seatedCount: number
  presenceCount: number
  effectiveParticipantCount?: number
  createdAt: string
}

/** Projeção para jogador participante: sem accessCode nem e-mails de terceiros (C01). */
export type ParticipantSessionDTO = PublicSessionDTO & {
  mySeat: { characterId: string; characterName: string; joinedAt: string; mode?: 'player' | 'spectator' } | null
  hasConfirmedPresence: boolean
  hasUnlockedCode: boolean
  scheduledTimeReached: boolean
  canEnterLive: boolean
  seats: Array<{
    displayName: string
    characterId: string
    characterName: string
    joinedAt: string
    mode?: 'player' | 'spectator'
    isMe: boolean
  }>
  presence: Array<{
    displayName: string
    confirmedAt: string
    isMe: boolean
  }>
}

/** Projeção completa para o narrador responsável pela mesa ou admin (C01). */
export type NarratorSessionDTO = ScheduledSession

const SESSIONS_DOC = 'sessions'
const ACTIONS_DOC = 'session-actions'
const ENTITY_FILE = 'chronicle-entities.json'
const ENTITIES_REFRESH_TTL_MS = 60_000
const SCHEMA_RETRY_COOLDOWN_MS = 10 * 60_000

const entities = new Map<string, ChronicleEntity>()
const handouts = new Map<string, SessionHandout>()
const scheduledSessions = new Map<string, ScheduledSession>()
const sessionActions: SessionActionEntry[] = []
let lastEntitiesRefreshAt = 0
let dbHasLoadedEntities = false
let entitiesRefreshInFlight: Promise<void> | null = null
let acoesTableUnavailableUntil = 0

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

function now() {
  return new Date().toISOString()
}

function sameEmail(a?: string, b?: string) {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

function sameEntityText(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

function writeEntityFile() {
  writeJsonFile(ENTITY_FILE, [...entities.values()])
}

export function replaceAllEntities(rows: ChronicleEntity[]) {
  entities.clear()
  for (const row of rows) {
    entities.set(row.id, row)
  }
}

export function resetSessionsForTests() {
  handouts.clear()
  scheduledSessions.clear()
  sessionActions.length = 0
}

export function resetEntitiesForTests() {
  entities.clear()
  lastEntitiesRefreshAt = 0
  dbHasLoadedEntities = false
  entitiesRefreshInFlight = null
}

export function toPublicSessionDTO(row: ScheduledSession): PublicSessionDTO {
  const s = ensureSessionDefaults(row)
  const narrator = s.narratorEmail ? getProfile(s.narratorEmail) : null
  const activeSeats = (s.seats ?? []).filter((seat) => !seat.leftAt)
  return {
    id: s.id,
    title: s.title,
    scheduledAt: s.scheduledAt,
    timeZone: s.timeZone || DEFAULT_TIME_ZONE,
    chronicleName: s.chronicleName,
    tableMeta: s.tableMeta,
    listing: s.listing ?? 'private',
    modalidade: s.modalidade ?? 'online',
    needsModalityChoice: Boolean(s.needsModalityChoice || (s.status !== 'closed' && !s.modalidade)),
    retroactivePresencial: Boolean(s.retroactivePresencial),
    status: s.status,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    activeDurationMs: s.activeDurationMs ?? 0,
    narratorName: narrator?.displayName ?? 'Narrador',
    seatedCount: activeSeats.length,
    presenceCount: (s.presence ?? []).length,
    effectiveParticipantCount: (s.effectiveParticipants ?? []).filter((p) => p.attended && p.role === 'player').length,
    createdAt: s.createdAt,
  }
}

export type PlayerLiveAccessResult =
  | { allowed: true }
  | { allowed: false; reason: 'closed' | 'not_open' | 'presence_required' | 'before_schedule' | 'presencial_no_virtual_table' | 'modality_required' }

export function isScheduledTimeReached(
  session: Pick<ScheduledSession, 'scheduledAt'>,
  nowMs = Date.now(),
): boolean {
  const raw = session.scheduledAt?.trim()
  if (!raw) return true
  const ts = Date.parse(raw)
  if (Number.isNaN(ts)) return false
  return nowMs >= ts
}

export function hasConfirmedSessionPresence(
  session: Pick<ScheduledSession, 'presence'>,
  email?: string,
): boolean {
  if (!email) return false
  return (session.presence ?? []).some((p) => sameEmail(p.email, email))
}

function withUnlockedEmail(existing: string[] | undefined, email: string): string[] {
  const key = email.trim().toLowerCase()
  const list = existing ?? []
  if (!key || list.some((e) => sameEmail(e, key))) return list
  return [...list, key]
}

export function hasUnlockedSession(
  row: Pick<
    ScheduledSession,
    'listing' | 'unlockedUsers' | 'seats' | 'narratorEmail' | 'allowCoNarrator' | 'coNarratorEmails'
  >,
  email?: string,
): boolean {
  if (!email) return false
  if ((row.listing ?? 'private') === 'public') return true
  const target = email.trim().toLowerCase()
  if (row.narratorEmail && sameEmail(row.narratorEmail, target)) return true
  if (row.allowCoNarrator && (row.coNarratorEmails ?? []).some((e) => sameEmail(e, target))) return true
  if ((row.unlockedUsers ?? []).some((e) => sameEmail(e, target))) return true
  return (row.seats ?? []).some((seat) => !seat.leftAt && sameEmail(seat.email, target))
}

export function evaluatePlayerLiveAccess(
  session: ScheduledSession,
  email?: string,
  nowMs = Date.now(),
): PlayerLiveAccessResult {
  if (session.modalidade === 'presencial') return { allowed: false, reason: 'presencial_no_virtual_table' }
  if (session.needsModalityChoice && session.status !== 'closed') return { allowed: false, reason: 'modality_required' }
  if (session.status === 'closed') return { allowed: false, reason: 'closed' }
  if (!hasConfirmedSessionPresence(session, email)) return { allowed: false, reason: 'presence_required' }
  if (!isScheduledTimeReached(session, nowMs)) return { allowed: false, reason: 'before_schedule' }
  if (session.status !== 'open') return { allowed: false, reason: 'not_open' }
  return { allowed: true }
}

export function toParticipantSessionDTO(row: ScheduledSession, viewerEmail?: string): ParticipantSessionDTO {
  const s = ensureSessionDefaults(row)
  const base = toPublicSessionDTO(s)
  const viewer = viewerEmail?.trim().toLowerCase() ?? ''
  const activeSeats = (s.seats ?? []).filter((seat) => !seat.leftAt)
  const myActiveSeat = viewer ? activeSeats.find((seat) => sameEmail(seat.email, viewer)) ?? null : null
  const hasConfirmedPresence = hasConfirmedSessionPresence(s, viewer)
  const hasUnlockedCode = Boolean(viewer && hasUnlockedSession(s, viewer))
  const scheduledTimeReached = isScheduledTimeReached(s)
  const canEnterLive = evaluatePlayerLiveAccess(s, viewer).allowed
  return {
    ...base,
    mySeat: myActiveSeat
      ? {
          characterId: myActiveSeat.characterId,
          characterName: myActiveSeat.characterName,
          joinedAt: myActiveSeat.joinedAt,
          mode: myActiveSeat.mode ?? 'player',
        }
      : null,
    hasConfirmedPresence,
    hasUnlockedCode,
    scheduledTimeReached,
    canEnterLive,
    seats: activeSeats.map((seat) => ({
      displayName: seat.displayName,
      characterId: seat.characterId,
      characterName: seat.characterName,
      joinedAt: seat.joinedAt,
      mode: seat.mode ?? 'player',
      isMe: Boolean(viewer && sameEmail(seat.email, viewer)),
    })),
    presence: (s.presence ?? []).map((p) => ({
      displayName: p.displayName,
      confirmedAt: p.confirmedAt,
      isMe: Boolean(viewer && sameEmail(p.email, viewer)),
    })),
  }
}

export function toNarratorSessionDTO(row: ScheduledSession): NarratorSessionDTO {
  return clone(ensureSessionDefaults(row))
}

function mergeLoadedEntities(loaded: ChronicleEntity[], spells: ChronicleEntity[], refreshStartedAt?: string) {
  const rows = [...loaded, ...spells]
  lastEntitiesRefreshAt = Date.now()
  if (rows.length > 0) dbHasLoadedEntities = true
  let changed = false
  const remoteIds = new Set<string>()
  for (const row of rows) {
    if (!row.name || !row.id) continue
    remoteIds.add(row.id)
    const byId = entities.get(row.id)
    if (byId) {
      if (row.updatedAt >= byId.updatedAt) {
        entities.set(byId.id, { ...byId, ...row, id: byId.id })
        changed = true
      }
      continue
    }
    const same = [...entities.values()].find(
      (item) => item.kind === row.kind && sameEntityText(item.name, row.name),
    )
    if (!same) {
      entities.set(row.id, row)
      changed = true
      continue
    }
    remoteIds.add(same.id)
    if (row.updatedAt >= same.updatedAt) {
      entities.set(same.id, {
        ...same,
        description: row.description || same.description,
        visibility: row.visibility,
        updatedAt: row.updatedAt,
      })
      changed = true
    }
  }
  if (refreshStartedAt && (dbHasLoadedEntities || isSharedDeploymentEnvironment())) {
    for (const [id, existing] of entities.entries()) {
      if (!remoteIds.has(id) && existing.updatedAt < refreshStartedAt) {
        entities.delete(id)
        changed = true
      }
    }
  }
  if (changed) writeEntityFile()
}

/** Junta o que o banco confirmou e remove registros excluídos remotamente. */
export async function refreshEntitiesFromDatabase(force = false) {
  if (!force && Date.now() - lastEntitiesRefreshAt < ENTITIES_REFRESH_TTL_MS) return
  if (entitiesRefreshInFlight) return entitiesRefreshInFlight
  entitiesRefreshInFlight = (async () => {
    const refreshStartedAt = new Date().toISOString()
    const loaded = await dbLoadEntities()
    if (loaded === null) return
    const spells = await dbLoadGrimoireSpells()
    mergeLoadedEntities(loaded, spells, refreshStartedAt)
  })().finally(() => {
    entitiesRefreshInFlight = null
  })
  return entitiesRefreshInFlight
}

export async function hydrateEntitiesFromDatabase() {
  const refreshStartedAt = new Date().toISOString()
  const rows = await dbLoadEntities()
  if (rows && rows.length > 0) {
    const spells = await dbLoadGrimoireSpells()
    mergeLoadedEntities(rows, spells, refreshStartedAt)
    console.log(`[persistência] ${entities.size} entidade(s) após juntar o Supabase`)
    return
  }
  lastEntitiesRefreshAt = Date.now()
  const local = readJsonFile<ChronicleEntity[]>(ENTITY_FILE)
  if (local?.length) {
    replaceAllEntities(local)
    console.log(`[persistência] ${local.length} entidade(s) da cópia local`)
    return
  }
  if (rows && rows.length === 0) {
    console.log('[persistência] Supabase conectado — tabela vazia, usando cadastros novos na API')
  }
}

async function commitEntity(row: ChronicleEntity) {
  await dbUpsertEntity(row)
  entities.set(row.id, row)
  lastEntitiesRefreshAt = Date.now()
  writeEntityFile()
}

async function commitSessions(): Promise<void> {
  await commitDocument(SESSIONS_DOC, {
    sessions: [...scheduledSessions.values()],
    handouts: [...handouts.values()],
  })
}

function isSessionsCasConflict(err: unknown): boolean {
  if (!(err instanceof ConflictError)) return false
  if (!err.details || Array.isArray(err.details)) return false
  return err.details.documentId === SESSIONS_DOC
}

async function runSessionMutation<T>(fn: () => Promise<T> | T): Promise<T> {
  return runExclusive('store:sessions', async () => {
    await syncSessionsIfStale({ fresh: true })
    const maxAttempts = 3
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const prevSessions = clone([...scheduledSessions.entries()])
      const prevHandouts = clone([...handouts.entries()])
      try {
        return await fn()
      } catch (err) {
        scheduledSessions.clear()
        for (const [k, v] of prevSessions) scheduledSessions.set(k, v)
        handouts.clear()
        for (const [k, v] of prevHandouts) handouts.set(k, v)
        if (isSessionsCasConflict(err) && attempt < maxAttempts) {
          await hydrateSessions()
          continue
        }
        throw err
      }
    }
    throw new ConflictError('Estado concorrente detectado ao salvar sessões.')
  })
}

export async function syncSessionsIfStale(opts?: { fresh?: boolean }) {
  const [remoteSessionsRev, remoteActionsRev] = await Promise.all([
    checkRemoteDocumentRevision(SESSIONS_DOC, opts),
    checkRemoteDocumentRevision(ACTIONS_DOC, opts),
  ])
  if (
    remoteSessionsRev > getLoadedDocumentRevision(SESSIONS_DOC) ||
    remoteActionsRev > getLoadedDocumentRevision(ACTIONS_DOC)
  ) {
    await hydrateSessions()
  }
}

export async function hydrateSessions() {
  const [doc, actionsDoc] = await Promise.all([
    loadDocument<{ sessions: ScheduledSession[]; handouts: SessionHandout[] }>(SESSIONS_DOC),
    loadDocument<SessionActionEntry[]>(ACTIONS_DOC),
  ])
  if (doc && doc.body && (Array.isArray(doc.body.sessions) || Array.isArray(doc.body.handouts))) {
    const hasRecords = Boolean(doc.body.sessions?.length || doc.body.handouts?.length)
    if (hasRecords || Number(doc.revision ?? 0) > 1) {
      scheduledSessions.clear()
      handouts.clear()
      for (const session of doc.body.sessions ?? []) scheduledSessions.set(session.id, session)
      for (const handout of doc.body.handouts ?? []) handouts.set(handout.id, handout)
    }
  }
  if (actionsDoc && Array.isArray(actionsDoc.body)) {
    if (actionsDoc.body.length > 0 || Number(actionsDoc.revision ?? 0) > 1) {
      sessionActions.splice(0, sessionActions.length, ...actionsDoc.body.slice(-600))
    }
  }
}

export function listEntities(filter?: { kind?: EntityKind; visibility?: ChronicleEntity['visibility'] }) {
  return [...entities.values()]
    .filter((e) => (filter?.kind ? e.kind === filter.kind : true))
    .filter((e) => (filter?.visibility ? e.visibility === filter.visibility : true))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function getEntity(id: string) {
  return entities.get(id) ?? null
}

export async function createEntity(
  input: Omit<ChronicleEntity, 'id' | 'createdAt' | 'updatedAt'> & {
    visibility?: ChronicleEntity['visibility']
    id?: string
  },
) {
  const { id: givenId, ...rest } = input
  const id = givenId ?? randomUUID()
  const row: ChronicleEntity = {
    ...rest,
    id,
    visibility: input.visibility ?? 'draft',
    createdAt: now(),
    updatedAt: now(),
  }
  await commitEntity(row)
  return row
}

export async function updateEntity(id: string, patch: Partial<Omit<ChronicleEntity, 'id' | 'createdAt'>>) {
  const row = entities.get(id)
  if (!row) return null
  const next = { ...row, ...patch, updatedAt: now() }
  await commitEntity(next)
  if (next.kind === 'npc' && next.visibility === 'published') {
    await glossaryMirrorForNpcOrMonster(next)
  }
  return next
}

export async function deleteEntity(id: string) {
  if (!entities.has(id)) return false
  await dbDeleteEntity(id)
  entities.delete(id)
  lastEntitiesRefreshAt = Date.now()
  writeEntityFile()
  return true
}

export type CatalogScopeContext = {
  chronicleName?: string
  narratorEmail?: string
}

function filterPlayerExtraMetadata(
  extraMetadata: Record<string, string> | undefined,
  unlocked: Set<string>,
): Record<string, string> | undefined {
  if (!extraMetadata) return undefined
  const blockedIfLocked: Record<string, string | null> = {
    ownerEmail: null,
    sceneTrigger: null,
    narratorWhisper: null,
    publishToPlayers: null,
    secret: 'secretNote',
    secretNote: 'secretNote',
    notas_secretas_do_narrador: null,
    notasSecretas: null,
    notasSecretasDoNarrador: null,
    publishDecision: null,
    lootGrants: null,
    publishRevoked: null,
    organization: 'hiddenAffiliation',
    hiddenAffiliation: 'hiddenAffiliation',
    narratorNotes: 'narratorNotes',
    signs: 'signs',
    weaknesses: 'weaknesses',
    resistances: 'resistances',
    phase2Posture: 'phase2',
    phase2Abilities: 'phase2',
    phase2Resistances: 'phase2',
    phase2TriggerText: 'phase2',
  }
  const filtered: Record<string, string> = {}
  for (const [k, v] of Object.entries(extraMetadata)) {
    if (Object.prototype.hasOwnProperty.call(blockedIfLocked, k)) {
      const gate = blockedIfLocked[k]
      if (!gate || !unlocked.has(gate)) continue
    }
    filtered[k] = v
  }
  return Object.keys(filtered).length ? filtered : undefined
}

function applyRevealedExcerpts<T extends { weaknesses?: string; resistances?: string; signs?: string }>(
  safe: T,
  excerpts: Array<{ fieldKey: string; content: string }> | undefined,
): T {
  if (!excerpts?.length) return safe
  const join = (fieldKey: string) =>
    excerpts
      .filter((row) => row.fieldKey === fieldKey && row.content.trim())
      .map((row) => row.content.trim())
      .join('\n')
  const weaknesses = join('weaknesses')
  const resistances = join('resistances')
  const signs = join('signs')
  return {
    ...safe,
    ...(weaknesses ? { weaknesses } : {}),
    ...(resistances ? { resistances } : {}),
    ...(signs ? { signs } : {}),
  }
}

function sanitizeEntityForPlayer(
  entity: ChronicleEntity,
  extraUnlocked?: Iterable<string>,
  excerpts?: Array<{ fieldKey: string; content: string }>,
): Omit<ChronicleEntity, 'ownerEmail' | 'sceneTrigger'> & { unlockedFields: string[] } {
  const unlocked = new Set<string>(entity.revealedFields ?? [])
  if (extraUnlocked) {
    for (const k of extraUnlocked) unlocked.add(k)
  }
  const {
    ownerEmail: _owner,
    sceneTrigger: _trigger,
    narratorNotes,
    secretNote,
    hiddenAffiliation,
    signs,
    weaknesses,
    resistances,
    phase2Abilities,
    phase2Resistances,
    phase2TriggerText,
    extraMetadata,
    ...rest
  } = entity

  const cleanExtraMetadata = filterPlayerExtraMetadata(extraMetadata, unlocked)
  const safe: Omit<ChronicleEntity, 'ownerEmail' | 'sceneTrigger'> & { unlockedFields: string[] } = {
    ...rest,
    ...(cleanExtraMetadata ? { extraMetadata: cleanExtraMetadata } : {}),
    unlockedFields: [...unlocked],
  }
  // Névoa de Informação: só expõe campos sensíveis ao jogador depois que o narrador destrancar
  if (unlocked.has('narratorNotes') && narratorNotes) safe.narratorNotes = narratorNotes
  if (unlocked.has('secretNote') && secretNote) safe.secretNote = secretNote
  if (unlocked.has('hiddenAffiliation') && hiddenAffiliation) safe.hiddenAffiliation = hiddenAffiliation
  if (unlocked.has('signs') && signs) safe.signs = signs
  if (unlocked.has('weaknesses') && weaknesses) safe.weaknesses = weaknesses
  if (unlocked.has('resistances') && resistances) safe.resistances = resistances
  if (unlocked.has('phase2')) {
    if (phase2Abilities) safe.phase2Abilities = phase2Abilities
    if (phase2Resistances) safe.phase2Resistances = phase2Resistances
    if (phase2TriggerText) safe.phase2TriggerText = phase2TriggerText
  }
  return applyRevealedExcerpts(safe, excerpts)
}

function forPlayers(
  rows: ChronicleEntity[],
  sessionRevealed?: Record<string, string[]>,
  excerptsByEntity?: Record<string, Array<{ fieldKey: string; content: string }>>,
) {
  return rows
    .filter((e) => e.visibility === 'published')
    .filter((e) => {
      const decision = e.extraMetadata?.publishDecision
      return !decision || decision === 'sim'
    })
    .map((entity) => sanitizeEntityForPlayer(entity, sessionRevealed?.[entity.id], excerptsByEntity?.[entity.id]))
}

export function entityMatchesCatalogScope(entity: ChronicleEntity, contexts: CatalogScopeContext[]) {
  const chronicle = entity.chronicleScope?.trim()
  const narrator = entity.narratorScope?.trim().toLowerCase()
  if (!chronicle && !narrator) return true
  if (!contexts.length) return false
  return contexts.some((ctx) => {
    const chronicleOk = !chronicle || (ctx.chronicleName?.trim() && chronicle === ctx.chronicleName.trim())
    const narratorOk =
      !narrator || (ctx.narratorEmail?.trim() && narrator === ctx.narratorEmail.trim().toLowerCase())
    return Boolean(chronicleOk && narratorOk)
  })
}

export function resolveCatalogScopeForViewer(
  email?: string,
  sessionId?: string,
  role?: string,
): CatalogScopeContext[] {
  if (sessionId) {
    const session = getScheduledSession(sessionId)
    if (!session) return []
    if (email) {
      const access = sessionAccess(sessionId, { email, role })
      if (!access.ok) return []
    }
    return [
      {
        chronicleName: session.chronicleName?.trim() || session.title,
        narratorEmail: session.narratorEmail,
      },
    ]
  }
  if (!email) return []
  const key = email.trim().toLowerCase()
  return [...scheduledSessions.values()]
    .filter((session) => session.seats?.some((seat) => !seat.leftAt && seat.email.trim().toLowerCase() === key))
    .map((session) => ({
      chronicleName: session.chronicleName?.trim() || session.title,
      narratorEmail: session.narratorEmail,
    }))
}

function toPlayerHandoutDTO(handout: SessionHandout): SessionHandout {
  const { narratorWhisper: _whisper, narratorEmail: _narrator, ...rest } = handout
  return rest
}

function scopedPublished(
  rows: ChronicleEntity[],
  contexts: CatalogScopeContext[],
  sessionRevealed?: Record<string, string[]>,
  excerptsByEntity?: Record<string, Array<{ fieldKey: string; content: string }>>,
) {
  return forPlayers(
    rows.filter((entity) => entityMatchesCatalogScope(entity, contexts)),
    sessionRevealed,
    excerptsByEntity,
  )
}

export function listPublishedForNpcs(email?: string, sessionId?: string, role?: string) {
  const contexts = resolveCatalogScopeForViewer(email, sessionId, role)
  const handout = sessionId ? findHandoutByScheduledSession(sessionId) : undefined
  return scopedPublished(
    listEntities().filter((e) => e.kind === 'npc'),
    contexts,
    handout?.revealedFields,
    handout?.revealedExcerpts,
  )
}

export function listPublishedForArchive(category: ArchiveCategory, email?: string, sessionId?: string, role?: string) {
  const contexts = resolveCatalogScopeForViewer(email, sessionId, role)
  return scopedPublished(
    listEntities()
      .filter(
        (e) =>
          (e.kind === 'archive' || e.kind === 'equipment' || e.kind === 'consumable') &&
          e.classification !== 'monster',
      )
      .filter((e) => {
        if (category === 'relics') {
          if (e.kind !== 'archive' && e.classification !== 'relic' && e.classification !== 'amulet') return false
          return e.archiveCategory === 'relics' || e.classification === 'relic'
        }
        if (e.kind === 'archive') return e.archiveCategory === category
        if (e.archiveCategory === category) return true
        return false
      }),
    contexts,
  )
}

export function listPublishedForShop(category: ShopCategory, email?: string, sessionId?: string, role?: string) {
  const isFoodEntity = (entity: ChronicleEntity) =>
    entity.shopCategory === 'food' ||
    entity.consumableKind === 'food' ||
    /aliment|racao|comida|sustento|provisao/i.test(`${entity.equipmentType ?? ''} ${entity.name}`)

  const matchesShopCategory = (entity: ChronicleEntity) => {
    if (entity.kind !== 'equipment' && entity.kind !== 'consumable') return false
    if (category === 'consumables') {
      if (isFoodEntity(entity)) return false
      return entity.shopCategory === 'consumables'
    }
    if (category === 'food') {
      return isFoodEntity(entity) && (entity.shopCategory === 'food' || entity.shopCategory === 'consumables' || entity.kind === 'consumable')
    }
    if (entity.shopCategory === category) return true
    if (category === 'materials') {
      return (
        entity.shopCategory !== 'services' &&
        /^(material|materiais)$|reagente|espolio|insumo|planta medicinal/i.test(
          `${entity.equipmentType ?? ''} ${entity.serviceType ?? ''}`,
        )
      )
    }
    return false
  }
  const items = listEntities().filter(matchesShopCategory)
  // Crônica / Mestre restringem o item apenas à mesa ativa; no Mercado global (sem sessão) não exibem itens restritos.
  if (!sessionId) {
    return forPlayers(items.filter((e) => !e.chronicleScope?.trim() && !e.narratorScope?.trim()))
  }
  const session = getScheduledSession(sessionId)
  const contexts = session?.status === 'open' ? resolveCatalogScopeForViewer(email, sessionId, role) : []
  return scopedPublished(items, contexts)
}

export function listPublishedForBestiary(tier: BestiaryTier, email?: string, sessionId?: string, role?: string) {
  const staff = role === 'admin' || role === 'narrator'
  if (!staff && tier !== 'known') return []
  const contexts = resolveCatalogScopeForViewer(email, sessionId, role)
  const handout = sessionId ? findHandoutByScheduledSession(sessionId) : undefined
  return scopedPublished(
    listEntities().filter((e) => e.kind === 'monster' && (e.bestiaryTier ?? 'classified') === tier),
    contexts,
    handout?.revealedFields,
    handout?.revealedExcerpts,
  )
}

export function listPublishedDownloads(category: DownloadCategory, email?: string, sessionId?: string, role?: string) {
  const contexts = resolveCatalogScopeForViewer(email, sessionId, role)
  const published = listEntities({ visibility: 'published' }).filter(
    (e) => e.kind === 'download' && e.downloadCategory === category,
  )
  const files =
    (category === 'sheets' || category === 'rules') && !sessionId
      ? forPlayers(
          published.filter(
            (entity) =>
              (!entity.chronicleScope?.trim() && !entity.narratorScope?.trim()) ||
              entityMatchesCatalogScope(entity, contexts),
          ),
        )
      : scopedPublished(published, contexts)
  if (category === 'handouts') {
    const sessionDocs = [...handouts.values()]
      .filter((h) => h.publishedToPlayers && h.status === 'closed')
      .map(toPlayerHandoutDTO)
    return { files, handouts: sessionDocs }
  }
  return { files, handouts: [] as SessionHandout[] }
}

export function listHandouts(admin = false) {
  const rows = [...handouts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (admin) return rows
  return rows.filter((h) => h.publishedToPlayers).map(toPlayerHandoutDTO)
}

export function getHandout(id: string) {
  return handouts.get(id) ?? null
}

export async function createHandout(
  input: Omit<
    SessionHandout,
    'id' | 'status' | 'publishedToPlayers' | 'createdAt' | 'closedAt' | 'sceneThreats' | 'sceneNpcs' | 'chronicleAmbience' | 'restMode'
  > &
    Partial<Pick<SessionHandout, 'sceneThreats' | 'sceneNpcs' | 'chronicleAmbience' | 'restMode' | 'narratorEmail'>>,
) {
  return runSessionMutation(async () => {
    const id = randomUUID()
    const row: SessionHandout = {
      sceneThreats: [],
      sceneNpcs: [],
      chronicleAmbience: { ...DEFAULT_CHRONICLE_AMBIENCE },
      restMode: false,
      round: 1,
      activeTurnIndex: 0,
      ...input,
      id,
      status: 'pending_close',
      publishedToPlayers: false,
      createdAt: now(),
    }
    handouts.set(id, row)
    await commitSessions()
    return row
  })
}

export function getScheduledSession(id: string) {
  const row = scheduledSessions.get(id)
  return row ? ensureSessionDefaults(row) : null
}

function findHandoutByScheduledSession(sessionId: string) {
  return [...handouts.values()].find((h) => h.scheduledSessionId === sessionId) ?? null
}

export async function ensureHandoutForScheduledSession(sessionId: string) {
  return runSessionMutation(async () => {
    const rawSession = scheduledSessions.get(sessionId)
    if (!rawSession) return null
    const session = ensureSessionDefaults(rawSession)
    const existing = findHandoutByScheduledSession(sessionId)
    if (existing) {
      const row = handouts.get(existing.id)!
      const patch: Partial<SessionHandout> = {}
      if (!row.sceneThreats) patch.sceneThreats = []
      if (!row.sceneNpcs) patch.sceneNpcs = []
      if (!row.chronicleAmbience) patch.chronicleAmbience = { ...DEFAULT_CHRONICLE_AMBIENCE }
      if (row.restMode == null) patch.restMode = false
      if (!row.narratorEmail && session.narratorEmail) patch.narratorEmail = session.narratorEmail
      if (Object.keys(patch).length > 0) {
        const next = { ...row, ...patch }
        handouts.set(row.id, next)
        await commitSessions()
        return next
      }
      return row
    }
    const chronicleName = session.chronicleName?.trim() || session.title
    const id = randomUUID()
    const created: SessionHandout = {
      id,
      title: chronicleName,
      narrativeSummary: '',
      scheduledSessionId: sessionId,
      chronicleName,
      narratorEmail: session.narratorEmail,
      npcIds: [],
      monstersSlain: [],
      participants: [],
      missions: [],
      sceneThreats: [],
      sceneNpcs: [],
      chronicleAmbience: { ...DEFAULT_CHRONICLE_AMBIENCE },
      restMode: false,
      status: 'pending_close',
      publishedToPlayers: false,
      createdAt: now(),
    }
    handouts.set(id, created)
    await commitSessions()
    return created
  })
}

export async function patchMesaHandoutNarrative(sessionId: string, narrativeSummary: string) {
  const row = findHandoutByScheduledSession(sessionId)
  if (!row) return null
  return updateHandout(row.id, { narrativeSummary })
}

export async function patchMesaHandoutWhisper(sessionId: string, narratorWhisper: string) {
  const row = findHandoutByScheduledSession(sessionId)
  if (!row) return null
  return updateHandout(row.id, { narratorWhisper })
}

export async function updateHandout(id: string, patch: Partial<SessionHandout>) {
  return runSessionMutation(async () => {
    const row = handouts.get(id)
    if (!row) return null
    const next = {
      ...row,
      ...patch,
      ...(patch.status === 'closed' && !row.closedAt ? { closedAt: now() } : {}),
    }
    handouts.set(id, next)
    await commitSessions()
    return next
  })
}

function normalizeOptEmail(value?: string | null) {
  return value?.trim().toLowerCase() ?? ''
}

function canUseEntityInScene(entity: ChronicleEntity, user: { email: string; role: string }) {
  if (user.role === 'admin') return true
  const viewer = normalizeOptEmail(user.email)
  const scope = normalizeOptEmail(entity.narratorScope)
  const owner = normalizeOptEmail(entity.ownerEmail)
  if (scope) return scope === viewer
  if (entity.visibility !== 'published') {
    return Boolean(owner && owner === viewer)
  }
  return true
}

function canEditCatalogEntity(entity: ChronicleEntity, user: { email: string; role: string }) {
  if (user.role === 'admin') return true
  const viewer = normalizeOptEmail(user.email)
  const scope = normalizeOptEmail(entity.narratorScope)
  if (scope) return scope === viewer
  const owner = normalizeOptEmail(entity.ownerEmail)
  if (owner) return owner === viewer
  return false
}

async function glossaryMirrorForNpcOrMonster(row: ChronicleEntity) {
  if (row.kind !== 'npc') return
  const archiveCategory: ArchiveCategory = row.archiveCategory ?? 'chronicles'
  const classification = undefined
  const rowScope = normalizeOptEmail(row.narratorScope)
  const rowOwner = normalizeOptEmail(row.ownerEmail)
  const twin = [...entities.values()].find(
    (e) =>
      e.kind === 'archive' &&
      e.name === row.name &&
      e.archiveCategory === archiveCategory &&
      normalizeOptEmail(e.narratorScope) === rowScope &&
      normalizeOptEmail(e.ownerEmail) === rowOwner,
  )
  const patch = {
    description: row.description,
    statsText: row.statsText,
    imageUrl: row.imageUrl,
    creatureType: row.creatureType,
    craftKey: row.craftKey,
    craftName: row.craftName,
    threatLevel: row.threatLevel,
    hpMax: row.hpMax,
    manaMax: row.manaMax,
    defense: row.defense,
    abilities: row.abilities,
    weapons: row.weapons,
    lifeStatus: row.lifeStatus,
    location: row.location,
    classification,
    rarity: row.rarity,
    bestiaryTier: row.bestiaryTier,
    creatureSize: row.creatureSize,
    creatureSpeed: row.creatureSpeed,
    creatureSenses: row.creatureSenses,
    defenseNote: row.defenseNote,
    primaryAttackName: row.primaryAttackName,
    primaryAttackDesc: row.primaryAttackDesc,
    secondaryAttackName: row.secondaryAttackName,
    secondaryAttackDesc: row.secondaryAttackDesc,
    creatureStats: row.creatureStats,
    passiveTraits: row.passiveTraits,
    attributeMods: row.attributeMods,
    chronicleScope: row.chronicleScope,
    narratorScope: row.narratorScope,
    ownerEmail: row.ownerEmail,
    visibility: 'published' as const,
  }
  if (twin) {
    await updateEntity(twin.id, patch)
    return
  }
  await createEntity({
    kind: 'archive',
    name: row.name,
    archiveCategory,
    ...patch,
  })
}

export async function publishEntity(id: string) {
  return updateEntity(id, { visibility: 'published' })
}

function ensureSessionDefaults(row: ScheduledSession): ScheduledSession {
  const next: ScheduledSession = {
    ...row,
    accessCode: row.accessCode || generateAccessCode(),
    listing: row.listing ?? 'private',
    status: row.status ?? 'scheduled',
    activeDurationMs: row.activeDurationMs ?? 0,
    presence: row.presence ?? [],
    seats: row.seats ?? [],
    unlockedUsers: row.unlockedUsers ?? [],
  }
  if (!row.accessCode || !row.status || !row.presence || !row.seats || !row.unlockedUsers) {
    scheduledSessions.set(row.id, next)
  }
  return next
}

export function seatedSessionIds(email: string) {
  const key = email.trim().toLowerCase()
  return [...scheduledSessions.values()]
    .filter((session) => session.seats.some((seat) => !seat.leftAt && seat.email.trim().toLowerCase() === key))
    .map((session) => session.id)
}

export function openSeats(sessionId: string) {
  return (scheduledSessions.get(sessionId)?.seats ?? []).filter((seat) => !seat.leftAt)
}

export function sharesAnyManagedSession(narratorEmail: string, playerEmail: string): boolean {
  const nKey = narratorEmail.trim().toLowerCase()
  const pKey = playerEmail.trim().toLowerCase()
  return [...scheduledSessions.values()].some((s) => {
    const manages =
      (s.narratorEmail && sameEmail(s.narratorEmail, nKey)) ||
      (s.allowCoNarrator && (s.coNarratorEmails ?? []).some((e) => sameEmail(e, nKey)))
    if (!manages) return false
    const inSeats = (s.seats ?? []).some((seat) => sameEmail(seat.email, pKey))
    const inPresence = (s.presence ?? []).some((p) => sameEmail(p.email, pKey))
    const inEffective = (s.effectiveParticipants ?? []).some((p) => sameEmail(p.participantEmail, pKey))
    return inSeats || inPresence || inEffective
  })
}

export async function replaceSessionBundle(sessions?: ScheduledSession[], nextHandouts?: SessionHandout[]) {
  return runSessionMutation(async () => {
    if (sessions !== undefined) {
      scheduledSessions.clear()
      for (const session of sessions) {
        if (session?.id) scheduledSessions.set(session.id, session)
      }
    }
    if (nextHandouts !== undefined) {
      handouts.clear()
      for (const handout of nextHandouts) {
        if (handout?.id) handouts.set(handout.id, handout)
      }
    }
    await commitSessions()
  })
}

export function listScheduledSessions() {
  return [...scheduledSessions.values()]
    .map(ensureSessionDefaults)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
}

export function listScheduledSessionsForManager(user: { email: string; role: string }) {
  const rows = listScheduledSessions()
  if (user.role === 'admin') return rows
  return rows.filter(
    (s) =>
      (s.narratorEmail && sameEmail(s.narratorEmail, user.email)) ||
      (s.allowCoNarrator && (s.coNarratorEmails ?? []).some((e) => sameEmail(e, user.email))),
  )
}

export type LiveMesaSummaryDTO = {
  id: string
  title: string
  chronicleName?: string
  scheduledAt: string
  listing: 'public' | 'private'
  modalidade: SessionModality
  status: 'scheduled' | 'open' | 'closed'
  narratorName: string
  isOwner: boolean
  isCoNarrator: boolean
  allowCoNarrator: boolean
  isSeated: boolean
  hasConfirmedPresence: boolean
  scheduledTimeReached: boolean
  canEnterLive: boolean
  seatedCount: number
  presenceCount: number
}

export function listLiveMesasForNarrator(user: { email: string; role: string }): LiveMesaSummaryDTO[] {
  const viewer = user.email.trim().toLowerCase()
  return listScheduledSessions()
    .filter((s) => s.status === 'open' && s.modalidade !== 'presencial' && !s.needsModalityChoice)
    .flatMap((s): LiveMesaSummaryDTO[] => {
      const narrator = s.narratorEmail ? getProfile(s.narratorEmail) : null
      const activeSeats = (s.seats ?? []).filter((seat) => !seat.leftAt)
      const isOwner = user.role === 'admin' || Boolean(s.narratorEmail && sameEmail(s.narratorEmail, viewer))
      const isCoNarrator = Boolean(
        s.allowCoNarrator && (s.coNarratorEmails ?? []).some((e) => sameEmail(e, viewer)),
      )
      const isSeated = activeSeats.some((seat) => sameEmail(seat.email, viewer))
      const hasConfirmedPresence = hasConfirmedSessionPresence(s, viewer)
      const hasUnlockedCode = hasUnlockedSession(s, viewer)
      const scheduledTimeReached = isScheduledTimeReached(s)
      const canEnterLive = evaluatePlayerLiveAccess(s, viewer).allowed
      const visible =
        isOwner ||
        isCoNarrator ||
        isSeated ||
        hasConfirmedPresence ||
        hasUnlockedCode ||
        (s.listing ?? 'private') === 'public' ||
        Boolean(s.allowCoNarrator)
      if (!visible) return []
      return [
        {
          id: s.id,
          title: s.title,
          chronicleName: s.chronicleName,
          scheduledAt: s.scheduledAt,
          listing: s.listing ?? 'private',
          modalidade: s.modalidade ?? 'online',
          status: s.status,
          narratorName: narrator?.displayName ?? 'Narrador',
          isOwner,
          isCoNarrator,
          allowCoNarrator: Boolean(s.allowCoNarrator),
          isSeated,
          hasConfirmedPresence,
          scheduledTimeReached,
          canEnterLive,
          seatedCount: activeSeats.length,
          presenceCount: (s.presence ?? []).length,
        },
      ]
    })
}

export async function joinSessionAsCoNarrator(
  sessionId: string,
  user: { email: string; role: string },
  accessCode?: string,
) {
  const row = getScheduledSession(sessionId)
  if (!row) return { ok: false as const, reason: 'not_found' as const }
  if (row.status === 'closed') return { ok: false as const, reason: 'closed' as const }
  if (canManageSessionObj(row, user)) {
    return { ok: true as const, session: row }
  }
  if (!row.allowCoNarrator) {
    return { ok: false as const, reason: 'co_narrator_disabled' as const }
  }
  const listing = row.listing ?? 'private'
  if (listing !== 'public' && !hasUnlockedSession(row, user.email) && row.accessCode.toUpperCase() !== (accessCode ?? '').trim().toUpperCase()) {
    return { ok: false as const, reason: 'bad_code' as const }
  }
  const email = user.email.trim().toLowerCase()
  const existing = row.coNarratorEmails ?? []
  const coNarratorEmails = existing.some((e) => sameEmail(e, email)) ? existing : [...existing, email]
  const unlockedUsers = withUnlockedEmail(row.unlockedUsers, email)
  const next = await updateScheduledSession(sessionId, { coNarratorEmails, unlockedUsers })
  return { ok: true as const, session: next! }
}

export function findScheduledSessionByAccessCode(code: string) {
  const key = code.trim().toUpperCase()
  if (!key) return null
  return listScheduledSessions().find((s) => s.status !== 'closed' && s.accessCode.toUpperCase() === key) ?? null
}

/** Gera código único criptograficamente seguro (C11). */
export function generateAccessCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const activeCodes = new Set(
    [...scheduledSessions.values()]
      .filter((s) => s.status !== 'closed' && s.accessCode)
      .map((s) => s.accessCode.toUpperCase()),
  )
  for (let attempt = 0; attempt < 30; attempt += 1) {
    let code = ''
    for (let i = 0; i < 6; i += 1) {
      code += alphabet[randomInt(0, alphabet.length)]
    }
    if (!activeCodes.has(code)) return code
  }
  return randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()
}

function normalizeTableMeta(
  meta: SessionTableMeta | undefined,
  chronicleName?: string,
  title?: string,
): SessionTableMeta | undefined {
  if (!meta) return undefined
  const hasAny = Object.values(meta).some((v) => typeof v === 'string' && v.trim())
  if (!hasAny) return undefined
  const campaign = meta.campaignName?.trim() || meta.rpgTitle?.trim() || chronicleName?.trim() || ''
  const arc = meta.arcTitle?.trim() || meta.missionTitle?.trim() || ''
  return {
    rpgTitle: campaign,
    campaignName: campaign,
    sessionLabel: meta.sessionLabel?.trim() || title?.trim() || '',
    arcTitle: arc,
    missionTitle: arc,
    playerGroup: meta.playerGroup?.trim() ?? '',
    targetDuration: meta.targetDuration?.trim() ?? '',
    recommendedLevels: meta.recommendedLevels?.trim() ?? '',
    sessionOrdinal: meta.sessionOrdinal,
  }
}

export async function createScheduledSession(input: {
  title: string
  scheduledAt: string
  timeZone?: string
  chronicleName?: string
  narratorEmail?: string
  tableMeta?: SessionTableMeta
  listing?: 'public' | 'private'
  modalidade?: SessionModality
  allowCoNarrator?: boolean
  validateFutureAndConflict?: boolean
}) {
  const scheduledMs = Date.parse(input.scheduledAt)
  if (!Number.isFinite(scheduledMs)) {
    throw new ValidationError('Data e hora da sessão inválidas.')
  }
  if (input.validateFutureAndConflict) {
    if (scheduledMs < Date.now() - 60_000) {
      throw new ValidationError('Escolha uma data e hora futuras para agendar a próxima sessão.')
    }
    const targetChronicle = foldLookup(input.chronicleName || input.tableMeta?.campaignName || '')
    const conflict = [...scheduledSessions.values()].find((existing) => {
      if (existing.status === 'closed') return false
      const existingMs = Date.parse(existing.scheduledAt)
      if (!Number.isFinite(existingMs)) return false
      if (Math.abs(existingMs - scheduledMs) > 15 * 60_000) return false
      if (!targetChronicle) return sameEmail(existing.narratorEmail, input.narratorEmail)
      return foldLookup(existing.chronicleName || existing.tableMeta?.campaignName || '') === targetChronicle
    })
    if (conflict) {
      throw new ConflictError(
        `Já existe uma sessão marcada neste horário para a campanha (${conflict.title}). Ajuste a data ou hora.`,
      )
    }
  }
  const resolvedTimeZone = input.timeZone?.trim() || readRules().defaultTimeZone || DEFAULT_TIME_ZONE
  const modalidade: SessionModality = input.modalidade === 'presencial' ? 'presencial' : 'online'
  const created = await runSessionMutation(async () => {
    const id = randomUUID()
    const chronicleName = input.chronicleName?.trim()
    const tableMeta = normalizeTableMeta(input.tableMeta, chronicleName, input.title)
    const displayTitle = tableMeta?.sessionLabel || input.title
    const row: ScheduledSession = {
      id,
      title: displayTitle,
      scheduledAt: input.scheduledAt,
      timeZone: resolvedTimeZone,
      chronicleName: chronicleName || tableMeta?.campaignName,
      narratorEmail: input.narratorEmail,
      allowCoNarrator: Boolean(input.allowCoNarrator),
      coNarratorEmails: [],
      tableMeta,
      accessCode: generateAccessCode(),
      accessCodeRotatedAt: now(),
      listing: input.listing === 'public' ? 'public' : 'private',
      modalidade,
      needsModalityChoice: false,
      effectiveParticipants: [],
      status: 'scheduled',
      activeDurationMs: 0,
      presence: [],
      seats: [],
      unlockedUsers: [],
      createdAt: now(),
    }
    scheduledSessions.set(id, row)
    await commitSessions()
    return row
  })
  await ensureHandoutForScheduledSession(created.id)
  return created
}

/**
 * R39: "Registrar sessão realizada" — cria uma sessão presencial passada já encerrada,
 * sem abrir mesa virtual, vinculando campanha, data passada, responsável e participantes efetivos.
 */
export async function createRetroactivePresencialSession(input: {
  title: string
  chronicleName: string
  occurredAt: string
  narratorEmail: string
  listing?: 'public' | 'private'
  tableMeta?: SessionTableMeta
  effectiveParticipants: Array<{
    participantEmail: string
    participantId?: string
    displayName: string
    characterId: string
    characterName: string
    role?: 'player' | 'spectator'
    attended?: boolean
  }>
}) {
  const occurredMs = Date.parse(input.occurredAt)
  if (!Number.isFinite(occurredMs)) {
    throw new ValidationError('Data da sessão presencial realizada inválida.')
  }
  if (occurredMs > Date.now() + 60_000) {
    throw new ValidationError('Use uma data passada para registrar uma sessão presencial já realizada.')
  }
  if (!input.chronicleName?.trim()) {
    throw new ValidationError('Informe a campanha da sessão presencial realizada.')
  }
  if (!input.effectiveParticipants || input.effectiveParticipants.length === 0) {
    throw new ValidationError('Informe ao menos um participante efetivo com sua ficha.')
  }
  const resolvedTimeZone = readRules().defaultTimeZone || DEFAULT_TIME_ZONE
  const created = await runSessionMutation(async () => {
    const id = randomUUID()
    const campaignId = input.chronicleName.trim()
    const tableMeta = normalizeTableMeta(input.tableMeta, campaignId, input.title)
    const displayTitle = tableMeta?.sessionLabel || input.title.trim()
    const stamp = now()
    const effective: EffectiveParticipantRecord[] = input.effectiveParticipants.map((p) => ({
      id: randomUUID(),
      campaignId,
      sessionId: id,
      participantId: p.participantId?.trim() || p.participantEmail.trim().toLowerCase(),
      participantEmail: p.participantEmail.trim().toLowerCase(),
      displayName: p.displayName.trim(),
      characterId: p.characterId.trim(),
      characterName: p.characterName.trim(),
      role: p.role === 'spectator' ? 'spectator' : 'player',
      attended: p.attended !== false,
      joinedAt: input.occurredAt,
      leftAt: input.occurredAt,
      recordedBy: input.narratorEmail,
    }))
    const row: ScheduledSession = {
      id,
      title: displayTitle,
      scheduledAt: input.occurredAt,
      timeZone: resolvedTimeZone,
      chronicleName: campaignId,
      narratorEmail: input.narratorEmail,
      allowCoNarrator: false,
      coNarratorEmails: [],
      tableMeta,
      accessCode: generateAccessCode(),
      accessCodeRotatedAt: stamp,
      listing: input.listing === 'public' ? 'public' : 'private',
      modalidade: 'presencial',
      needsModalityChoice: false,
      retroactivePresencial: true,
      effectiveParticipants: effective,
      status: 'closed',
      startedAt: input.occurredAt,
      endedAt: input.occurredAt,
      activeDurationMs: 0,
      presence: [],
      seats: [],
      unlockedUsers: [],
      createdAt: stamp,
    }
    scheduledSessions.set(id, row)
    await commitSessions()
    return row
  })
  await ensureHandoutForScheduledSession(created.id)
  return created
}

/** R38: Registrar ou atualizar participantes efetivos de uma sessão (suporta presencial sem login). */
export async function setSessionEffectiveParticipants(
  sessionId: string,
  user: { email: string; role: string },
  participants: Array<{
    participantEmail: string
    participantId?: string
    displayName: string
    characterId: string
    characterName: string
    role?: 'player' | 'spectator'
    attended?: boolean
    joinedAt?: string
    leftAt?: string | null
  }>,
): Promise<ScheduledSession> {
  const session = requireSessionManager(sessionId, user)
  const campaignId = session.chronicleName || session.tableMeta?.campaignName || 'beladona'
  const normalized: EffectiveParticipantRecord[] = participants.map((p) => ({
    id: randomUUID(),
    campaignId,
    sessionId: session.id,
    participantId: p.participantId?.trim() || p.participantEmail.trim().toLowerCase(),
    participantEmail: p.participantEmail.trim().toLowerCase(),
    displayName: p.displayName.trim(),
    characterId: p.characterId.trim(),
    characterName: p.characterName.trim(),
    role: p.role === 'spectator' ? 'spectator' : 'player',
    attended: p.attended !== false,
    joinedAt: p.joinedAt ?? session.startedAt ?? session.scheduledAt,
    leftAt: p.leftAt ?? null,
    recordedBy: user.email,
  }))
  const updated = await updateScheduledSession(session.id, { effectiveParticipants: normalized })
  if (!updated) throw new NotFoundError('Sessão não encontrada.')
  return updated
}

export async function updateScheduledSession(
  id: string,
  patch: Partial<Omit<ScheduledSession, 'id' | 'createdAt' | 'accessCode'>> & { accessCode?: string },
) {
  return runSessionMutation(async () => {
    const row = scheduledSessions.get(id)
    if (!row) return null
    // R37: travar mudança de modalidade após início da mesa (exceto definição explícita em sessão legada sem modalidade)
    if (patch.modalidade !== undefined && row.modalidade && patch.modalidade !== row.modalidade && row.status !== 'scheduled') {
      throw new ConflictError('A modalidade da sessão (Online ou Presencial) fica travada após o início da partida.')
    }
    const nextNeedsChoice =
      patch.modalidade !== undefined ? false : patch.needsModalityChoice !== undefined ? patch.needsModalityChoice : row.needsModalityChoice
    let tableMeta = patch.tableMeta !== undefined ? patch.tableMeta : row.tableMeta
    if (tableMeta) {
      tableMeta = normalizeTableMeta(tableMeta, patch.chronicleName ?? row.chronicleName, patch.title ?? row.title) ?? tableMeta
    }
    const next = { ...row, ...patch, needsModalityChoice: nextNeedsChoice, tableMeta }
    scheduledSessions.set(id, next)
    await commitSessions()
    return next
  })
}

export async function rotateSessionAccessCode(sessionId: string, user: { email: string; role: string }) {
  const session = requireSessionManager(sessionId, user)
  return updateScheduledSession(session.id, {
    accessCode: generateAccessCode(),
    accessCodeRotatedAt: now(),
    unlockedUsers: [],
  })
}

export async function deleteScheduledSession(sessionId: string, user: { email: string; role: string }) {
  const session = getScheduledSession(sessionId)
  if (!session) return { ok: false as const, reason: 'not_found' as const }
  if (!canManageSessionObj(session, user)) {
    return { ok: false as const, reason: 'forbidden' as const }
  }
  if (session.status === 'open') return { ok: false as const, reason: 'open' as const }
  return runSessionMutation(async () => {
    for (const handout of handouts.values()) {
      if (handout.scheduledSessionId === sessionId) handouts.delete(handout.id)
    }
    scheduledSessions.delete(sessionId)
    await commitSessions()
    return { ok: true as const }
  })
}

type SessionClockListener = (sessionId: string, event: 'open' | 'close' | 'rest_on' | 'rest_off') => Promise<void> | void
const sessionClockListeners: SessionClockListener[] = []

export function registerSessionClockListener(listener: SessionClockListener) {
  if (!sessionClockListeners.includes(listener)) {
    sessionClockListeners.push(listener)
  }
}

async function notifySessionClockListeners(
  sessionId: string,
  event: 'open' | 'close' | 'rest_on' | 'rest_off',
) {
  for (const listener of sessionClockListeners) {
    try {
      await listener(sessionId, event)
    } catch {
      // keep session transition resilient
    }
  }
}

export async function openScheduledSession(sessionId: string, user: { email: string; role: string }) {
  const access = canManageMesa(sessionId, user)
  if (!access.ok) return access
  const row = getScheduledSession(sessionId)
  if (!row) return { ok: false as const, reason: 'not_found' as const }
  if (row.status === 'closed') return { ok: false as const, reason: 'closed' as const }
  if (row.modalidade === 'presencial') return { ok: false as const, reason: 'presencial_no_virtual_table' as const }
  if (row.needsModalityChoice) return { ok: false as const, reason: 'modality_required' as const }
  if (row.status === 'open') return { ok: true as const, session: row }
  const stamp = now()
  const next = await updateScheduledSession(sessionId, {
    status: 'open',
    startedAt: row.startedAt ?? stamp,
    lastOpenedAt: stamp,
    endedAt: undefined,
  })
  await resumeEffectsForSeats((row.seats ?? []).filter((seat) => !seat.leftAt))
  await notifySessionClockListeners(sessionId, 'open')
  return { ok: true as const, session: next! }
}

export async function rescheduleSameTable(sessionId: string, user: { email: string; role: string }) {
  const access = canManageMesa(sessionId, user)
  if (!access.ok) return access
  const row = getScheduledSession(sessionId)
  if (!row) return { ok: false as const, reason: 'not_found' as const }
  if (row.status !== 'closed') return { ok: false as const, reason: 'not_closed' as const }
  const start = nextEveningInTimeZone(20, DEFAULT_TIME_ZONE)
  const created = await createScheduledSession({
    title: row.tableMeta?.sessionLabel || row.title,
    scheduledAt: start.toISOString(),
    chronicleName: row.chronicleName,
    narratorEmail: row.narratorEmail ?? user.email,
    tableMeta: row.tableMeta,
    listing: row.listing,
    modalidade: row.modalidade ?? 'online',
  })
  const previous = findHandoutByScheduledSession(sessionId)
  const fresh = findHandoutByScheduledSession(created.id)
  if (previous && fresh) {
    // R44: reagendar sessão NUNCA replica ganhos nem recompensas da sessão anterior
    await updateHandout(fresh.id, {
      participants: previous.participants.map((participant) => ({
        ...participant,
        rewards: [],
      })),
      missions: previous.missions.map((mission) => ({ ...mission })),
      monstersSlain: [],
      narrativeSummary: '',
    })
  }
  return { ok: true as const, session: created }
}

export async function closeScheduledSession(sessionId: string, user: { email: string; role: string }) {
  const access = canManageMesa(sessionId, user)
  if (!access.ok) return access
  const row = getScheduledSession(sessionId)
  if (!row) return { ok: false as const, reason: 'not_found' as const }
  const endedAt = now()
  let activeDurationMs = row.activeDurationMs ?? 0
  if (row.status === 'open') {
    const anchor = row.lastOpenedAt ?? row.startedAt
    if (anchor) activeDurationMs += Math.max(0, Date.now() - new Date(anchor).getTime())
  }
  const next = await updateScheduledSession(sessionId, {
    status: 'closed',
    endedAt,
    activeDurationMs,
  })
  const handout = findHandoutByScheduledSession(sessionId)
  if (handout && handout.status !== 'closed') {
    const cleanedThreats = (handout.sceneThreats ?? []).map((t) => ({
      ...t,
      conditions: (t.conditions ?? []).filter((c) => c.remainingTurns == null),
    }))
    const cleanedNpcs = (handout.sceneNpcs ?? []).map((n) => ({
      ...n,
      conditions: (n.conditions ?? []).filter((c) => c.remainingTurns == null),
    }))
    await updateHandout(handout.id, {
      status: 'closed',
      closedAt: endedAt,
      sceneThreats: cleanedThreats,
      sceneNpcs: cleanedNpcs,
    })
    for (const slain of handout.monstersSlain ?? []) {
      const target = getEntity(slain.entityId)
      if (
        target &&
        (target.kind === 'monster' || target.kind === 'npc') &&
        target.lifeStatus !== 'dead' &&
        canEditCatalogEntity(target, user)
      ) {
        await updateEntity(target.id, { lifeStatus: 'dead' })
      }
    }
  }
  const activeSeats = (row.seats ?? []).filter((seat) => !seat.leftAt)
  await pauseEffectsForSeats(activeSeats, { expireTurnBased: true })
  await notifySessionClockListeners(sessionId, 'close')
  const actTitle = handout?.title || row.title
  const actDetail = handout?.narrativeSummary?.trim()
    ? handout.narrativeSummary.trim().slice(0, 240)
    : `Sessão encerrada na rodada ${handout?.round ?? 1}.`
  for (const seat of activeSeats) {
    await appendCharacterHistoryEvent(seat.email, seat.characterId, {
      kind: 'session',
      title: `Ato encerrado: ${actTitle}`,
      detail: actDetail,
      sessionId,
      at: endedAt,
    })
  }
  return { ok: true as const, session: next! }
}

export async function confirmSessionPresence(
  sessionId: string,
  user: { email: string; displayName: string; role?: string },
  accessCode?: string,
) {
  return runSessionMutation(async () => {
    const raw = scheduledSessions.get(sessionId)
    if (!raw) return { ok: false as const, reason: 'not_found' as const }
    const row = ensureSessionDefaults(raw)
    if (row.status === 'closed') return { ok: false as const, reason: 'closed' as const }

    const listing = row.listing ?? 'private'
    const isParticipant =
      (row.seats ?? []).some((s) => !s.leftAt && sameEmail(s.email, user.email)) ||
      hasUnlockedSession(row, user.email) ||
      (user.role ? canManageSessionObj(row, { email: user.email, role: user.role }) : false)

    if (listing === 'private' && !isParticipant) {
      const provided = accessCode?.trim().toUpperCase() ?? ''
      if (!provided || provided !== row.accessCode.toUpperCase()) {
        return { ok: false as const, reason: 'forbidden' as const }
      }
    }

    const presence = [...(row.presence ?? [])]
    const idx = presence.findIndex((p) => sameEmail(p.email, user.email))
    const entry = { email: user.email, displayName: user.displayName, confirmedAt: now() }
    if (idx >= 0) presence[idx] = entry
    else presence.push(entry)
    const unlockedUsers = withUnlockedEmail(row.unlockedUsers, user.email)
    const updated = { ...row, presence, unlockedUsers }
    scheduledSessions.set(sessionId, updated)
    await commitSessions()
    return { ok: true as const, session: updated, confirmedAt: entry.confirmedAt }
  })
}

export async function unlockSessionForUser(sessionId: string, email: string) {
  return runSessionMutation(async () => {
    const raw = scheduledSessions.get(sessionId)
    if (!raw) return null
    const row = ensureSessionDefaults(raw)
    const unlockedUsers = withUnlockedEmail(row.unlockedUsers, email)
    if (unlockedUsers === row.unlockedUsers) return row
    const updated = { ...row, unlockedUsers }
    scheduledSessions.set(sessionId, updated)
    await commitSessions()
    return updated
  })
}

export async function joinSessionWithCode(
  sessionId: string,
  accessCode: string,
  user: { email: string; displayName: string },
  character: { id: string; name: string },
) {
  return runSessionMutation(async () => {
    const raw = scheduledSessions.get(sessionId)
    if (!raw) return { ok: false as const, reason: 'not_found' as const }
    const row = ensureSessionDefaults(raw)
    if (row.modalidade === 'presencial') {
      return { ok: false as const, reason: 'presencial_no_virtual_table' as const }
    }
    if (row.needsModalityChoice && row.status !== 'closed') {
      return { ok: false as const, reason: 'modality_required' as const }
    }
    if (row.status === 'closed') {
      return { ok: false as const, reason: 'not_open' as const }
    }
    const listing = row.listing ?? 'private'
    const provided = accessCode.trim().toUpperCase()
    const alreadyUnlocked = hasUnlockedSession(row, user.email)
    if (listing !== 'public') {
      if (provided) {
        if (row.accessCode.toUpperCase() !== provided) {
          return { ok: false as const, reason: 'bad_code' as const }
        }
      } else if (!alreadyUnlocked) {
        return { ok: false as const, reason: 'bad_code' as const }
      }
    }
    if (!hasConfirmedSessionPresence(row, user.email)) {
      return { ok: false as const, reason: 'presence_required' as const }
    }
    if (!isScheduledTimeReached(row)) {
      return { ok: false as const, reason: 'before_schedule' as const, scheduledAt: row.scheduledAt }
    }
    if (row.status !== 'open') {
      return { ok: false as const, reason: 'not_open' as const }
    }
    const seats = [...(row.seats ?? [])].filter((s) => !(sameEmail(s.email, user.email) && !s.leftAt))
    seats.push({
      email: user.email,
      displayName: user.displayName,
      characterId: character.id,
      characterName: character.name,
      joinedAt: now(),
    })
    const unlockedUsers = withUnlockedEmail(row.unlockedUsers, user.email)
    const next = { ...row, seats, unlockedUsers }
    scheduledSessions.set(sessionId, next)
    await commitSessions()
    return { ok: true as const, session: next }
  })
}

export async function leaveSessionSeat(sessionId: string, user: { email: string; role: string }) {
  return runSessionMutation(async () => {
    const raw = scheduledSessions.get(sessionId)
    if (!raw) return { ok: false as const, reason: 'not_found' as const }
    const row = ensureSessionDefaults(raw)
    const isSeated = (row.seats ?? []).some((s) => sameEmail(s.email, user.email) && !s.leftAt)
    if (!isSeated && !canManageSessionObj(row, user)) {
      return { ok: false as const, reason: 'forbidden' as const }
    }
    const seats = (row.seats ?? []).map((s) =>
      sameEmail(s.email, user.email) && !s.leftAt ? { ...s, leftAt: now() } : s,
    )
    const updated = { ...row, seats }
    scheduledSessions.set(sessionId, updated)
    await commitSessions()
    return { ok: true as const, session: updated }
  })
}

export async function replaceSessionCharacter(
  sessionId: string,
  email: string,
  character: { id: string; name: string },
) {
  return runSessionMutation(async () => {
    const raw = scheduledSessions.get(sessionId)
    if (!raw) return null
    const row = ensureSessionDefaults(raw)
    if (row.status === 'closed') return null
    const seats = (row.seats ?? []).map((s) =>
      sameEmail(s.email, email) && !s.leftAt
        ? { ...s, characterId: character.id, characterName: character.name }
        : s,
    )
    const updated = { ...row, seats }
    scheduledSessions.set(sessionId, updated)
    await commitSessions()
    return updated
  })
}

export async function handleSessionDeathChoice(
  sessionId: string,
  user: { email: string; displayName?: string },
  input:
    | { mode: 'spectator' }
    | { mode: 'replace'; nextCharacterId: string },
): Promise<{
  session: ScheduledSession
  mode: 'spectator' | 'replace'
  summary: string
  transferredItemsCount?: number
  replacementCharacter?: ReturnType<typeof getProfile> extends infer P ? P extends { characters: infer C } ? C extends Array<infer T> ? T : never : never : never
}> {
  const session = getScheduledSession(sessionId)
  if (!session) throw new NotFoundError('Mesa não encontrada.')
  if (session.status !== 'open') {
    throw new ConflictError('A escolha de pós-morte só pode ser feita com a mesa da sessão aberta.')
  }
  const activeSeat = (session.seats ?? []).find(
    (s) => !s.leftAt && sameEmail(s.email, user.email),
  )
  if (!activeSeat) {
    throw new ForbiddenError('Você não ocupa um assento ativo nesta mesa.')
  }
  const profile = getProfile(user.email)
  const seatedChar = profile?.characters.find((c) => c.id === activeSeat.characterId)
  if (!seatedChar) throw new NotFoundError('Personagem sentado não encontrado.')

  // Idempotência (Seção 15): repetir a mesma substituição já concluída nesta sessão devolve o resultado sem duplicar
  if (input.mode === 'replace' && activeSeat.characterId === input.nextCharacterId) {
    const predecessor = seatedChar.predecessorCharacterId
      ? profile?.characters.find((c) => c.id === seatedChar.predecessorCharacterId)
      : null
    if (predecessor && predecessor.deathSessionId === sessionId) {
      return {
        session,
        mode: 'replace',
        summary:
          predecessor.inheritanceSummary ||
          `${predecessor.name} tombou em combate; ${seatedChar.name} já assumiu o assento e recebeu a herança.`,
        transferredItemsCount: 0,
        replacementCharacter: seatedChar,
      }
    }
  }

  const deadChar = seatedChar
  if (deadChar.hp.current > 0) {
    throw new ConflictError('A escolha de pós-morte só é liberada quando o personagem atinge 0 de HP.')
  }
  if (input.mode === 'replace') {
    const candidate = profile?.characters.find((c) => c.id === input.nextCharacterId)
    if (candidate?.deceased) {
      throw new ValidationError('Não é possível escolher um personagem já falecido como substituto.')
    }
  }

  if (input.mode === 'spectator') {
    const updatedSession = await runSessionMutation(async () => {
      const raw = scheduledSessions.get(sessionId)
      if (!raw) throw new NotFoundError('Mesa não encontrada.')
      const row = ensureSessionDefaults(raw)
      const seats = (row.seats ?? []).map((s) =>
        sameEmail(s.email, user.email) && !s.leftAt ? { ...s, mode: 'spectator' as const } : s,
      )
      const next = { ...row, seats }
      scheduledSessions.set(sessionId, next)
      const handout = findHandoutByScheduledSession(sessionId)
      if (handout?.phasedCombat?.active) {
        const filteredOrder = handout.phasedCombat.playerOrder.filter(
          (slot) => slot.characterId !== deadChar.id,
        )
        const nextIdx =
          filteredOrder.length > 0
            ? Math.min(handout.phasedCombat.activePlayerIndex, filteredOrder.length - 1)
            : 0
        handouts.set(handout.id, {
          ...handout,
          phasedCombat: {
            ...handout.phasedCombat,
            playerOrder: filteredOrder,
            activePlayerIndex: nextIdx,
            updatedAt: now(),
          },
        })
      }
      await commitSessions()
      return next
    })

    const summary = `${deadChar.name} tombou em combate e ${activeSeat.displayName} passou para o modo Espectador.`
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: deadChar.name,
      characterId: deadChar.id,
      kind: 'system',
      summary,
    }).catch(() => undefined)
    publishSessionEvent(sessionId, 'seat_update', { email: user.email, mode: 'spectator' })
    publishSessionEvent(sessionId, 'turn_update', { mode: 'spectator' })
    return { session: updatedSession, mode: 'spectator', summary }
  }

  // Substituir por outro personagem vivo — checa antes se não está sentado em outra sessão aberta
  for (const s of scheduledSessions.values()) {
    if (s.id === sessionId || s.status !== 'open') continue
    if ((s.seats ?? []).some((seat) => !seat.leftAt && seat.characterId === input.nextCharacterId)) {
      throw new ConflictError('Este personagem já está ativo em outra mesa aberta.')
    }
  }

  const inheritance = await transferCharacterInheritance({
    email: user.email,
    deadCharacterId: deadChar.id,
    replacementCharacterId: input.nextCharacterId,
    sessionId,
  })

  const updatedSession = await runSessionMutation(async () => {
    const raw = scheduledSessions.get(sessionId)
    if (!raw) throw new NotFoundError('Mesa não encontrada.')
    const row = ensureSessionDefaults(raw)
    const seats = (row.seats ?? []).map((s) =>
      sameEmail(s.email, user.email) && !s.leftAt
        ? {
            ...s,
            characterId: inheritance.replacementCharacter.id,
            characterName: inheritance.replacementCharacter.name,
            mode: 'player' as const,
          }
        : s,
    )
    const next = { ...row, seats }
    scheduledSessions.set(sessionId, next)
    const handout = findHandoutByScheduledSession(sessionId)
    if (handout?.phasedCombat?.active) {
      const nextOrder = handout.phasedCombat.playerOrder.map((slot) =>
        slot.characterId === deadChar.id
          ? {
              ...slot,
              characterId: inheritance.replacementCharacter.id,
              characterName: inheritance.replacementCharacter.name,
            }
          : slot,
      )
      handouts.set(handout.id, {
        ...handout,
        phasedCombat: {
          ...handout.phasedCombat,
          playerOrder: nextOrder,
          updatedAt: now(),
        },
      })
    }
    await commitSessions()
    return next
  })

  const summary = `${deadChar.name} tombou em combate; ${inheritance.replacementCharacter.name} entrou na mesa herdando ${inheritance.transferredItemsCount} itens e todas as moedas.`
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: inheritance.replacementCharacter.name,
    characterId: inheritance.replacementCharacter.id,
    kind: 'system',
    summary,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'seat_update', {
    email: user.email,
    characterId: inheritance.replacementCharacter.id,
    mode: 'player',
  })
  publishSessionEvent(sessionId, 'turn_update', { mode: 'replace' })
  return {
    session: updatedSession,
    mode: 'replace',
    summary,
    transferredItemsCount: inheritance.transferredItemsCount,
    replacementCharacter: inheritance.replacementCharacter,
  }
}

function parseVitalsFromStats(statsText?: string) {
  let hpMax = 100
  let manaMax = 30
  if (statsText) {
    const hp = statsText.match(/(?:hp|vida)\s*[:=]\s*(\d+)/i)
    const mana = statsText.match(/(?:mana|sangue)\s*[:=]\s*(\d+)/i)
    if (hp) hpMax = Math.max(1, Number(hp[1]))
    if (mana) manaMax = Math.max(0, Number(mana[1]))
  }
  return { hpMax, manaMax }
}

function canManageSessionObj(session: ScheduledSession, user: { email: string; role: string }) {
  if (user.role === 'admin') return true
  if (user.role !== 'narrator') return false
  if (session.narratorEmail && sameEmail(session.narratorEmail, user.email)) return true
  if (session.allowCoNarrator && (session.coNarratorEmails ?? []).some((e) => sameEmail(e, user.email))) {
    return true
  }
  return false
}

export function isSessionManager(sessionId: string, user: { email: string; role?: string }) {
  const session = getScheduledSession(sessionId)
  if (!session) return false
  const role = user.role ?? getProfile(user.email)?.role ?? 'player'
  return canManageSessionObj(session, { email: user.email, role })
}

export function sessionAccess(sessionId: string, user: { email: string; role?: string }) {
  const session = getScheduledSession(sessionId)
  if (!session) return { ok: false as const, reason: 'not_found' as const }
  const role = user.role ?? getProfile(user.email)?.role ?? 'player'
  if (role === 'admin') return { ok: true as const, session }
  const seated = (session.seats ?? []).some((seat) => !seat.leftAt && sameEmail(seat.email, user.email))
  const effective = (session.effectiveParticipants ?? []).some((p) => sameEmail(p.participantEmail, user.email))
  const participant = seated || effective
  if (role === 'narrator') {
    if (canManageSessionObj(session, { email: user.email, role }) || participant) {
      return { ok: true as const, session }
    }
    return { ok: false as const, reason: 'forbidden' as const }
  }
  if (!participant) return { ok: false as const, reason: 'forbidden' as const }
  return { ok: true as const, session }
}

export function sessionLiveAccess(sessionId: string, user: { email: string; role?: string }) {
  const access = sessionAccess(sessionId, user)
  if (!access.ok) return access
  const session = access.session
  if (session.modalidade === 'presencial') {
    return { ok: false as const, reason: 'presencial_no_virtual_table' as const }
  }
  if (session.needsModalityChoice && session.status !== 'closed') {
    return { ok: false as const, reason: 'modality_required' as const }
  }
  const role = user.role ?? getProfile(user.email)?.role ?? 'player'
  if (role === 'admin' || canManageSessionObj(session, { email: user.email, role })) {
    return { ok: true as const, session }
  }
  if (!hasConfirmedSessionPresence(session, user.email)) {
    return { ok: false as const, reason: 'presence_required' as const }
  }
  if (!isScheduledTimeReached(session)) {
    return { ok: false as const, reason: 'before_schedule' as const, scheduledAt: session.scheduledAt }
  }
  if (session.status !== 'open') {
    return { ok: false as const, reason: 'not_open' as const }
  }
  return { ok: true as const, session }
}

export function findActiveTableForCharacter(
  email: string,
  characterId: string,
): {
  sessionId: string
  title: string
  status: 'scheduled' | 'open'
  mode: 'player' | 'spectator'
} | null {
  let scheduledMatch: {
    sessionId: string
    title: string
    status: 'scheduled' | 'open'
    mode: 'player' | 'spectator'
  } | null = null

  for (const raw of scheduledSessions.values()) {
    const row = ensureSessionDefaults(raw)
    if (row.status !== 'open' && row.status !== 'scheduled') continue
    if (row.modalidade === 'presencial' || row.needsModalityChoice) continue
    const seat = (row.seats ?? []).find(
      (s) => !s.leftAt && sameEmail(s.email, email) && s.characterId === characterId,
    )
    if (!seat) continue
    const entry = {
      sessionId: row.id,
      title: row.chronicleName ?? row.title,
      status: row.status as 'scheduled' | 'open',
      mode: (seat.mode ?? 'player') as 'player' | 'spectator',
    }
    if (row.status === 'open') return entry
    if (!scheduledMatch) scheduledMatch = entry
  }
  return scheduledMatch
}

export function requireSeatedOpenSessionForAction(params: {
  email: string
  role?: string
  characterId: string
  sessionId?: string | null
  requireAlive?: boolean
  characterHpCurrent?: number | null
}): ScheduledSession {
  const email = params.email
  let matchedSession: ScheduledSession | null = null

  if (params.sessionId) {
    const found = getScheduledSession(params.sessionId)
    if (!found) {
      throw new NotFoundError('Sessão da mesa não encontrada.')
    }
    if (found.modalidade === 'presencial') {
      throw new ForbiddenError(
        'Sessões presenciais não permitem alterações diretas pela mesa virtual nem compras. Registre os resultados no fechamento presencial.',
      )
    }
    if (found.needsModalityChoice) {
      throw new ConflictError(
        'Defina primeiro se esta sessão ativa é Online ou Presencial antes de executar operações na ficha.',
      )
    }
    if (found.status !== 'open') {
      throw new ConflictError('Esta ação só pode ser executada com a mesa da sessão aberta.')
    }
    matchedSession = found
  } else {
    for (const raw of scheduledSessions.values()) {
      const row = ensureSessionDefaults(raw)
      if (row.status !== 'open') continue
      if (row.modalidade === 'presencial' || row.needsModalityChoice) continue
      const seat = (row.seats ?? []).find(
        (s) => !s.leftAt && sameEmail(s.email, email) && s.characterId === params.characterId,
      )
      if (seat) {
        matchedSession = row
        break
      }
    }
    if (!matchedSession) {
      throw new ForbiddenError(
        'Esta ação só é liberada dentro de uma sessão online aberta com este personagem sentado.',
      )
    }
  }

  const activeSeat = (matchedSession.seats ?? []).find(
    (s) => !s.leftAt && sameEmail(s.email, email) && s.characterId === params.characterId,
  )
  if (!activeSeat) {
    throw new ForbiddenError(
      'Este personagem não ocupa o assento ativo nesta mesa aberta.',
    )
  }
  if (activeSeat.mode === 'spectator') {
    throw new ForbiddenError('Participantes em modo Espectador não podem executar ações na mesa.')
  }
  if (params.requireAlive && typeof params.characterHpCurrent === 'number' && params.characterHpCurrent <= 0) {
    throw new ForbiddenError(
      'Personagem caído ou morto — aguarde auxílio ou escolha trocar de personagem na mesa.',
    )
  }
  return matchedSession
}

export function requireSessionParticipant(sessionId: string, user: { email: string; role: string }): ScheduledSession {
  const access = sessionAccess(sessionId, user)
  if (!access.ok) {
    if (access.reason === 'not_found') throw new NotFoundError('Mesa não encontrada.')
    throw new ForbiddenError('Você não está nesta mesa.')
  }
  return access.session
}

export function requireSessionManager(sessionId: string, user: { email: string; role: string }): ScheduledSession {
  const session = getScheduledSession(sessionId)
  if (!session) throw new NotFoundError('Mesa não encontrada.')
  if (!canManageSessionObj(session, user)) {
    throw new ForbiddenError('Somente o narrador responsável por esta mesa pode executar esta ação.')
  }
  return session
}

export function canManageMesa(sessionId: string, user: { email: string; role: string } | string) {
  const resolved =
    typeof user === 'string'
      ? { email: user, role: getProfile(user)?.role === 'admin' ? 'admin' : 'narrator' }
      : user
  const session = getScheduledSession(sessionId)
  if (!session) return { ok: false as const, reason: 'not_found' as const }
  if (!canManageSessionObj(session, resolved)) return { ok: false as const, reason: 'forbidden' as const }
  return { ok: true as const, session }
}

export function listSceneThreatsForSession(sessionId: string, includePrivate = false) {
  const handout = findHandoutByScheduledSession(sessionId)
  if (!handout) return null
  return (handout.sceneThreats ?? []).map((threat) => {
    const base = {
      ...threat,
      conditions: (threat.conditions ?? []).filter(
        (cond) => includePrivate || !isConditionHidden(cond.visibility),
      ),
    }
    if (includePrivate || (threat.activePhase ?? 1) >= 2) return base
    // Oculta habilidades/resistências da Fase 2 até ser ativada pelo narrador
    return {
      ...base,
      phase2Abilities: undefined,
      phase2Resistances: undefined,
      phase2TriggerText: undefined,
    }
  })
}

export async function addSceneThreat(
  sessionId: string,
  entityId: string,
  user: { email: string; role: string },
) {
  return runSessionMutation(async () => {
    const access = canManageMesa(sessionId, user)
    if (!access.ok) return access
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return { ok: false as const, reason: 'not_found' as const }
    const entity = getEntity(entityId)
    if (!entity || entity.kind !== 'monster' || !canUseEntityInScene(entity, user)) {
      return { ok: false as const, reason: 'bad_entity' as const }
    }
    const catalogMatch = listEffectiveReference('monster_type', { includeProposed: true }).find(
      (ref) => foldLookup(ref.name) === foldLookup(entity.name),
    )
    const meta = catalogMatch?.metadata ?? {}
    const parsed = parseVitalsFromStats(entity.statsText)
    const metaHp = parseIntegerFromText(meta.hp)
    const metaMana = parseIntegerFromText(meta.mana)
    const hpMax =
      typeof entity.hpMax === 'number' && entity.hpMax > 0
        ? Math.floor(entity.hpMax)
        : metaHp && metaHp > 0
          ? metaHp
          : parsed.hpMax
    const manaMax =
      typeof entity.manaMax === 'number' && entity.manaMax >= 0
        ? Math.floor(entity.manaMax)
        : metaMana != null && metaMana >= 0
          ? metaMana
          : parsed.manaMax
    const phasesText = typeof meta.phases === 'string' ? meta.phases : null
    const hasPhase2 = monsterHasTwoPhases({
      phasesCount: entity.phasesCount,
      phasesText,
      sceneTrigger: entity.sceneTrigger,
      phase2Abilities: entity.phase2Abilities,
      phase2Summary: entity.phase2Name ?? entity.phase2TriggerText,
    })
    const metaLoot = parseMonsterLootList(typeof meta.loot === 'string' ? meta.loot : null)
    const lootItems = entity.lootTable?.length ? entity.lootTable : metaLoot
    const baseXp =
      typeof entity.baseXp === 'number' && Number.isFinite(entity.baseXp) && entity.baseXp >= 0
        ? Math.floor(entity.baseXp)
        : (parseIntegerFromText(meta.baseXp) ?? defaultBaseXpForThreatLevel(entity.threatLevel))
    const phase2Abilities =
      entity.phase2Abilities?.length
        ? entity.phase2Abilities
        : hasPhase2 && entity.secondaryAttackName
          ? [`${entity.secondaryAttackName}${entity.secondaryAttackDesc ? `: ${entity.secondaryAttackDesc}` : ''}`]
          : hasPhase2 && typeof meta.abilities === 'string' && meta.abilities.trim()
            ? meta.abilities.split(/[;,\n]+/).map((s) => s.trim()).filter(Boolean)
            : undefined
    const threat: SceneThreat = {
      id: randomUUID(),
      entityId,
      name: entity.name,
      hpCurrent: hpMax,
      hpMax,
      manaCurrent: manaMax,
      manaMax,
      threatLevel: entity.threatLevel,
      baseXp,
      lootItems,
      lootGrants: parseLootGrants(entity.extraMetadata?.lootGrants),
      hasPhase2,
      activePhase: 1,
      phase2Name: entity.phase2Name ?? (hasPhase2 ? `${entity.name} (Fase 2)` : undefined),
      phase2TriggerText:
        entity.phase2TriggerText ??
        (hasPhase2 ? entity.sceneTrigger || 'Ativa ao atingir 50% de HP ou 0 HP na Fase 1.' : undefined),
      phase2Abilities,
      phase2Resistances: entity.phase2Resistances ?? entity.resistances ?? entity.defenseNote,
      phase2HpBonus:
        typeof entity.phase2HpBonus === 'number' && entity.phase2HpBonus > 0
          ? Math.floor(entity.phase2HpBonus)
          : undefined,
    }
    const updated: SessionHandout = { ...handout, sceneThreats: [...(handout.sceneThreats ?? []), threat] }
    handouts.set(handout.id, updated)
    await commitSessions()
    return { ok: true as const, handout: updated }
  })
}

export async function applySceneThreatDelta(
  sessionId: string,
  threatId: string,
  user: { email: string; role: string },
  delta: { hpDelta?: number; manaDelta?: number },
) {
  return runSessionMutation(async () => {
    const access = canManageMesa(sessionId, user)
    if (!access.ok) return access
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return { ok: false as const, reason: 'not_found' as const }
    const threats = handout.sceneThreats ?? []
    const idx = threats.findIndex((t) => t.id === threatId)
    if (idx < 0) return { ok: false as const, reason: 'not_found' as const }
    const t = threats[idx]
    const next: SceneThreat = { ...t }
    if (delta.hpDelta != null && Number.isFinite(delta.hpDelta)) {
      next.hpCurrent = Math.max(0, Math.min(Math.floor(t.hpMax), Math.floor(t.hpCurrent) + Math.trunc(delta.hpDelta)))
    }
    if (delta.manaDelta != null && Number.isFinite(delta.manaDelta)) {
      next.manaCurrent = Math.max(
        0,
        Math.min(Math.floor(t.manaMax), Math.floor(t.manaCurrent) + Math.trunc(delta.manaDelta)),
      )
    }
    const sceneThreats = [...threats]
    sceneThreats[idx] = next
    const undoEntry: SessionUndoEntry = {
      id: randomUUID(),
      at: now(),
      actorEmail: user.email,
      label: `HP/Mana de ${t.name} (${t.hpCurrent}→${next.hpCurrent} HP)`,
      kind: 'threat_delta',
      payload: {
        threatId: t.id,
        prevHpCurrent: t.hpCurrent,
        prevManaCurrent: t.manaCurrent,
      },
    }
    const updated: SessionHandout = {
      ...handout,
      sceneThreats,
      undoStack: [undoEntry, ...(handout.undoStack ?? [])].slice(0, 25),
    }
    handouts.set(handout.id, updated)
    await commitSessions()
    publishSessionEvent(sessionId, 'vitals_update', { threatId: t.id })
    const awaitingPhase2 = Boolean(next.hasPhase2 && (next.activePhase ?? 1) < 2)
    if (next.hpCurrent === 0 && !awaitingPhase2) {
      const entity = getEntity(next.entityId)
      if (entity && entity.lifeStatus !== 'dead' && canEditCatalogEntity(entity, user)) {
        await updateEntity(entity.id, { lifeStatus: 'dead' })
      }
    }
    return {
      ok: true as const,
      handout: updated,
      phase2Alert: shouldAlertPhase2(next),
    }
  })
}

export async function activateSceneThreatPhase2(
  sessionId: string,
  threatId: string,
  user: { email: string; role: string },
  options?: {
    restoreHp?: number
    phase2Name?: string
    phase2Abilities?: string[]
    phase2Resistances?: string
    manualReason?: string
  },
) {
  const access = canManageMesa(sessionId, user)
  if (!access.ok) return access
  let activatedThreat: SceneThreat | null = null
  const updatedHandout = await runSessionMutation(async () => {
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return null
    const threats = handout.sceneThreats ?? []
    const idx = threats.findIndex((t) => t.id === threatId)
    if (idx < 0) return null
    const current = threats[idx]!
    if ((current.activePhase ?? 1) >= 2 || current.phase2BonusApplied) {
      throw new ConflictError('Esta instância já está na segunda fase. O bônus não é aplicado de novo.')
    }
    if (!current.hasPhase2 && !options?.manualReason?.trim()) {
      throw new ConflictError('Esta ameaça não tem segunda fase. A intervenção manual exige um motivo.')
    }
    const hpBonus =
      typeof options?.restoreHp === 'number' && Number.isFinite(options.restoreHp) && options.restoreHp > 0
        ? Math.floor(options.restoreHp)
        : current.phase2HpBonus && current.phase2HpBonus > 0
          ? Math.floor(current.phase2HpBonus)
          : current.hpCurrent <= 0
            ? Math.max(1, Math.floor(current.hpMax / 2))
            : 0
    const nextHpMax =
      hpBonus > 0 && current.hpCurrent + hpBonus > current.hpMax
        ? Math.floor(current.hpMax) + hpBonus
        : Math.floor(current.hpMax)
    const nextHpCurrent =
      hpBonus > 0
        ? Math.min(nextHpMax, Math.floor(current.hpCurrent) + hpBonus)
        : Math.floor(current.hpCurrent)
    const nextThreat: SceneThreat = {
      ...current,
      hasPhase2: true,
      activePhase: 2,
      phase2BonusApplied: true,
      hpCurrent: nextHpCurrent,
      hpMax: nextHpMax,
      phase2Name: options?.phase2Name?.trim() || current.phase2Name || `${current.name} (Fase 2)`,
      phase2Abilities: options?.phase2Abilities?.length
        ? options.phase2Abilities
        : current.phase2Abilities,
      phase2Resistances: options?.phase2Resistances?.trim() || current.phase2Resistances,
    }
    activatedThreat = nextThreat
    const sceneThreats = [...threats]
    sceneThreats[idx] = nextThreat
    // Se combate por fases estiver ativo, Boss em Fase 2 ganha +1 reação extra automaticamente
    let nextPhasedCombat = handout.phasedCombat ?? null
    if (nextPhasedCombat?.active) {
      const existingSlot = nextPhasedCombat.threatReactions[threatId]
      const activePlayersCount = Math.max(1, nextPhasedCombat.playerOrder.length)
      const nextMax = existingSlot
        ? existingSlot.max + 1
        : computeMaxEnemyReactions('boss', activePlayersCount, 1)
      nextPhasedCombat = {
        ...nextPhasedCombat,
        threatReactions: {
          ...nextPhasedCombat.threatReactions,
          [threatId]: {
            tier: 'boss',
            max: nextMax,
            current: (existingSlot?.current ?? nextMax - 1) + 1,
          },
        },
        updatedAt: now(),
      }
    }
    // Preserva rigorosamente handout.initiativeOrder e activeTurnIndex sem alterar a fila
    const nextHandout: SessionHandout = { ...handout, sceneThreats, phasedCombat: nextPhasedCombat }
    handouts.set(handout.id, nextHandout)
    await commitSessions()
    return nextHandout
  })
  if (!updatedHandout || !activatedThreat) {
    return { ok: false as const, reason: 'not_found' as const }
  }
  const threatObj = activatedThreat as SceneThreat
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: threatObj.name,
    kind: 'system',
    summary: `Fase 2 ativada: ${threatObj.phase2Name || threatObj.name}`,
    detail: [
      threatObj.phase2Resistances ? `Resistências: ${threatObj.phase2Resistances}` : '',
      threatObj.phase2Abilities?.length ? `Habilidades: ${threatObj.phase2Abilities.join(' · ')}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  }).catch(() => undefined)
  return { ok: true as const, threat: threatObj, handout: updatedHandout }
}

export async function setMesaTurnEconomy(
  sessionId: string,
  user: { email: string; role: string },
  input: {
    actorLabel: string
    acao?: boolean
    reacao?: boolean
    movimento?: boolean
    selfOnly?: boolean
  },
) {
  const session = getScheduledSession(sessionId)
  if (!session) throw new NotFoundError('Sessão não encontrada.')
  if (input.selfOnly) {
    const mySeat = (session.seats ?? []).find(
      (s) => !s.leftAt && sameEmail(s.email, user.email),
    )
    if (!mySeat) throw new ForbiddenError('Você não está sentado nesta mesa.')
    if (normalizeActorEconomyKey(mySeat.characterName) !== normalizeActorEconomyKey(input.actorLabel)) {
      throw new ForbiddenError('Você só pode marcar a economia de turno do seu próprio personagem.')
    }
  } else {
    requireSessionManager(sessionId, user)
  }
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const key = normalizeActorEconomyKey(input.actorLabel)
  if (!key) throw new NotFoundError('Participante inválido.')
  const updated = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const prevMap = row.turnEconomy ?? {}
    const prevSlot = prevMap[key] ?? { ...DEFAULT_TURN_ECONOMY }
    const nextSlot: TurnEconomyState = {
      acao: input.acao !== undefined ? Boolean(input.acao) : prevSlot.acao,
      reacao: input.reacao !== undefined ? Boolean(input.reacao) : prevSlot.reacao,
      movimento: input.movimento !== undefined ? Boolean(input.movimento) : prevSlot.movimento,
    }
    const nextHandout: SessionHandout = {
      ...row,
      turnEconomy: { ...prevMap, [key]: nextSlot },
    }
    handouts.set(row.id, nextHandout)
    await commitSessions()
    return { handout: nextHandout, slot: nextSlot, actorKey: key }
  })
  return updated
}

export async function closeMesaEncounter(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    threatIds?: string[]
    multiplierKey?: EncounterMultiplierKey
    playerCharacterIds?: string[]
    lootAssignments?: Array<{ label: string; target: 'party_treasury' | string }>
    clearDefeatedThreats?: boolean
    closeWithoutXp?: boolean
  },
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')

  const allThreats = ensured.sceneThreats ?? []
  const threatIdsProvided = Array.isArray(input.threatIds)
  const isFinalDefeat = (t: SceneThreat) => t.hpCurrent <= 0 && !(t.hasPhase2 && (t.activePhase ?? 1) < 2)
  const selected = threatIdsProvided
    ? allThreats.filter((t) => input.threatIds!.includes(t.id))
    : allThreats.filter(isFinalDefeat)
  const living = selected.filter((t) => t.hpCurrent > 0)
  if (living.length > 0) {
    throw new ValidationError(
      `Estas ameaças ainda estão vivas e não entram no abate: ${living.map((t) => t.name).join(', ')}.`,
    )
  }
  const awaitingPhase2 = selected.filter((t) => t.hasPhase2 && (t.activePhase ?? 1) < 2)
  if (awaitingPhase2.length > 0) {
    throw new ValidationError(
      `Ameaças de duas fases aguardando transição para a Fase 2 não podem ser liquidadas na Fase 1: ${awaitingPhase2.map((t) => t.name).join(', ')}.`,
    )
  }
  const alreadySettled = new Set(ensured.settledThreatIds ?? [])
  const defeated = selected.filter((t) => !alreadySettled.has(t.id))

  const seats = openSeats(sessionId).filter((s) => s.mode !== 'spectator')
  const playersProvided = Array.isArray(input.playerCharacterIds)
  if (playersProvided && input.playerCharacterIds!.length === 0 && !input.closeWithoutXp) {
    throw new ValidationError('Sem beneficiários de XP. Confirme o encerramento sem experiência.')
  }
  const targetSeats = input.closeWithoutXp
    ? []
    : playersProvided
      ? seats.filter((s) => input.playerCharacterIds!.includes(s.characterId))
      : seats
  if (playersProvided && !input.closeWithoutXp && input.playerCharacterIds!.length > 0 && targetSeats.length === 0) {
    throw new ValidationError('Nenhum beneficiário informado está sentado como jogador.')
  }

  const assignments = defeated.length > 0 ? (input.lootAssignments ?? []) : []
  for (const assignment of assignments) {
    if (!assignment.label.trim()) continue
    if (assignment.target === 'party_treasury') {
      throw new ValidationError('Espólios de encontro devem ser entregues ao inventário de um personagem.')
    }
    const targetSeat = seats.find(
      (seat) =>
        seat.characterId === assignment.target || sameEmail(seat.email, assignment.target),
    )
    if (!targetSeat) {
      throw new ValidationError('Selecione um personagem sentado para receber cada espólio.')
    }
  }

  const xpSummary = computeEncounterXp({
    threats: defeated.map((t) => ({ baseXp: t.baseXp, threatLevel: t.threatLevel })),
    multiplierKey: input.multiplierKey ?? 'padrao',
    playerCount: targetSeats.length,
  })

  const awardedPlayers: Array<{
    characterId: string
    characterName: string
    displayName: string
    xpAwarded: number
    previousLevel: number
    newLevel: number
    leveledUp: boolean
  }> = []

  for (const seat of targetSeats) {
    if (xpSummary.xpPerPlayer <= 0) continue
    const beforeChar = getProfile(seat.email)?.characters.find((c) => c.id === seat.characterId)
    const previousLevel = beforeChar?.level ?? 0
    const updatedChar = await applyCharacterXp(seat.email, seat.characterId, xpSummary.xpPerPlayer, {
      actorEmail: user.email,
      sessionId,
    })
    const newLevel = updatedChar?.level ?? previousLevel
    awardedPlayers.push({
      characterId: seat.characterId,
      characterName: seat.characterName,
      displayName: seat.displayName,
      xpAwarded: xpSummary.xpPerPlayer,
      previousLevel,
      newLevel,
      leveledUp: newLevel > previousLevel,
    })
  }

  const deliveredLoot: Array<{ label: string; destination: string }> = []

  for (const assign of assignments) {
    const label = assign.label.trim()
    if (!label) continue
    const targetSeat = seats.find(
      (seat) =>
        seat.characterId === assign.target || sameEmail(seat.email, assign.target),
    )!
    await addItemToCharacterInventory({
      email: targetSeat.email,
      characterId: targetSeat.characterId,
      item: {
        name: label,
        description: `Espólio de encontro (${defeated.map((d) => d.name).join(', ') || 'Combate'}).`,
        category: 'material',
        rarity: 'comum',
        weightKg: 0.2,
        quantity: 1,
      },
      actorEmail: user.email,
      reason: `Espólio recebido: ${label}`,
      sessionId,
    })
    deliveredLoot.push({ label, destination: targetSeat.characterName })
  }

  const clearDefeated = input.clearDefeatedThreats !== false
  const defeatedIdSet = new Set(defeated.map((d) => d.id))
  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const nextSlain = [
      ...(row.monstersSlain ?? []),
      ...defeated.map((d) => ({
        entityId: d.entityId,
        name: d.name,
        statsText: `XP base ${d.baseXp ?? defaultBaseXpForThreatLevel(d.threatLevel)}`,
      })),
    ]
    const nextParticipants = (row.participants ?? []).map((p) => {
      const match = awardedPlayers.find(
        (a) => a.characterName.trim().toLowerCase() === p.characterName.trim().toLowerCase(),
      )
      if (!match || match.xpAwarded <= 0) return p
      return {
        ...p,
        rewards: [
          ...p.rewards,
          {
            type: 'xp' as const,
            label: `+${match.xpAwarded} XP (Encontro · ${xpSummary.multiplierLabel})`,
            xp: match.xpAwarded,
          },
        ],
      }
    })
    const openedRights: D5Right[] = defeated.flatMap((threat) =>
      seats.map((seat) => ({
        id: randomUUID(),
        threatId: threat.id,
        threatName: threat.name,
        characterId: seat.characterId,
        email: seat.email,
        twoPhases: Boolean(threat.hasPhase2),
        lootGrants: threat.lootGrants ?? [],
        status: 'open' as const,
      })),
    )
    const nextHandout: SessionHandout = {
      ...row,
      monstersSlain: nextSlain,
      participants: nextParticipants,
      partyTreasury: row.partyTreasury ?? { ...DEFAULT_PARTY_TREASURY, items: [], contracts: [] },
      settledThreatIds: [...new Set([...(row.settledThreatIds ?? []), ...defeated.map((d) => d.id)])],
      d5Rights: [...openedRights, ...(row.d5Rights ?? [])],
      sceneThreats: clearDefeated
        ? (row.sceneThreats ?? []).filter((t) => !defeatedIdSet.has(t.id))
        : (row.sceneThreats ?? []).map((t) =>
            defeatedIdSet.has(t.id) ? { ...t, name: `${t.name} · abate já contabilizado` } : t,
          ),
    }
    handouts.set(row.id, nextHandout)
    await commitSessions()
    return nextHandout
  })

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: user.displayName || 'Narrador',
    kind: 'system',
    summary: `Encontro encerrado · ${xpSummary.xpTotal} XP total (${xpSummary.xpPerPlayer} XP por jogador)`,
    detail: [
      defeated.length ? `Derrotados: ${defeated.map((d) => d.name).join(', ')}` : '',
      deliveredLoot.length ? `Ganhos: ${deliveredLoot.map((l) => `${l.label} → ${l.destination}`).join(' · ')}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  }).catch(() => undefined)

  return {
    xp: xpSummary,
    defeated: defeated.map((d) => ({ id: d.id, entityId: d.entityId, name: d.name })),
    awardedPlayers,
    deliveredLoot,
    handout: updatedHandout,
  }
}

export async function claimD5Right(
  sessionId: string,
  user: { email: string; role: string },
  rightId: string,
  face: number,
) {
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')
  const right = (ensured.d5Rights ?? []).find((row) => row.id === rightId)
  if (!right) throw new NotFoundError('Pendência de espólio não encontrada.')
  const manager = canManageMesa(sessionId, user).ok
  if (!manager && right.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
    throw new ForbiddenError('Este espólio pertence a outro personagem.')
  }
  if (right.face != null) {
    return { right, replayed: true }
  }
  const prize = resolveD5Prize(face, right.lootGrants, right.twoPhases)
  let status: D5Right['status'] = prize.kind === 'pending' ? 'pending_config' : 'delivered'
  if (prize.kind === 'coins') {
    await creditCharacterPurse(right.email, right.characterId, prize.coin, prize.amount, `D5 ${right.threatName}: ${prize.label}`)
  } else if (prize.kind === 'item') {
    try {
      await addItemToCharacterInventory({
        email: right.email,
        characterId: right.characterId,
        item: {
          id: `d5-${right.id}`,
          name: prize.item.name,
          category: 'material',
          rarity: prize.item.rarity === 'raro' || prize.item.rarity === 'ancestral' || prize.item.rarity === 'proibido' ? prize.item.rarity : 'comum',
          weightKg: 0.2,
          quantity: prize.item.quantity,
          sourceEntityId: prize.item.itemId,
          description: `Espólio de ${right.threatName}.`,
        },
        actorEmail: user.email,
        reason: `D5 ${right.threatName}: ${prize.label}`,
        sessionId,
      })
    } catch {
      status = 'pending_delivery'
    }
  }
  const updated = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const nextRights = (row.d5Rights ?? []).map((entry) =>
      entry.id === right.id
        ? { ...entry, face, status, resultLabel: prize.label }
        : entry,
    )
    const next = { ...row, d5Rights: nextRights }
    handouts.set(row.id, next)
    await commitSessions()
    return next
  })
  return { right: updated.d5Rights?.find((entry) => entry.id === right.id) ?? right, replayed: false, prize }
}

export async function removeSceneThreat(
  sessionId: string,
  threatId: string,
  user: { email: string; role: string },
) {
  return runSessionMutation(async () => {
    const access = canManageMesa(sessionId, user)
    if (!access.ok) return access
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return { ok: false as const, reason: 'not_found' as const }
    const updated: SessionHandout = {
      ...handout,
      sceneThreats: (handout.sceneThreats ?? []).filter((t) => t.id !== threatId),
    }
    handouts.set(handout.id, updated)
    await commitSessions()
    return { ok: true as const, handout: updated }
  })
}

function inferInitialNpcNarrativeRole(entity: Pick<ChronicleEntity, 'roleText' | 'description'>): NpcNarrativeRole {
  const folded = foldLookup(entity.roleText || '')
  if (folded.includes('missao') || folded.includes('doador') || folded.includes('contratante')) {
    return 'quest_giver'
  }
  return 'social'
}

export async function addSceneNpc(
  sessionId: string,
  entityId: string,
  user: { email: string; role: string },
  options?: {
    narrativeRole?: NpcNarrativeRole
    attitude?: NpcAttitude
    combatAlignment?: NpcCombatAlignment
    services?: string[]
  },
) {
  return runSessionMutation(async () => {
    const access = canManageMesa(sessionId, user)
    if (!access.ok) return access
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return { ok: false as const, reason: 'not_found' as const }
    const entity = getEntity(entityId)
    if (!entity || entity.kind !== 'npc' || !canUseEntityInScene(entity, user)) {
      return { ok: false as const, reason: 'bad_entity' as const }
    }
    const npc: SceneNpc = {
      id: randomUUID(),
      entityId,
      name: entity.name,
      description: entity.description,
      narrativeRole: options?.narrativeRole ?? inferInitialNpcNarrativeRole(entity),
      attitude: options?.attitude ?? 'indiferente',
      combatAlignment: options?.combatAlignment,
      services: options?.services ?? [],
    }
    const updated: SessionHandout = { ...handout, sceneNpcs: [...(handout.sceneNpcs ?? []), npc] }
    handouts.set(handout.id, updated)
    await commitSessions()
    return { ok: true as const, handout: updated, npc }
  })
}

export async function updateSceneNpcRole(
  sessionId: string,
  npcId: string,
  user: { email: string; role: string },
  patch: {
    narrativeRole?: NpcNarrativeRole
    attitude?: NpcAttitude
    combatAlignment?: NpcCombatAlignment | null
    services?: string[]
    privateNotes?: string
  },
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  let updatedNpc: SceneNpc | null = null
  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const npcs = row.sceneNpcs ?? []
    const idx = npcs.findIndex((n) => n.id === npcId)
    if (idx < 0) throw new NotFoundError('NPC não encontrado em cena.')
    const prev = npcs[idx]!
    const nextRole: NpcNarrativeRole = patch.narrativeRole ?? prev.narrativeRole ?? 'social'
    const nextNpc: SceneNpc = {
      ...prev,
      narrativeRole: nextRole,
      attitude: patch.attitude ?? prev.attitude ?? 'indiferente',
      combatAlignment:
        nextRole === 'combatant'
          ? (patch.combatAlignment ?? prev.combatAlignment ?? 'enemy')
          : patch.combatAlignment === null
            ? undefined
            : prev.combatAlignment,
      services: patch.services !== undefined ? patch.services : prev.services,
      privateNotes: patch.privateNotes !== undefined ? patch.privateNotes : prev.privateNotes,
    }
    updatedNpc = nextNpc
    const nextNpcs = [...npcs]
    nextNpcs[idx] = nextNpc
    const nextRow: SessionHandout = { ...row, sceneNpcs: nextNpcs }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })
  publishSessionEvent(sessionId, 'action_update', { kind: 'scene_npc_role', npcId })
  return { npc: updatedNpc!, handout: updatedHandout }
}

export async function offerNpcMission(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    npcId?: string
    npcName?: string
    title: string
    objective?: string
    description: string
    difficulty?: string
    deadlineText?: string
    rewardSummary?: string
    rewardXp?: number
    rewardBronze?: number
    rewardSilver?: number
    rewardGold?: number
    rewardDiscountFamily?: string
    rewardDiscountBasePercent?: number
    rewardDiscountAffinity?: number
    targetCharacterIds?: string[]
  },
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const title = input.title.trim()
  if (!title) throw new ValidationError('Informe um título para a missão do NPC.')
  const sceneNpc = input.npcId ? (ensured.sceneNpcs ?? []).find((n) => n.id === input.npcId) : null
  const npcName = sceneNpc?.name || input.npcName?.trim() || 'Solicitante em cena'

  let rewardDiscountFamily: CraftDiscountEligibleFamily | undefined
  let rewardDiscountBasePercent: number | undefined
  let rewardDiscountAffinity: number | undefined
  if (input.rewardDiscountFamily?.trim()) {
    const canon = resolveCanonicalCraftFamily(input.rewardDiscountFamily)
    if (!canon || !isCraftFamilyDiscountEligible(canon)) {
      throw new ValidationError(
        `A família de ofício "${input.rewardDiscountFamily}" não é elegível para desconto comercial.`,
      )
    }
    rewardDiscountFamily = canon
    const rawBase =
      typeof input.rewardDiscountBasePercent === 'number' && Number.isFinite(input.rewardDiscountBasePercent)
        ? Math.floor(input.rewardDiscountBasePercent)
        : CRAFT_DISCOUNT_BASE_PERCENT
    rewardDiscountBasePercent = Math.max(
      CRAFT_DISCOUNT_BASE_PERCENT,
      Math.min(CRAFT_DISCOUNT_MAX_PERCENT, rawBase),
    )
    rewardDiscountAffinity = Math.max(
      0,
      Math.min(CRAFT_DISCOUNT_MAX_AFFINITY, Math.floor(input.rewardDiscountAffinity ?? 0)),
    )
  }

  const mission: NpcMissionOffer = {
    id: randomUUID(),
    npcId: sceneNpc?.id ?? input.npcId,
    npcName,
    title,
    objective: input.objective?.trim() || undefined,
    description: input.description.trim(),
    difficulty: input.difficulty?.trim() || undefined,
    deadlineText: input.deadlineText?.trim() || undefined,
    rewardSummary: input.rewardSummary?.trim() || undefined,
    rewardXp: typeof input.rewardXp === 'number' && input.rewardXp > 0 ? Math.floor(input.rewardXp) : undefined,
    rewardBronze:
      typeof input.rewardBronze === 'number' && input.rewardBronze > 0 ? Math.floor(input.rewardBronze) : undefined,
    rewardSilver:
      typeof input.rewardSilver === 'number' && input.rewardSilver > 0 ? Math.floor(input.rewardSilver) : undefined,
    rewardGold:
      typeof input.rewardGold === 'number' && input.rewardGold > 0 ? Math.floor(input.rewardGold) : undefined,
    ...(rewardDiscountFamily
      ? {
          rewardDiscountFamily,
          rewardDiscountBasePercent,
          rewardDiscountAffinity,
        }
      : {}),
    targetCharacterIds:
      Array.isArray(input.targetCharacterIds) && input.targetCharacterIds.length > 0
        ? [...new Set(input.targetCharacterIds)]
        : undefined,
    status: 'offered',
    offeredAt: now(),
    acceptedByCharacterIds: [],
    declinedByCharacterIds: [],
    settledCharacterIds: [],
  }

  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const nextRow: SessionHandout = {
      ...row,
      npcMissions: [mission, ...(row.npcMissions ?? [])].slice(0, 80),
    }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: npcName,
    kind: 'system',
    summary: `Missão oferecida por ${npcName}: ${mission.title}`,
    detail: mission.rewardSummary || mission.objective || '',
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'journal_update', { kind: 'npc_mission_offered', missionId: mission.id })
  return { mission, handout: updatedHandout }
}

export async function respondNpcMission(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  missionId: string,
  input: { decision: 'accept' | 'decline'; characterId?: string },
) {
  const session = getScheduledSession(sessionId)
  if (!session) throw new NotFoundError('Sessão não encontrada.')
  if (session.status !== 'open') {
    throw new ConflictError('As missões de NPC só podem ser respondidas com a mesa aberta.')
  }
  const seat = (session.seats ?? []).find(
    (s) =>
      !s.leftAt &&
      sameEmail(s.email, user.email) &&
      s.mode !== 'spectator' &&
      (!input.characterId || s.characterId === input.characterId),
  )
  if (!seat) {
    throw new ForbiddenError('Sente-se como jogador na mesa aberta para responder à missão.')
  }
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')

  let updatedMission: NpcMissionOffer | null = null
  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const list = row.npcMissions ?? []
    const idx = list.findIndex((m) => m.id === missionId)
    if (idx < 0) throw new NotFoundError('Missão não encontrada nesta mesa.')
    const current = list[idx]!
    if (current.status === 'completed') {
      throw new ConflictError('Esta missão já foi concluída pelo narrador.')
    }
    if (
      current.targetCharacterIds &&
      current.targetCharacterIds.length > 0 &&
      !current.targetCharacterIds.includes(seat.characterId)
    ) {
      throw new ForbiddenError('Esta missão foi oferecida a outros personagens da mesa.')
    }
    const accepted = new Set(current.acceptedByCharacterIds ?? [])
    const declined = new Set(current.declinedByCharacterIds ?? [])
    if (input.decision === 'accept') {
      accepted.add(seat.characterId)
      declined.delete(seat.characterId)
    } else {
      declined.add(seat.characterId)
      accepted.delete(seat.characterId)
    }
    const nextStatus: NpcMissionOffer['status'] = accepted.size > 0 ? 'accepted' : 'declined'
    const nextMission: NpcMissionOffer = {
      ...current,
      status: nextStatus,
      acceptedByCharacterIds: [...accepted],
      declinedByCharacterIds: [...declined],
      respondedAt: now(),
      respondedBy: seat.characterName,
    }
    updatedMission = nextMission
    const nextList = [...list]
    nextList[idx] = nextMission
    const nextRow: SessionHandout = { ...row, npcMissions: nextList }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterId: seat.characterId,
    characterName: seat.characterName,
    kind: 'declaration',
    summary:
      input.decision === 'accept'
        ? `${seat.characterName} aceitou a missão "${updatedMission!.title}" (${updatedMission!.npcName})`
        : `${seat.characterName} recusou a missão "${updatedMission!.title}" (${updatedMission!.npcName})`,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'journal_update', { kind: 'npc_mission_response', missionId })
  return { mission: updatedMission!, handout: updatedHandout }
}

export async function completeNpcMission(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  missionId: string,
  input?: { characterIds?: string[] },
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const current = (ensured.npcMissions ?? []).find((m) => m.id === missionId)
  if (!current) throw new NotFoundError('Missão não encontrada nesta mesa.')

  const alreadySettled = new Set(current.settledCharacterIds ?? [])
  const activeSeats = openSeats(sessionId).filter((s) => s.mode !== 'spectator')
  const acceptedIds = current.acceptedByCharacterIds ?? []
  const targetSeats =
    input?.characterIds && input.characterIds.length > 0
      ? activeSeats.filter((s) => input.characterIds!.includes(s.characterId))
      : acceptedIds.length > 0
        ? activeSeats.filter((s) => acceptedIds.includes(s.characterId))
        : []

  const newlySettled: string[] = []
  for (const seat of targetSeats) {
    if (alreadySettled.has(seat.characterId)) continue
    if (current.rewardXp && current.rewardXp > 0) {
      await applyCharacterXp(seat.email, seat.characterId, current.rewardXp, {
        actorEmail: user.email,
        sessionId,
      })
    }
    if (current.rewardBronze && current.rewardBronze > 0) {
      await creditCharacterPurse(
        seat.email,
        seat.characterId,
        'copper',
        current.rewardBronze,
        `Recompensa da missão: ${current.title}`,
      )
    }
    if (current.rewardSilver && current.rewardSilver > 0) {
      await creditCharacterPurse(
        seat.email,
        seat.characterId,
        'silver',
        current.rewardSilver,
        `Recompensa da missão: ${current.title}`,
      )
    }
    if (current.rewardGold && current.rewardGold > 0) {
      await creditCharacterPurse(
        seat.email,
        seat.characterId,
        'gold',
        current.rewardGold,
        `Recompensa da missão: ${current.title}`,
      )
    }
    if (current.rewardDiscountFamily) {
      await grantCharacterCraftDiscount(seat.email, seat.characterId, {
        family: current.rewardDiscountFamily,
        npcId: current.npcId ?? null,
        npcName: current.npcName,
        missionTitle: current.title,
        basePercent: current.rewardDiscountBasePercent ?? CRAFT_DISCOUNT_BASE_PERCENT,
        affinityDelta: current.rewardDiscountAffinity,
        sessionId,
        actorEmail: user.email,
      })
    }
    newlySettled.push(seat.characterId)
  }

  let completedMission: NpcMissionOffer | null = null
  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const list = row.npcMissions ?? []
    const idx = list.findIndex((m) => m.id === missionId)
    if (idx < 0) throw new NotFoundError('Missão não encontrada nesta mesa.')
    const item = list[idx]!
    const nextItem: NpcMissionOffer = {
      ...item,
      status: 'completed',
      completedAt: item.completedAt ?? now(),
      settledCharacterIds: [...new Set([...(item.settledCharacterIds ?? []), ...newlySettled])],
    }
    completedMission = nextItem
    const nextList = [...list]
    nextList[idx] = nextItem
    const nextRow: SessionHandout = { ...row, npcMissions: nextList }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })

  if (newlySettled.length > 0 || current.status !== 'completed') {
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: user.displayName || 'Narrador',
      kind: 'system',
      summary: `Missão concluída: ${completedMission!.title} (${completedMission!.npcName})`,
      detail: newlySettled.length > 0 ? `Recompensa entregue a ${newlySettled.length} participante(s).` : '',
    }).catch(() => undefined)
  }
  publishSessionEvent(sessionId, 'journal_update', { kind: 'npc_mission_completed', missionId })
  return {
    mission: completedMission!,
    awardedCharacterIds: newlySettled,
    replayed: current.status === 'completed' && newlySettled.length === 0,
    handout: updatedHandout,
  }
}

export async function publishTheaterScene(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: { draftText?: string; privateNotes?: string; publish?: boolean },
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')

  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const nextDraft = input.draftText !== undefined ? input.draftText : (row.theaterDraftText ?? '')
    const nextPrivate =
      input.privateNotes !== undefined ? input.privateNotes : (row.theaterPrivateNotes ?? '')
    const shouldPublish = Boolean(input.publish)
    const nextRow: SessionHandout = {
      ...row,
      theaterDraftText: nextDraft,
      theaterPrivateNotes: nextPrivate,
      ...(shouldPublish
        ? {
            theaterPublishedText: nextDraft.trim(),
            theaterPublishedAt: now(),
          }
        : {}),
    }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })

  if (input.publish) {
    publishSessionEvent(sessionId, 'action_update', { kind: 'theater_published' })
  }
  return {
    handout: updatedHandout,
    published: Boolean(input.publish),
  }
}

function resolveSubclassOverrideForInit(className?: string | null, subclassName?: string | null): SubclassDiceOverride | null {
  if (!subclassName?.trim()) return null
  const subclasses = listReference('subclass')
  const subFold = foldLookup(subclassName)
  const clsFold = foldLookup(className)
  const entry = subclasses.find((row) => {
    if (foldLookup(row.name) !== subFold) return false
    if (!clsFold) return true
    const parent = foldLookup(row.className || row.parentKey)
    return !parent || parent === clsFold
  })
  if (!entry?.metadata) return null
  return {
    hpDie: typeof entry.metadata.hpDie === 'string' ? entry.metadata.hpDie : null,
    manaDie: typeof entry.metadata.manaDie === 'string' ? entry.metadata.manaDie : null,
    caDie: typeof entry.metadata.caDie === 'string' ? entry.metadata.caDie : null,
    initiativeBase: typeof entry.metadata.initiativeBase === 'string' ? entry.metadata.initiativeBase : null,
    initiativeClass: typeof entry.metadata.initiativeClass === 'string' ? entry.metadata.initiativeClass : null,
  }
}

function extractInitiativeAttributeMeta(formula: string, attributes?: Record<string, number> | null) {
  const folded = foldLookup(formula)
  if (folded.includes('destreza')) {
    return { key: 'destreza' as const, label: 'Destreza', value: Math.max(0, Math.floor(Number(attributes?.destreza ?? 0) || 0)) }
  }
  if (folded.includes('percepcao')) {
    return { key: 'percepcao' as const, label: 'Percepção', value: Math.max(0, Math.floor(Number(attributes?.percepcao ?? 0) || 0)) }
  }
  return { key: 'raciocinio' as const, label: 'Raciocínio', value: Math.max(0, Math.floor(Number(attributes?.raciocinio ?? 0) || 0)) }
}

export async function rollPlayerCombatInitiative(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  characterId: string,
  options?: { fixedRoll?: number; ruleMode?: InitiativeRuleMode },
) {
  const session = getScheduledSession(sessionId)
  if (!session) throw new NotFoundError('Sessão não encontrada.')
  if (session.status !== 'open') {
    throw new ConflictError('A iniciativa de combate só pode ser rolada com a mesa aberta.')
  }
  const seat = (session.seats ?? []).find(
    (s) =>
      !s.leftAt &&
      sameEmail(s.email, user.email) &&
      s.characterId === characterId &&
      s.mode !== 'spectator',
  )
  if (!seat) {
    throw new ForbiddenError('Você só pode rolar iniciativa para seu próprio personagem sentado como jogador.')
  }
  const profile = getProfile(user.email)
  const character = profile?.characters.find((c) => c.id === characterId)
  if (!character) throw new NotFoundError('Personagem não encontrado.')
  if (character.deceased || character.hp.current <= 0) {
    throw new ConflictError('Personagens caídos ou falecidos não podem rolar iniciativa.')
  }

  const rules = readRules()
  const ruleMode: InitiativeRuleMode = options?.ruleMode ?? rules.initiativeRule ?? 'by_class'
  const subOverride = resolveSubclassOverrideForInit(character.characterClass, character.subclass)
  const spec = computeInitiativeSpec({
    mode: ruleMode,
    characterClass: character.characterClass ?? null,
    subclassOverride: subOverride,
    attributes: character.balanceStats ?? null,
  })
  const attrMeta = extractInitiativeAttributeMeta(spec.formula, character.balanceStats ?? null)
  const classBonus = spec.modifier - attrMeta.value
  const condMod = sumConditionRollModifiers(character.effects ?? [])
  const naturalRoll =
    typeof options?.fixedRoll === 'number' && Number.isFinite(options.fixedRoll)
      ? Math.max(1, Math.min(20, Math.floor(options.fixedRoll)))
      : randomInt(1, 21)
  const total = naturalRoll + attrMeta.value + classBonus + condMod

  const entry: CombatInitiativeParticipant = {
    id: character.id,
    side: 'player',
    kind: 'pc',
    label: character.name,
    subtitle: seat.displayName,
    roll: naturalRoll,
    attributeKey: attrMeta.key,
    attributeLabel: attrMeta.label,
    attributeValue: attrMeta.value,
    classBonus,
    conditionMod: condMod,
    modifier: spec.modifier + condMod,
    total,
    formula: spec.formula,
    raciocinio: spec.raciocinio,
    destreza: spec.destreza,
  }

  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')

  let roundOut: CombatInitiativeRound | null = null
  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const prevRound = row.initiativeRound
    const turnOrderMode: CombatTurnOrderMode =
      prevRound?.turnOrderMode ?? rules.combatTurnOrderMode ?? 'alternate_1_1'
    const kept = (prevRound?.entries ?? []).filter((e) => e.id !== entry.id)
    const nextEntries = [...kept, entry]
    const ordered = buildCombatTurnOrder({ mode: turnOrderMode, participants: nextEntries })
    const nextRound: CombatInitiativeRound = {
      roundId: prevRound?.roundId ?? randomUUID(),
      ruleMode,
      turnOrderMode,
      entries: ordered,
      orderedIds: ordered.map((e) => e.id),
      updatedAt: now(),
    }
    roundOut = nextRound
    const nextRow: SessionHandout = {
      ...row,
      initiativeRound: nextRound,
      initiativeOrder: ordered.map((e) => e.label),
      activeTurnIndex: 0,
    }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })

  const formatted = formatInitiativeDisplay(entry)
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterId: character.id,
    characterName: character.name,
    kind: 'declaration',
    summary: formatted.breakdown ? `${formatted.badge} (${formatted.breakdown})` : formatted.badge,
    detail: formatted.preview,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'turn_update', { kind: 'player_initiative', characterId: character.id })
  return {
    entry,
    display: formatted,
    initiativeRound: roundOut!,
    initiativeOrder: updatedHandout.initiativeOrder ?? [],
    handout: updatedHandout,
  }
}

export async function rollEnemyCombatInitiative(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  options?: {
    ruleMode?: InitiativeRuleMode
    turnOrderMode?: CombatTurnOrderMode
    resetRound?: boolean
    fixedRolls?: Record<string, number>
  },
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')

  const rules = readRules()
  const ruleMode: InitiativeRuleMode = options?.ruleMode ?? rules.initiativeRule ?? 'by_class'
  const livingThreats = (ensured.sceneThreats ?? []).filter(
    (t) => t.hpCurrent > 0 || Boolean(t.hasPhase2 && (t.activePhase ?? 1) < 2),
  )
  const combatantNpcs = (ensured.sceneNpcs ?? []).filter((n) => n.narrativeRole === 'combatant')

  const existingPlayerEntries = options?.resetRound
    ? []
    : (ensured.initiativeRound?.entries ?? []).filter((e) => e.side === 'player')

  if (livingThreats.length === 0 && combatantNpcs.length === 0 && existingPlayerEntries.length === 0) {
    throw new ValidationError(
      'Não há ameaças vivas nem NPCs combatentes na cena para iniciar a fila de combate.',
    )
  }

  const enemyEntries: CombatInitiativeParticipant[] = []
  for (const threat of livingThreats) {
    const entity = getEntity(threat.entityId)
    const rac = Math.max(0, Math.floor(entity?.creatureStats?.sab ?? 0))
    const des = Math.max(0, Math.floor(entity?.creatureStats?.des ?? 0))
    const spec = computeInitiativeSpec({
      mode: ruleMode,
      characterClass: null,
      attributes: { raciocinio: rac, destreza: des },
    })
    const condMod = sumConditionRollModifiers(threat.conditions ?? [])
    const fixed = options?.fixedRolls?.[threat.id]
    const roll =
      typeof fixed === 'number' && Number.isFinite(fixed)
        ? Math.max(1, Math.min(20, Math.floor(fixed)))
        : randomInt(1, 21)
    enemyEntries.push({
      id: threat.id,
      side: 'enemy',
      kind: 'threat',
      label: threat.name,
      subtitle: 'Monstro',
      roll,
      attributeKey: 'raciocinio',
      attributeLabel: 'Raciocínio',
      attributeValue: rac,
      classBonus: 0,
      conditionMod: condMod,
      modifier: spec.modifier + condMod,
      total: roll + spec.modifier + condMod,
      formula: spec.formula,
      raciocinio: spec.raciocinio,
      destreza: spec.destreza,
    })
  }

  for (const npc of combatantNpcs) {
    const entity = getEntity(npc.entityId)
    const rac = Math.max(0, Math.floor(entity?.creatureStats?.sab ?? 0))
    const des = Math.max(0, Math.floor(entity?.creatureStats?.des ?? 0))
    const spec = computeInitiativeSpec({
      mode: ruleMode,
      characterClass: null,
      attributes: { raciocinio: rac, destreza: des },
    })
    const condMod = sumConditionRollModifiers(npc.conditions ?? [])
    const fixed = options?.fixedRolls?.[npc.id]
    const roll =
      typeof fixed === 'number' && Number.isFinite(fixed)
        ? Math.max(1, Math.min(20, Math.floor(fixed)))
        : randomInt(1, 21)
    const side: CombatInitiativeParticipant['side'] = npc.combatAlignment === 'ally' ? 'player' : 'enemy'
    enemyEntries.push({
      id: npc.id,
      side,
      kind: 'npc',
      label: npc.name,
      subtitle: npc.combatAlignment === 'ally' ? 'Aliado' : 'NPC Combatente',
      roll,
      attributeKey: 'raciocinio',
      attributeLabel: 'Raciocínio',
      attributeValue: rac,
      classBonus: 0,
      conditionMod: condMod,
      modifier: spec.modifier + condMod,
      total: roll + spec.modifier + condMod,
      formula: spec.formula,
      raciocinio: spec.raciocinio,
      destreza: spec.destreza,
    })
  }

  const turnOrderMode: CombatTurnOrderMode =
    options?.turnOrderMode ?? ensured.initiativeRound?.turnOrderMode ?? rules.combatTurnOrderMode ?? 'alternate_1_1'
  // Preserva TODAS as rolagens já feitas pelos jogadores sem sobrescrevê-las
  const combined = [...existingPlayerEntries, ...enemyEntries]
  const ordered = buildCombatTurnOrder({ mode: turnOrderMode, participants: combined })

  const nextRound: CombatInitiativeRound = {
    roundId: options?.resetRound ? randomUUID() : (ensured.initiativeRound?.roundId ?? randomUUID()),
    ruleMode,
    turnOrderMode,
    entries: ordered,
    orderedIds: ordered.map((e) => e.id),
    updatedAt: now(),
  }

  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const nextRow: SessionHandout = {
      ...row,
      initiativeRound: nextRound,
      initiativeOrder: ordered.map((e) => e.label),
      activeTurnIndex: 0,
    }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })

  if (enemyEntries.length > 0) {
    const summaryLine = ordered.map((e, idx) => `${idx + 1}º ${e.label} (Iniciativa ${e.total})`).join(' · ')
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: user.displayName || 'Narrador',
      kind: 'system',
      summary: `Adversários rolaram iniciativa (${turnOrderMode}): ${summaryLine}`,
    }).catch(() => undefined)
  }
  publishSessionEvent(sessionId, 'turn_update', { kind: 'enemy_initiative', turnOrderMode })
  return {
    mode: ruleMode,
    turnOrderMode,
    entries: ordered,
    initiativeRound: nextRound,
    initiativeOrder: ordered.map((e) => e.label),
    handout: updatedHandout,
  }
}

export async function setCombatTurnOrderMode(
  sessionId: string,
  user: { email: string; role: string },
  mode: CombatTurnOrderMode,
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const rules = readRules()

  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const prev = row.initiativeRound
    const ordered = prev ? buildCombatTurnOrder({ mode, participants: prev.entries }) : []
    const nextRound: CombatInitiativeRound = {
      roundId: prev?.roundId ?? randomUUID(),
      ruleMode: prev?.ruleMode ?? rules.initiativeRule ?? 'by_class',
      turnOrderMode: mode,
      entries: ordered,
      orderedIds: ordered.map((e) => e.id),
      updatedAt: now(),
    }
    const nextRow: SessionHandout = {
      ...row,
      initiativeRound: nextRound,
      initiativeOrder: ordered.length > 0 ? ordered.map((e) => e.label) : (row.initiativeOrder ?? []),
    }
    handouts.set(row.id, nextRow)
    await commitSessions()
    return nextRow
  })
  publishSessionEvent(sessionId, 'turn_update', { kind: 'turn_order_mode', mode })
  return {
    turnOrderMode: mode,
    initiativeRound: updatedHandout.initiativeRound!,
    initiativeOrder: updatedHandout.initiativeOrder ?? [],
    handout: updatedHandout,
  }
}

export async function removeSceneNpc(
  sessionId: string,
  npcId: string,
  user: { email: string; role: string },
) {
  return runSessionMutation(async () => {
    const access = canManageMesa(sessionId, user)
    if (!access.ok) return access
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return { ok: false as const, reason: 'not_found' as const }
    const updated: SessionHandout = {
      ...handout,
      sceneNpcs: (handout.sceneNpcs ?? []).filter((n) => n.id !== npcId),
    }
    handouts.set(handout.id, updated)
    await commitSessions()
    return { ok: true as const, handout: updated }
  })
}

export async function patchMesaAmbience(
  sessionId: string,
  patch: Partial<ChronicleAmbience>,
  user: { email: string; role: string },
) {
  return runSessionMutation(async () => {
    const access = canManageMesa(sessionId, user)
    if (!access.ok) return access
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return { ok: false as const, reason: 'not_found' as const }
    const chronicleAmbience = { ...(handout.chronicleAmbience ?? DEFAULT_CHRONICLE_AMBIENCE), ...patch }
    const updated: SessionHandout = { ...handout, chronicleAmbience }
    handouts.set(handout.id, updated)
    await commitSessions()
    return { ok: true as const, handout: updated }
  })
}

export async function setMesaRestMode(
  sessionId: string,
  restMode: boolean,
  user: { email: string; role: string },
) {
  return runSessionMutation(async () => {
    const access = canManageMesa(sessionId, user)
    if (!access.ok) return access
    const handout = findHandoutByScheduledSession(sessionId)
    if (!handout) return { ok: false as const, reason: 'not_found' as const }
    const updated: SessionHandout = { ...handout, restMode }
    handouts.set(handout.id, updated)
    await commitSessions()
    await notifySessionClockListeners(sessionId, restMode ? 'rest_on' : 'rest_off')
    return { ok: true as const, handout: updated }
  })
}

export type RedactedPhasedCombatState = Omit<PhasedCombatState, 'playerOrder' | 'pendingAttack'> & {
  playerOrder: Array<{
    characterId: string
    characterName: string
    displayName: string
    done: boolean
  }>
  pendingAttack: (Omit<PendingAttackReaction, 'attackerEmail'> & { attackerEmail?: never }) | null
}

/** Remove e-mails privados dos jogadores antes de expor estado do combate em rotas de jogador. */
export function redactPhasedCombatForPlayer(
  combat: PhasedCombatState | null | undefined,
): RedactedPhasedCombatState | null {
  if (!combat) return null
  const pendingAttack = combat.pendingAttack
    ? (() => {
        const { attackerEmail: _omit, ...rest } = combat.pendingAttack
        void _omit
        return rest
      })()
    : null
  return {
    ...combat,
    playerOrder: combat.playerOrder.map(({ characterId, characterName, displayName, done }) => ({
      characterId,
      characterName,
      displayName,
      done,
    })),
    pendingAttack,
  }
}

export type SessionLiveBrief = {
  narrativeSummary: string
  restMode: boolean
  round: number
  activeTurnIndex: number
  initiativeOrder: string[]
  turnEconomy: Record<string, TurnEconomyState>
  partyTreasury: PartyTreasuryState
  allowPlayerTreasuryTransfer: boolean
  revealedFields: Record<string, string[]>
  groupJournal: GroupJournalEntry[]
  phasedCombat: RedactedPhasedCombatState | null
  serverNow: string
  startedAt?: string
  lastOpenedAt?: string
  activeDurationMs: number
  chronicleAmbience: ChronicleAmbience
  missions: SessionHandout['missions']
  npcMissions: NpcMissionOffer[]
  theaterPublishedText?: string
  theaterPublishedAt?: string
  initiativeRound: CombatInitiativeRound | null
  sceneNpcs: Array<{
    id: string
    entityId: string
    name: string
    description: string
    narrativeRole: NpcNarrativeRole
    attitude: NpcAttitude
    combatAlignment?: NpcCombatAlignment
    services?: string[]
    secretNote?: string
    hiddenAffiliation?: string
    narratorNotes?: string
    conditions?: SceneCondition[]
  }>
}

export function getSessionLiveBrief(sessionId: string): SessionLiveBrief | null {
  const handout = findHandoutByScheduledSession(sessionId)
  if (!handout) return null
  const session = getScheduledSession(sessionId)
  const revealedMap = handout.revealedFields ?? {}
  return {
    narrativeSummary: handout.narrativeSummary,
    restMode: handout.restMode ?? false,
    round: handout.round ?? 1,
    activeTurnIndex: handout.activeTurnIndex ?? 0,
    initiativeOrder: handout.initiativeOrder ?? [],
    turnEconomy: handout.turnEconomy ?? {},
    partyTreasury: handout.partyTreasury ?? { ...DEFAULT_PARTY_TREASURY, items: [] },
    allowPlayerTreasuryTransfer: handout.allowPlayerTreasuryTransfer !== false,
    revealedFields: revealedMap,
    groupJournal: handout.groupJournal ?? [],
    phasedCombat: redactPhasedCombatForPlayer(handout.phasedCombat),
    serverNow: now(),
    startedAt: session?.startedAt,
    lastOpenedAt: session?.lastOpenedAt,
    activeDurationMs: session?.activeDurationMs ?? 0,
    chronicleAmbience: handout.chronicleAmbience ?? DEFAULT_CHRONICLE_AMBIENCE,
    missions: handout.missions ?? [],
    npcMissions: handout.npcMissions ?? [],
    theaterPublishedText: handout.theaterPublishedText,
    theaterPublishedAt: handout.theaterPublishedAt,
    initiativeRound: handout.initiativeRound ?? null,
    sceneNpcs: (handout.sceneNpcs ?? []).map((n) => {
      const entity = getEntity(n.entityId)
      const unlocked = new Set<string>([
        ...(entity?.revealedFields ?? []),
        ...(revealedMap[n.entityId] ?? []),
      ])
      return {
        id: n.id,
        entityId: n.entityId,
        name: n.name,
        description: n.description,
        narrativeRole: n.narrativeRole ?? 'social',
        attitude: n.attitude ?? 'indiferente',
        ...(n.combatAlignment ? { combatAlignment: n.combatAlignment } : {}),
        ...(n.services?.length ? { services: n.services } : {}),
        ...(unlocked.has('secretNote') && entity?.secretNote ? { secretNote: entity.secretNote } : {}),
        ...(unlocked.has('hiddenAffiliation') && entity?.hiddenAffiliation
          ? { hiddenAffiliation: entity.hiddenAffiliation }
          : {}),
        ...(unlocked.has('narratorNotes') && entity?.narratorNotes
          ? { narratorNotes: entity.narratorNotes }
          : {}),
        conditions: (n.conditions ?? []).filter((c) => !isConditionHidden(c.visibility)),
      }
    }),
  }
}

export async function updateSessionPartyTreasury(
  sessionId: string,
  updater: (current: PartyTreasuryState) => PartyTreasuryState,
): Promise<{ handout: SessionHandout; treasury: PartyTreasuryState }> {
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  return runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const current = clone(row.partyTreasury ?? { ...DEFAULT_PARTY_TREASURY, items: [] })
    const nextTreasury = updater(current)
    const updated: SessionHandout = { ...row, partyTreasury: nextTreasury }
    handouts.set(row.id, updated)
    await commitSessions()
    return { handout: updated, treasury: nextTreasury }
  })
}

export async function revealEntityFieldInSession(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    entityId: string
    fieldKey: FogOfWarFieldKey
    reveal: boolean
    customContent?: string
    detailId?: string
  },
) {
  requireSessionManager(sessionId, user)
  const entity = getEntity(input.entityId)
  if (!entity) throw new NotFoundError('NPC ou Monstro não encontrado.')
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const excerpt = input.customContent?.trim() ?? ''
  const partial = Boolean(excerpt)

  if (!partial) {
    const nextEntityFields = new Set<string>(entity.revealedFields ?? [])
    if (input.reveal) nextEntityFields.add(input.fieldKey)
    else nextEntityFields.delete(input.fieldKey)
    await updateEntity(entity.id, { revealedFields: [...nextEntityFields] })
  }

  const allLabels = [...FOG_OF_WAR_NPC_FIELDS, ...FOG_OF_WAR_MONSTER_FIELDS]
  const fieldLabel = allLabels.find((f) => f.key === input.fieldKey)?.label ?? input.fieldKey
  const resolveFieldContent = (): string => {
    if (excerpt) return excerpt
    switch (input.fieldKey) {
      case 'secretNote':
        return entity.secretNote || entity.narratorNotes || 'Segredo revelado pelo narrador.'
      case 'hiddenAffiliation':
        return entity.hiddenAffiliation || entity.clan || 'Filiação revelada pelo narrador.'
      case 'narratorNotes':
        return entity.narratorNotes || 'Nota revelada pelo narrador.'
      case 'signs':
        return entity.signs || entity.creatureSenses || 'Sinais e indícios identificados.'
      case 'weaknesses':
        return entity.weaknesses || 'Fraqueza identificada pelo grupo.'
      case 'resistances':
        return entity.resistances || entity.defenseNote || 'Resistências identificadas.'
      case 'phase2': {
        const joined = [
          entity.phase2Name ? `Postura: ${entity.phase2Name}` : '',
          entity.phase2Abilities?.length ? `Habilidades: ${entity.phase2Abilities.join(', ')}` : '',
          entity.phase2Resistances ? `Resistências: ${entity.phase2Resistances}` : '',
        ]
          .filter(Boolean)
          .join(' · ')
        if (!joined) throw new ValidationError('Não há texto neste campo para revelar.')
        return joined
      }
    }
  }

  let journalEntry: GroupJournalEntry | null = null
  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const prevRevealed = { ...(row.revealedFields ?? {}) }
    const set = new Set<string>(prevRevealed[entity.id] ?? [])
    if (!partial) {
      if (input.reveal) set.add(input.fieldKey)
      else set.delete(input.fieldKey)
    }
    prevRevealed[entity.id] = [...set]
    const detailId = input.detailId?.trim() || (partial ? randomUUID() : input.fieldKey)
    const excerpts = { ...(row.revealedExcerpts ?? {}) }
    const currentExcerpts = [...(excerpts[entity.id] ?? [])]
    let nextJournal = [...(row.groupJournal ?? [])]
    let nextLog = [...(row.narratorRevealLog ?? [])]
    if (input.reveal) {
      const content = resolveFieldContent()
      if (!content.trim() || content.endsWith('pelo narrador.') || content.endsWith('pelo grupo.') || content.endsWith('identificados.') || content.endsWith('identificadas.')) {
        const source =
          input.fieldKey === 'weaknesses'
            ? entity.weaknesses
            : input.fieldKey === 'resistances'
              ? entity.resistances
              : input.fieldKey === 'signs'
                ? entity.signs
                : content
        if (!excerpt && !source) throw new ValidationError('Não há texto neste campo para revelar.')
      }
      const category: GroupJournalEntry['category'] = partial
        ? 'pistas'
        : entity.kind === 'monster'
          ? 'criaturas'
          : 'pessoas'
      const entry: GroupJournalEntry = {
        id: randomUUID(),
        category,
        entityId: entity.id,
        title: `${entity.name} · ${fieldLabel}`,
        fieldKey: input.fieldKey,
        fieldLabel,
        detailId,
        content: resolveFieldContent(),
        revealedAt: now(),
        revealedBy: user.displayName || 'Narrador',
      }
      if (partial) {
        excerpts[entity.id] = [
          ...currentExcerpts.filter((row) => row.detailId !== detailId),
          { fieldKey: input.fieldKey, detailId, content: entry.content },
        ]
        nextJournal = [entry, ...nextJournal.filter((j) => j.detailId !== detailId)].slice(0, 200)
      } else {
        nextJournal = [
          entry,
          ...nextJournal.filter((j) => !(j.entityId === entity.id && j.fieldKey === input.fieldKey && !j.detailId)),
        ].slice(0, 200)
      }
      nextLog = [entry, ...nextLog].slice(0, 200)
      journalEntry = entry
    } else if (partial || input.detailId) {
      excerpts[entity.id] = currentExcerpts.filter((row) => row.detailId !== detailId)
      const hidden = nextJournal.filter((j) => j.detailId === detailId)
      nextLog = [...hidden, ...nextLog].slice(0, 200)
      nextJournal = nextJournal.filter((j) => j.detailId !== detailId)
    } else {
      nextJournal = nextJournal.filter((j) => !(j.entityId === entity.id && j.fieldKey === input.fieldKey))
    }

    const updated: SessionHandout = {
      ...row,
      revealedFields: prevRevealed,
      revealedExcerpts: excerpts,
      narratorRevealLog: nextLog,
      groupJournal: nextJournal,
    }
    handouts.set(row.id, updated)
    await commitSessions()
    return updated
  })

  if (input.reveal) {
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: user.displayName || 'Narrador',
      kind: 'system',
      summary: `Diário do Grupo atualizado: ${entity.name} (${fieldLabel} revelado)`,
    }).catch(() => undefined)
  }

  return {
    entityId: entity.id,
    fieldKey: input.fieldKey,
    revealed: input.reveal,
    journalEntry,
    handout: updatedHandout,
  }
}

export async function addGroupJournalEntry(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    category: 'pessoas' | 'criaturas' | 'locais' | 'pistas'
    title: string
    content: string
    entityId?: string
  },
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const entry: GroupJournalEntry = {
    id: randomUUID(),
    category: input.category,
    entityId: input.entityId,
    title: input.title.trim().slice(0, 160),
    content: input.content.trim().slice(0, 2000),
    revealedAt: now(),
    revealedBy: user.displayName || 'Narrador',
  }
  const handout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const updated: SessionHandout = {
      ...row,
      groupJournal: [entry, ...(row.groupJournal ?? [])].slice(0, 200),
    }
    handouts.set(row.id, updated)
    await commitSessions()
    publishSessionEvent(sessionId, 'journal_update', { category: input.category })
    return updated
  })
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: user.displayName || 'Narrador',
    kind: 'system',
    summary: `Nova anotação no Diário do Grupo (${input.category}): ${entry.title}`,
  }).catch(() => undefined)
  return { entry, handout }
}

export async function pushSessionUndoEntry(
  sessionId: string,
  entry: Omit<SessionUndoEntry, 'id' | 'at'>,
): Promise<SessionUndoEntry | null> {
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) return null
  const full: SessionUndoEntry = {
    ...entry,
    id: randomUUID(),
    at: now(),
  }
  await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const next: SessionHandout = {
      ...row,
      undoStack: [full, ...(row.undoStack ?? [])].slice(0, 25),
    }
    handouts.set(row.id, next)
    await commitSessions()
  })
  return full
}

export function listSessionUndoStack(sessionId: string) {
  const handout = findHandoutByScheduledSession(sessionId)
  return (handout?.undoStack ?? []).map(({ id, at, label, kind }) => ({ id, at, label, kind }))
}

export async function undoLastMesaAction(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  coinReverser?: (payload: {
    email: string
    characterId?: string
    coin: 'gold' | 'silver' | 'copper'
    amount: number
    label: string
  }) => Promise<void>,
) {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const stack = ensured.undoStack ?? []
  if (stack.length === 0) {
    return { undone: null, remaining: 0, handout: ensured }
  }
  const latest = stack[0]!
  const restStack = stack.slice(1)

  if (latest.kind === 'threat_delta') {
    const threatId = String(latest.payload.threatId ?? '')
    const prevHp = Math.floor(Number(latest.payload.prevHpCurrent ?? 0))
    const prevMana = Math.floor(Number(latest.payload.prevManaCurrent ?? 0))
    await runSessionMutation(async () => {
      const row = handouts.get(ensured.id) ?? ensured
      const nextThreats = (row.sceneThreats ?? []).map((t) =>
        t.id === threatId ? { ...t, hpCurrent: prevHp, manaCurrent: prevMana } : t,
      )
      handouts.set(row.id, { ...row, sceneThreats: nextThreats, undoStack: restStack })
      await commitSessions()
    })
  } else if (latest.kind === 'condition_apply') {
    const targetType = latest.payload.targetType as 'character' | 'threat' | 'npc'
    const targetId = String(latest.payload.targetId ?? '')
    const effectId = String(latest.payload.effectId ?? '')
    await removeMesaSceneCondition(sessionId, user, {
      targetType,
      targetId,
      effectId,
      skipUndoPush: true,
    })
    await runSessionMutation(async () => {
      const row = handouts.get(ensured.id) ?? ensured
      handouts.set(row.id, { ...row, undoStack: restStack })
      await commitSessions()
    })
  } else if (latest.kind === 'condition_remove') {
    const targetType = latest.payload.targetType as 'character' | 'threat' | 'npc'
    const targetId = String(latest.payload.targetId ?? '')
    const saved = latest.payload.effect as (SceneCondition | ActiveEffect) | undefined
    if (saved) {
      await applyMesaSceneCondition(sessionId, user, {
        targetType,
        targetId,
        conditionKey: saved.conditionKey || saved.name,
        name: saved.name,
        effectText: saved.effectText,
        removalRule: saved.removalRule,
        visibility: saved.visibility,
        tickTrigger: saved.tickTrigger,
        rollModifier: saved.rollModifier,
        recurringDamage: saved.recurringDamage,
        damageType: saved.damageType,
        remainingTurns: saved.remainingTurns,
        durationRounds: saved.durationRounds ?? saved.remainingTurns,
        skipUndoPush: true,
      })
    }
    await runSessionMutation(async () => {
      const row = handouts.get(ensured.id) ?? ensured
      handouts.set(row.id, { ...row, undoStack: restStack })
      await commitSessions()
    })
  } else if (latest.kind === 'xp_grant') {
    const email = String(latest.payload.email ?? '')
    const characterId = String(latest.payload.characterId ?? '')
    const snapshot = latest.payload.snapshot as Parameters<typeof restoreCharacterVitalsSnapshot>[0]['snapshot']
    if (email && characterId && snapshot) {
      await restoreCharacterVitalsSnapshot({
        email,
        characterId,
        snapshot,
        reason: `Desfeito pelo narrador: ${latest.label}`,
        sessionId,
      })
    }
    await runSessionMutation(async () => {
      const row = handouts.get(ensured.id) ?? ensured
      handouts.set(row.id, { ...row, undoStack: restStack })
      await commitSessions()
    })
  } else if (latest.kind === 'coin_grant') {
    const email = String(latest.payload.email ?? '')
    const characterId = typeof latest.payload.characterId === 'string' ? latest.payload.characterId : undefined
    const coin = latest.payload.coin as 'gold' | 'silver' | 'copper'
    const amount = Math.floor(Number(latest.payload.amount ?? 0))
    if (email && amount > 0 && coinReverser) {
      await coinReverser({
        email,
        characterId,
        coin,
        amount,
        label: `Estorno — Desfazer: ${latest.label}`,
      })
    }
    await runSessionMutation(async () => {
      const row = handouts.get(ensured.id) ?? ensured
      handouts.set(row.id, { ...row, undoStack: restStack })
      await commitSessions()
    })
  }

  const finalHandout = handouts.get(ensured.id) ?? ensured
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: user.displayName || 'Narrador',
    kind: 'system',
    summary: `Desfeito pelo narrador: ${latest.label}`,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'undo_update', { undoneId: latest.id })
  return {
    undone: { id: latest.id, label: latest.label, kind: latest.kind, at: latest.at },
    remaining: finalHandout.undoStack?.length ?? 0,
    handout: finalHandout,
  }
}

export async function advanceMesaTurnOrRound(
  sessionId: string,
  user: { email: string; role: string },
  input?: {
    advanceRound?: boolean
    activeTurnIndex?: number
    round?: number
    initiativeOrder?: string[]
    tickEffects?: boolean
    actorLabel?: string
    leavingActorLabel?: string
    enteringActorLabel?: string
    autoApplyTickDamage?: boolean
  },
) {
  const session = requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const currentRound = ensured.round ?? 1
  const currentTurn = ensured.activeTurnIndex ?? 0
  const isLegacyCall =
    input === undefined ||
    (input.advanceRound === undefined &&
      input.activeTurnIndex === undefined &&
      input.round === undefined &&
      input.initiativeOrder === undefined)

  const shouldAdvanceRound = Boolean(input?.advanceRound)
  const nextRound =
    typeof input?.round === 'number' && input.round >= 1
      ? Math.floor(input.round)
      : shouldAdvanceRound
        ? currentRound + 1
        : currentRound
  const isNewRound = shouldAdvanceRound || nextRound > currentRound
  const nextTurnIndex =
    typeof input?.activeTurnIndex === 'number' && input.activeTurnIndex >= 0
      ? Math.floor(input.activeTurnIndex)
      : shouldAdvanceRound
        ? 0
        : currentTurn

  const autoApplyDamage = input?.autoApplyTickDamage !== false
  const leavingKey = normalizeActorEconomyKey(input?.leavingActorLabel ?? input?.actorLabel)
  const enteringKey = normalizeActorEconomyKey(input?.enteringActorLabel)
  const hasPerTurnActors = Boolean(leavingKey || enteringKey)
  const shouldTickOnRound = input?.tickEffects ?? (isLegacyCall || isNewRound)

  let sceneChanged = 0
  const tickEvents: ConditionTickEvent[] = []

  const tickSceneList = (
    targetType: 'threat' | 'npc',
    targetId: string,
    targetName: string,
    list: SceneCondition[] | undefined,
    triggerMode: 'start_of_turn' | 'end_of_turn' | 'round_wrap' | 'all',
    applyDamageFn?: (dmg: number) => void,
  ): SceneCondition[] => {
    if (!list?.length) return list ?? []
    return list.flatMap((cond) => {
      const condTrigger: ConditionTickTrigger = cond.tickTrigger ?? 'none'
      const matches =
        triggerMode === 'all' ||
        (triggerMode === 'round_wrap' && condTrigger === 'none') ||
        condTrigger === triggerMode
      if (!matches) return [cond]
      const vis = normalizeConditionVisibility(cond.visibility)
      const dmg =
        typeof cond.recurringDamage === 'number' && Number.isFinite(cond.recurringDamage) && cond.recurringDamage > 0
          ? Math.floor(cond.recurringDamage)
          : 0
      if (dmg > 0) {
        if (autoApplyDamage && applyDamageFn) {
          applyDamageFn(dmg)
          sceneChanged += 1
        }
        tickEvents.push({
          targetType,
          targetId,
          targetName,
          conditionKey: cond.conditionKey,
          conditionName: cond.name,
          visibility: vis,
          action: 'damage',
          remainingTurns: cond.remainingTurns,
          damageApplied: autoApplyDamage && applyDamageFn ? dmg : 0,
          damageType: cond.damageType ?? null,
        })
      }
      const curTurns = cond.remainingTurns ?? cond.durationRounds ?? null
      if (curTurns == null) return [cond]
      sceneChanged += 1
      const remaining = Math.floor(curTurns) - 1
      if (remaining <= 0) {
        tickEvents.push({
          targetType,
          targetId,
          targetName,
          conditionKey: cond.conditionKey,
          conditionName: cond.name,
          visibility: vis,
          action: 'expired',
          remainingTurns: 0,
        })
        return []
      }
      tickEvents.push({
        targetType,
        targetId,
        targetName,
        conditionKey: cond.conditionKey,
        conditionName: cond.name,
        visibility: vis,
        action: 'tick',
        remainingTurns: remaining,
      })
      return [{ ...cond, remainingTurns: remaining, durationRounds: remaining }]
    })
  }

  const updatedHandout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    const nextThreats = (row.sceneThreats ?? []).map((t) => {
      let hpCurrent = Math.floor(t.hpCurrent)
      let conditions = t.conditions ?? []
      const tKey = normalizeActorEconomyKey(t.name)
      const applyDmg = (dmg: number) => {
        hpCurrent = Math.max(0, hpCurrent - dmg)
      }
      if (input?.tickEffects !== false && leavingKey && tKey === leavingKey) {
        conditions = tickSceneList('threat', t.id, t.name, conditions, 'end_of_turn', applyDmg)
      }
      if (input?.tickEffects !== false && enteringKey && tKey === enteringKey) {
        conditions = tickSceneList('threat', t.id, t.name, conditions, 'start_of_turn', applyDmg)
      }
      if (shouldTickOnRound) {
        conditions = tickSceneList(
          'threat',
          t.id,
          t.name,
          conditions,
          hasPerTurnActors ? 'round_wrap' : 'all',
          applyDmg,
        )
      }
      return { ...t, hpCurrent, conditions }
    })

    const nextNpcs = (row.sceneNpcs ?? []).map((n) => {
      let conditions = n.conditions ?? []
      const nKey = normalizeActorEconomyKey(n.name)
      if (input?.tickEffects !== false && leavingKey && nKey === leavingKey) {
        conditions = tickSceneList('npc', n.id, n.name, conditions, 'end_of_turn')
      }
      if (input?.tickEffects !== false && enteringKey && nKey === enteringKey) {
        conditions = tickSceneList('npc', n.id, n.name, conditions, 'start_of_turn')
      }
      if (shouldTickOnRound) {
        conditions = tickSceneList(
          'npc',
          n.id,
          n.name,
          conditions,
          hasPerTurnActors ? 'round_wrap' : 'all',
        )
      }
      return { ...n, conditions }
    })

    const next: SessionHandout = {
      ...row,
      round: nextRound,
      activeTurnIndex: nextTurnIndex,
      ...(input?.initiativeOrder ? { initiativeOrder: input.initiativeOrder } : {}),
      // Reset automático da economia de turno (Ação, Reação, Movimento) na virada de rodada
      ...(isNewRound ? { turnEconomy: {} } : {}),
      sceneThreats: nextThreats,
      sceneNpcs: nextNpcs,
    }
    handouts.set(row.id, next)
    await commitSessions()
    return next
  })

  let seatsChanged = 0
  const openSeatList = openSeats(session.id)
  if (input?.tickEffects !== false && leavingKey) {
    const leavingSeats = openSeatList
      .filter((s) => normalizeActorEconomyKey(s.characterName) === leavingKey)
      .map((s) => ({ email: s.email, characterId: s.characterId }))
    if (leavingSeats.length > 0) {
      const res = await advanceTurnEffects(leavingSeats, { trigger: 'end_of_turn', autoApplyDamage })
      seatsChanged += res.changed
      tickEvents.push(...res.events)
    }
  }
  if (input?.tickEffects !== false && enteringKey) {
    const enteringSeats = openSeatList
      .filter((s) => normalizeActorEconomyKey(s.characterName) === enteringKey)
      .map((s) => ({ email: s.email, characterId: s.characterId }))
    if (enteringSeats.length > 0) {
      const res = await advanceTurnEffects(enteringSeats, { trigger: 'start_of_turn', autoApplyDamage })
      seatsChanged += res.changed
      tickEvents.push(...res.events)
    }
  }
  if (shouldTickOnRound) {
    const allTargets = openSeatList.map((seat) => ({
      email: seat.email,
      characterId: seat.characterId,
    }))
    if (allTargets.length > 0) {
      const res = await advanceTurnEffects(allTargets, {
        trigger: hasPerTurnActors ? 'round_wrap' : 'all',
        autoApplyDamage,
      })
      seatsChanged += res.changed
      tickEvents.push(...res.events)
    }
  }

  const publicTickNotes = tickEvents
    .filter((ev) => !isConditionHidden(ev.visibility))
    .map((ev) => {
      if (ev.action === 'damage' && ev.damageApplied) {
        return `${ev.targetName} sofreu ${ev.damageApplied} de dano (${ev.damageType || ev.conditionName})`
      }
      if (ev.action === 'expired') {
        return `${ev.conditionName} encerrou em ${ev.targetName}`
      }
      return ''
    })
    .filter(Boolean)

  if (!isLegacyCall) {
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: 'Narrador',
      kind: isNewRound ? 'round_end' : 'turn_end',
      summary: isNewRound
        ? `Rodada ${nextRound} iniciada na mesa`
        : `Turno avançado${input?.enteringActorLabel ? ` · vez de ${input.enteringActorLabel}` : input?.actorLabel ? ` · após ${input.actorLabel}` : ` (#${nextTurnIndex + 1})`}`,
      detail: [
        isNewRound ? 'Economia de turno resetada.' : '',
        ...publicTickNotes,
      ]
        .filter(Boolean)
        .join(' · '),
    })
  }

  publishSessionEvent(sessionId, 'turn_update', {
    round: updatedHandout.round ?? nextRound,
    activeTurnIndex: updatedHandout.activeTurnIndex ?? nextTurnIndex,
  })
  return {
    changed: seatsChanged + sceneChanged,
    round: updatedHandout.round ?? nextRound,
    activeTurnIndex: updatedHandout.activeTurnIndex ?? nextTurnIndex,
    tickEvents,
    handout: updatedHandout,
  }
}

export async function applyMesaSceneCondition(
  sessionId: string,
  user: { email: string; role: string },
  input: {
    targetType: 'character' | 'threat' | 'npc'
    targetId: string
    conditionKey: string
    name?: string
    effectText?: string
    removalRule?: string
    visibility?: ConditionVisibility
    tickTrigger?: ConditionTickTrigger
    rollModifier?: number | null
    recurringDamage?: number | null
    damageType?: string | null
    remainingTurns?: number | null
    durationRounds?: number | null
    durationMinutes?: number | null
    skipUndoPush?: boolean
  },
) {
  const session = requireSessionManager(sessionId, user)
  const catalogEntry = listEffectiveReference('condition', { includeProposed: true }).find(
    (entry) => entry.itemKey === input.conditionKey || entry.id === input.conditionKey,
  )
  const resolvedKey = catalogEntry?.itemKey || input.conditionKey.trim()
  const resolvedName = (input.name?.trim() || catalogEntry?.name || resolvedKey).slice(0, 120)
  const resolvedEffect =
    input.effectText?.trim() ||
    catalogEntry?.description ||
    undefined
  const resolvedRemoval =
    input.removalRule?.trim() ||
    (typeof catalogEntry?.metadata?.removalRule === 'string'
      ? catalogEntry.metadata.removalRule
      : typeof catalogEntry?.metadata?.removal === 'string'
        ? catalogEntry.metadata.removal
        : undefined)
  const visibility = normalizeConditionVisibility(input.visibility)
  const targetSpecies =
    input.targetType === 'character'
      ? (() => {
          const seat = openSeats(session.id).find(
            (s) => s.characterId === input.targetId || `${s.email}:${s.characterId}` === input.targetId,
          )
          return seat ? getProfile(seat.email)?.characters.find((c) => c.id === seat.characterId)?.species : undefined
        })()
      : undefined
  const domainCheck = evaluateConditionDomainForTarget({
    targetType: input.targetType,
    conditionKey: resolvedKey,
    conditionName: resolvedName,
    groupName: catalogEntry?.groupName,
    targetSpecies,
  })
  if (!domainCheck.allowed) {
    throw new ValidationError(domainCheck.reason || 'Esta condição não se aplica ao alvo selecionado.')
  }
  const inferred = inferConditionMechanics({
    itemKey: resolvedKey,
    name: resolvedName,
    description: resolvedEffect,
    metadata: catalogEntry?.metadata,
  })
  const tickTrigger: ConditionTickTrigger = input.tickTrigger ?? inferred.tickTrigger
  const rollModifier =
    input.rollModifier !== undefined
      ? (typeof input.rollModifier === 'number' && Number.isFinite(input.rollModifier) && input.rollModifier !== 0
          ? Math.trunc(input.rollModifier)
          : null)
      : inferred.rollModifier
  const recurringDamage =
    !domainCheck.dealsDamage && input.recurringDamage === undefined
      ? null
      : input.recurringDamage !== undefined
        ? (typeof input.recurringDamage === 'number' && Number.isFinite(input.recurringDamage) && input.recurringDamage > 0
            ? Math.floor(input.recurringDamage)
            : null)
        : inferred.recurringDamage
  const damageType = input.damageType ?? inferred.damageType
  const rawTurns = input.durationRounds !== undefined ? input.durationRounds : input.remainingTurns
  const normalizedTurns =
    typeof rawTurns === 'number' && Number.isFinite(rawTurns) && rawTurns >= 1
      ? Math.floor(rawTurns)
      : null

  if (input.targetType === 'character') {
    const seat = openSeats(session.id).find(
      (s) => s.characterId === input.targetId || `${s.email}:${s.characterId}` === input.targetId,
    )
    if (!seat) throw new NotFoundError('Personagem selecionado não está sentado nesta mesa.')
    const applied = await applyConditionToCharacter({
      email: seat.email,
      characterId: seat.characterId,
      conditionKey: resolvedKey,
      name: resolvedName,
      effectText: resolvedEffect,
      removalRule: resolvedRemoval,
      source: `Mesa · ${session.title}`,
      visibility,
      tickTrigger,
      rollModifier,
      recurringDamage,
      damageType,
      remainingTurns: normalizedTurns,
      durationRounds: normalizedTurns,
      durationMinutes: input.durationMinutes ?? null,
      actorEmail: user.email,
      sessionId,
    })
    if (!isConditionHidden(visibility)) {
      await recordSessionAction({
        sessionId,
        actorEmail: user.email,
        characterId: seat.characterId,
        characterName: seat.characterName,
        kind: 'system',
        summary: `${seat.characterName} recebeu a condição ${resolvedName}`,
        detail: resolvedEffect ?? '',
      })
    }
    if (!input.skipUndoPush) {
      await pushSessionUndoEntry(sessionId, {
        actorEmail: user.email,
        label: `Condição "${resolvedName}" aplicada em ${seat.characterName}`,
        kind: 'condition_apply',
        payload: {
          targetType: 'character',
          targetId: seat.characterId,
          effectId: applied.effect.id,
        },
      })
    }
    publishSessionEvent(sessionId, 'condition_update', { targetType: 'character', targetId: seat.characterId })
    return { targetType: 'character' as const, effect: applied.effect, character: applied.character }
  }

  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  const cond: SceneCondition = {
    id: randomUUID(),
    conditionKey: resolvedKey,
    name: resolvedName,
    effectText: resolvedEffect,
    removalRule: resolvedRemoval,
    remainingTurns: normalizedTurns,
    durationRounds: normalizedTurns,
    visibility,
    tickTrigger,
    rollModifier,
    recurringDamage,
    damageType,
    startedAt: now(),
  }

  let targetLabel = ''
  const handout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    if (input.targetType === 'threat') {
      const threats = row.sceneThreats ?? []
      const idx = threats.findIndex((t) => t.id === input.targetId)
      if (idx < 0) throw new NotFoundError('Ameaça não encontrada em cena.')
      targetLabel = threats[idx].name
      const nextThreat: SceneThreat = {
        ...threats[idx],
        conditions: [
          cond,
          ...(threats[idx].conditions ?? []).filter((c) => c.conditionKey !== resolvedKey),
        ],
      }
      const nextThreats = [...threats]
      nextThreats[idx] = nextThreat
      const updated: SessionHandout = { ...row, sceneThreats: nextThreats }
      handouts.set(row.id, updated)
      await commitSessions()
      return updated
    }
    const npcs = row.sceneNpcs ?? []
    const idx = npcs.findIndex((n) => n.id === input.targetId)
    if (idx < 0) throw new NotFoundError('NPC não encontrado em cena.')
    targetLabel = npcs[idx].name
    const nextNpc: SceneNpc = {
      ...npcs[idx],
      conditions: [
        cond,
        ...(npcs[idx].conditions ?? []).filter((c) => c.conditionKey !== resolvedKey),
      ],
    }
    const nextNpcs = [...npcs]
    nextNpcs[idx] = nextNpc
    const updated: SessionHandout = { ...row, sceneNpcs: nextNpcs }
    handouts.set(row.id, updated)
    await commitSessions()
    return updated
  })

  if (!isConditionHidden(visibility) && targetLabel) {
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: targetLabel,
      kind: 'system',
      summary: `${targetLabel} recebeu a condição ${resolvedName}`,
      detail: resolvedEffect ?? '',
    })
  }
  if (!input.skipUndoPush) {
    await pushSessionUndoEntry(sessionId, {
      actorEmail: user.email,
      label: `Condição "${resolvedName}" aplicada em ${targetLabel || input.targetType}`,
      kind: 'condition_apply',
      payload: {
        targetType: input.targetType,
        targetId: input.targetId,
        effectId: cond.id,
      },
    })
  }
  publishSessionEvent(sessionId, 'condition_update', { targetType: input.targetType, targetId: input.targetId })
  return { targetType: input.targetType, effect: cond, handout }
}

export async function removeMesaSceneCondition(
  sessionId: string,
  user: { email: string; role: string },
  input: {
    targetType: 'character' | 'threat' | 'npc'
    targetId: string
    effectId: string
    skipUndoPush?: boolean
  },
) {
  const session = requireSessionManager(sessionId, user)
  if (input.targetType === 'character') {
    const seat = openSeats(session.id).find(
      (s) => s.characterId === input.targetId || `${s.email}:${s.characterId}` === input.targetId,
    )
    if (!seat) throw new NotFoundError('Personagem não está sentado nesta mesa.')
    const beforeChar = getProfile(seat.email)?.characters.find((c) => c.id === seat.characterId)
    const removedEffect = beforeChar?.effects?.find(
      (e) => e.id === input.effectId || e.conditionKey === input.effectId,
    )
    const res = await removeConditionFromCharacter({
      email: seat.email,
      characterId: seat.characterId,
      effectIdOrKey: input.effectId,
      actorEmail: user.email,
      sessionId,
    })
    if (res.removed && removedEffect && !input.skipUndoPush) {
      await pushSessionUndoEntry(sessionId, {
        actorEmail: user.email,
        label: `Condição "${removedEffect.name}" removida de ${seat.characterName}`,
        kind: 'condition_remove',
        payload: {
          targetType: 'character',
          targetId: seat.characterId,
          effect: removedEffect,
        },
      })
    }
    publishSessionEvent(sessionId, 'condition_update', { targetType: 'character', targetId: seat.characterId })
    return { removed: res.removed, character: res.character }
  }

  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Handout da mesa não encontrado.')
  let removed = false
  let removedSceneCond: SceneCondition | null = null
  let removedTargetName = ''
  const handout = await runSessionMutation(async () => {
    const row = handouts.get(ensured.id) ?? ensured
    if (input.targetType === 'threat') {
      const nextThreats = (row.sceneThreats ?? []).map((t) => {
        if (t.id !== input.targetId) return t
        removedTargetName = t.name
        const before = t.conditions ?? []
        removedSceneCond =
          before.find((c) => c.id === input.effectId || c.conditionKey === input.effectId) ?? null
        const after = before.filter((c) => c.id !== input.effectId && c.conditionKey !== input.effectId)
        if (after.length !== before.length) removed = true
        return { ...t, conditions: after }
      })
      const updated = { ...row, sceneThreats: nextThreats }
      handouts.set(row.id, updated)
      await commitSessions()
      return updated
    }
    const nextNpcs = (row.sceneNpcs ?? []).map((n) => {
      if (n.id !== input.targetId) return n
      removedTargetName = n.name
      const before = n.conditions ?? []
      removedSceneCond =
        before.find((c) => c.id === input.effectId || c.conditionKey === input.effectId) ?? null
      const after = before.filter((c) => c.id !== input.effectId && c.conditionKey !== input.effectId)
      if (after.length !== before.length) removed = true
      return { ...n, conditions: after }
    })
    const updated = { ...row, sceneNpcs: nextNpcs }
    handouts.set(row.id, updated)
    await commitSessions()
    return updated
  })
  if (removed && removedSceneCond && !input.skipUndoPush) {
    const condObj = removedSceneCond as SceneCondition
    await pushSessionUndoEntry(sessionId, {
      actorEmail: user.email,
      label: `Condição "${condObj.name}" removida de ${removedTargetName || input.targetType}`,
      kind: 'condition_remove',
      payload: {
        targetType: input.targetType,
        targetId: input.targetId,
        effect: condObj,
      },
    })
  }
  publishSessionEvent(sessionId, 'condition_update', { targetType: input.targetType, targetId: input.targetId })
  return { removed, handout }
}

export function getSessionBagForPlayer(sessionId: string, email: string) {
  const session = getScheduledSession(sessionId)
  const handout = findHandoutByScheduledSession(sessionId)
  if (!session || !handout) return null
  const seat = (session.seats ?? []).find((item) => !item.leftAt && sameEmail(item.email, email))
  if (!seat) return { rewards: [] }
  const participant =
    handout.participants.find(
      (item) =>
        item.displayName.trim().toLowerCase() === seat.displayName.trim().toLowerCase() &&
        item.characterName.trim().toLowerCase() === seat.characterName.trim().toLowerCase(),
    ) ??
    handout.participants.find(
      (item) => item.characterName.trim().toLowerCase() === seat.characterName.trim().toLowerCase(),
    )
  return { rewards: participant?.rewards ?? [] }
}

export async function recordSessionAction(input: {
  sessionId: string
  actorEmail: string
  characterId?: string
  characterName: string
  kind: SessionActionEntry['kind']
  summary: string
  detail?: string
}) {
  return runExclusive('store:session-actions', async () => {
    const remoteRev = await checkRemoteDocumentRevision(ACTIONS_DOC, { fresh: true })
    if (remoteRev > getLoadedDocumentRevision(ACTIONS_DOC)) {
      const doc = await loadDocument<SessionActionEntry[]>(ACTIONS_DOC)
      if (doc && Array.isArray(doc.body)) {
        sessionActions.splice(0, sessionActions.length, ...doc.body.slice(-600))
      }
    }
    const entry: SessionActionEntry = {
      id: randomUUID(),
      sessionId: input.sessionId,
      actorEmail: input.actorEmail.trim().toLowerCase(),
      characterId: input.characterId,
      characterName: input.characterName.trim() || 'Aventureiro',
      kind: input.kind,
      summary: input.summary.trim(),
      detail: (input.detail ?? '').trim(),
      createdAt: now(),
    }
    const backup = [...sessionActions]
    sessionActions.push(entry)
    if (sessionActions.length > 600) sessionActions.splice(0, sessionActions.length - 600)
    try {
      await commitDocument(ACTIONS_DOC, sessionActions.slice(-600))
    } catch (err) {
      sessionActions.splice(0, sessionActions.length, ...backup)
      throw err
    }
    const sb = getSupabaseAdmin()
    if (
      sb &&
      Date.now() >= acoesTableUnavailableUntil &&
      (process.env.NODE_ENV !== 'test' || process.env.BELADONA_TEST_USE_ENV === 'true')
    ) {
      const { error } = await sb.from('AcoesSessao').insert({
        id: entry.id,
        session_id: entry.sessionId,
        actor_email: entry.actorEmail,
        character_id: entry.characterId ?? null,
        character_name: entry.characterName,
        kind: entry.kind,
        summary: entry.summary,
        detail: entry.detail,
        created_at: entry.createdAt,
      })
      if (error) {
        if (error.code === 'PGRST205' || /AcoesSessao|schema cache|does not exist/i.test(error.message)) {
          acoesTableUnavailableUntil = Date.now() + SCHEMA_RETRY_COOLDOWN_MS
        } else {
          console.warn('[acoes] Falha ao gravar AcoesSessao:', error.message)
        }
      }
    }
    return entry
  })
}

export function listSessionActions(sessionId: string, limit = 60) {
  const safeLimit = Math.min(200, Math.max(1, limit))
  return sessionActions
    .filter((row) => row.sessionId === sessionId)
    .slice(-safeLimit)
    .reverse()
    .map(({ actorEmail: _actor, ...rest }) => {
      const rawName = (rest.characterName || '').trim()
      const safeName = rawName && !rawName.includes('@') ? rawName : 'Sistema'
      return {
        ...rest,
        characterName: safeName,
        actorName: safeName,
      }
    })
}

/** Últimas 8 semanas: sessões agendadas + handouts encerrados por semana. */
export function sessionActivityLineSeries(user?: { email: string; role: string }) {
  const weeks: { label: string; count: number }[] = []
  const nowDate = new Date()
  const visibleSessions = user ? listScheduledSessionsForManager(user) : listScheduledSessions()
  const visibleIds = new Set(visibleSessions.map((s) => s.id))
  const visibleHandouts = listHandouts(true).filter(
    (h) => !user || user.role === 'admin' || (h.scheduledSessionId && visibleIds.has(h.scheduledSessionId)),
  )

  for (let i = 7; i >= 0; i--) {
    const start = zonedDayStart(nowDate, DEFAULT_TIME_ZONE, -i * 7)
    const end = zonedDayStart(nowDate, DEFAULT_TIME_ZONE, -i * 7 + 7)
    const label = formatShortDayMonthBR(start, DEFAULT_TIME_ZONE)
    const scheduled = visibleSessions.filter((s) => {
      const d = new Date(s.scheduledAt)
      return d >= start && d < end
    }).length
    const closed = visibleHandouts.filter((h) => {
      const d = new Date(h.closedAt ?? h.createdAt)
      return h.status === 'closed' && d >= start && d < end
    }).length
    weeks.push({ label, count: scheduled + closed })
  }
  return weeks
}

function handoutActiveHours(h: SessionHandout, until = Date.now()) {
  const start = new Date(h.createdAt).getTime()
  const end = h.closedAt ? new Date(h.closedAt).getTime() : until
  if (end <= start) return 0
  return Math.round(((end - start) / 3_600_000) * 10) / 10
}

function inRange(iso: string, start: Date, end: Date) {
  const t = new Date(iso).getTime()
  return t >= start.getTime() && t < end.getTime()
}

export function adminMesaActivityStats(user?: { email: string; role: string }) {
  const nowDate = new Date()
  const dayStart = zonedDayStart(nowDate, DEFAULT_TIME_ZONE, 0)
  const dayEnd = zonedDayStart(nowDate, DEFAULT_TIME_ZONE, 1)

  const weekStart = zonedMondayWeekStart(nowDate, DEFAULT_TIME_ZONE)
  const weekEnd = new Date(weekStart.getTime() + 7 * 86_400_000)

  const monthStart = zonedMonthStart(nowDate, DEFAULT_TIME_ZONE, 0)
  const monthEnd = zonedMonthStart(nowDate, DEFAULT_TIME_ZONE, 1)

  const scheduled = user ? listScheduledSessionsForManager(user) : listScheduledSessions()
  const visibleIds = new Set(scheduled.map((s) => s.id))
  const allHandouts = listHandouts(true).filter(
    (h) => !user || user.role === 'admin' || (h.scheduledSessionId && visibleIds.has(h.scheduledSessionId)),
  )

  function bucket(start: Date, end: Date) {
    const touched = allHandouts.filter((h) => {
      const anchor = h.closedAt ?? h.createdAt
      return inRange(anchor, start, end) || (h.status === 'pending_close' && inRange(h.createdAt, start, end))
    })
    const hours = touched.reduce((sum, h) => sum + handoutActiveHours(h), 0)
    const sessionsMarked = scheduled.filter((s) => inRange(s.scheduledAt, start, end)).length
    const actsClosed = allHandouts.filter(
      (h) => h.status === 'closed' && h.closedAt && inRange(h.closedAt, start, end),
    ).length
    return {
      hoursActive: Math.round(hours * 10) / 10,
      sessionsMarked,
      actsClosed,
    }
  }

  return {
    openMesas: allHandouts.filter((h) => h.status === 'pending_close').length,
    day: bucket(dayStart, dayEnd),
    week: bucket(weekStart, weekEnd),
    month: bucket(monthStart, monthEnd),
  }
}

export type PlayerSessionActSummary = {
  sessionId: string
  chronicleName: string
  narrativeSummary: string
  closedAt?: string
  published: boolean
}

export type PlayerSessionActCanon = PlayerSessionActSummary & {
  missions: SessionHandout['missions']
  monstersSlain: SessionHandout['monstersSlain']
  participants: Array<{ displayName: string; characterName: string }>
}

function playerVisibleHandout(sessionId: string) {
  const handout = findHandoutByScheduledSession(sessionId)
  if (!handout || handout.status !== 'closed' || !handout.publishedToPlayers) return null
  return handout
}

export function getPlayerSessionActSummary(sessionId: string): PlayerSessionActSummary | null {
  const handout = playerVisibleHandout(sessionId)
  if (!handout) return null
  return {
    sessionId,
    chronicleName: handout.chronicleName ?? handout.title,
    narrativeSummary: handout.narrativeSummary,
    closedAt: handout.closedAt,
    published: true,
  }
}

export function getPlayerSessionActCanon(sessionId: string): PlayerSessionActCanon | null {
  const handout = playerVisibleHandout(sessionId)
  if (!handout) return null
  return {
    sessionId,
    chronicleName: handout.chronicleName ?? handout.title,
    narrativeSummary: handout.narrativeSummary,
    closedAt: handout.closedAt,
    published: true,
    missions: handout.missions,
    monstersSlain: handout.monstersSlain,
    participants: handout.participants.map((p) => ({
      displayName: p.displayName,
      characterName: p.characterName,
    })),
  }
}

export function listPublishedSessionsForPlayers(
  viewerEmail?: string,
  options?: { includeClosed?: boolean },
): ParticipantSessionDTO[] {
  const viewer = viewerEmail?.trim().toLowerCase() ?? ''
  const includeClosed = options?.includeClosed ?? false
  return listScheduledSessions()
    .filter((s) => includeClosed || s.status !== 'closed')
    .filter((s) => {
      const listing = s.listing ?? 'private'
      if (listing === 'public') return true
      if (!viewer) return false
      if (s.narratorEmail?.toLowerCase() === viewer) return true
      if (s.allowCoNarrator && (s.coNarratorEmails ?? []).some((e) => e.toLowerCase() === viewer)) return true
      if (
        (s.seats ?? []).some(
          (seat) => seat.email.toLowerCase() === viewer && (s.status === 'closed' || !seat.leftAt),
        )
      ) {
        return true
      }
      if ((s.presence ?? []).some((p) => p.email.toLowerCase() === viewer)) return true
      if ((s.unlockedUsers ?? []).some((e) => sameEmail(e, viewer))) return true
      if ((s.effectiveParticipants ?? []).some((p) => sameEmail(p.participantEmail, viewer))) return true
      return false
    })
    .map((s) => toParticipantSessionDTO(s, viewerEmail))
}

export async function releaseCharacterFromSessions(email: string, characterId: string) {
  const key = email.trim().toLowerCase()
  return runSessionMutation(async () => {
    let changed = false
    const stamp = now()
    for (const [id, session] of scheduledSessions.entries()) {
      let seatChanged = false
      const seats = (session.seats ?? []).map((seat) => {
        if (seat.email.trim().toLowerCase() === key && seat.characterId === characterId && !seat.leftAt) {
          seatChanged = true
          return { ...seat, leftAt: stamp }
        }
        return seat
      })
      if (seatChanged) {
        scheduledSessions.set(id, { ...session, seats })
        changed = true
      }
    }
    if (changed) await commitSessions()
  })
}

export async function purgeUserFromSessions(email: string) {
  const key = email.trim().toLowerCase()
  return runSessionMutation(async () => {
    let changed = false
    for (const [id, session] of scheduledSessions.entries()) {
      const nextSeats = (session.seats ?? []).filter((s) => s.email.trim().toLowerCase() !== key)
      const nextPresence = (session.presence ?? []).filter((p) => p.email.trim().toLowerCase() !== key)
      const nextUnlocked = (session.unlockedUsers ?? []).filter((e) => e.trim().toLowerCase() !== key)
      const nextCo = (session.coNarratorEmails ?? []).filter((e) => e.trim().toLowerCase() !== key)
      let effectiveChanged = false
      const nextEffective = (session.effectiveParticipants ?? []).map((p) => {
        if (p.participantEmail.trim().toLowerCase() !== key) return p
        effectiveChanged = true
        return {
          ...p,
          participantEmail: 'anonimizado',
          participantId: 'anonimizado',
          displayName: 'Jogador removido',
        }
      })
      if (
        nextSeats.length !== (session.seats ?? []).length ||
        nextPresence.length !== (session.presence ?? []).length ||
        nextUnlocked.length !== (session.unlockedUsers ?? []).length ||
        nextCo.length !== (session.coNarratorEmails ?? []).length ||
        effectiveChanged
      ) {
        scheduledSessions.set(id, {
          ...session,
          seats: nextSeats,
          presence: nextPresence,
          unlockedUsers: nextUnlocked,
          coNarratorEmails: nextCo,
          ...(session.effectiveParticipants ? { effectiveParticipants: nextEffective } : {}),
        })
        changed = true
      }
    }
    if (changed) {
      await commitSessions()
    }
  })
}

/* ============================================================================
 * ETAPA 4 — COMBATE POR ROUNDS EM FASES & JANELA DE REAÇÕES (T11 / T12)
 * ============================================================================ */

function buildThreatReactionsMap(
  threats: readonly SceneThreat[],
  playersCount: number,
): Record<string, { current: number; max: number; tier: EnemyReactionTier }> {
  const map: Record<string, { current: number; max: number; tier: EnemyReactionTier }> = {}
  for (const t of threats) {
    const tier = inferEnemyReactionTier(t.threatLevel, t.hasPhase2 ? 2 : 1)
    const phase2Bonus = t.activePhase === 2 ? 1 : 0
    const max = computeMaxEnemyReactions(tier, playersCount, phase2Bonus)
    map[t.id] = { current: max, max, tier }
  }
  return map
}

function resolveThreatDefenseCa(threat: SceneThreat): number {
  const ent = getEntity(threat.entityId)
  if (ent?.defense != null && Number.isFinite(ent.defense) && ent.defense > 0) {
    return Math.trunc(ent.defense)
  }
  const fromNote = parseIntegerFromText(ent?.defenseNote)
  if (fromNote != null && fromNote >= 6) return Math.trunc(fromNote)
  const tier = inferEnemyReactionTier(threat.threatLevel, threat.hasPhase2 ? 2 : 1)
  if (tier === 'boss') return 14
  if (tier === 'mini_boss') return 13
  if (tier === 'elite') return 12
  return 11
}

export async function startPhasedCombat(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  options?: {
    initialPhase?: 'threat_phase' | 'players_phase'
    customReactionOverrides?: Record<string, number>
  },
): Promise<{ handout: SessionHandout; phasedCombat: PhasedCombatState }> {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')

  const result = await runSessionMutation(async () => {
    const handout = handouts.get(ensured.id) ?? ensured
    const seats = openSeats(sessionId)
    const playerOrder = seats.map((s) => ({
      characterId: s.characterId,
      email: s.email,
      characterName: s.characterName,
      displayName: s.displayName,
      done: false,
    }))
    const threats = handout.sceneThreats ?? []
    const threatReactions = buildThreatReactionsMap(threats, Math.max(1, playerOrder.length))
    if (options?.customReactionOverrides) {
      for (const [tid, val] of Object.entries(options.customReactionOverrides)) {
        if (threatReactions[tid]) {
          const safeMax = Math.max(0, Math.min(20, Math.trunc(val)))
          threatReactions[tid] = { ...threatReactions[tid]!, max: safeMax, current: safeMax }
        }
      }
    }
    const phasedCombat: PhasedCombatState = {
      active: true,
      round: 1,
      phase: options?.initialPhase ?? 'threat_phase',
      playerOrder,
      activePlayerIndex: 0,
      threatReactions,
      pendingAttack: null,
      threatAttackLogs: [],
      updatedAt: now(),
    }
    const updated: SessionHandout = {
      ...handout,
      round: 1,
      phasedCombat,
    }
    handouts.set(handout.id, updated)
    await commitSessions()
    return { handout: updated, phasedCombat }
  })

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: user.displayName || 'Narrador',
    kind: 'system',
    summary: `Combate por Rounds em Fases iniciado — Round 1 (${result.phasedCombat.phase === 'threat_phase' ? 'Fase da Ameaça' : 'Fase dos Jogadores'})`,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'turn_update', { round: 1, phase: result.phasedCombat.phase })
  return result
}

export async function stopPhasedCombat(
  sessionId: string,
  user: { email: string; role: string },
): Promise<{ handout: SessionHandout }> {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')
  const updated = await runSessionMutation(async () => {
    const handout = handouts.get(ensured.id) ?? ensured
    const next: SessionHandout = {
      ...handout,
      phasedCombat: handout.phasedCombat
        ? { ...handout.phasedCombat, active: false, pendingAttack: null, updatedAt: now() }
        : null,
    }
    handouts.set(handout.id, next)
    await commitSessions()
    return next
  })
  publishSessionEvent(sessionId, 'turn_update', { combatActive: false })
  return { handout: updated }
}

export async function adjustThreatReactionsInCombat(
  sessionId: string,
  user: { email: string; role: string },
  threatId: string,
  patch: { max?: number; current?: number },
): Promise<PhasedCombatState> {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')
  const combat = await runSessionMutation(async () => {
    const handout = handouts.get(ensured.id) ?? ensured
    const cur = handout.phasedCombat
    if (!cur?.active) throw new ConflictError('Nenhum combate por fases ativo nesta mesa.')
    const slot = cur.threatReactions[threatId] ?? { current: 1, max: 1, tier: 'common' as const }
    const nextMax = patch.max != null ? Math.max(0, Math.min(20, Math.trunc(patch.max))) : slot.max
    const nextCurrent =
      patch.current != null
        ? Math.max(0, Math.min(nextMax, Math.trunc(patch.current)))
        : Math.min(nextMax, slot.current)
    const nextCombat: PhasedCombatState = {
      ...cur,
      threatReactions: {
        ...cur.threatReactions,
        [threatId]: { ...slot, max: nextMax, current: nextCurrent },
      },
      updatedAt: now(),
    }
    handouts.set(handout.id, { ...handout, phasedCombat: nextCombat })
    await commitSessions()
    return nextCombat
  })
  publishSessionEvent(sessionId, 'turn_update', { threatId })
  return combat
}

export async function executeThreatAttackInCombat(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    threatId: string
    mode: 'single' | 'area'
    targetCharacterIds?: string[]
    attackLabel?: string
    attackRoll?: number
    attackBonus?: number
    damageBase: number
    applyDamageNow?: boolean
  },
): Promise<{ phasedCombat: PhasedCombatState; batch: ThreatAttackBatchLog }> {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')

  const handoutNow = handouts.get(ensured.id) ?? ensured
  const curCombat = handoutNow.phasedCombat
  if (!curCombat?.active) {
    throw new ConflictError('Inicie o Combate por Rounds em Fases antes de executar ações da ameaça.')
  }
  if (curCombat.phase !== 'threat_phase') {
    throw new ConflictError('A Fase da Ameaça já foi encerrada neste round. Aguarde a vez dos jogadores terminar.')
  }

  const threat = (handoutNow.sceneThreats ?? []).find((t) => t.id === input.threatId)
  if (!threat) throw new NotFoundError('Ameaça não encontrada em cena.')

  const seats = openSeats(sessionId)
  const chosenSeats =
    input.mode === 'area'
      ? input.targetCharacterIds?.length
        ? seats.filter((s) => input.targetCharacterIds!.includes(s.characterId))
        : seats
      : seats.filter((s) => input.targetCharacterIds?.includes(s.characterId)).slice(0, 1)

  if (chosenSeats.length === 0) {
    throw new ValidationError('Selecione ao menos 1 jogador alvo na mesa.')
  }

  const roll =
    input.attackRoll != null && Number.isFinite(input.attackRoll)
      ? Math.trunc(input.attackRoll)
      : randomInt(1, 21)
  const bonus = Math.trunc(input.attackBonus ?? 0)
  const attackTotal = Math.trunc(roll + bonus)
  const damageBase = Math.max(0, Math.trunc(input.damageBase))
  const attackLabel = input.attackLabel?.trim() || (input.mode === 'area' ? 'Ataque em Área' : 'Ataque Alvo Único')
  const turnEcon = handoutNow.turnEconomy ?? {}

  const targets: ThreatAttackBatchLog['targets'] = []
  for (const seat of chosenSeats) {
    const ch = getProfile(seat.email)?.characters.find((c) => c.id === seat.characterId)
    const ca = ch
      ? computeArmorClassFromState({
          caBaseRoll: ch.vitals?.caBaseRoll,
          caValue: ch.vitals?.caValue,
          level: ch.level,
          inventory: ch.inventory,
        }).total
      : 10
    const hit = attackTotal >= ca
    const damage = hit ? damageBase : 0
    const econKey = normalizeActorEconomyKey(seat.characterName)
    const reactionUsed = Boolean(turnEcon[econKey]?.reacao)
    if (hit && damage > 0 && input.applyDamageNow !== false) {
      await adjustCharacterHp({
        email: seat.email,
        characterId: seat.characterId,
        delta: -damage,
        reason: `${threat.name} (${attackLabel}): -${damage} HP`,
        sessionId,
      })
    }
    targets.push({
      characterId: seat.characterId,
      characterName: seat.characterName,
      targetCa: ca,
      hit,
      damage,
      reactionAvailable: !reactionUsed,
    })
  }

  const batch: ThreatAttackBatchLog = {
    id: randomUUID(),
    round: curCombat.round,
    at: now(),
    threatId: threat.id,
    threatName: threat.name,
    mode: input.mode,
    attackLabel,
    attackRoll: roll,
    attackTotal,
    damageBase,
    targets,
  }

  const nextCombat = await runSessionMutation(async () => {
    const h = handouts.get(ensured.id) ?? ensured
    const c = h.phasedCombat!
    const next: PhasedCombatState = {
      ...c,
      threatAttackLogs: [batch, ...(c.threatAttackLogs ?? [])].slice(0, 30),
      updatedAt: now(),
    }
    handouts.set(h.id, { ...h, phasedCombat: next })
    await commitSessions()
    return next
  })

  const hitNames = targets.filter((t) => t.hit).map((t) => `${t.characterName} (-${t.damage} HP)`)
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: threat.name,
    kind: 'damage',
    summary: `${threat.name} usou ${attackLabel} (Acerto ${attackTotal}): ${
      hitNames.length > 0 ? `atingiu ${hitNames.join(', ')}` : 'nenhum alvo atingido'
    }`,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'vitals_update', { threatId: threat.id })
  publishSessionEvent(sessionId, 'turn_update', { round: nextCombat.round })
  return { phasedCombat: nextCombat, batch }
}

export async function endThreatPhaseInCombat(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
): Promise<PhasedCombatState> {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')
  const combat = await runSessionMutation(async () => {
    const h = handouts.get(ensured.id) ?? ensured
    const c = h.phasedCombat
    if (!c?.active) throw new ConflictError('Nenhum combate por fases ativo.')
    const seats = openSeats(sessionId)
    const playerOrder =
      c.playerOrder.length > 0
        ? c.playerOrder.map((p) => ({ ...p, done: false }))
        : seats.map((s) => ({
            characterId: s.characterId,
            email: s.email,
            characterName: s.characterName,
            displayName: s.displayName,
            done: false,
          }))
    const next: PhasedCombatState = {
      ...c,
      phase: 'players_phase',
      playerOrder,
      activePlayerIndex: 0,
      pendingAttack: null,
      updatedAt: now(),
    }
    handouts.set(h.id, { ...h, phasedCombat: next })
    await commitSessions()
    return next
  })
  const firstName = combat.playerOrder[0]?.characterName ?? 'Jogadores'
  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: user.displayName || 'Narrador',
    kind: 'turn_end',
    summary: `Fase da Ameaça encerrada — Round ${combat.round} · Fase dos Jogadores (1/${Math.max(1, combat.playerOrder.length)}) · Vez de ${firstName}`,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'turn_update', { round: combat.round, phase: 'players_phase' })
  return combat
}

function rollDiceExpressionInt(expr: string | null | undefined, fallbackSides = 6): number {
  const clean = (expr ?? '').trim()
  const match = /^(\d+)?d(\d+)(?:\s*([+-])\s*(\d+))?$/i.exec(clean)
  if (!match) return randomInt(1, fallbackSides + 1)
  const count = Math.max(1, Math.min(8, Number(match[1] ?? 1)))
  const sides = Math.max(2, Math.min(100, Number(match[2])))
  const op = match[3]
  const mod = Number(match[4] ?? 0)
  let total = 0
  for (let i = 0; i < count; i += 1) total += randomInt(1, sides + 1)
  if (op === '+') total += mod
  if (op === '-') total -= mod
  return Math.max(1, Math.trunc(total))
}

export async function submitPlayerAttackRoll(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    targetThreatId: string
    weaponId?: string
    skillId?: string
    weaponName?: string
    weaponType?: string | null
    hitRoll?: number
    hitAttribute?: string
    hitBonus?: number
  },
): Promise<{ phasedCombat: PhasedCombatState; pendingAttack: PendingAttackReaction }> {
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')
  const sessionRow = getScheduledSession(sessionId)
  if (!sessionRow || sessionRow.status !== 'open') {
    throw new ConflictError('Ataques só podem ser rolados com a mesa aberta.')
  }
  const isManager = canManageMesa(sessionId, user).ok

  const result = await runSessionMutation(async () => {
    const h = handouts.get(ensured.id) ?? ensured
    const c = h.phasedCombat
    if (!c?.active) throw new ConflictError('Nenhum combate por fases ativo nesta mesa.')
    if (c.phase !== 'players_phase') {
      throw new ConflictError('Aguarde o Narrador encerrar a Fase da Ameaça para atacar.')
    }
    if (c.pendingAttack && (c.pendingAttack.status === 'awaiting_reaction' || c.pendingAttack.status === 'ready_for_damage')) {
      throw new ConflictError('Já existe um ataque em resolução nesta rodada.')
    }

    const activeSlot = c.playerOrder[c.activePlayerIndex]
    if (!activeSlot) throw new ConflictError('Nenhum jogador ativo na fila do round.')
    if (!isManager && !sameEmail(activeSlot.email, user.email)) {
      throw new ForbiddenError(`Ainda não é sua vez. Aguardando turno de ${activeSlot.characterName}.`)
    }
    const activeSeat = (sessionRow.seats ?? []).find(
      (s) => !s.leftAt && sameEmail(s.email, activeSlot.email) && s.characterId === activeSlot.characterId,
    )
    if (!isManager && activeSeat?.mode === 'spectator') {
      throw new ForbiddenError('Participantes em modo Espectador não podem atacar.')
    }

    const attackerChar = getProfile(activeSlot.email)?.characters.find(
      (ch) => ch.id === activeSlot.characterId,
    )
    if (!isManager && attackerChar && attackerChar.hp.current <= 0) {
      throw new ForbiddenError('Personagem com 0 de HP não pode atacar nesta rodada.')
    }

    const threat = (h.sceneThreats ?? []).find((t) => t.id === input.targetThreatId)
    if (!threat) throw new NotFoundError('Ameaça alvo não encontrada em cena.')

    let resolvedWeaponName = input.weaponName?.trim() || 'Ataque com Arma'
    let resolvedWeaponType = input.weaponType ?? null
    let attrKey = 'forca'
    const reqAttr = foldLookup(input.hitAttribute)
    if (reqAttr.includes('destr')) attrKey = 'destreza'
    else if (reqAttr.includes('percep')) attrKey = 'percepcao'
    else if (reqAttr.includes('racioc')) attrKey = 'raciocinio'
    else if (reqAttr.includes('intel')) attrKey = 'inteligencia'

    if (input.weaponId && attackerChar) {
      const requested = attackerChar.inventory.find((it) => it.id === input.weaponId)
      if (
        !requested ||
        requested.status === 'broken' ||
        (requested.durability != null && requested.durability.max > 0 && requested.durability.current <= 0)
      ) {
        throw new ValidationError('Esta arma está quebrada e não pode ser substituída por um ataque desarmado.')
      }
    }
    const ownedWeapon =
      input.weaponId && attackerChar
        ? attackerChar.inventory.find((it) => it.id === input.weaponId && it.status !== 'broken')
        : attackerChar?.inventory.find((it) => it.category === 'weapon' && it.equipped && it.status !== 'broken')
    if (ownedWeapon) {
      resolvedWeaponName = ownedWeapon.name
      resolvedWeaponType = ownedWeapon.weaponType ?? resolvedWeaponType
      if (ownedWeapon.attackAttribute) attrKey = foldLookup(ownedWeapon.attackAttribute)
    }
    const ownedSkill =
      input.skillId && attackerChar
        ? attackerChar.createdSkills.find((sk) => sk.id === input.skillId)
        : undefined
    if (ownedSkill) {
      resolvedWeaponName = ownedSkill.name
    }

    const attrBonus = Math.max(0, Math.floor(attackerChar?.balanceStats?.[attrKey] ?? 0))
    const skillBonus =
      ownedWeapon?.linkedSkillKey === 'arquearia'
        ? Math.max(0, Math.floor(attackerChar?.balanceStats?.arremesso ?? 0))
        : Math.max(0, Math.floor(attackerChar?.balanceStats?.armasBrancas ?? attackerChar?.balanceStats?.briga ?? 0))
    const condMod = sumConditionRollModifiers(attackerChar?.effects)

    const hitRoll =
      isManager && input.hitRoll != null && Number.isFinite(input.hitRoll)
        ? Math.max(1, Math.min(20, Math.trunc(input.hitRoll)))
        : randomInt(1, 21)
    const hitBonus =
      isManager && input.hitBonus != null && Number.isFinite(input.hitBonus)
        ? Math.trunc(input.hitBonus)
        : Math.trunc(attrBonus + Math.min(5, skillBonus) + condMod)
    const hitTotal = Math.trunc(hitRoll + hitBonus)
    const targetCa = resolveThreatDefenseCa(threat)

    const pendingAttack: PendingAttackReaction = {
      id: randomUUID(),
      round: c.round,
      attackerCharacterId: activeSlot.characterId,
      attackerEmail: activeSlot.email,
      attackerName: activeSlot.characterName,
      targetThreatId: threat.id,
      targetThreatName: threat.name,
      weaponName: resolvedWeaponName,
      weaponId: ownedWeapon?.id ?? null,
      weaponType: resolvedWeaponType,
      hitRoll,
      hitAttribute: attrKey,
      hitBonus,
      hitTotal,
      targetCa,
      status: 'awaiting_reaction',
      reactionDecision: null,
      damageHalf: false,
      counterAttack: null,
      createdAt: now(),
    }

    const nextCombat: PhasedCombatState = {
      ...c,
      pendingAttack,
      updatedAt: now(),
    }
    handouts.set(h.id, { ...h, phasedCombat: nextCombat })
    await commitSessions()
    return { phasedCombat: nextCombat, pendingAttack }
  })

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: result.pendingAttack.attackerName,
    characterId: result.pendingAttack.attackerCharacterId,
    kind: 'declaration',
    summary: `${result.pendingAttack.attackerName} rolou acerto ${result.pendingAttack.hitTotal} (${result.pendingAttack.weaponName}) contra ${result.pendingAttack.targetThreatName} — Aguardando Reação`,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'turn_update', { attackId: result.pendingAttack.id })
  return result
}

export async function resolveEnemyReactionInCombat(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: {
    decision: ReactionDecisionKind
    reactionRoll?: number
    reactionBonus?: number
    autoSuccess?: boolean
    counterDamage?: number
    counterMitigation?: 'negate' | 'half'
  },
): Promise<{ phasedCombat: PhasedCombatState; pendingAttack: PendingAttackReaction }> {
  requireSessionManager(sessionId, user)
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')

  const hBefore = handouts.get(ensured.id) ?? ensured
  const cBefore = hBefore.phasedCombat
  if (!cBefore?.active || !cBefore.pendingAttack || cBefore.pendingAttack.status !== 'awaiting_reaction') {
    throw new ConflictError('Não há nenhum ataque aguardando reação neste momento.')
  }

  const atk = cBefore.pendingAttack
  const reactionsSlot = cBefore.threatReactions[atk.targetThreatId] ?? {
    current: 0,
    max: 1,
    tier: 'common' as const,
  }

  if (input.decision !== 'accept' && reactionsSlot.current <= 0) {
    throw new ConflictError(
      `${atk.targetThreatName} não possui mais cargas de Reação neste round (0/${reactionsSlot.max}). Use Aceitar Golpe.`,
    )
  }

  let nextStatus: PendingAttackReaction['status'] = 'ready_for_damage'
  let reactionRoll: number | null = null
  let reactionBonus: number | null = null
  let reactionTotal: number | null = null
  let reactionSucceeded: boolean | null = null
  let damageHalf = false
  let counterAttack: PendingAttackReaction['counterAttack'] = null
  let summary = ''

  if (input.decision === 'accept') {
    const hit = atk.hitTotal >= atk.targetCa
    nextStatus = hit ? 'ready_for_damage' : 'negated'
    summary = hit
      ? `${atk.targetThreatName} aceitou o golpe (Acerto ${atk.hitTotal} vs CA ${atk.targetCa}) — Dano liberado.`
      : `${atk.targetThreatName} aceitou o golpe, mas o ataque não superou a CA (${atk.hitTotal} vs CA ${atk.targetCa}).`
  } else {
    reactionRoll =
      input.reactionRoll != null && Number.isFinite(input.reactionRoll)
        ? Math.trunc(input.reactionRoll)
        : randomInt(1, 21)
    reactionBonus = Math.trunc(input.reactionBonus ?? 0)
    reactionTotal = Math.trunc(reactionRoll + reactionBonus)
    reactionSucceeded = Boolean(input.autoSuccess) || reactionTotal >= atk.hitTotal

    if (input.decision === 'dodge') {
      if (reactionSucceeded) {
        nextStatus = 'negated'
        summary = `${atk.targetThreatName} usou Desviar (${reactionTotal} vs ${atk.hitTotal}) e anulou o ataque (0 de dano).`
      } else {
        nextStatus = 'ready_for_damage'
        summary = `${atk.targetThreatName} tentou Desviar (${reactionTotal} vs ${atk.hitTotal}) e falhou — Dano integral liberado.`
      }
    } else if (input.decision === 'defend') {
      if (reactionSucceeded) {
        nextStatus = 'ready_for_damage'
        damageHalf = true
        summary = `${atk.targetThreatName} usou Defender (${reactionTotal} vs ${atk.hitTotal}) com sucesso — Dano reduzido pela metade inteira.`
      } else {
        nextStatus = 'ready_for_damage'
        damageHalf = false
        summary = `${atk.targetThreatName} tentou Defender (${reactionTotal} vs ${atk.hitTotal}) e falhou — Dano integral liberado.`
      }
    } else if (input.decision === 'counter') {
      if (reactionSucceeded) {
        const halfInsteadOfNegate = input.counterMitigation === 'half'
        nextStatus = halfInsteadOfNegate ? 'ready_for_damage' : 'negated'
        damageHalf = halfInsteadOfNegate
        const attackerChar = getProfile(atk.attackerEmail)?.characters.find(
          (c) => c.id === atk.attackerCharacterId,
        )
        const attackerCa = attackerChar
          ? computeArmorClassFromState({
              caBaseRoll: attackerChar.vitals?.caBaseRoll,
              caValue: attackerChar.vitals?.caValue,
              level: attackerChar.level,
              inventory: attackerChar.inventory,
            }).total
          : 10
        const counterDmg = Math.max(1, Math.trunc(input.counterDamage ?? 4))
        const counterHit = true
        await adjustCharacterHp({
          email: atk.attackerEmail,
          characterId: atk.attackerCharacterId,
          delta: -counterDmg,
          reason: `Contra-ataque (Rebater) de ${atk.targetThreatName}: -${counterDmg} HP`,
          sessionId,
        })
        counterAttack = {
          roll: reactionRoll,
          bonus: reactionBonus,
          total: reactionTotal,
          targetCa: attackerCa,
          hit: counterHit,
          damage: counterDmg,
          summary: `${atk.targetThreatName} rebateu e contra-atacou ${atk.attackerName} causando ${counterDmg} de dano!`,
        }
        summary = `${atk.targetThreatName} usou Rebater (${reactionTotal} vs ${atk.hitTotal}) com sucesso — ${
          halfInsteadOfNegate ? 'dano reduzido pela metade' : 'ataque anulado'
        } + contra-ataque de ${counterDmg} HP em ${atk.attackerName}.`
      } else {
        nextStatus = 'ready_for_damage'
        summary = `${atk.targetThreatName} tentou Rebater (${reactionTotal} vs ${atk.hitTotal}) e abriu a guarda — Dano integral liberado.`
      }
    }
  }

  const nextAttack: PendingAttackReaction = {
    ...atk,
    status: nextStatus,
    reactionDecision: input.decision,
    reactionRoll,
    reactionBonus,
    reactionTotal,
    reactionSucceeded,
    damageHalf,
    counterAttack,
    summary,
  }

  const nextCombat = await runSessionMutation(async () => {
    const h = handouts.get(ensured.id) ?? ensured
    const c = h.phasedCombat!
    const nextReactions = { ...c.threatReactions }
    if (input.decision !== 'accept') {
      nextReactions[atk.targetThreatId] = {
        ...reactionsSlot,
        current: Math.max(0, reactionsSlot.current - 1),
      }
    }
    const next: PhasedCombatState = {
      ...c,
      threatReactions: nextReactions,
      pendingAttack: nextAttack,
      updatedAt: now(),
    }
    handouts.set(h.id, { ...h, phasedCombat: next })
    await commitSessions()
    return next
  })

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: atk.targetThreatName,
    kind: 'damage',
    summary,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'turn_update', { attackId: nextAttack.id, decision: input.decision })
  if (counterAttack) {
    publishSessionEvent(sessionId, 'vitals_update', { characterId: atk.attackerCharacterId })
  }
  return { phasedCombat: nextCombat, pendingAttack: nextAttack }
}

export async function resolvePlayerDamageRoll(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
  input: { rawDamage?: number; weaponId?: string; skillId?: string; skillName?: string },
): Promise<{ phasedCombat: PhasedCombatState; pendingAttack: PendingAttackReaction; finalDamage: number }> {
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')
  const isManager = canManageMesa(sessionId, user).ok

  const result = await runSessionMutation(async () => {
    const h = handouts.get(ensured.id) ?? ensured
    const c = h.phasedCombat
    if (!c?.active || !c.pendingAttack || c.pendingAttack.status !== 'ready_for_damage') {
      throw new ConflictError('Nenhum ataque liberado para rolagem de dano.')
    }
    const atk = c.pendingAttack
    if (!isManager && !sameEmail(atk.attackerEmail, user.email)) {
      throw new ForbiddenError('Apenas o jogador atacante ou o narrador pode aplicar o dano deste golpe.')
    }
    const attackerChar = getProfile(atk.attackerEmail)?.characters.find(
      (ch) => ch.id === atk.attackerCharacterId,
    )
    if (!isManager && attackerChar && attackerChar.hp.current <= 0) {
      throw new ForbiddenError('Personagem caído ou morto não pode aplicar dano.')
    }

    let computedRawDamage = 0
    if (isManager && input.rawDamage != null && Number.isFinite(input.rawDamage)) {
      computedRawDamage = Math.max(0, Math.trunc(input.rawDamage))
    } else if (attackerChar) {
      const skill = input.skillId
        ? attackerChar.createdSkills.find((sk) => sk.id === input.skillId)
        : input.skillName
          ? attackerChar.createdSkills.find((sk) => foldLookup(sk.name) === foldLookup(input.skillName))
          : undefined
      const weapon = input.weaponId
        ? attackerChar.inventory.find((it) => it.id === input.weaponId && it.status !== 'broken')
        : attackerChar.inventory.find((it) => it.category === 'weapon' && it.equipped && it.status !== 'broken')
      if (skill) {
        const rolledDie = rollDiceExpressionInt(skill.die, 6)
        const attrScore = Math.max(0, Math.floor(attackerChar.balanceStats?.[foldLookup(skill.attribute)] ?? skill.attributeMod ?? 0))
        computedRawDamage = Math.max(1, rolledDie + attrScore)
      } else if (weapon) {
        const dieExpr =
          weapon.activeGrip === 'two_hands'
            ? (weapon.damageDieTwoHands ?? weapon.damageDieOneHand ?? '1d8')
            : (weapon.damageDieOneHand ?? weapon.damageDieTwoHands ?? '1d6')
        const attrKey = foldLookup(weapon.attackAttribute || 'forca')
        const attrScore = Math.max(0, Math.floor(attackerChar.balanceStats?.[attrKey] ?? 0))
        computedRawDamage = Math.max(1, rollDiceExpressionInt(dieExpr, 6) + attrScore)
      } else {
        const strScore = Math.max(0, Math.floor(attackerChar.balanceStats?.forca ?? 0))
        computedRawDamage = Math.max(1, randomInt(1, 5) + strScore)
      }
    } else {
      computedRawDamage = randomInt(1, 7)
    }

    const rawDamage = computedRawDamage
    const finalDamage = atk.damageHalf ? computeDefendedDamage(rawDamage) : rawDamage

    const threats = [...(h.sceneThreats ?? [])]
    const tIdx = threats.findIndex((t) => t.id === atk.targetThreatId)
    let nextUndo = [...(h.undoStack ?? [])]
    if (tIdx >= 0 && finalDamage > 0) {
      const prevThreat = threats[tIdx]!
      const nextHp = Math.max(0, Math.trunc(prevThreat.hpCurrent - finalDamage))
      threats[tIdx] = { ...prevThreat, hpCurrent: nextHp }
      nextUndo = [
        {
          id: randomUUID(),
          at: now(),
          actorEmail: user.email,
          label: `Dano (${finalDamage} HP) em ${prevThreat.name}`,
          kind: 'threat_delta' as const,
          payload: {
            threatId: prevThreat.id,
            prevHp: prevThreat.hpCurrent,
            prevMana: prevThreat.manaCurrent,
          },
        },
        ...nextUndo,
      ].slice(0, 20)
    }

    const resolvedAttack: PendingAttackReaction = {
      ...atk,
      status: 'resolved',
      damageRolled: rawDamage,
      finalDamageApplied: finalDamage,
      summary: `${atk.attackerName} causou ${finalDamage} de dano${atk.damageHalf ? ` — metade inteira de ${rawDamage}` : ''} em ${atk.targetThreatName}${input.skillName ? ` usando ${input.skillName}` : ''}.`,
    }
    const nextCombat: PhasedCombatState = {
      ...c,
      pendingAttack: resolvedAttack,
      updatedAt: now(),
    }
    handouts.set(h.id, {
      ...h,
      sceneThreats: threats,
      undoStack: nextUndo,
      phasedCombat: nextCombat,
    })
    await commitSessions()
    return { phasedCombat: nextCombat, pendingAttack: resolvedAttack, finalDamage }
  })

  const wornWeaponId = result.pendingAttack.weaponId
  if (wornWeaponId && result.pendingAttack.status === 'resolved') {
    await wearCharacterWeapon(
      result.pendingAttack.attackerEmail,
      result.pendingAttack.attackerCharacterId,
      wornWeaponId,
    ).catch(() => undefined)
  }

  await recordSessionAction({
    sessionId,
    actorEmail: user.email,
    characterName: result.pendingAttack.attackerName,
    characterId: result.pendingAttack.attackerCharacterId,
    kind: 'damage',
    summary: result.pendingAttack.summary || `Dano aplicado: ${result.finalDamage}`,
  }).catch(() => undefined)
  publishSessionEvent(sessionId, 'turn_update', { attackId: result.pendingAttack.id })
  return result
}

export async function completePlayerCombatTurn(
  sessionId: string,
  user: { email: string; role: string; displayName?: string },
): Promise<{ phasedCombat: PhasedCombatState; roundCompleted: boolean; tickEvents: ConditionTickEvent[] }> {
  const ensured = await ensureHandoutForScheduledSession(sessionId)
  if (!ensured) throw new NotFoundError('Mesa não encontrada.')
  const isManager = canManageMesa(sessionId, user).ok

  let roundCompleted = false
  let nextCombatState!: PhasedCombatState
  const tickEvents: ConditionTickEvent[] = []

  await runSessionMutation(async () => {
    const h = handouts.get(ensured.id) ?? ensured
    const c = h.phasedCombat
    if (!c?.active || c.phase !== 'players_phase') {
      throw new ConflictError('A Fase dos Jogadores não está ativa neste momento.')
    }
    const activeSlot = c.playerOrder[c.activePlayerIndex]
    if (!activeSlot) throw new ConflictError('Nenhum jogador ativo neste turno.')
    if (!isManager && !sameEmail(activeSlot.email, user.email)) {
      throw new ForbiddenError(`Apenas ${activeSlot.characterName} ou o narrador pode concluir este turno.`)
    }

    const nextOrder = c.playerOrder.map((p, i) =>
      i === c.activePlayerIndex ? { ...p, done: true } : p,
    )
    const nextIdx = c.activePlayerIndex + 1

    if (nextIdx < nextOrder.length) {
      nextCombatState = {
        ...c,
        playerOrder: nextOrder,
        activePlayerIndex: nextIdx,
        pendingAttack: null,
        updatedAt: now(),
      }
      handouts.set(h.id, { ...h, phasedCombat: nextCombatState })
      await commitSessions()
    } else {
      // Último jogador concluiu: encerra Round, recarrega TODAS as reações, zera turnEconomy e volta à Fase da Ameaça
      roundCompleted = true
      const nextRound = c.round + 1
      const rechargedReactions: PhasedCombatState['threatReactions'] = {}
      for (const [tid, slot] of Object.entries(c.threatReactions)) {
        rechargedReactions[tid] = { ...slot, current: slot.max }
      }
      // Garante ameaças novas adicionadas durante o round também recarregadas
      for (const t of h.sceneThreats ?? []) {
        if (!rechargedReactions[t.id]) {
          const tier = inferEnemyReactionTier(t.threatLevel, t.hasPhase2 ? 2 : 1)
          const max = computeMaxEnemyReactions(tier, Math.max(1, nextOrder.length), t.activePhase === 2 ? 1 : 0)
          rechargedReactions[t.id] = { current: max, max, tier }
        }
      }
      nextCombatState = {
        ...c,
        round: nextRound,
        phase: 'threat_phase',
        playerOrder: nextOrder.map((p) => ({ ...p, done: false })),
        activePlayerIndex: 0,
        threatReactions: rechargedReactions,
        pendingAttack: null,
        updatedAt: now(),
      }
      handouts.set(h.id, {
        ...h,
        round: nextRound,
        turnEconomy: {},
        phasedCombat: nextCombatState,
      })
      await commitSessions()
    }
  })

  if (roundCompleted) {
    const seats = openSeats(sessionId)
    const tickRes = await advanceTurnEffects(seats, { trigger: 'end_of_turn', autoApplyDamage: true }).catch(() => ({
      changed: 0,
      events: [] as ConditionTickEvent[],
    }))
    tickEvents.push(...tickRes.events)
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: user.displayName || 'Sistema',
      kind: 'round_end',
      summary: `Round ${nextCombatState.round - 1} concluído — Reações recarregadas. Iniciando Round ${nextCombatState.round} (Fase da Ameaça).`,
    }).catch(() => undefined)
    publishSessionEvent(sessionId, 'vitals_update', { round: nextCombatState.round })
  } else {
    const nextPlayer = nextCombatState.playerOrder[nextCombatState.activePlayerIndex]
    await recordSessionAction({
      sessionId,
      actorEmail: user.email,
      characterName: user.displayName || 'Jogador',
      kind: 'turn_end',
      summary: `Round ${nextCombatState.round} · Fase dos Jogadores (${nextCombatState.activePlayerIndex + 1}/${nextCombatState.playerOrder.length}) · Vez de ${nextPlayer?.characterName ?? 'próximo jogador'}`,
    }).catch(() => undefined)
  }
  publishSessionEvent(sessionId, 'turn_update', { round: nextCombatState.round, phase: nextCombatState.phase })
  return { phasedCombat: nextCombatState, roundCompleted, tickEvents }
}
