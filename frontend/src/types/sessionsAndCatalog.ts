export type EntityKind = 'npc' | 'monster' | 'equipment' | 'consumable' | 'archive' | 'download'

export type AttributeMod = {
  attr: string
  value: number
}

export type ChronicleEntity = {
  id: string
  kind: EntityKind
  name: string
  description: string
  visibility: 'draft' | 'published'
  archiveCategory?: 'chronicles' | 'relics' | 'rituals'
  shopCategory?: 'gear' | 'consumables' | 'food' | 'materials' | 'services'
  downloadCategory?: 'rules' | 'sheets' | 'handouts'
  clan?: string
  sheetType?: string
  craftKey?: string
  craftName?: string
  bestiaryTier?: 'known' | 'classified' | 'rumors'
  /** Glossário: grimório | amuleto | relíquia | monstro */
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
  unlockedFields?: string[]
  chronicleScope?: string | null
  narratorScope?: string | null
  revealed?: string[]
  creatureStats?: { for: number; des: number; vig: number; int: number; sab: number; car: number }
  passiveTraits?: string[]
  createdAt: string
  updatedAt: string
}

export type TurnEconomySlot = {
  acao: boolean
  reacao: boolean
  movimento: boolean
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

export type GroupJournalEntry = {
  id: string
  category: 'pessoas' | 'criaturas' | 'locais' | 'pistas'
  entityId?: string
  title: string
  fieldKey?: string
  fieldLabel?: string
  content: string
  revealedAt: string
  revealedBy: string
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
  weaponType?: string | null
  hitRoll: number
  hitAttribute: string
  hitBonus: number
  hitTotal: number
  targetCa: number
  status: 'awaiting_reaction' | 'ready_for_damage' | 'negated' | 'resolved'
  reactionDecision?: 'accept' | 'dodge' | 'defend' | 'counter' | null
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
  threatReactions: Record<string, { current: number; max: number; tier: 'common' | 'elite' | 'mini_boss' | 'boss' }>
  pendingAttack: PendingAttackReaction | null
  threatAttackLogs: ThreatAttackBatchLog[]
  updatedAt: string
}

export type PartyConditionSeat = {
  characterId: string
  characterName: string
  displayName: string
  isMe: boolean
  effects: import('./profile').ActiveEffect[]
}

export type SessionHandout = {
  id: string
  title: string
  status: 'pending_close' | 'closed'
  narrativeSummary: string
  narratorWhisper?: string
  scheduledSessionId?: string
  chronicleName?: string
  npcIds: string[]
  monstersSlain: Array<{ entityId: string; name: string; statsText?: string }>
  participants: Array<{
    displayName: string
    characterName: string
    rewards: Array<{
      type: 'equipment' | 'consumable' | 'currency' | 'xp'
      label: string
      entityId?: string
      gold?: number
      silver?: number
      xp?: number
    }>
  }>
  missions: Array<{ title: string; priority: 'baixa' | 'media' | 'alta' }>
  npcMissions?: NpcMissionOffer[]
  theaterDraftText?: string
  theaterPrivateNotes?: string
  theaterPublishedText?: string
  theaterPublishedAt?: string
  initiativeRound?: CombatInitiativeRound | null
  settledThreatIds?: string[]
  sceneThreats?: SceneThreat[]
  sceneNpcs?: SceneNpc[]
  chronicleAmbience?: ChronicleAmbience
  restMode?: boolean
  round?: number
  activeTurnIndex?: number
  initiativeOrder?: string[]
  turnEconomy?: Record<string, TurnEconomySlot>
  partyTreasury?: PartyTreasuryState
  allowPlayerTreasuryTransfer?: boolean
  revealedFields?: Record<string, string[]>
  groupJournal?: GroupJournalEntry[]
  phasedCombat?: PhasedCombatState | null
  publishedToPlayers: boolean
  createdAt: string
  closedAt?: string
}

export type SceneCondition = {
  id: string
  conditionKey: string
  name: string
  effectText?: string
  removalRule?: string
  remainingTurns: number | null
  durationRounds?: number | null
  visibility?: 'public' | 'hidden_gm' | 'private'
  tickTrigger?: 'start_of_turn' | 'end_of_turn' | 'none'
  rollModifier?: number | null
  recurringDamage?: number | null
  damageType?: string | null
  startedAt: string
}

export type SessionPresence = {
  email?: string
  displayName: string
  confirmedAt: string
  isMe?: boolean
}

export type SessionSeat = {
  email?: string
  displayName: string
  characterId: string
  characterName: string
  joinedAt: string
  leftAt?: string
  mode?: 'player' | 'spectator'
  isMe?: boolean
}

export type SessionActionRecord = {
  id: string
  sessionId: string
  actorName: string
  characterName?: string
  characterId?: string
  kind: 'declaration' | 'skill' | 'damage' | 'potion' | 'turn_end' | 'round_end' | 'system'
  summary: string
  detail?: string
  createdAt: string
}

/** Metadados exibidos na ficha da mesa (tabela RPG / campanha / arco…). */
export type SessionTableMeta = {
  rpgTitle: string
  campaignName: string
  sessionLabel: string
  arcTitle: string
  missionTitle: string
  playerGroup: string
  targetDuration: string
  recommendedLevels: string
  /** 1, 1.5, 2… para numeração automática da sessão na campanha */
  sessionOrdinal?: number
}

export type SessionModality = 'online' | 'presencial'

export type EffectiveParticipantRecord = {
  id: string
  campaignId: string
  sessionId: string
  participantId: string
  participantEmail?: string
  displayName: string
  characterId: string
  characterName: string
  role: 'player' | 'spectator'
  attended: boolean
  joinedAt?: string | null
  leftAt?: string | null
}

export type ScheduledSession = {
  id: string
  title: string
  scheduledAt: string
  timeZone?: string
  chronicleName?: string
  narratorEmail?: string
  narratorName?: string
  allowCoNarrator?: boolean
  coNarratorEmails?: string[]
  mySeat?: SessionSeat | null
  myPresenceConfirmed?: boolean
  hasConfirmedPresence?: boolean
  hasUnlockedCode?: boolean
  scheduledTimeReached?: boolean
  canEnterLive?: boolean
  tableMeta?: SessionTableMeta
  /** Senha/código da mesa gerado na criação. Vazio na lista do jogador. */
  accessCode?: string
  accessCodeRotatedAt?: string
  listing?: 'public' | 'private'
  /** R37: Modalidade de jogo (independente de Acesso pública/privada). */
  modalidade?: SessionModality
  /** R37: Sessão legada que exige escolha explícita antes de operar. */
  needsModalityChoice?: boolean
  /** R39: Registrada retroativamente como sessão presencial realizada. */
  retroactivePresencial?: boolean
  /** R38: Participantes efetivos vinculados à sessão (inclui presencial sem login). */
  effectiveParticipants?: EffectiveParticipantRecord[]
  status: 'scheduled' | 'open' | 'closed'
  startedAt?: string
  endedAt?: string
  lastOpenedAt?: string
  /** Duração acumulada com a mesa aberta (ms). */
  activeDurationMs: number
  presence: SessionPresence[]
  seats: SessionSeat[]
  createdAt: string
}

export type LiveMesaSummary = {
  id: string
  title: string
  chronicleName?: string
  scheduledAt: string
  listing: 'public' | 'private'
  modalidade?: SessionModality
  needsModalityChoice?: boolean
  status: 'scheduled' | 'open' | 'closed'
  narratorName: string
  isOwner: boolean
  isCoNarrator: boolean
  allowCoNarrator: boolean
  isSeated: boolean
  hasConfirmedPresence?: boolean
  scheduledTimeReached?: boolean
  canEnterLive?: boolean
  seatedCount: number
  presenceCount: number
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
  hasPhase2?: boolean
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
  rewardDiscountFamily?: string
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
  ruleMode: 'uniform' | 'by_class'
  turnOrderMode: import('../lib/rpgRulesEngine').CombatTurnOrderMode
  entries: import('../lib/rpgRulesEngine').CombatInitiativeParticipant[]
  orderedIds: string[]
  updatedAt: string
}

export type SceneNpc = {
  id: string
  entityId: string
  name: string
  description: string
  narrativeRole?: import('../lib/rpgRulesEngine').NpcNarrativeRole
  attitude?: import('../lib/rpgRulesEngine').NpcAttitude
  combatAlignment?: import('../lib/rpgRulesEngine').NpcCombatAlignment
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

export type HandoutReward = {
  type: 'equipment' | 'consumable' | 'currency' | 'xp'
  label: string
  entityId?: string
  gold?: number
  silver?: number
  xp?: number
}

export type CreateEntityPayload = {
  kind: EntityKind
  name: string
  description?: string
  archiveCategory?: ChronicleEntity['archiveCategory']
  shopCategory?: ChronicleEntity['shopCategory']
  downloadCategory?: ChronicleEntity['downloadCategory']
  clan?: string
  sheetType?: string
  craftKey?: string
  craftName?: string
  bestiaryTier?: ChronicleEntity['bestiaryTier']
  classification?: ChronicleEntity['classification']
  creatureType?: string
  threatLevel?: ChronicleEntity['threatLevel']
  rarity?: ChronicleEntity['rarity']
  weightKg?: number
  imageUrl?: string | null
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
  consumableKind?: ChronicleEntity['consumableKind']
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
  unlockedFields?: string[]
  chronicleScope?: string | null
  narratorScope?: string | null
  creatureStats?: ChronicleEntity['creatureStats']
  passiveTraits?: string[]
}

export type PresencialRecordStatus = 'draft' | 'submitted' | 'returned' | 'confirmed'

export type PresencialInventoryAction =
  | 'espolio'
  | 'recompensa'
  | 'consumo'
  | 'perda'
  | 'desgaste'
  | 'equipamento'

export type PresencialInventoryChange = {
  id?: string
  action: PresencialInventoryAction
  itemId?: string | null
  entityId?: string | null
  itemName: string
  quantity: number
  origin: string
  justification?: string
  alreadyReflectedInFinalResources?: boolean
  durabilityDelta?: number
  equipState?: boolean
  pendingCatalogReview?: boolean
  resolvedCategory?: import('./profile').CharacterInventoryItem['category']
  resolvedRarity?: import('./profile').CharacterInventoryItem['rarity']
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
  coin: 'gold' | 'silver' | 'copper'
  amount: number
  reason: string
}

export type PresencialResourcePatch = {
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
  inventorySummary: Array<{
    id: string
    name: string
    quantity: number
    equipped: boolean
    durabilityCurrent?: number
  }>
}

export type PresencialCharacterProposal = {
  characterId: string
  participantEmail?: string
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
  participantEmail?: string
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
    xpTotal: number
    xpGain: number
    coins: { gold: number; silver: number; bronze: number }
    pendingNovelItems: string[]
    occurrences: string[]
  }
  hasVersionConflict: boolean
  currentSnapshot: PresencialCharacterSnapshot | null
}
