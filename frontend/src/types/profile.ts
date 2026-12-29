export type UserProfile = {
  userId: string
  publicId?: string
  email: string
  displayName: string
  handle: string
  role: string
  memberSince: string
  avatarUrl: string | null
  bannerUrl: string | null
  badges: string[]
  preferences: {
    fiefOrigin: string | null
    narrativePreference: string | null
    bio: string | null
    visibility: 'private' | 'court' | 'open'
    notifySessions: boolean
    notifyChronicle: boolean
    courtTitle: string | null
    chronicleSlogan: string | null
    archiveFocus: string | null
    defaultRpgTitle: string | null
  }
  accountMetrics: {
    characters: number | null
    sessions: number | null
    chronicles: number | null
    totalXp: number | null
  }
  lineageStats: {
    charactersCreated: number | null
    sessionsParticipated: number | null
    hoursPlayed: number | null
    chronicleWins: number | null
    xpAccumulated: number | null
    favoriteClass: string | null
  }
  characters: ProfileCharacterSummary[]
}

export type CharacterInventoryItem = {
  id: string
  name: string
  description?: string
  category: 'weapon' | 'armor' | 'elixir' | 'food' | 'ritual' | 'material' | 'trinket' | 'other'
  rarity: 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'
  weightKg: number
  equipped?: boolean
  slot?: 'head' | 'torso' | 'hands' | 'feet' | 'rings' | 'accessory' | null
  status?: 'ok' | 'broken' | 'cooldown' | 'drop'
  statsLabel?: string
  durability?: { current: number; max: number }
  salvageReturns?: Array<{ name: string; quantity: number; sourceEntityId?: string }>
  durabilityMax?: number
  durabilityCurrent?: number
  defenseBonus?: number
  weaponType?: string | null
  gripType?: 'light' | 'one_hand' | 'versatile' | 'two_hands' | 'ranged' | null
  activeGrip?: 'one_hand' | 'two_hands' | null
  damageDieOneHand?: string | null
  damageDieTwoHands?: string | null
  attackAttribute?: string | null
  damageTags?: string[]
  linkedSkillKey?: string | null
  removesConditions?: string[]
  healHp?: number
  healMana?: number
  healBlood?: number
  bonusAttribute?: string | null
  bonusValue?: number
  charges?: number
  quantity?: number
  reservedQuantity?: number
  missionProtected?: boolean
  sourceEntityId?: string
  recipeVersion?: number
}

/** Habilidades criadas pelo jogador (ficha + uso na sessão). */
export type CreatedSkill = {
  id: string
  name: string
  die: string
  attribute: string
  attributeMod: number
  description?: string
  howItWorks: string
  readySkillKey?: string | null
  resourceName?: string | null
  maxCharges?: number
  currentCharges?: number
  /** Custo de mana/glamour ao usar na sessão (0 = sem custo). */
  manaCost?: number
  /** Custo de pontos de Sangue para disciplinas vampíricas. */
  bloodCost?: number
  /** Chave de pré-requisito no catálogo (atributo, habilidade ou ofício). */
  prerequisiteKey?: string
  /** Origem da habilidade: 'player' entra no limite oficial; 'item' e 'gm' não consomem espaço. */
  origin?: 'player' | 'item' | 'gm'
  /** Tags de condições persistentes que esta habilidade pode curar/remover. */
  removesConditions?: string[]
  /** Tipo oficial de arma vinculado à habilidade de combate (migração Valdombra 1242). */
  weaponType?: string | null
  /** Quando false, indica que não é uma habilidade de dano de arma. */
  isWeaponDamageSkill?: boolean
}

export type CraftSpecializationSelection = {
  oficioOrigemId: string
  craftKey: string
  craftName: string
  competenceKey?: string | null
  role?: 'primary' | 'secondary'
  specialtyLevel?: number
  knowledgePoints?: number
  lastMentorNpcId?: string | null
  lastMentorName?: string | null
  unlockedRecipes?: string[]
}

export type CraftDiscountGrant = {
  id: string
  family: string
  npcId?: string | null
  npcName: string
  missionTitle: string
  basePercent: number
  npcAffinity: number
  missionsCompleted: number
  grantedAt: string
}

export type CharacterIdentity = {
  faith?: string | null
  house?: string | null
  nature?: string | null
  demeanor?: string | null
  concept?: string | null
  residence?: string | null
  extraLanguage?: string | null
  sire?: string | null
  ambition?: string | null
  secretWeakness?: string | null
  sireRelation?: string | null
  craftKey?: string | null
  craftName?: string | null
  craftFamilies?: string[]
  craftSpecializations?: CraftSpecializationSelection[]
  craftDiscountGrants?: CraftDiscountGrant[]
  hunterOrderKey?: string | null
  hunterOrderName?: string | null
  socialRank?: string | null
  vampireStage?: string | null
  lineageCondition?: string | null
  bloodline?: string | null
  specialties?: Record<string, string[]>
  backgroundsNote?: string | null
  loreSummary?: string | null
  lore?: string | null
  otherSpeciesType?: string | null
  patrons: string[]
  chronicleName?: string | null
  editCounts: {
    house: number
    nature: number
    demeanor: number
    concept: number
    residence: number
  }
}

export type CharacterVitalsMeta = {
  hpDie?: string | null
  dadoHp?: string | null
  hpRoll?: number | null
  manaDie?: string | null
  dadoMana?: string | null
  manaRoll?: number | null
  caDie?: string | null
  dadoCa?: string | null
  divisorCa?: number | null
  iniciativa?: string | null
  caBaseRoll?: number | null
  caBaseBonus?: number | null
  caValue?: number | null
  draftRollToken?: string | null
  /** Após o jogador informar HP/Mana na criação, não pode alterar (só ao subir de nível). */
  locked?: boolean
}

export type CharacterLevelUpEntry = {
  level: number
  at: string
  hpGain: number
  manaGain?: number
  note?: string
}

export type CharacterWallet = {
  gold: number
  silver: number
  bronze: number
  bloodCoins: number
  sealedContracts: number
  faeFavors: number
}

export type CharacterWalletLedgerEntry = {
  id: string
  at: string
  kind: 'credit' | 'debit' | 'migration'
  coin: 'gold' | 'silver' | 'bronze' | 'bloodCoins' | 'sealedContracts' | 'faeFavors'
  amount: number
  label: string
}

export type PendingMigrationChoices = {
  needsProfessions?: boolean
  skillsMissingWeaponType?: string[]
  needsSubclass?: boolean
}

export type PendingRewards = {
  aptitudePoints: number
  attributePoints: number
  pendingPrimarySubclass: boolean
  pendingSecondarySubclass: boolean
}

export type CharacterSubclasses = {
  primary: string | null
  secondary: string | null
}

export type CharacterTurnEconomy = {
  action: boolean
  reaction: boolean
  movement: boolean
}

export type CharacterActiveEffect = {
  id: string
  itemId?: string
  conditionKey?: string
  name: string
  source?: string
  effectText?: string
  removalRule?: string
  visibility?: 'public' | 'hidden_gm' | 'private'
  persistent?: boolean
  tickTrigger?: 'start_of_turn' | 'end_of_turn' | 'none'
  rollModifier?: number | null
  recurringDamage?: number | null
  damageType?: string | null
  startedAt?: string
  pausedAt?: string | null
  remainingTurns: number | null
  durationRounds?: number | null
  endsAt: string | null
}

export type ActiveEffect = CharacterActiveEffect

export type CharacterHistoryEvent = {
  id: string
  at: string
  kind: 'creation' | 'session' | 'reward' | 'humanity' | 'condition' | 'system'
  title: string
  detail?: string
  sessionId?: string
}

export type ChurchFavor = {
  id: string
  sessionId: string
  npcId: string
  churchName: string
  levelBand: string
  difficulty: string
  objective: string
  status: 'open' | 'settled'
  createdAt: string
  operationId?: string
}

export type CharacterStudyGrant = {
  id: string
  grantKey: string
  studyId: string
  milestoneId: string
  orderKey: string
  targetLabel: string
  targetKind: 'aptitude' | 'attribute'
  targetKey: string
  beforeValue: number
  delta: number
  afterValue: number
  status: 'applied' | 'pending_review'
  reason?: string
  sessionId?: string
  approvedBy: string
  approvedAt: string
}

export type ProfileCharacterSummary = {
  id: string
  name: string
  species: string
  clan?: string
  level: number
  isPrimary?: boolean
  showOnHome?: boolean
  portraitUrl?: string | null
  hp: { current: number; max: number }
  blood?: { current: number; max: number }
  mana?: { current: number; max: number }
  will?: { current: number; max: number }
  dreamEssence?: { current: number; max: number }
  xp?: { current: number; toNext: number; total?: number }
  subclass?: string | null
  secondarySubclass?: string | null
  subclasses?: CharacterSubclasses
  claimedRewardLevels?: number[]
  unlockedSpeciesTraitTiers?: number[]
  pendingRewards?: PendingRewards
  needsRuleReview?: boolean
  ruleReviewNote?: string | null
  approval?: 'draft' | 'submitted' | 'changes' | 'approved'
  reviewNote?: string | null
  pendingUpdateRequest?: string | null
  effects?: CharacterActiveEffect[]
  history?: CharacterHistoryEvent[]
  characterClass?: string | null
  identity?: CharacterIdentity
  inventory?: CharacterInventoryItem[]
  createdSkills?: CreatedSkill[]
  carryCapacityKg?: number
  vitals?: CharacterVitalsMeta | null
  /** Atributos, habilidades, virtudes, antecedentes (bolinhas da ficha). */
  balanceStats?: Record<string, number> | null
  schemaVersion?: number
  levelUpHistory?: CharacterLevelUpEntry[]
  lastRolledLevel?: number
  wallet?: CharacterWallet
  walletLedger?: CharacterWalletLedgerEntry[]
  initialToolGranted?: boolean
  churchFavors?: ChurchFavor[]
  studyGrants?: CharacterStudyGrant[]
  pendingMigrationChoices?: PendingMigrationChoices
  activeConditions?: CharacterActiveEffect[]
  turnEconomy?: CharacterTurnEconomy
  discoveredCodexIds?: string[]
  activeTable?: {
    sessionId: string
    title: string
    status: 'scheduled' | 'open' | 'closed'
    seatMode?: 'player' | 'spectator'
  } | null
  isActiveInTable?: boolean
  sheetRevision?: number
  deceased?: boolean
  deathSessionId?: string | null
  deathDate?: string | null
  successorCharacterId?: string | null
  successorCharacterName?: string | null
  predecessorCharacterId?: string | null
  inheritanceSummary?: string | null
  clanWeaponGrantedKey?: string | null
  startingBronzeGranted?: boolean
}

export type BalanceStatsResponse =
  | { found: false }
  | { found: true; hasData: false; characterName: string }
  | {
      found: true
      hasData: true
      characterName: string
      axes: { key: string; label: string; value: number }[]
      balancePercent: number
    }
