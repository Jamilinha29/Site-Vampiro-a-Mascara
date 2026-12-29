import { useAuthStore } from '../stores/authStore'
import { queryClient } from '../lib/queryClient'

/** Em produção na Vercel, API no mesmo host (`/api/...`). Localhost no bundle = Failed to fetch. */
function resolveApiBase(): string {
  const raw = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '')
  if (!raw) return ''
  if (import.meta.env.PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw)) {
    return ''
  }
  return raw
}

const API_BASE = resolveApiBase()
const REQUEST_TIMEOUT_MS = 15_000

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: unknown

  constructor(status: number, message: string, options?: { code?: string; details?: unknown }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = options?.code
    this.details = options?.details
  }
}

export type ReferenceEntry = {
  id: string
  kind: string
  name: string
  description: string
  className: string
  faithPath: '' | 'luz' | 'trevas'
  itemKey?: string
  groupName?: string
  status?: 'approved' | 'specialty' | 'candidate' | 'partial' | 'proposed'
  parentKey?: string
  era?: 'medieval' | 'fantasia' | 'moderna' | 'depende_epoca'
  metadata?: Record<string, unknown>
  sortOrder: number
  updatedAt?: string
}

export type CampaignRules = {
  version: number
  maxLevel: number
  subclassLevel: number
  secondarySubclassLevel?: number
  startingXp: number
  shopBudgetCopper: number
  era?: 'medieval' | 'fantasia_medieval' | 'moderna' | 'todas'
  allowEpochDependent?: boolean
  allowLevelZero?: boolean
  initiativeRule?: 'uniform' | 'by_class'
  combatTurnOrderMode?: import('../lib/rpgRulesEngine').CombatTurnOrderMode
  defaultTimeZone?: string
  clanWeaponLinks?: import('../lib/rpgRulesEngine').ClanWeaponLink[]
  enabledOptionalGroups?: string[]
  updatedAt: string
}

export type SubclassRecommendation = {
  name: string
  className: string
  type: string
  role: string
  religion: string
  focusAttributes: string[]
  focusAttributeLabels: string[]
  requirements: string
  unlockLevel: number | null
  marco: string
  specialization: string
  skills: string
  description: string
  hpDie?: string
  manaDie?: string
  caDie?: string
  initiativeBase?: string
  initiativeClass?: string
  matchedScore: number
  focused: boolean
  eligible: boolean
  religionEligible: boolean
  missingRequirements: string[]
}

export type ReferenceSyncMode = 'merge' | 'sync' | 'complement'

export type ReferenceRemovedItem = {
  id: string
  kind: string
  name: string
  className?: string
  itemKey?: string
  groupName?: string
  fromSeed?: boolean
}

export type CompendiumPayload = {
  rules: CampaignRules
  attributes: ReferenceEntry[]
  aptitudes?: ReferenceEntry[]
  abilities: ReferenceEntry[]
  readySkills?: ReferenceEntry[]
  crafts: ReferenceEntry[]
  resources: ReferenceEntry[]
  conditions: ReferenceEntry[]
  classProfiles?: import('../lib/rpgRulesEngine').ClassDiceProfile[]
  screens: Array<{
    key: string
    title: string
    route: string
    placement: string
    currentBehavior: string
    dataGroups: string
    codeRef: string
  }>
}
type BoardCard = {
  id: string
  kind: 'mystery' | 'mission' | 'place' | 'pending' | 'npc'
  title: string
  status: 'confirmed' | 'proposed' | 'pending'
  detail: string
  owner: string
  priority: 'baixa' | 'media' | 'alta'
}
type CampaignBackup = {
  profiles?: unknown[]
  sessions?: unknown[]
  handouts?: unknown[]
  wallets?: Record<string, { gold?: number; silver?: number; copper?: number }>
}
type BackupReport = {
  wrote: boolean
  profiles: number
  characters: number
  inventoryItems: number
  sessions: number
  handouts: number
  wallets: number
  gold: number
  silver: number
  copper: number
  imageReferences: number
  storageManifest?: string[]
  storageNote: string
}

type RefreshResult = { token: string | null; unauthorized: boolean }
let refreshInFlight: Promise<RefreshResult> | null = null

export async function refreshAccessToken(): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = (async (): Promise<RefreshResult> => {
    const store = useAuthStore.getState()
    const refreshToken = store.session?.refreshToken
    if (!refreshToken || !store.session) return { token: null, unauthorized: true }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        signal: controller.signal,
      })
      if (!res.ok) {
        const unauthorized = res.status === 401 || res.status === 403
        if (unauthorized) {
          store.clearSession()
          queryClient.clear()
        }
        return { token: null, unauthorized }
      }
      const body = (await res.json()) as { accessToken?: string; refreshToken?: string; expiresAt?: number }
      if (!body.accessToken) return { token: null, unauthorized: true }
      useAuthStore.getState().updateSession({
        accessToken: body.accessToken,
        refreshToken: body.refreshToken ?? refreshToken,
        expiresAt: body.expiresAt,
      })
      return { token: body.accessToken, unauthorized: false }
    } catch {
      return { token: null, unauthorized: false }
    } finally {
      clearTimeout(timeout)
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

async function request<T>(
  path: string,
  init?: RequestInit,
  retried = false,
  responseType: 'json' | 'blob' = 'json',
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const headers = new Headers(init?.headers)
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (!headers.has('X-Timezone')) {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (tz) headers.set('X-Timezone', tz)
    } catch {
      // ignora se Intl não informar fuso
    }
  }

  const access = useAuthStore.getState().session?.accessToken
  if (access) {
    headers.set('Authorization', `Bearer ${access}`)
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  const upstreamSignal = init?.signal
  const onAbort = () => controller.abort()
  if (upstreamSignal?.aborted) {
    clearTimeout(timeout)
    controller.abort()
  } else {
    upstreamSignal?.addEventListener('abort', onAbort, { once: true })
  }

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers, signal: controller.signal })
  } catch (err) {
    if (upstreamSignal?.aborted) {
      throw err
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(504, 'O servidor demorou para responder. Tente novamente em instantes.', {
        code: 'TIMEOUT',
      })
    }
    const local = !import.meta.env.PROD && (!API_BASE || /localhost|127\.0\.0\.1/.test(API_BASE))
    throw new ApiError(
      0,
      local
        ? 'A API local não respondeu. Confira se o servidor em localhost:4000 está no ar.'
        : 'Não foi possível falar com o servidor. Verifique sua conexão e tente novamente.',
      { code: 'NETWORK_ERROR' },
    )
  } finally {
    clearTimeout(timeout)
    upstreamSignal?.removeEventListener('abort', onAbort)
  }

  if (res.status === 401 && !retried && !path.startsWith('/api/v1/auth/')) {
    const latestAccess = useAuthStore.getState().session?.accessToken
    if (latestAccess && latestAccess !== access) {
      return request<T>(path, init, true, responseType, timeoutMs)
    }
    const renewed = await refreshAccessToken()
    if (renewed.token) return request<T>(path, init, true, responseType, timeoutMs)
    if (renewed.unauthorized) {
      useAuthStore.getState().clearSession()
    }
  }

  if (!res.ok) {
    const contentType = res.headers.get('content-type') ?? ''
    const body = contentType.includes('application/json')
      ? ((await res.json().catch(() => ({}))) as {
        error?: { code?: string; message?: string; details?: unknown; revision?: number }
      })
      : {}
    const fallbackMessage =
      res.status >= 500
        ? 'O servidor encontrou um erro inesperado. Tente novamente em instantes.'
        : res.status === 401
          ? 'Sua sessão expirou. Entre novamente.'
          : res.status === 403
            ? 'Você não tem permissão para realizar esta ação.'
            : res.status === 404
              ? 'Registro não encontrado.'
              : res.status === 409
                ? 'Conflito de atualização. Recarregue e tente novamente.'
                : 'Não foi possível concluir a solicitação.'
    throw new ApiError(res.status, body.error?.message ?? fallbackMessage, {
      code: body.error?.code,
      details: body.error?.details ?? (body.error?.revision !== undefined ? { revision: body.error.revision } : undefined),
    })
  }
  if (res.status === 204) return undefined as T
  const contentType = res.headers.get('content-type') ?? ''
  if (responseType === 'blob') {
    if (!contentType.includes('application/pdf')) {
      throw new ApiError(502, 'O servidor não retornou um PDF válido.', { code: 'INVALID_RESPONSE' })
    }
    return (await res.blob()) as T
  }
  if (!contentType.includes('application/json')) {
    throw new ApiError(502, 'Resposta inesperada do servidor.', { code: 'INVALID_RESPONSE' })
  }
  const parsed = (await res.json()) as T & {
    error?: { code?: string; message?: string; details?: unknown }
  }
  if (res.status === 202 && parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error?.message) {
    throw new ApiError(202, parsed.error.message, {
      code: parsed.error.code,
      details: parsed.error.details,
    })
  }
  return parsed
}

function targetIdentifierPayload(target: string) {
  const clean = target.trim()
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean) ? { email: clean } : { playerId: clean }
}

export const api = {
  getActiveWallet: (characterId?: string) =>
    request<{ gold: number; silver: number; copper: number; characterId?: string | null; characterName?: string | null }>(
      `/api/v1/wallets/active${characterId ? `?characterId=${encodeURIComponent(characterId)}` : ''}`,
    ),
  getWalletLedger: () =>
    request<Array<{ id: string; kind: 'credit' | 'debit'; label: string; amount: string; at: string }>>(
      '/api/v1/wallets/ledger',
    ),
  getShopStock: (
    entityId: string,
    opts?: { characterId?: string; sessionId?: string; quantity?: number },
  ) => {
    const qs = new URLSearchParams()
    if (opts?.characterId) qs.set('characterId', opts.characterId)
    if (opts?.sessionId) qs.set('sessionId', opts.sessionId)
    if (opts?.quantity && opts.quantity > 0) qs.set('quantity', String(Math.floor(opts.quantity)))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<{
      remaining: number | null
      stockInitial?: number | null
      maxQuantity?: number
      ownedByYou: number
      accountPurchasedTotal?: number
      requiredLevel?: number
      consultationOnly?: boolean
      priceText?: string | null
      openSeatCount?: number
      openSessionId?: string | null
      openSessionTitle?: string | null
      seatedCharacterId?: string | null
      seatedCharacterName?: string | null
      seatedCharacterLevel?: number | null
      restMode?: boolean
      discountPercent?: number
      discountCraftName?: string | null
      discountFamily?: string | null
      discountSourceNpcName?: string | null
      discountSourceMissionTitle?: string | null
      discountBasePercent?: number
      discountAffinityLevel?: number
      discountAffinityBonus?: number
      discountMasteryLevel?: number
      discountMasteryBonus?: number
      discountedPriceGold?: number
      discountedPriceSilver?: number
      discountedPriceCopper?: number
      quotedQuantity?: number
      quotedTotalGold?: number
      quotedTotalSilver?: number
      quotedTotalCopper?: number
      commerceBlockedReason?: string | null
    }>(`/api/v1/wallets/shop-stock/${encodeURIComponent(entityId)}${suffix}`)
  },
  buyShopItem: (body: { entityId: string; characterId?: string; sessionId?: string; quantity?: number; operationId?: string }) =>
    request<{
      remaining: number | null
      ownedByYou: number
      accountPurchasedTotal?: number
      itemName: string
      replayed?: boolean
      discountPercent?: number
      discountCraftName?: string | null
      discountSourceNpcName?: string | null
      discountBasePercent?: number
      discountAffinityBonus?: number
      discountMasteryBonus?: number
      chargedGold?: number
      chargedSilver?: number
      chargedCopper?: number
    }>('/api/v1/wallets/shop/buy', {
      method: 'POST',
      body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }),
    }),
  getUnreadNotificationCount: () => request<{ count: number }>('/api/v1/notifications/unread-count'),
  getNotifications: () => request<import('../types/notifications').AppNotification[]>('/api/v1/notifications'),
  markNotificationsRead: (body: { ids?: string[]; all?: boolean }) =>
    request<{ count: number }>('/api/v1/notifications/mark-read', { method: 'POST', body: JSON.stringify(body) }),
  adminDownloadBackup: () => request<CampaignBackup>('/api/v1/admin/chronicle/backup'),
  adminDrillBackup: (backup: unknown) =>
    request<BackupReport>('/api/v1/admin/chronicle/backup/drill', { method: 'POST', body: JSON.stringify(backup) }),
  adminRestoreBackup: (backup: unknown) =>
    request<BackupReport>('/api/v1/admin/chronicle/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ confirm: 'restaurar-copia', backup }),
    }),
  adminListBoard: () => request<BoardCard[]>('/api/v1/admin/chronicle/board'),
  adminAddBoardCard: (body: Omit<BoardCard, 'id'>) =>
    request<BoardCard>('/api/v1/admin/chronicle/board', { method: 'POST', body: JSON.stringify(body) }),
  adminRemoveBoardCard: (id: string) =>
    request<{ ok: true }>(`/api/v1/admin/chronicle/board/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminGetRules: () => request<CampaignRules>('/api/v1/admin/chronicle/rules'),
  adminValidateStorage: (paths?: string[]) =>
    request<{ total: number; reachable: number; needsManualCheck: number; missing: string[]; note: string }>(
      '/api/v1/admin/chronicle/backup/validate-storage',
      { method: 'POST', body: JSON.stringify(paths?.length ? { paths } : {}) },
    ),
  adminSessionOperations: (sessionId: string) =>
    request<Array<{ id: string; at: string; kind: string; summary: string; email: string }>>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/operations`,
    ),
  adminImportEntities: (
    rows: unknown[],
    opts?: { fieldMap?: Record<string, string>; preview?: boolean; mode?: 'complement' | 'update' | 'sync' | 'skip' },
  ) =>
    request<
      | {
          preview: true
          mode?: 'complement' | 'update' | 'sync' | 'skip'
          create: number
          completed?: number
          kept?: number
          duplicate: number
          removed?: number
          rejected: number
          rejections: Array<{ line: number; message: string }>
        }
      | { imported: number; completed?: number; kept?: number; skipped: number; removed?: number }
    >(`/api/v1/admin/chronicle/entities/import${opts?.preview ? '?preview=1' : ''}`, {
      method: 'POST',
      body: JSON.stringify(
        opts?.fieldMap || opts?.mode
          ? { rows, ...(opts.fieldMap ? { fieldMap: opts.fieldMap } : {}), ...(opts.mode ? { mode: opts.mode } : {}) }
          : rows,
      ),
    }),
  adminSaveRules: (body: {
    expectedVersion?: number
    maxLevel: number
    subclassLevel: number
    secondarySubclassLevel?: number
    startingXp?: number
    shopBudgetCopper?: number
    era?: 'medieval' | 'fantasia_medieval' | 'moderna' | 'todas'
    allowEpochDependent?: boolean
    allowLevelZero?: boolean
    initiativeRule?: 'uniform' | 'by_class'
    combatTurnOrderMode?: import('../lib/rpgRulesEngine').CombatTurnOrderMode
    defaultTimeZone?: string
    clanWeaponLinks?: import('../lib/rpgRulesEngine').ClanWeaponLink[]
    enabledOptionalGroups?: string[]
    decision: 'keep-existing' | 'mark-review'
  }) =>
    request<{ rules: CampaignRules; affected: Array<{ name: string; reason: string }> }>('/api/v1/admin/chronicle/rules', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminPreviewLegacyClanWeapons: () =>
    request<{
      activeLinksCount: number
      candidates: Array<{
        email: string
        ownerName: string
        characterId: string
        characterName: string
        clan: string
        weaponEntityId: string
        weaponName: string
        alreadyGranted: boolean
        hasMatchingCopyInInventory: boolean
      }>
    }>('/api/v1/admin/chronicle/clan-weapons/legacy-preview'),
  adminGrantLegacyClanWeapons: (characterIds: string[]) =>
    request<{
      granted: Array<{ characterId: string; characterName: string; weaponName: string }>
      skipped: Array<{ characterId: string; reason: string }>
    }>('/api/v1/admin/chronicle/clan-weapons/legacy-grant', {
      method: 'POST',
      body: JSON.stringify({ characterIds }),
    }),
  adminListSecrets: () =>
    request<Array<{ id: string; sessionId: string; entityId: string; audienceEmail: string | null; text: string }>>(
      '/api/v1/admin/chronicle/secrets',
    ),
  adminAddSecret: (body: { sessionId: string; entityId: string; audienceEmail?: string | null; text: string }) =>
    request<{ id: string }>('/api/v1/admin/chronicle/secrets', { method: 'POST', body: JSON.stringify(body) }),
  adminAdvanceTurn: (
    sessionId: string,
    body?: {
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
  ) =>
    request<{
      changed: number
      round: number
      activeTurnIndex: number
      tickEvents?: Array<{
        targetType: 'character' | 'threat' | 'npc'
        targetId: string
        targetName: string
        conditionKey: string
        conditionName: string
        visibility: 'public' | 'hidden_gm'
        action: 'tick' | 'expired' | 'damage'
        remainingTurns: number | null
        damageApplied?: number
        damageType?: string | null
      }>
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/advance-turn`, {
      method: 'POST',
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  adminSetTurnEconomy: (
    sessionId: string,
    body: { actorLabel: string; acao?: boolean; reacao?: boolean; movimento?: boolean },
  ) =>
    request<{
      actorKey: string
      slot: import('../types/sessionsAndCatalog').TurnEconomySlot
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/turn-economy`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminActivateThreatPhase2: (
    sessionId: string,
    threatId: string,
    body?: {
      restoreHp?: number
      phase2Name?: string
      phase2Abilities?: string[]
      phase2Resistances?: string
    },
  ) =>
    request<{
      threat: import('../types/sessionsAndCatalog').SceneThreat
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/threats/${encodeURIComponent(threatId)}/phase-2`,
      {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    ),
  adminCloseEncounter: (
    sessionId: string,
    body: {
      threatIds?: string[]
      multiplierKey?:
        | 'padrao'
        | 'grupo_pequeno'
        | 'grupo_organizado'
        | 'horda'
        | 'horda_grande'
        | 'comandante'
        | 'mini_boss'
        | 'boss'
        | 'calamidade'
      playerCharacterIds?: string[]
      lootAssignments?: Array<{ label: string; target: string }>
      clearDefeatedThreats?: boolean
      closeWithoutXp?: boolean
      operationId?: string
    },
  ) =>
    request<{
      xp: {
        xpBase: number
        bonusPercent: number
        multiplierLabel: string
        xpTotal: number
        xpPerPlayer: number
      }
      defeated: Array<{ id: string; entityId: string; name: string }>
      awardedPlayers: Array<{
        characterId: string
        characterName: string
        displayName: string
        xpAwarded: number
        previousLevel: number
        newLevel: number
        leveledUp: boolean
      }>
      deliveredLoot: Array<{ label: string; destination: string }>
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/close-encounter`, {
      method: 'POST',
      body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }),
    }),
  adminRollMesaInitiative: (
    sessionId: string,
    body?: { mode?: 'uniform' | 'by_class' },
  ) =>
    request<{
      mode: 'uniform' | 'by_class'
      entries: Array<{
        id: string
        kind: 'pc' | 'threat'
        label: string
        subtitle: string
        roll: number
        modifier: number
        total: number
        formula: string
        raciocinio: number
        destreza: number
      }>
      initiativeOrder: string[]
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/roll-initiative`, {
      method: 'POST',
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  adminGrantCraftIncome: (
    sessionId: string,
    body?: { characterId?: string; operationId?: string },
  ) =>
    request<{
      credited: Array<{
        characterId: string
        characterName: string
        displayName: string
        family: string
        amount: number
        coin: 'copper' | 'silver'
        label: string
      }>
      skipped: Array<{ characterId: string; characterName: string; reason: string }>
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/grant-craft-income`, {
      method: 'POST',
      body: JSON.stringify({ ...body, operationId: body?.operationId ?? crypto.randomUUID() }),
    }),
  adminTriggerSessionRest: (
    sessionId: string,
    body: {
      mode: 'short' | 'long' | 'between_acts'
      shortRestPercent?: number
      consumeSupplies?: boolean
      creditCraftIncome?: boolean
      characterIds?: string[]
      operationId?: string
    },
  ) =>
    request<{
      mode: 'short' | 'long' | 'between_acts'
      results: Array<{
        characterId: string
        characterName: string
        displayName: string
        hpGain: number
        manaGain: number
        willGain: number
        clearedConditions: number
        consumedSupplies: string[]
        missingSupplies: string[]
        craftIncome?: { family: string; amount: number; coin: 'copper' | 'silver'; label: string } | null
      }>
      supplyAlerts: string[]
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/rest`, {
      method: 'POST',
      body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }),
    }),
  adminTrainWithMentor: (
    sessionId: string,
    body: {
      characterId: string
      craftKey?: string
      mentorNpcId?: string | null
      mentorName: string
      action: 'knowledge' | 'level_up' | 'unlock_recipe'
      knowledgeDelta?: number
      recipeKey?: string
      recipeName?: string
      costCoin?: 'gold' | 'silver' | 'copper'
      costAmount?: number
    },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      specialization: import('../types/profile').CraftSpecializationSelection
      summary: string
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/mentor-training`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminRevealEntityField: (
    sessionId: string,
    body: {
      entityId: string
      fieldKey:
        | 'secretNote'
        | 'hiddenAffiliation'
        | 'narratorNotes'
        | 'signs'
        | 'weaknesses'
        | 'resistances'
        | 'phase2'
      reveal: boolean
      customContent?: string
    },
  ) =>
    request<{
      entityId: string
      fieldKey: string
      revealed: boolean
      journalEntry: import('../types/sessionsAndCatalog').GroupJournalEntry | null
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/reveal-field`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminAddGroupJournalEntry: (
    sessionId: string,
    body: {
      category: 'pessoas' | 'criaturas' | 'locais' | 'pistas'
      title: string
      content: string
      entityId?: string
    },
  ) =>
    request<{
      entry: import('../types/sessionsAndCatalog').GroupJournalEntry
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/journal`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminAdjustPartyTreasury: (
    sessionId: string,
    body: {
      currencyDeltas?: Partial<Record<'gold' | 'silver' | 'copper' | 'bloodCoins' | 'sealedContracts', number>>
      issueSealedContracts?: {
        toCharacterId: string
        amount: number
      }
      createContract?: {
        characterId: string
        npcName: string
        npcType: string
        contractType: string
        description: string
      }
      note?: string
    },
  ) =>
    request<{
      treasury: import('../types/sessionsAndCatalog').PartyTreasuryState
      handout: import('../types/sessionsAndCatalog').SessionHandout
      summary: string
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/treasury/adjust`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminTransferTreasury: (
    sessionId: string,
    body: {
      direction: 'treasury_to_player' | 'player_to_treasury' | 'player_to_player'
      fromCharacterId?: string
      toCharacterId?: string
      coin?: 'gold' | 'silver' | 'copper' | 'bloodCoins' | 'sealedContracts'
      amount?: number
      itemId?: string
      note?: string
    },
  ) =>
    request<{
      summary: string
      treasury?: import('../types/sessionsAndCatalog').PartyTreasuryState
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/treasury/transfer`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminListUndoStack: (sessionId: string) =>
    request<Array<{ id: string; at: string; label: string; kind: string }>>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/undo-stack`,
    ),
  adminUndoLastMesaAction: (sessionId: string) =>
    request<{
      undone: { id: string; label: string; kind: string; at: string } | null
      remaining: number
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/undo`, {
      method: 'POST',
    }),
  adminListRestorePoints: () =>
    request<
      Array<{
        id: string
        name: string
        createdAt: string
        operatorEmail: string
        schemaVersion?: string
        economicCoherent?: boolean
        counts: {
          profiles: number
          characters: number
          sessions: number
          wallets: number
          shopSoldUnits?: number
          workshopOrders?: number
        }
        coverage?: {
          included: readonly string[]
          excluded: readonly string[]
        }
      }>
    >('/api/v1/admin/chronicle/restore-points'),
  adminCreateRestorePoint: (name: string) =>
    request<{
      id: string
      name: string
      createdAt: string
      operatorEmail: string
      schemaVersion?: string
      economicCoherent?: boolean
      counts: {
        profiles: number
        characters: number
        sessions: number
        wallets: number
        shopSoldUnits?: number
        workshopOrders?: number
      }
      coverage?: {
        included: readonly string[]
        excluded: readonly string[]
      }
    }>('/api/v1/admin/chronicle/restore-points', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  adminRestoreVisualPoint: (id: string) =>
    request<{
      id: string
      name: string
      profiles: number
      characters: number
      sessions: number
      wallets: number
      workshopOrders?: number
      shopRestored?: boolean
    }>(`/api/v1/admin/chronicle/restore-points/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),
  adminDeleteRestorePoint: (id: string) =>
    request<{ ok: boolean }>(`/api/v1/admin/chronicle/restore-points/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  adminMigrateLegacyCharacters: () =>
    request<{
      schemaVersion: number
      totalScanned: number
      updated: number
      draftsUpdated: number
      alreadyUpToDate: number
      errors: number
    }>('/api/v1/admin/chronicle/migrate-legacy-characters', {
      method: 'POST',
    }),
  resolveCharacterMigration: (
    characterId: string,
    body: {
      craftFamilies?: string[]
      craftSpecializations?: import('../types/profile').CraftSpecializationSelection[]
      skillWeaponTypes?: Array<{
        skillId: string
        weaponType: string | null
        isWeaponDamageSkill?: boolean
      }>
      subclass?: string | null
    },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      initialToolAdded: string | null
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/resolve-migration`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  spendCharacterPendingReward: (
    characterId: string,
    body:
      | { kind: 'attribute'; attributeKey: string }
      | { kind: 'aptitude'; aptitudeKey: string }
      | { kind: 'primary_subclass'; subclass: string }
      | { kind: 'secondary_subclass'; subclass: string },
  ) =>
    request<import('../types/profile').ProfileCharacterSummary>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/spend-reward`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    ),
  removeCharacterCondition: (
    characterId: string,
    body: {
      conditionId?: string
      conditionKey?: string
      method: 'consumable' | 'scene_physical'
      itemId?: string
    },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      removed: import('../types/profile').ActiveEffect[]
      removedBy: string
      consumedItemName: string | null
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/remove-condition`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminStartPhasedCombat: (
    sessionId: string,
    body?: { initialPhase?: 'threat_phase' | 'players_phase'; customReactionOverrides?: Record<string, number> },
  ) =>
    request<{
      handout: import('../types/sessionsAndCatalog').SessionHandout
      phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/combat/start`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  adminStopPhasedCombat: (sessionId: string) =>
    request<{ handout: import('../types/sessionsAndCatalog').SessionHandout }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/combat/stop`,
      { method: 'POST' },
    ),
  adminAdjustThreatReactions: (
    sessionId: string,
    body: { threatId: string; max?: number; current?: number },
  ) =>
    request<{ phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/combat/reactions`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  adminThreatAttack: (
    sessionId: string,
    body: {
      threatId: string
      mode: 'single' | 'area'
      targetCharacterIds?: string[]
      attackLabel?: string
      attackRoll?: number
      attackBonus?: number
      damageBase: number
      applyDamageNow?: boolean
    },
  ) =>
    request<{
      phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState
      batch: import('../types/sessionsAndCatalog').ThreatAttackBatchLog
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/combat/threat-attack`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminEndThreatPhase: (sessionId: string) =>
    request<{ phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/combat/end-threat-phase`,
      { method: 'POST' },
    ),
  adminResolveEnemyReaction: (
    sessionId: string,
    body: {
      decision: 'accept' | 'dodge' | 'defend' | 'counter'
      reactionRoll?: number
      reactionBonus?: number
      autoSuccess?: boolean
      counterDamage?: number
      counterMitigation?: 'negate' | 'half'
    },
  ) =>
    request<{
      phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState
      pendingAttack: import('../types/sessionsAndCatalog').PendingAttackReaction
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/combat/resolve-reaction`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminNpcCareOptions: (
    sessionId: string,
    query?: { characterId?: string; npcId?: string; careType?: 'baixa' | 'media' | 'completa' | 'gratis'; conditionIds?: string[] },
  ) => {
    const q = new URLSearchParams()
    if (query?.characterId) q.set('characterId', query.characterId)
    if (query?.npcId) q.set('npcId', query.npcId)
    if (query?.careType) q.set('careType', query.careType)
    if (query?.conditionIds?.length) q.set('conditionIds', query.conditionIds.join(','))
    const suffix = q.toString() ? `?${q.toString()}` : ''
    return request<{
      carers: Array<{
        id: string
        name: string
        specialty: string
        churchName: string | null
        conditions: string[]
        tariffs: Record<'baixa' | 'media' | 'completa', { coin: 'gold' | 'silver' | 'copper'; amount: number } | null>
      }>
      quote: {
        quoteVersion: string
        hpBefore: number
        hpAfter: number
        healBy: number
        level: number
        coin: 'gold' | 'silver' | 'copper' | null
        amount: number
        churchName: string | null
        removed: Array<{ id: string; name: string }>
        kept: Array<{ id: string; name: string }>
        favorDifficulty: string | null
      } | null
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/npc-care/options${suffix}`)
  },
  adminApplyNpcCare: (
    sessionId: string,
    body: {
      characterId: string
      npcId: string
      careType: 'baixa' | 'media' | 'completa' | 'gratis'
      conditionIds?: string[]
      quoteVersion: string
      operationId?: string
    },
  ) =>
    request<{
      characterId: string
      removed: import('../types/profile').ActiveEffect[]
      removedBy: string
      feeLabel: string | null
      hpCurrent: number
      hpMax: number
      favor: import('../types/profile').ChurchFavor | null
      replayed?: boolean
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/npc-care`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminSettleChurchFavor: (sessionId: string, favorId: string, characterId: string) =>
    request<{ favor: import('../types/profile').ChurchFavor }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/npc-care/favors/${encodeURIComponent(favorId)}/settle`,
      { method: 'POST', body: JSON.stringify({ characterId }) },
    ),
  playerSubmitAttackRoll: (
    sessionId: string,
    body: {
      targetThreatId: string
      weaponId?: string
      skillId?: string
      weaponName?: string
      weaponType?: string | null
      hitRoll?: number
      hitAttribute?: string
      hitBonus?: number
    },
  ) =>
    request<{
      phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState
      pendingAttack: import('../types/sessionsAndCatalog').PendingAttackReaction
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/combat/attack-roll`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  playerRollCombatDamage: (sessionId: string, body: { rawDamage?: number; weaponId?: string; skillId?: string; skillName?: string }) =>
    request<{
      phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState
      pendingAttack: import('../types/sessionsAndCatalog').PendingAttackReaction
      finalDamage: number
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/combat/roll-damage`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  playerEndCombatTurn: (sessionId: string) =>
    request<{
      phasedCombat: import('../types/sessionsAndCatalog').PhasedCombatState
      roundCompleted: boolean
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/combat/end-player-turn`, {
      method: 'POST',
    }),
  playerTreatAlly: (
    sessionId: string,
    body: {
      targetCharacterId: string
      conditionId?: string
      conditionKey?: string
      method: 'ally_skill' | 'consumable'
      skillId?: string
      itemId?: string
    },
  ) =>
    request<{
      targetCharacterId: string
      removed: import('../types/profile').ActiveEffect[]
      removedBy: string
      usedSkillName: string | null
      consumedItemName: string | null
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/treat-ally`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminListSeatedConditions: (sessionId: string) =>
    request<
      Array<{
        characterId: string
        characterName: string
        displayName: string
        species: string
        hp: { current: number; max: number } | null
        effects: import('../types/profile').ActiveEffect[]
      }>
    >(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/seated-conditions`),
  adminApplySceneCondition: (
    sessionId: string,
    body: {
      targetType: 'character' | 'threat' | 'npc'
      targetId: string
      conditionKey: string
      name?: string
      effectText?: string
      removalRule?: string
      visibility?: 'public' | 'private' | 'hidden_gm'
      tickTrigger?: 'start_of_turn' | 'end_of_turn' | 'none'
      rollModifier?: number | null
      recurringDamage?: number | null
      damageType?: string | null
      remainingTurns?: number | null
      durationRounds?: number | null
      durationMinutes?: number | null
    },
  ) =>
    request<{
      targetType: 'character' | 'threat' | 'npc'
      effect: import('../types/sessionsAndCatalog').SceneCondition | import('../types/profile').ActiveEffect
      handout?: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/conditions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminRemoveSceneCondition: (
    sessionId: string,
    effectId: string,
    targetType: 'character' | 'threat' | 'npc',
    targetId: string,
  ) =>
    request<{ removed: boolean; handout?: import('../types/sessionsAndCatalog').SessionHandout }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/conditions/${encodeURIComponent(effectId)}?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`,
      { method: 'DELETE' },
    ),
  getSavedFilters: () =>
    request<{
      shopCategory?: 'gear' | 'consumables' | 'food' | 'materials' | 'services'
      shopQuery?: string
      archiveQuery?: string
      archiveRarity?: string
      savedGrimoireIds?: string[]
    }>('/api/v1/me/filters'),
  saveFilters: (body: {
    shopCategory?: 'gear' | 'consumables' | 'food' | 'materials' | 'services'
    shopQuery?: string
    archiveQuery?: string
    archiveRarity?: string
    savedGrimoireIds?: string[]
  }) => request<Record<string, unknown>>('/api/v1/me/filters', { method: 'PUT', body: JSON.stringify(body) }),
  logout: (scope: 'local' | 'global' = 'local') =>
    request<{ ok: true }>('/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    }),
  exportMyData: (opts?: { allOperations?: boolean; operationsOffset?: number; operationsLimit?: number }) => {
    const params = new URLSearchParams()
    if (opts?.allOperations) params.set('allOperations', '1')
    if (typeof opts?.operationsOffset === 'number') params.set('operationsOffset', String(opts.operationsOffset))
    if (typeof opts?.operationsLimit === 'number') params.set('operationsLimit', String(opts.operationsLimit))
    const qs = params.toString()
    return request<Record<string, unknown>>(`/api/v1/me/export${qs ? `?${qs}` : ''}`)
  },
  deleteMyAccount: () =>
    request<{ ok: true; deletedAt: string }>('/api/v1/me/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirm: 'excluir-minha-conta' }),
    }),
  adminListCharacterReviews: () =>
    request<
      Array<{
        email?: string
        playerId: string
        displayName: string
        characterId: string
        name: string
        species?: string
        portraitUrl?: string | null
        level: number
        clan: string | null
        characterClass?: string | null
        subclass?: string | null
        secondarySubclass?: string | null
        xp?: { current: number; toNext: number; total?: number }
        hp?: { current: number; max: number }
        vitals?: import('../types/profile').CharacterVitalsMeta | null
        mana?: { current: number; max: number } | null
        blood?: { current: number; max: number } | null
        will?: { current: number; max: number } | null
        dreamEssence?: { current: number; max: number } | null
        balanceStats?: Record<string, number>
        specialties?: Record<string, string[]>
        createdSkills?: import('../types/profile').CreatedSkill[]
        inventory?: import('../types/profile').CharacterInventoryItem[]
        craftSpecializations?: import('../types/profile').CraftSpecializationSelection[]
        craftName?: string | null
        effects?: import('../types/profile').CharacterActiveEffect[]
        identity?: import('../types/profile').CharacterIdentity | null
        unlockedSpeciesTraitTiers?: number[]
        churchFavors?: import('../types/profile').ChurchFavor[]
        wallet?: {
          gold: number
          silver: number
          copper: number
          bronze?: number
          bloodCoins?: number
          sealedContracts?: number
          faeFavors?: number
        }
        isActiveInTable?: boolean
        activeTableTitle?: string | null
        activeTableSessionId?: string | null
        needsRuleReview?: boolean
        ruleReviewNote?: string | null
        sheetRevision?: number
        deceased?: boolean
        deathSessionId?: string | null
        deathDate?: string | null
        successorCharacterName?: string | null
        inheritanceSummary?: string | null
        approval?: 'draft' | 'submitted' | 'changes' | 'approved'
        reviewNote: string | null
        pendingUpdateRequest?: string | null
      }>
    >('/api/v1/admin/chronicle/character-reviews'),
  adminListCharacterRevisions: (email: string, characterId: string) =>
    request<
      Array<{
        id: string
        characterId: string
        profileEmail: string
        revision: number
        reason: string
        actorEmail: string
        createdAt: string
        snapshot: { level?: number; name?: string; sheetRevision?: number }
      }>
    >(
      `/api/v1/admin/chronicle/characters/${encodeURIComponent(email)}/${encodeURIComponent(characterId)}/revisions`,
    ),
  adminRestoreCharacterRevision: (
    email: string,
    characterId: string,
    body: { revisionId: string; dryRun?: boolean; confirm?: 'restaurar-revisao' },
  ) =>
    request(
      `/api/v1/admin/chronicle/characters/${encodeURIComponent(email)}/${encodeURIComponent(characterId)}/restore-revision`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminReviewCharacter: (
    playerRef: string,
    characterId: string,
    body: { status: 'approved' | 'changes'; note?: string },
  ) =>
    request<import('../types/profile').ProfileCharacterSummary>(
      `/api/v1/admin/chronicle/characters/${encodeURIComponent(playerRef)}/${encodeURIComponent(characterId)}/review`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminApplySheetUpdate: (
    playerRef: string,
    characterId: string,
    body: {
      operationId?: string
      expectedRevision?: number
      xpGain?: number
      level?: number
      subclass?: string | null
      secondarySubclass?: string | null
      attributes?: Record<string, number>
      aptitudes?: Record<string, number>
      specialties?: Record<string, string[]>
      virtues?: Record<string, number>
      humanity?: number
      backgrounds?: Record<string, number>
      craftEvolutions?: Array<{
        craftKey?: string
        craftName?: string
        targetLevel?: number
        knowledgeDelta?: number
        unlockRecipeKey?: string
        unlockRecipeName?: string
        mentorName?: string
      }>
      skillAdditions?: Array<{
        name: string
        die: string
        attribute: string
        attributeMod: number
        howItWorks: string
        description?: string
        resourceName?: string | null
        maxCharges?: number
        currentCharges?: number
        manaCost?: number
        bloodCost?: number
        origin?: 'player' | 'item' | 'gm'
      }>
      skillUpdates?: Array<{
        id: string
        name?: string
        die?: string
        attribute?: string
        attributeMod?: number
        howItWorks?: string
        description?: string
        resourceName?: string | null
        maxCharges?: number
        currentCharges?: number
      }>
      skillRemovals?: string[]
      inventoryAdditions?: Array<{
        entityId?: string
        name: string
        description?: string
        category?: import('../types/profile').CharacterInventoryItem['category']
        rarity?: import('../types/profile').CharacterInventoryItem['rarity']
        weightKg?: number
        quantity?: number
        statsLabel?: string
        equipped?: boolean
        durabilityCurrent?: number
        durabilityMax?: number
      }>
      inventoryUpdates?: Array<{
        itemId: string
        equipped?: boolean
        quantity?: number
        durabilityCurrent?: number
        durabilityMax?: number
        status?: import('../types/profile').CharacterInventoryItem['status']
      }>
      inventoryRemovals?: Array<{ itemId: string; quantity?: number }>
      currencyAdjustments?: Array<{
        coin: 'gold' | 'silver' | 'copper'
        action: 'credit' | 'debit'
        amount: number
        reason?: string
      }>
      vitals?: {
        hpCurrent?: number
        hpMax?: number
        caValue?: number
        manaCurrent?: number
        manaMax?: number
        bloodCurrent?: number
        bloodMax?: number
        willCurrent?: number
        willMax?: number
        dreamEssenceCurrent?: number
        dreamEssenceMax?: number
      }
      conditions?: Array<{
        action: 'add' | 'remove'
        name: string
        conditionId?: string
        effectText?: string
        remainingTurns?: number | null
      }>
      identityUpdates?: {
        faith?: string | null
        socialRank?: string | null
        house?: string | null
        sire?: string | null
        residence?: string | null
        ambition?: string | null
        secretWeakness?: string | null
        sireRelation?: string | null
        loreSummary?: string | null
        lore?: string | null
        backgroundsNote?: string | null
      }
      unlockedSpeciesTraitTiers?: number[]
      favorAdditions?: Array<{
        churchName: string
        objective: string
        difficulty?: string
        levelBand?: string
      }>
      favorUpdates?: Array<{ id: string; status: 'open' | 'settled' }>
      favorRemovals?: string[]
      craftDiscountGrants?: Array<{
        id?: string
        family: string
        npcId?: string | null
        npcName: string
        missionTitle?: string
        basePercent?: number
        npcAffinity?: number
      }>
      craftDiscountGrantRemovals?: string[]
      note?: string
    },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      summary: string[]
      wallet: {
        gold: number
        silver: number
        copper: number
        bronze?: number
        bloodCoins?: number
        sealedContracts?: number
        faeFavors?: number
      }
    }>(
      `/api/v1/admin/chronicle/characters/${encodeURIComponent(playerRef)}/${encodeURIComponent(characterId)}/apply-sheet-update`,
      {
        method: 'POST',
        body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }),
      },
    ),
  adminListNotices: () =>
    request<Array<{ id: string; title: string; message: string; createdAt: string }>>('/api/v1/notifications/sent'),
  adminSendNotice: (body: { title: string; message: string }) =>
    request<{ id: string; title: string; message: string; createdAt: string }>('/api/v1/notifications/send', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  joinSessionByCode: (code: string) =>
    request<{
      sessionId: string
      title?: string
      scheduledAt?: string
      status?: 'scheduled' | 'open' | 'closed'
      listing?: 'public' | 'private'
      modalidade?: 'online' | 'presencial'
      hasConfirmedPresence?: boolean
      hasUnlockedCode?: boolean
      scheduledTimeReached?: boolean
      canEnterLive?: boolean
      mySeat?: { characterId: string; characterName: string; joinedAt: string } | null
    }>('/api/v1/sessions/join-by-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  getCatalogClans: () =>
    request<
      Array<{
        id: string
        name: string
        slug: string
        groupName?: string
        description?: string
        metadata?: Record<string, unknown>
      }>
    >('/api/v1/catalog/clans'),
  getCatalogProgression: () =>
    request<{
      minLevel: number
      maxLevel: number
      subclassLevel: number
      secondarySubclassLevel: number
      startingXp: number
      vitalsPerLevel: number
      rules: CampaignRules
    }>('/api/v1/catalog/progression'),
  getCompendium: (opts?: { includeProposed?: boolean }) =>
    request<CompendiumPayload>(`/api/v1/catalog/compendium${opts?.includeProposed ? '?includeProposed=1' : ''}`),
  listReferenceCatalog: (kind: string, opts?: { includeProposed?: boolean; group?: string }) => {
    const q = new URLSearchParams()
    if (opts?.includeProposed) q.set('includeProposed', '1')
    if (opts?.group) q.set('group', opts.group)
    const qs = q.toString()
    return request<ReferenceEntry[]>(`/api/v1/catalog/reference/${encodeURIComponent(kind)}${qs ? `?${qs}` : ''}`)
  },
  adminListReference: (kind: string) => request<ReferenceEntry[]>(`/api/v1/admin/reference/${kind}`),
  adminPreviewReference: (
    kind: string,
    rows: Array<Partial<ReferenceEntry>>,
    syncMode: ReferenceSyncMode = 'complement',
  ) =>
    request<{
      preview: true
      kind: string
      syncMode: ReferenceSyncMode
      added: number
      completed?: number
      updated: number
      skipped: number
      removed: number
      removedItems: ReferenceRemovedItem[]
      rejected: number
      rejections: Array<{ line: number; key?: string; name?: string; message: string }>
    }>(`/api/v1/admin/reference/${encodeURIComponent(kind)}?preview=1&syncMode=${syncMode}`, {
      method: 'PUT',
      body: JSON.stringify(rows),
    }),
  adminSeedCompendium: () =>
    request<{
      total: number
      added: number
      updated: number
      skipped: number
      byKind: Record<string, { added: number; updated: number; skipped: number }>
    }>('/api/v1/admin/reference/seed-compendium', { method: 'POST' }),
  adminImportWorkbook: (body: {
    preview?: boolean
    previewToken?: string
    syncMode?: ReferenceSyncMode
    sheets: Record<string, Array<Partial<ReferenceEntry>>>
  }) =>
    request<{
      preview: boolean
      previewToken?: string
      syncMode: ReferenceSyncMode
      added: number
      completed?: number
      updated: number
      skipped: number
      removed: number
      removedItems: ReferenceRemovedItem[]
      rejected: number
      sheets: Record<
        string,
        {
          kind: string
          added: number
          completed?: number
          updated: number
          skipped: number
          removed: number
          removedItems: ReferenceRemovedItem[]
          rejected: number
          rejections: Array<{ line: number; key?: string; name?: string; message: string }>
        }
      >
    }>('/api/v1/admin/reference/import-workbook', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminSaveReference: (
    kind: string,
    rows: Array<Partial<ReferenceEntry> & { name: string }>,
    syncMode: ReferenceSyncMode = 'complement',
  ) =>
    request<{
      syncMode?: ReferenceSyncMode
      added: number
      completed?: number
      updated: number
      skipped: number
      removed?: number
      removedItems?: ReferenceRemovedItem[]
      rejected?: number
      rejections?: Array<{ line: number; key?: string; name?: string; message: string }>
      items: ReferenceEntry[]
    }>(
      `/api/v1/admin/reference/${kind}${syncMode !== 'merge' ? `?syncMode=${syncMode}` : ''}`,
      {
        method: 'PUT',
        body: JSON.stringify(rows),
      },
    ),
  adminAddReference: (kind: string, row: Partial<ReferenceEntry> & { name: string }) =>
    request<ReferenceEntry>(`/api/v1/admin/reference/${kind}`, {
      method: 'POST',
      body: JSON.stringify(row),
    }),
  adminDeleteReference: (kind: string, id: string) =>
    request<void>(`/api/v1/admin/reference/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getCatalogSubclasses: (
    className: string,
    ctx?: {
      faith?: string | null
      level?: number | null
      attributes?: Record<string, number> | null
    },
  ) => {
    const q = new URLSearchParams({ class: className })
    if (ctx?.faith?.trim()) q.set('faith', ctx.faith.trim())
    if (ctx?.level != null && Number.isFinite(ctx.level)) q.set('level', String(Math.floor(ctx.level)))
    if (ctx?.attributes && Object.keys(ctx.attributes).length > 0) {
      q.set('attributes', JSON.stringify(ctx.attributes))
    }
    return request<SubclassRecommendation[]>(`/api/v1/catalog/subclasses?${q.toString()}`)
  },
  getCatalogCathedrals: (path?: 'luz' | 'trevas') =>
    request<
      Array<{
        id: string
        name: string
        faithPath: 'luz' | 'trevas'
        precepts: string[]
      }>
    >(`/api/v1/catalog/cathedrals${path ? `?path=${path}` : ''}`),
  login: (email: string, password: string) =>
    request<{
      accessToken: string
      refreshToken?: string
      expiresAt?: number
      userId: string
      email: string
      displayName: string
      role: string
    }>('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  meProfile: () => request<import('../types/profile').UserProfile>('/api/v1/me/profile'),
  getRecoveryStatus: () =>
    request<{ supabaseAuthActive: boolean; externalEmailDeliveryConfirmed: boolean; note: string }>(
      '/api/v1/auth/recovery-status',
    ),
  requestPasswordRecovery: (email: string) =>
    request<{ message: string }>('/api/v1/auth/recover', { method: 'POST', body: JSON.stringify({ email }) }),
  confirmPasswordRecovery: (tokenOrHash: string, password: string, isTokenHash = false) =>
    request<{ message: string }>('/api/v1/auth/recover/confirm', {
      method: 'POST',
      body: JSON.stringify(
        isTokenHash ? { tokenHash: tokenOrHash, password } : { token: tokenOrHash, password },
      ),
    }),
  register: async (payload: Record<string, unknown>) => {
    return request<{
      accessToken: string
      refreshToken?: string
      expiresAt?: number
      userId: string
      email: string
      displayName: string
      role: string
    }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  getMeDashboard: () => request<DashboardPayload>('/api/v1/me/dashboard'),
  getMeProfile: () => request<import('../types/profile').UserProfile>('/api/v1/me/profile'),
  downloadCharacterSheetPdf: (
    characterId: string,
    body: { theme: 'white' | 'beige' | 'dark'; markup: string; css: string },
  ) =>
    request<Blob>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/sheet-pdf`,
      { method: 'POST', body: JSON.stringify(body) },
      false,
      'blob',
      45_000,
    ),
  submitCharacter: (characterId: string, body?: { note?: string }) =>
    request<import('../types/profile').ProfileCharacterSummary>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/submit`,
      {
        method: 'POST',
        ...(body?.note?.trim() ? { body: JSON.stringify({ note: body.note.trim() }) } : {}),
      },
    ),
  ackCharacterReviewNote: (characterId: string) =>
    request<{ ok: true; reviewNote: null }>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/ack-review-note`,
      { method: 'POST' },
    ),
  performSpeciesAction: (
    characterId: string,
    body: {
      action: 'consume_blood_reserve' | 'activate_power'
      itemId?: string
      powerName?: string
      resource?: 'blood' | 'glamour' | 'mana' | 'will'
      cost?: number
      healHp?: number
      sessionId?: string
    },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      summary: string
      consumedItemName?: string
      bloodGain?: number
      hpHealed?: number
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/species-action`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  castCharacterRitual: (
    characterId: string,
    body: {
      spellId?: string
      spellName?: string
      componentItemId?: string
      sessionId?: string
    },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      ritual: import('../lib/rpgRulesEngine').AnalyzedRitual
      roll: { d20: number; modifier: number; total: number; formula: string }
      consumedComponentName: string | null
      summary: string
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/cast-ritual`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  executeCharacterCraft: (
    characterId: string,
    body: {
      craftKey?: string
      recipeKey: string
      targetItemId?: string
      materialItemId?: string
      customItemName?: string
      sessionId?: string
    },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      succeeded: boolean
      roll: {
        d20: number
        attribute: number
        aptitude: number
        specialtyBonus: number
        conditionMod: number
        total: number
        difficulty: number
      }
      consumedMaterialName: string | null
      outcomeItem: import('../types/profile').CharacterInventoryItem | null
      outcomeLabel: string
      knowledgePoints: number
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/craft`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listMyOperations: () =>
    request<Array<{ id: string; at: string; summary: string; kind: string }>>('/api/v1/me/operations'),
  rollAtSession: (sessionId: string, body: { formula: string; characterName?: string; secret?: boolean }) =>
    request<{ id: string; formula: string; total: number; dice: number[]; secret: boolean }>(
      `/api/v1/content/sessions/${encodeURIComponent(sessionId)}/rolls`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  listSessionRolls: (sessionId: string) =>
    request<Array<{ id: string; at: string; characterName: string; formula: string; total: number; secret: boolean }>>(
      `/api/v1/content/sessions/${encodeURIComponent(sessionId)}/rolls`,
    ),
  patchMeProfile: (body: { avatarUrl?: string | null; bannerUrl?: string | null }) =>
    request<import('../types/profile').UserProfile>('/api/v1/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  patchMePreferences: (body: Partial<import('../types/profile').UserProfile['preferences']>) =>
    request<import('../types/profile').UserProfile>('/api/v1/me/profile/preferences', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  patchMeAccount: (body: { displayName?: string; handle?: string }) =>
    request<import('../types/profile').UserProfile>('/api/v1/me/profile/account', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  patchMeSettings: (
    body: {
      displayName?: string
      handle?: string
    } & Partial<import('../types/profile').UserProfile['preferences']>,
  ) =>
    request<import('../types/profile').UserProfile>('/api/v1/me/profile/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getPublicUserProfile: (userId: string) =>
    request<{
      publicId: string
      displayName: string
      handle: string
      memberSince: string
      avatarUrl: string | null
      bannerUrl: string | null
      badges: string[]
      courtTitle: string | null
      bio: string | null
      isFriend: boolean
      primaryCharacter: {
        name: string
        species: string
        clan: string | null
        level: number
        craftName: string | null
        portraitUrl: string | null
      } | null
    }>(`/api/v1/court/users/${encodeURIComponent(userId)}`),
  getCharacterBalanceStats: (characterId: string) =>
    request<import('../types/profile').BalanceStatsResponse>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/balance-stats`,
    ),
  patchMeCharacter: (
    characterId: string,
    body: {
      name?: string
      clan?: string
      faith?: string | null
      portraitUrl?: string | null
      isPrimary?: boolean
      showOnHome?: boolean
      hp?: { current: number; max: number }
      blood?: { current: number; max: number }
      mana?: { current: number; max: number }
      will?: { current: number; max: number }
      dreamEssence?: { current: number; max: number }
      subclass?: string | null
      secondarySubclass?: string | null
      characterClass?: string | null
      expectedRevision?: number
      identityPatch?: Partial<{
        house: string | null
        nature: string | null
        demeanor: string | null
        concept: string | null
        residence: string | null
        sire: string | null
        ambition: string | null
        secretWeakness: string | null
        sireRelation: string | null
        craftKey: string | null
        craftName: string | null
        hunterOrderKey: string | null
        hunterOrderName: string | null
        craftFamilies: string[]
        craftSpecializations: import('../types/profile').CraftSpecializationSelection[]
        socialRank: string | null
        specialties: Record<string, string[]>
        backgroundsNote: string | null
        loreSummary: string | null
        lore: string | null
      }>
      inventory?: import('../types/profile').CharacterInventoryItem[]
      createdSkills?: import('../types/profile').CreatedSkill[]
      balanceStats?: Record<string, number> | null
    },
  ) =>
    request<import('../types/profile').ProfileCharacterSummary>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  deleteCharacter: (characterId: string) =>
    request<void>(`/api/v1/me/characters/${encodeURIComponent(characterId)}`, { method: 'DELETE' }),
  adminListRegisteredPlayers: () =>
    request<
      Array<{
        id?: string
        publicId?: string
        email?: string
        displayName: string
        handle: string
        memberSince: string
        characters: number
      }>
    >('/api/v1/admin/chronicle/registered-players'),
  creationRoll: (body: {
    species: string
    characterClass: string
    target: 'hp' | 'mana' | 'ca'
    draftRollToken?: string
    attributes?: Record<string, number>
  }) =>
    request<{
      draftRollToken: string
      hpRoll: number | null
      manaRoll: number | null
      caBaseRoll: number | null
      hpMax: number | null
      manaMax: number | null
      caBase: number | null
      usesMana: boolean
    }>('/api/v1/me/characters/creation-roll', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  convertCreationRoll: (body: {
    draftRollToken: string
    characterClass: string
    species: string
    attributes?: Record<string, number>
  }) =>
    request<{
      draftRollToken: string
      characterClass: string
      usesMana: boolean
      hpDie: string
      hpRoll: number | null
      manaDie: string
      manaRoll: number | null
      caDie: string | null
      caBaseRoll: number | null
      hpMax: number | null
      manaMax: number | null
      caBase: number | null
    }>('/api/v1/me/characters/creation-roll/convert', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getCharacterGrimoire: (characterId: string) =>
    request<{
      accessible: boolean
      entries: Array<{
        id: string
        itemKey?: string
        name: string
        description: string
        groupName?: string
        kind?: string
        className?: string
        suggestedClass?: string
        magicType?: string
        restrictionText?: string
        metadata?: Record<string, unknown>
        lockedByLevel?: boolean
        requiredLevel?: number
        lockReason?: string | null
      }>
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/grimoire`),
  adjustSkillCharge: (characterId: string, skillId: string, delta: 1 | -1, sessionId?: string) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      summary: string
      currentCharges?: number
      maxCharges?: number
    }>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/skill-charges`,
      { method: 'POST', body: JSON.stringify({ skillId, delta, ...(sessionId ? { sessionId } : {}) }) },
    ),
  executeSessionAction: (
    characterId: string,
    body:
      | { kind: 'damage'; sessionId: string; amount: number; reason?: string }
      | { kind: 'skill'; sessionId: string; skillId: string; note?: string },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      summary: string
      detail: string
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/session-action`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  rollPlayerCombatInitiative: (sessionId: string, body: { characterId: string; fixedRoll?: number }) =>
    request<{
      entry: import('../lib/rpgRulesEngine').CombatInitiativeParticipant
      display: { badge: string; preview: string; breakdown: string | null }
      initiativeRound: import('../types/sessionsAndCatalog').CombatInitiativeRound
      initiativeOrder: string[]
    }>(`/api/v1/me/sessions/${encodeURIComponent(sessionId)}/combat-initiative`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  respondNpcMission: (
    sessionId: string,
    missionId: string,
    body: { decision: 'accept' | 'decline'; characterId?: string },
  ) =>
    request<{ mission: import('../types/sessionsAndCatalog').NpcMissionOffer }>(
      `/api/v1/me/sessions/${encodeURIComponent(sessionId)}/npc-missions/${encodeURIComponent(missionId)}/respond`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  createCharacter: (body: {
    name: string
    species: string
    clan?: string | null
    faith?: string | null
    level?: number
    isPrimary?: boolean
    hp: { current: number; max: number }
    blood?: { current: number; max: number }
    mana?: { current: number; max: number }
    will?: { current: number; max: number }
    dreamEssence?: { current: number; max: number }
    startingXp?: number
    vitals?: {
      hpDie?: string
      hpRoll?: number
      manaDie?: string
      manaRoll?: number
      caDie?: string
      caBaseRoll?: number
      caValue?: number
      locked?: boolean
    }
    draftRollToken?: string
    balanceStats?: Record<string, number>
    characterClass?: string | null
    identityPatch?: Partial<{
      house: string | null
      nature: string | null
      demeanor: string | null
      concept: string | null
      residence: string | null
      sire: string | null
      ambition: string | null
      secretWeakness: string | null
      sireRelation: string | null
      craftKey: string | null
      craftName: string | null
      hunterOrderKey: string | null
      hunterOrderName: string | null
      craftFamilies: string[]
      craftSpecializations: import('../types/profile').CraftSpecializationSelection[]
      socialRank: string | null
      vampireStage: string | null
      lineageCondition: string | null
      bloodline: string | null
      specialties: Record<string, string[]>
      loreSummary: string | null
      lore: string | null
      backgroundsNote: string | null
      extraLanguage: string | null
    }>
    createdSkills?: import('../types/profile').CreatedSkill[]
    replacingSessionId?: string
    replacingCharacterId?: string
    operationId?: string
  }) =>
    request<import('../types/profile').ProfileCharacterSummary>('/api/v1/me/characters', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  performInventoryItemAction: (
    characterId: string,
    itemId: string,
    body: {
      action: 'equip' | 'unequip' | 'use' | 'consume' | 'discard' | 'dismantle'
      slot?: import('../types/profile').CharacterInventoryItem['slot']
      sessionId?: string
      operationId?: string
    },
  ) =>
    request<import('../types/profile').ProfileCharacterSummary>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/items/${encodeURIComponent(itemId)}/action`,
      {
        method: 'POST',
        body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }),
      },
    ),
  linkArchiveEntityToCharacter: (characterId: string, entityId: string, operationId?: string) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      item: import('../types/profile').CharacterInventoryItem | null
      skill?: import('../types/profile').CreatedSkill
    }>(`/api/v1/me/characters/${encodeURIComponent(characterId)}/link-archive`, {
      method: 'POST',
      body: JSON.stringify({ entityId, operationId: operationId ?? crypto.randomUUID() }),
    }),
  /** Somente ADM — jogador não concede XP a si mesmo. */
  adminAwardCharacterXp: (body: {
    sessionId: string
    participantDisplayName: string
    amount: number
    operationId?: string
  }) =>
    request<import('../types/profile').ProfileCharacterSummary>(
      `/api/v1/admin/chronicle/award-xp`,
      { method: 'POST', body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }) },
    ),
  getSessionActions: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').SessionActionRecord[]>(
      `/api/v1/content/sessions/${encodeURIComponent(sessionId)}/actions`,
    ),
  postSessionAction: (
    sessionId: string,
    body: {
      characterId?: string
      characterName?: string
      kind: import('../types/sessionsAndCatalog').SessionActionRecord['kind']
      summary: string
      detail?: string
    },
  ) =>
    request<import('../types/sessionsAndCatalog').SessionActionRecord>(
      `/api/v1/content/sessions/${encodeURIComponent(sessionId)}/actions`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminGetSessionActions: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').SessionActionRecord[]>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/actions`,
    ),
  adminPatchMesaWhisper: (sessionId: string, narratorWhisper: string) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/handout/whisper`,
      { method: 'PATCH', body: JSON.stringify({ narratorWhisper }) },
    ),
  adminRotateSessionCode: (sessionId: string) =>
    request<{ accessCode: string; session: import('../types/sessionsAndCatalog').ScheduledSession }>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/rotate-code`,
      { method: 'POST' },
    ),
  getNews: () => request<NewsPost[]>('/api/v1/news'),

  adminListEntities: (kind: import('../types/sessionsAndCatalog').EntityKind) =>
    request<import('../types/sessionsAndCatalog').ChronicleEntity[]>(`/api/v1/admin/chronicle/entities?kind=${encodeURIComponent(kind)}`),
  adminCreateEntity: (body: import('../types/sessionsAndCatalog').CreateEntityPayload) =>
    request<import('../types/sessionsAndCatalog').ChronicleEntity>('/api/v1/admin/chronicle/entities', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminUpdateEntity: (id: string, body: Partial<import('../types/sessionsAndCatalog').CreateEntityPayload>) =>
    request<import('../types/sessionsAndCatalog').ChronicleEntity>(`/api/v1/admin/chronicle/entities/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminPublishEntity: (id: string) =>
    request<import('../types/sessionsAndCatalog').ChronicleEntity>(`/api/v1/admin/chronicle/entities/${encodeURIComponent(id)}/publish`, {
      method: 'POST',
    }),
  adminDeleteEntity: (id: string) =>
    request<void>(`/api/v1/admin/chronicle/entities/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminOpenScheduledSession: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/open`,
      { method: 'POST' },
    ),
  adminCloseScheduledSession: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/close`,
      { method: 'POST' },
    ),
  adminDeleteScheduledSession: (sessionId: string) =>
    request<void>(`/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  adminRescheduleScheduledSession: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/reschedule`,
      { method: 'POST' },
    ),
  confirmSessionPresence: (sessionId: string, accessCode?: string) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/me/sessions/${encodeURIComponent(sessionId)}/presence`,
      {
        method: 'POST',
        ...(accessCode ? { body: JSON.stringify({ accessCode }) } : {}),
      },
    ),
  joinSessionWithCode: (sessionId: string, body: { accessCode: string; characterId: string }) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(`/api/v1/me/sessions/${encodeURIComponent(sessionId)}/join`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  leaveSession: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(`/api/v1/me/sessions/${encodeURIComponent(sessionId)}/leave`, {
      method: 'POST',
    }),
  replaceSessionCharacter: (sessionId: string, characterId: string) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/me/sessions/${encodeURIComponent(sessionId)}/replace-character`,
      { method: 'POST', body: JSON.stringify({ characterId }) },
    ),
  sessionDeathChoice: (
    sessionId: string,
    body: { mode: 'replace' | 'spectator'; nextCharacterId?: string; replacementCharacterId?: string },
  ) =>
    request<{
      session: import('../types/sessionsAndCatalog').ScheduledSession
      mode: 'replace' | 'spectator'
      summary: string
      transferredItemsCount?: number
      replacementCharacter?: import('../types/profile').ProfileCharacterSummary | null
    }>(
      `/api/v1/me/sessions/${encodeURIComponent(sessionId)}/death-choice`,
      {
        method: 'POST',
        body: JSON.stringify(
          body.mode === 'replace'
            ? { mode: 'replace', nextCharacterId: body.nextCharacterId ?? body.replacementCharacterId }
            : { mode: 'spectator' },
        ),
      },
    ),
  adminListHandouts: () => request<import('../types/sessionsAndCatalog').SessionHandout[]>('/api/v1/admin/chronicle/handouts'),
  adminCreateHandout: (body: Omit<import('../types/sessionsAndCatalog').SessionHandout, 'id' | 'createdAt' | 'status' | 'publishedToPlayers' | 'closedAt'>) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>('/api/v1/admin/chronicle/handouts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminPatchHandout: (id: string, body: Partial<import('../types/sessionsAndCatalog').SessionHandout>) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(`/api/v1/admin/chronicle/handouts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminListScheduledSessions: () =>
    request<import('../types/sessionsAndCatalog').ScheduledSession[]>('/api/v1/admin/chronicle/scheduled-sessions'),
  adminListMasters: () =>
    request<Array<{ email: string; displayName: string; role: 'narrator' | 'admin' }>>(
      '/api/v1/admin/chronicle/masters',
    ),
  adminListLiveMesas: () =>
    request<import('../types/sessionsAndCatalog').LiveMesaSummary[]>('/api/v1/admin/chronicle/live-mesas'),
  adminJoinCoNarrator: (sessionId: string, accessCode = '') =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/join-co-narrator`,
      { method: 'POST', body: JSON.stringify({ accessCode }) },
    ),
  adminCreateScheduledSession: (body: {
    title: string
    scheduledAt: string
    timeZone?: string
    chronicleName?: string
    tableMeta?: import('../types/sessionsAndCatalog').SessionTableMeta
    listing?: 'public' | 'private'
    modalidade?: import('../types/sessionsAndCatalog').SessionModality
    allowCoNarrator?: boolean
    operationId?: string
    validateFutureAndConflict?: boolean
  }) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>('/api/v1/admin/chronicle/scheduled-sessions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminPatchScheduledSession: (
    sessionId: string,
    body: Partial<{
      title: string
      chronicleName: string
      tableMeta: import('../types/sessionsAndCatalog').SessionTableMeta
      listing: 'public' | 'private'
      modalidade: import('../types/sessionsAndCatalog').SessionModality
      allowCoNarrator: boolean
    }>,
  ) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  adminCreateRetroactivePresencialSession: (body: {
    title: string
    chronicleName: string
    occurredAt: string
    listing?: 'public' | 'private'
    tableMeta?: import('../types/sessionsAndCatalog').SessionTableMeta
    effectiveParticipants: Array<{
      participantEmail: string
      participantId?: string
      displayName: string
      characterId: string
      characterName: string
      role?: 'player' | 'spectator'
      attended?: boolean
    }>
  }) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      '/api/v1/admin/chronicle/scheduled-sessions/retroactive-presencial',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminSetEffectiveParticipants: (
    sessionId: string,
    participants: Array<{
      participantEmail?: string
      participantId?: string
      displayName: string
      characterId: string
      characterName: string
      role?: 'player' | 'spectator'
      attended?: boolean
    }>,
  ) =>
    request<import('../types/sessionsAndCatalog').ScheduledSession>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/effective-participants`,
      { method: 'PUT', body: JSON.stringify({ participants }) },
    ),
  adminGetPresencialRecord: (sessionId: string) =>
    request<{
      record: import('../types/sessionsAndCatalog').PresencialSessionRecord
      previews: import('../types/sessionsAndCatalog').PresencialEntryPreview[]
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/presencial-record`),
  adminSavePresencialDraft: (
    sessionId: string,
    entries: Array<{
      characterId: string
      resources?: import('../types/sessionsAndCatalog').PresencialResourcePatch
      conditions?: import('../types/sessionsAndCatalog').PresencialConditionChange[]
      missions?: import('../types/sessionsAndCatalog').PresencialMissionProgress[]
      xpGain?: number
      xpOrigin?: string
      currencyAdjustments?: import('../types/sessionsAndCatalog').PresencialCurrencyAdjustment[]
      inventoryChanges?: import('../types/sessionsAndCatalog').PresencialInventoryChange[]
      notes?: string
    }>,
  ) =>
    request<{
      record: import('../types/sessionsAndCatalog').PresencialSessionRecord
      previews: import('../types/sessionsAndCatalog').PresencialEntryPreview[]
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/presencial-record`, {
      method: 'PUT',
      body: JSON.stringify({ entries }),
    }),
  adminReturnPresencialRecord: (sessionId: string, body: { reason: string; characterId?: string }) =>
    request<{ record: import('../types/sessionsAndCatalog').PresencialSessionRecord }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/presencial-record/return`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminConfirmPresencialRecord: (
    sessionId: string,
    body?: { recordVersion?: number; acknowledgeConflicts?: boolean; reason?: string },
  ) =>
    request<{
      replayed: boolean
      record: import('../types/sessionsAndCatalog').PresencialSessionRecord
      receipts: import('../types/sessionsAndCatalog').PresencialReceipt[]
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/presencial-record/confirm`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  adminRectifyPresencialRecord: (
    sessionId: string,
    body: {
      originalReceiptId: string
      justification: string
      delta: {
        hpDelta?: number
        xpDelta?: number
        currencyAdjustments?: import('../types/sessionsAndCatalog').PresencialCurrencyAdjustment[]
        inventoryChanges?: import('../types/sessionsAndCatalog').PresencialInventoryChange[]
      }
    },
  ) =>
    request<{
      receipt: import('../types/sessionsAndCatalog').PresencialReceipt
      record: import('../types/sessionsAndCatalog').PresencialSessionRecord
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/presencial-record/rectify`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  playerGetPresencialRecord: (sessionId: string) =>
    request<{
      sessionId: string
      campaignId: string
      recordVersion: number
      status: import('../types/sessionsAndCatalog').PresencialRecordStatus
      returnReason: string | null
      entries: import('../types/sessionsAndCatalog').PresencialCharacterProposal[]
      previews: import('../types/sessionsAndCatalog').PresencialEntryPreview[]
      receipts: import('../types/sessionsAndCatalog').PresencialReceipt[]
    }>(`/api/v1/me/sessions/${encodeURIComponent(sessionId)}/presencial-record`),
  playerSubmitPresencialProposal: (
    sessionId: string,
    body: {
      characterId: string
      resources?: import('../types/sessionsAndCatalog').PresencialResourcePatch
      conditions?: import('../types/sessionsAndCatalog').PresencialConditionChange[]
      missions?: import('../types/sessionsAndCatalog').PresencialMissionProgress[]
      xpGain?: number
      xpOrigin?: string
      currencyAdjustments?: import('../types/sessionsAndCatalog').PresencialCurrencyAdjustment[]
      inventoryChanges?: import('../types/sessionsAndCatalog').PresencialInventoryChange[]
      notes?: string
    },
  ) =>
    request<{
      record: import('../types/sessionsAndCatalog').PresencialSessionRecord
      preview: import('../types/sessionsAndCatalog').PresencialEntryPreview
    }>(`/api/v1/me/sessions/${encodeURIComponent(sessionId)}/presencial-proposal`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminGetMesaHandout: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/handout`,
    ),
  adminPatchMesaHandoutNarrative: (sessionId: string, narrativeSummary: string) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/handout/narrative`,
      { method: 'PATCH', body: JSON.stringify({ narrativeSummary }) },
    ),
  adminAddSceneThreat: (sessionId: string, entityId: string) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/scene-threats`,
      { method: 'POST', body: JSON.stringify({ entityId }) },
    ),
  adminApplySceneThreatDelta: (
    sessionId: string,
    threatId: string,
    body: { hpDelta?: number; manaDelta?: number },
  ) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/scene-threats/${encodeURIComponent(threatId)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  adminRemoveSceneThreat: (sessionId: string, threatId: string) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/scene-threats/${encodeURIComponent(threatId)}`,
      { method: 'DELETE' },
    ),
  adminAddSceneNpc: (
    sessionId: string,
    entityId: string,
    options?: {
      narrativeRole?: import('../lib/rpgRulesEngine').NpcNarrativeRole
      attitude?: import('../lib/rpgRulesEngine').NpcAttitude
      combatAlignment?: import('../lib/rpgRulesEngine').NpcCombatAlignment
      services?: string[]
    },
  ) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/scene-npcs`,
      { method: 'POST', body: JSON.stringify({ entityId, ...(options ?? {}) }) },
    ),
  adminUpdateSceneNpcRole: (
    sessionId: string,
    npcId: string,
    patch: {
      narrativeRole?: import('../lib/rpgRulesEngine').NpcNarrativeRole
      attitude?: import('../lib/rpgRulesEngine').NpcAttitude
      combatAlignment?: import('../lib/rpgRulesEngine').NpcCombatAlignment | null
      services?: string[]
      privateNotes?: string
    },
  ) =>
    request<{ npc: import('../types/sessionsAndCatalog').SceneNpc; handout: import('../types/sessionsAndCatalog').SessionHandout }>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/scene-npcs/${encodeURIComponent(npcId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
    ),
  adminOfferNpcMission: (
    sessionId: string,
    body: {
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
  ) =>
    request<{
      mission: import('../types/sessionsAndCatalog').NpcMissionOffer
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/npc-missions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminCompleteNpcMission: (sessionId: string, missionId: string, characterIds?: string[]) =>
    request<{
      mission: import('../types/sessionsAndCatalog').NpcMissionOffer
      awardedCharacterIds: string[]
      replayed: boolean
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/npc-missions/${encodeURIComponent(missionId)}/complete`,
      { method: 'POST', body: JSON.stringify(characterIds ? { characterIds } : {}) },
    ),
  adminPublishTheater: (
    sessionId: string,
    body: { draftText?: string; privateNotes?: string; publish?: boolean },
  ) =>
    request<{ handout: import('../types/sessionsAndCatalog').SessionHandout; published: boolean }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/theater`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminAdjustCharacterStats: (
    sessionId: string,
    body: { characterId: string; changes: Record<string, number>; reason: string },
  ) =>
    request<{
      character: import('../types/profile').ProfileCharacterSummary
      summary: string
      changes: Array<{ key: string; label: string; before: number; after: number }>
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/character-stats`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminRollEnemiesInitiative: (
    sessionId: string,
    body?: {
      mode?: 'uniform' | 'by_class'
      turnOrderMode?: import('../lib/rpgRulesEngine').CombatTurnOrderMode
      resetRound?: boolean
    },
  ) =>
    request<{
      mode: 'uniform' | 'by_class'
      turnOrderMode: import('../lib/rpgRulesEngine').CombatTurnOrderMode
      entries: import('../lib/rpgRulesEngine').CombatInitiativeParticipant[]
      initiativeRound: import('../types/sessionsAndCatalog').CombatInitiativeRound
      initiativeOrder: string[]
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/roll-enemies-initiative`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  adminSetCombatTurnOrderMode: (
    sessionId: string,
    turnOrderMode: import('../lib/rpgRulesEngine').CombatTurnOrderMode,
  ) =>
    request<{
      turnOrderMode: import('../lib/rpgRulesEngine').CombatTurnOrderMode
      initiativeRound: import('../types/sessionsAndCatalog').CombatInitiativeRound
      initiativeOrder: string[]
      handout: import('../types/sessionsAndCatalog').SessionHandout
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/combat-turn-mode`, {
      method: 'POST',
      body: JSON.stringify({ turnOrderMode }),
    }),
  adminRemoveSceneNpc: (sessionId: string, npcId: string) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/scene-npcs/${encodeURIComponent(npcId)}`,
      { method: 'DELETE' },
    ),
  adminPatchMesaAmbience: (
    sessionId: string,
    body: Partial<import('../types/sessionsAndCatalog').ChronicleAmbience>,
  ) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/handout/ambience`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),
  adminSetMesaRestMode: (sessionId: string, restMode: boolean) =>
    request<import('../types/sessionsAndCatalog').SessionHandout>(
      `/api/v1/admin/chronicle/scheduled-sessions/${encodeURIComponent(sessionId)}/handout/rest-mode`,
      { method: 'PATCH', body: JSON.stringify({ restMode }) },
    ),
  adminSessionLineSeries: () => request<{ label: string; count: number }[]>('/api/v1/admin/chronicle/analytics/session-line'),
  adminPlayerCharacterSeries: () =>
    request<{ id?: string; label: string; handle?: string; count: number }[]>(
      '/api/v1/admin/chronicle/analytics/player-characters',
    ),
  adminMesaActivityStats: () =>
    request<{
      openMesas: number
      day: { hoursActive: number; sessionsMarked: number; actsClosed: number }
      week: { hoursActive: number; sessionsMarked: number; actsClosed: number }
      month: { hoursActive: number; sessionsMarked: number; actsClosed: number }
    }>('/api/v1/admin/chronicle/analytics/mesa-activity'),

  getArchiveContent: (category: 'chronicles' | 'relics' | 'rituals', sessionId?: string) =>
    request<import('../types/sessionsAndCatalog').ChronicleEntity[]>(
      `/api/v1/content/archive?category=${category}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''}`,
    ),
  getShopContent: (
    category: 'gear' | 'consumables' | 'food' | 'materials' | 'services',
    sessionId?: string,
  ) =>
    request<import('../types/sessionsAndCatalog').ChronicleEntity[]>(
      `/api/v1/content/shop?category=${category}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''}`,
    ),
  getBestiaryContent: (tier: 'known' | 'classified' | 'rumors', sessionId?: string) =>
    request<import('../types/sessionsAndCatalog').ChronicleEntity[]>(
      `/api/v1/content/bestiary?tier=${tier}${sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''}`,
    ),
  getDownloadsContent: (category: 'rules' | 'sheets' | 'handouts') =>
    request<{ files: import('../types/sessionsAndCatalog').ChronicleEntity[]; handouts: import('../types/sessionsAndCatalog').SessionHandout[] }>(
      `/api/v1/content/downloads?category=${category}`,
    ),
  refreshDownloadLink: (entityId: string) =>
    request<{ url: string; fileName: string }>(
      `/api/v1/content/downloads/${encodeURIComponent(entityId)}/link`,
    ),
  getScheduledSessions: () =>
    request<import('../types/sessionsAndCatalog').ScheduledSession[]>('/api/v1/content/scheduled-sessions'),
  getSessionLiveState: (sessionId: string) =>
    request<{
      serverNow?: string
      sessionTiming?: {
        startedAt: string | null
        lastOpenedAt: string | null
        activeDurationMs: number
        status: 'scheduled' | 'open' | 'closed'
      }
      threats: import('../types/sessionsAndCatalog').SceneThreat[]
      liveBrief: {
        narrativeSummary: string
        restMode: boolean
        round?: number
        activeTurnIndex?: number
        initiativeOrder?: string[]
        turnEconomy?: Record<string, import('../types/sessionsAndCatalog').TurnEconomySlot>
        partyTreasury?: import('../types/sessionsAndCatalog').PartyTreasuryState
        allowPlayerTreasuryTransfer?: boolean
        revealedFields?: Record<string, string[]>
        groupJournal?: import('../types/sessionsAndCatalog').GroupJournalEntry[]
        phasedCombat?: import('../types/sessionsAndCatalog').PhasedCombatState | null
        serverNow?: string
        startedAt?: string
        lastOpenedAt?: string
        activeDurationMs?: number
        chronicleAmbience: import('../types/sessionsAndCatalog').ChronicleAmbience
        missions?: import('../types/sessionsAndCatalog').SessionHandout['missions']
        npcMissions?: import('../types/sessionsAndCatalog').NpcMissionOffer[]
        theaterPublishedText?: string
        theaterPublishedAt?: string
        initiativeRound?: import('../types/sessionsAndCatalog').CombatInitiativeRound | null
        sceneNpcs: Array<{
          id: string
          entityId?: string
          name: string
          description: string
          narrativeRole?: import('../lib/rpgRulesEngine').NpcNarrativeRole
          attitude?: import('../lib/rpgRulesEngine').NpcAttitude
          combatAlignment?: import('../lib/rpgRulesEngine').NpcCombatAlignment
          services?: string[]
          secretNote?: string
          hiddenAffiliation?: string
          narratorNotes?: string
          conditions?: import('../types/sessionsAndCatalog').SceneCondition[]
        }>
      } | null
      myBag: { rewards: import('../types/sessionsAndCatalog').HandoutReward[] }
      myEffects?: import('../types/profile').ActiveEffect[]
      partyConditions?: import('../types/sessionsAndCatalog').PartyConditionSeat[]
      actions: import('../types/sessionsAndCatalog').SessionActionRecord[]
      rolls: Array<{ id: string; at: string; characterName: string; formula: string; total: number; secret: boolean }>
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/live-state`),
  getSessionSceneThreats: (sessionId: string) =>
    request<import('../types/sessionsAndCatalog').SceneThreat[]>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/scene-threats`),
  setSessionTurnEconomy: (
    sessionId: string,
    body: { actorLabel: string; acao?: boolean; reacao?: boolean; movimento?: boolean },
  ) =>
    request<{
      actorKey: string
      slot: import('../types/sessionsAndCatalog').TurnEconomySlot
      turnEconomy: Record<string, import('../types/sessionsAndCatalog').TurnEconomySlot>
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/turn-economy`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  playerD5Rights: (sessionId: string) =>
    request<{
      rights: Array<{
        id: string
        threatName: string
        status: 'open' | 'pending_config' | 'pending_delivery' | 'delivered'
        face?: number
        resultLabel?: string
      }>
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/d5`),
  playerClaimD5: (sessionId: string, rightId: string, face: number) =>
    request<{ right: { id: string; status: string; face?: number; resultLabel?: string }; replayed: boolean }>(
      `/api/v1/content/sessions/${encodeURIComponent(sessionId)}/d5/${encodeURIComponent(rightId)}`,
      { method: 'POST', body: JSON.stringify({ face }) },
    ),
  playerTransferTreasury: (
    sessionId: string,
    body: {
      direction: 'treasury_to_player' | 'player_to_treasury' | 'player_to_player'
      fromCharacterId?: string
      toCharacterId?: string
      coin?: 'gold' | 'silver' | 'copper' | 'bloodCoins' | 'sealedContracts'
      amount?: number
      itemId?: string
      note?: string
    },
  ) =>
    request<{
      summary: string
      treasury?: import('../types/sessionsAndCatalog').PartyTreasuryState
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/treasury/transfer`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getSessionLiveBrief: (sessionId: string) =>
    request<{
      narrativeSummary: string
      restMode: boolean
      chronicleAmbience: import('../types/sessionsAndCatalog').ChronicleAmbience
      missions?: import('../types/sessionsAndCatalog').SessionHandout['missions']
      sceneNpcs: Array<{ id: string; name: string; description: string }>
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/live-brief`),
  getSessionMyBag: (sessionId: string) =>
    request<{ rewards: import('../types/sessionsAndCatalog').HandoutReward[] }>(
      `/api/v1/content/sessions/${encodeURIComponent(sessionId)}/my-bag`,
    ),
  getSessionActSummary: (sessionId: string) =>
    request<{
      sessionId: string
      chronicleName: string
      narrativeSummary: string
      closedAt?: string
      published: boolean
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/act-summary`),
  getSessionActCanon: (sessionId: string) =>
    request<{
      sessionId: string
      chronicleName: string
      narrativeSummary: string
      closedAt?: string
      published: boolean
      missions: import('../types/sessionsAndCatalog').SessionHandout['missions']
      monstersSlain: import('../types/sessionsAndCatalog').SessionHandout['monstersSlain']
      participants: Array<{ displayName: string; characterName: string }>
    }>(`/api/v1/content/sessions/${encodeURIComponent(sessionId)}/act-canon`),

  getAchievementMural: () =>
    request<
      Array<{
        id: string
        title: string
        description: string
        howToEarn: string
        unlocked: boolean
        unlockedAt: string | null
      }>
    >('/api/v1/court/achievements'),
  getFriends: () =>
    request<{
      friends: Array<{ id?: string; email?: string; displayName: string; handle: string; role?: string; characters: number }>
      incoming: Array<{ id: string; createdAt: string; from: { id?: string; email?: string; displayName: string; handle: string; role?: string; characters?: number } }>
      outgoing?: Array<{ id: string; createdAt: string; to: { id?: string; email?: string; displayName: string; handle: string; role?: string; characters?: number } }>
    }>('/api/v1/court/friends'),
  searchCourtPlayers: (q: string) =>
    request<
      Array<{
        id: string
        email?: string
        displayName: string
        handle: string
        role?: string
        characters: number
        relation: 'none' | 'friend' | 'outgoing' | 'incoming'
        linkId: string | null
      }>
    >(`/api/v1/court/players?q=${encodeURIComponent(q)}`),
  requestFriend: (target: string) =>
    request('/api/v1/court/friends', {
      method: 'POST',
      body: JSON.stringify(targetIdentifierPayload(target)),
    }),
  acceptFriend: (linkId: string) =>
    request(`/api/v1/court/friends/${encodeURIComponent(linkId)}/accept`, { method: 'POST' }),
  removeFriend: (id: string) =>
    request(`/api/v1/court/friends/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getSessionBoard: (q: string) =>
    request<{
      publicTables: SessionBoardCard[]
      friendTables: SessionBoardCard[]
    }>(`/api/v1/court/session-board?q=${encodeURIComponent(q)}`),
  getFerreiro: (sessionId: string, characterId?: string) =>
    request<FerreiroPayload>(
      `/api/v1/court/sessions/${encodeURIComponent(sessionId)}/ferreiro${characterId ? `?characterId=${encodeURIComponent(characterId)}` : ''}`,
    ),
  getWorkshops: (sessionId: string, opts?: { craftKey?: string; characterId?: string }) => {
    const q = new URLSearchParams()
    if (opts?.craftKey) q.set('craftKey', opts.craftKey)
    if (opts?.characterId) q.set('characterId', opts.characterId)
    const suffix = q.toString() ? `?${q.toString()}` : ''
    return request<WorkshopsPayload>(
      `/api/v1/court/sessions/${encodeURIComponent(sessionId)}/workshops${suffix}`,
    )
  },
  createWorkshopOrder: (
    sessionId: string,
    body: {
      characterId: string
      recipeId: string
      artisanType: 'npc' | 'self'
      artisanNpcId?: string
      craftKey?: string
      selectedAlternatives?: Record<string, string>
      operationId?: string
    },
  ) =>
    request<{ order: WorkshopOrderView; replayed: boolean }>(
      `/api/v1/court/sessions/${encodeURIComponent(sessionId)}/workshop-orders`,
      {
        method: 'POST',
        body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }),
      },
    ),
  cancelWorkshopOrder: (sessionId: string, orderId: string, body: { characterId: string; reason?: string }) =>
    request<{ order: WorkshopOrderView; replayed: boolean }>(
      `/api/v1/court/sessions/${encodeURIComponent(sessionId)}/workshop-orders/${encodeURIComponent(orderId)}/cancel`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  withdrawWorkshopOrder: (sessionId: string, orderId: string, body: { characterId: string }) =>
    request<{
      order: WorkshopOrderView
      item: import('../types/profile').CharacterInventoryItem | null
      failedCraft?: boolean
      replayed: boolean
    }>(
      `/api/v1/court/sessions/${encodeURIComponent(sessionId)}/workshop-orders/${encodeURIComponent(orderId)}/withdraw`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  getCharacterStudies: (characterId: string, sessionId?: string) =>
    request<CharacterStudiesWorkspace>(
      `/api/v1/me/characters/${encodeURIComponent(characterId)}/studies${sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''}`,
    ),
  recordHunterStudyEvidence: (
    sessionId: string,
    body: {
      characterId: string
      studyId: string
      milestoneId: string
      sourceType: import('../lib/rpgRulesEngine').HunterStudySourceType
      note: string
      submitToNarrator?: boolean
    },
  ) =>
    request<{ entry: HunterStudyEntry }>(
      `/api/v1/me/sessions/${encodeURIComponent(sessionId)}/studies/evidence`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  submitHunterStudy: (sessionId: string, entryId: string, body: { characterId: string }) =>
    request<{ entry: HunterStudyEntry }>(
      `/api/v1/me/sessions/${encodeURIComponent(sessionId)}/studies/${encodeURIComponent(entryId)}/submit`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminGetWorkshopRecipes: () =>
    request<{
      config: WorkshopConfig
      recipes: WorkshopRecipeItem[]
      materials: Array<{
        id: string
        name: string
        rarity: string
        originalRarityLabel?: string
        weightKg?: number
        craftName?: string
        visibility: string
      }>
      crafts: Array<{
        itemKey: string
        name: string
        groupName: string
      }>
    }>('/api/v1/admin/chronicle/workshop-recipes'),
  adminUpdateWorkshopConfig: (body: {
    rarityDurationMinutes?: Record<string, number>
    cancelPolicy?: 'refund_before_ready' | 'queue_only'
  }) =>
    request<{ config: WorkshopConfig }>('/api/v1/admin/chronicle/workshop-config', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  adminSaveWorkshopRecipe: (body: {
    id?: string
    outputEntityId: string
    craftMode?: 'any' | 'all'
    requiredCrafts: string[]
    requiredMasteryLevel?: number
    ingredientGroups: WorkshopIngredientGroup[]
    reusableTools?: WorkshopReusableTool[]
    status?: 'review_required' | 'approved' | 'disabled'
    npcFee?: { coin: CoinCode; amount: number } | null
    durationMinutes?: number | null
    attributeKey?: string
    difficulty?: number
    failurePolicy?: 'consume_materials' | 'keep_materials'
    allowedSources?: Array<'npc' | 'self'>
  }) =>
    request<{ recipe: WorkshopRecipeItem }>('/api/v1/admin/chronicle/workshop-recipes', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  adminCreateWorkshopMaterial: (body: {
    name: string
    description?: string
    rarity?: string
    weightKg?: number
    craftName?: string
    publish?: boolean
  }) =>
    request<{ material: import('../types/sessionsAndCatalog').ChronicleEntity }>(
      '/api/v1/admin/chronicle/workshop-recipes/create-material',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminListSessionWorkshopOrders: (sessionId: string) =>
    request<{ orders: WorkshopOrderView[] }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/workshop-orders`,
    ),
  adminInterveneWorkshopOrder: (
    sessionId: string,
    orderId: string,
    body: { action: 'pause' | 'resume' | 'complete_now' | 'cancel'; reason: string },
  ) =>
    request<{ order: WorkshopOrderView }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/workshop-orders/${encodeURIComponent(orderId)}/intervene`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  adminGetHunterStudiesConfig: () =>
    request<AdminHunterStudiesConfigPayload>('/api/v1/admin/chronicle/hunter-studies/config'),
  adminSaveHunterPreyMap: (body: {
    orderKey: string
    orderName: string
    sourcePreyText?: string
    allowedMonsterIds: string[]
    allowedCategories: string[]
    excludedMonsterIds?: string[]
    clueTargets?: HunterClueTarget[]
    approved: boolean
  }) =>
    request<{ preyConfig: HunterOrderPreyConfig }>('/api/v1/admin/chronicle/hunter-studies/prey-map', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  adminSaveHunterStudyDefinition: (body: {
    id?: string
    orderKey: string
    targetKind: 'monster' | 'category' | 'clue'
    targetId: string
    targetLabel: string
    stages: Array<{
      milestoneId?: string
      title: string
      acceptedSources?: import('../lib/rpgRulesEngine').HunterStudySourceType[]
      requirementText?: string
      pointsAmount?: number
      relatedAptitudeKey?: string | null
      fallbackAttributeKey?: import('../lib/rpgRulesEngine').HunterFallbackAttributeKey
      revealFields?: StudyRevealField[]
      allowWeaknessReveal?: boolean
    }>
  }) =>
    request<{ definition: HunterStudyDefinition }>('/api/v1/admin/chronicle/hunter-studies/definitions', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  adminListSessionHunterStudies: (sessionId: string) =>
    request<{
      preyConfigs: AdminHunterPreyConfigWithSuggestions[]
      definitions: HunterStudyDefinition[]
      entries: HunterStudyEntry[]
    }>(`/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/hunter-studies`),
  adminReviewHunterStudy: (
    sessionId: string,
    entryId: string,
    body: {
      decision: 'approve' | 'request_more' | 'reject'
      feedback?: string
      pointsAmountOverride?: number
      relatedAptitudeKeyOverride?: string | null
      fallbackAttributeKeyOverride?: import('../lib/rpgRulesEngine').HunterFallbackAttributeKey
      revealFieldsOverride?: StudyRevealField[]
      allowWeaknessReveal?: boolean
      discoveryNote?: string
    },
  ) =>
    request<{
      entry: HunterStudyEntry
      grant: import('../types/profile').CharacterStudyGrant | null
      replayed: boolean
    }>(
      `/api/v1/admin/chronicle/sessions/${encodeURIComponent(sessionId)}/hunter-studies/${encodeURIComponent(entryId)}/review`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  bidAuction: (auctionId: string, body: { amount: number; coin: CoinCode; characterId?: string }) =>
    request(`/api/v1/court/auctions/${encodeURIComponent(auctionId)}/bid`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  withdrawAuction: (auctionId: string) =>
    request(`/api/v1/court/auctions/${encodeURIComponent(auctionId)}/withdraw`, { method: 'POST' }),
  adminListAchievements: () =>
    request<Array<{ id: string; title: string; description: string; howToEarn: string }>>(
      '/api/v1/court/admin/achievements',
    ),
  adminCreateAchievement: (body: { title: string; description: string; howToEarn: string }) =>
    request('/api/v1/court/admin/achievements', { method: 'POST', body: JSON.stringify(body) }),
  adminDeleteAchievement: (id: string) =>
    request(`/api/v1/court/admin/achievements/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminGrantAchievement: (id: string, target: string) =>
    request(`/api/v1/court/admin/achievements/${encodeURIComponent(id)}/grant`, {
      method: 'POST',
      body: JSON.stringify(targetIdentifierPayload(target)),
    }),
  adminCourtPlayers: () =>
    request<{
      registeredCount: number
      friends: Array<{ id?: string; email?: string; displayName: string; handle: string; characters: number; memberSince: string | null }>
      incoming: Array<{ id: string; createdAt: string; from: { id?: string; email?: string; displayName: string; handle: string; characters: number } }>
      outgoing: Array<{ id: string; createdAt: string; to: { id?: string; email?: string; displayName: string; handle: string; characters: number } }>
      roster: Array<{
        id: string
        email?: string
        displayName: string
        handle: string
        role?: string
        characters: number
        memberSince: string | null
        relation: 'none' | 'friend' | 'outgoing' | 'incoming'
        linkId: string | null
      }>
    }>('/api/v1/court/admin/players'),
  adminAddFriend: (target: string) =>
    request('/api/v1/court/admin/friends', {
      method: 'POST',
      body: JSON.stringify(targetIdentifierPayload(target)),
    }),
  adminRemoveFriend: (idOrEmail: string) =>
    request(`/api/v1/court/admin/friends/${encodeURIComponent(idOrEmail)}`, { method: 'DELETE' }),
  adminGrantCoins: (body: {
    sessionId: string
    participantDisplayName: string
    coin: CoinCode
    amount: number
    operationId?: string
  }) =>
    request('/api/v1/court/admin/grant-coins', {
      method: 'POST',
      body: JSON.stringify({ ...body, operationId: body.operationId ?? crypto.randomUUID() }),
    }),
  adminShopLevels: () => request<Record<string, number>>('/api/v1/court/admin/shop-levels'),
  adminSetShopLevel: (entityId: string, requiredLevel: number) =>
    request(`/api/v1/court/admin/shop-levels/${encodeURIComponent(entityId)}`, {
      method: 'PUT',
      body: JSON.stringify({ requiredLevel }),
    }),
  adminListAuctions: (sessionId: string) =>
    request<AuctionCard[]>(`/api/v1/court/admin/sessions/${encodeURIComponent(sessionId)}/auctions`),
  adminReleaseAuction: (
    sessionId: string,
    body: {
      entityId: string
      requiredLevel: number
      minutes: number
      npcName?: string
      npcAmount?: number
      npcCoin?: CoinCode
    },
  ) =>
    request(`/api/v1/court/admin/sessions/${encodeURIComponent(sessionId)}/auctions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminNpcBid: (auctionId: string, body: { displayName: string; amount: number; coin: CoinCode }) =>
    request(`/api/v1/court/admin/auctions/${encodeURIComponent(auctionId)}/npc-bid`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminCloseAuction: (auctionId: string) =>
    request(`/api/v1/court/admin/auctions/${encodeURIComponent(auctionId)}/close`, { method: 'POST' }),
}

export type CoinCode = 'gold' | 'silver' | 'copper'

export type SessionBoardCard = {
  id: string
  title: string
  scheduledAt: string
  status: 'scheduled' | 'open' | 'closed'
  listing: 'public' | 'private'
  modalidade?: 'online' | 'presencial'
  narratorName: string
  seatedNames: string[]
  hasConfirmedPresence?: boolean
  hasUnlockedCode?: boolean
  scheduledTimeReached?: boolean
  canEnterLive?: boolean
  mySeat?: { characterId: string; characterName: string; joinedAt: string } | null
}

export type AuctionCard = {
  id: string
  sessionId: string
  itemName: string
  requiredLevel: number
  endsAt: string
  status: 'open' | 'awarded' | 'cancelled'
  winnerLabel: string | null
  bids: Array<{
    id: string
    displayName: string
    amount: number
    coin: CoinCode
    npc: boolean
    withdrawn: boolean
  }>
  leading: { displayName: string; amount: number; coin: CoinCode; npc: boolean } | null
}

export type WorkshopIngredientOption = {
  materialEntityId: string
  materialName: string
  quantity: number
}

export type WorkshopIngredientGroup = {
  id: string
  label?: string
  mode: 'all' | 'any'
  items: WorkshopIngredientOption[]
}

export type WorkshopReusableTool = {
  name: string
  entityId?: string | null
  craftKey?: string | null
}

export type WorkshopConfig = {
  rarityDurationMinutes: Record<string, number>
  cancelPolicy: 'refund_before_ready' | 'queue_only'
  updatedAt: string
}

export type WorkshopNpcOption = {
  id: string
  name: string
  description: string
  roleText?: string
  location?: string
  crafts: string[]
  fee: { coin: CoinCode; amount: number } | null
  availableInSession: boolean
}

export type WorkshopRecipeAvailability = {
  ready: boolean
  missingTools: string[]
  groups: Array<{
    groupId: string
    label?: string
    mode: 'all' | 'any'
    satisfied: boolean
    options: Array<{
      materialEntityId: string
      materialName: string
      required: number
      inBag: number
      reserved: number
      available: number
      missing: number
    }>
  }>
}

export type WorkshopRecipeItem = {
  id: string
  outputEntityId: string
  outputName: string
  outputKind: 'equipment' | 'consumable'
  outputType?: string
  imageUrl?: string | null
  rarity: string
  originalRarityLabel: string
  rarityKey: string
  craftMode: 'any' | 'all'
  requiredCrafts: string[]
  requiredMasteryLevel: 0 | 1 | 2 | 3 | 4 | 5
  ingredientGroups: WorkshopIngredientGroup[]
  reusableTools: WorkshopReusableTool[]
  sourceMaterialsText?: string | null
  sourceCraftText?: string | null
  status: 'review_required' | 'approved' | 'disabled'
  reviewReason?: string | null
  npcFee?: { coin: CoinCode; amount: number } | null
  durationMinutes: number | null
  effectiveDurationMinutes: number
  durationPreviewLabel: string
  outputPublished?: boolean
  outputDurabilityMax?: number | null
  outputWeightKg?: number
  outputPrice?: { gold: number; silver: number; copper: number }
  outputDescription?: string
  outputRestriction?: string
  outputAttributeMods?: Record<string, number>
  attributeKey: string
  difficulty: number
  failurePolicy: 'consume_materials' | 'keep_materials'
  allowedSources: Array<'npc' | 'self'>
  version: number
  updatedAt: string
  approvedBy?: string | null
  approvedAt?: string | null
  availability?: WorkshopRecipeAvailability
}

export type WorkshopOrderStatus = 'queued' | 'in_progress' | 'paused' | 'ready' | 'delivered' | 'cancelled'

export type WorkshopOrderView = {
  id: string
  operationId?: string | null
  sessionId: string
  email: string
  characterId: string
  characterName: string
  artisanType: 'npc' | 'self'
  artisanNpcId?: string | null
  artisanName: string
  craftKey: string
  recipeId: string
  recipeVersion: number
  recipeSnapshot: {
    outputEntityId: string
    outputName: string
    outputKind: 'equipment' | 'consumable'
    outputType?: string
    rarity: string
    originalRarityLabel: string
    weightKg: number
    durabilityMax: number | null
    description: string
    statsLabel?: string
    requiredCrafts: string[]
    requiredMasteryLevel: number
    attributeKey: string
    difficulty: number
    failurePolicy: 'consume_materials' | 'keep_materials'
  }
  status: WorkshopOrderStatus
  durationMinutes: number
  durationMs: number
  elapsedActiveMs: number
  activeSinceIso: string | null
  pausedReason?: string | null
  manuallyPaused?: boolean
  reservedMaterials: Array<{
    itemId: string
    materialEntityId: string
    materialName: string
    quantity: number
  }>
  materialsConsumed: boolean
  reservedFee: { coin: CoinCode; amount: number } | null
  feeRefunded: boolean
  rollOutcome: {
    d20: number
    attribute: number
    aptitude: number
    specialtyBonus: number
    conditionMod: number
    total: number
    difficulty: number
    succeeded: boolean
    rolledAt: string
  } | null
  deliveredItemId?: string | null
  knowledgeGranted?: boolean
  cancelPolicy: 'refund_before_ready' | 'queue_only'
  createdAt: string
  updatedAt: string
  readyAt?: string | null
  deliveredAt?: string | null
  cancelledAt?: string | null
  remainingMs: number
  remainingMinutes: number
  progressPercent: number
  canCancel: boolean
  canWithdraw: boolean
}

export type WorkshopShortcutItem = {
  craftKey: string
  craftName: string
  oficioOrigemId: string
  specialtyLevel: number
  knowledgePoints: number
  shortcutLabel: string
  workshopTitle: string
  icon: string
}

export type FerreiroPayload = {
  level: number
  canAccessOwnForge?: boolean
  blacksmithSpec?: import('../types/profile').CraftSpecializationSelection | null
  workshopShortcuts?: WorkshopShortcutItem[]
  blacksmithNpcs?: WorkshopNpcOption[]
  workshopConfig?: WorkshopConfig
  recipes?: WorkshopRecipeItem[]
  orders?: WorkshopOrderView[]
  commerce: Array<{
    id: string
    name: string
    description: string
    shopCategory?: string
    rarity: string
    originalRarityLabel?: string
    priceGold: number
    priceSilver: number
    priceCopper: number
    discountPercent?: number
    discountCraftName?: string | null
    discountSourceNpcName?: string | null
    discountSourceMissionTitle?: string | null
    discountBasePercent?: number
    discountAffinityLevel?: number
    discountAffinityBonus?: number
    discountMasteryLevel?: number
    discountMasteryBonus?: number
    discountedPriceGold?: number
    discountedPriceSilver?: number
    discountedPriceCopper?: number
    requiredLevel: number
  }>
  auctions: AuctionCard[]
}

export type WorkshopsPayload = {
  craftKey: string | null
  hasOwnWorkshopAccess: boolean
  activeSpec: import('../types/profile').CraftSpecializationSelection | null
  shortcuts: WorkshopShortcutItem[]
  npcs: WorkshopNpcOption[]
  workshopConfig: WorkshopConfig
  recipes: WorkshopRecipeItem[]
  orders: WorkshopOrderView[]
}

export type StudyRevealField = 'signs' | 'habitat' | 'description' | 'resistances' | 'weaknesses'

export type HunterClueTarget = {
  key: string
  label: string
  kind: 'condition' | 'clue'
}

export type HunterOrderPreyConfig = {
  orderKey: string
  orderName: string
  sourcePreyText: string
  allowedMonsterIds: string[]
  allowedCategories: string[]
  excludedMonsterIds: string[]
  clueTargets: HunterClueTarget[]
  approved: boolean
  updatedAt: string
  approvedBy?: string | null
}

export type AdminHunterPreyConfigWithSuggestions = HunterOrderPreyConfig & {
  suggestions: {
    suggestedMonsterIds: string[]
    suggestedCategories: string[]
    suggestedClueTargets: HunterClueTarget[]
    warnings: string[]
  }
}

export type HunterStudyMilestone = {
  milestoneId: string
  title: string
  acceptedSources: import('../lib/rpgRulesEngine').HunterStudySourceType[]
  requirementText: string
  pointsAmount: number
  relatedAptitudeKey: string | null
  fallbackAttributeKey: import('../lib/rpgRulesEngine').HunterFallbackAttributeKey
  revealFields: StudyRevealField[]
  allowWeaknessReveal?: boolean
}

export type HunterStudyDefinition = {
  id: string
  orderKey: string
  targetKind: 'monster' | 'category' | 'clue'
  targetId: string
  targetLabel: string
  stages: HunterStudyMilestone[]
  updatedAt: string
}

export type HunterStudyEntry = {
  id: string
  campaignScope: string
  email: string
  characterId: string
  characterName: string
  orderKey: string
  studyId: string
  milestoneId: string
  targetKind: 'monster' | 'category' | 'clue'
  targetId: string
  targetLabel: string
  status: 'in_progress' | 'submitted' | 'needs_revision' | 'approved' | 'rejected'
  evidences: Array<{
    id: string
    sourceType: import('../lib/rpgRulesEngine').HunterStudySourceType
    note: string
    sessionId: string
    createdAt: string
  }>
  revealedDetails: Array<{
    field: StudyRevealField
    label: string
    content: string
    revealedAt: string
  }>
  narratorFeedback?: string | null
  grantKey?: string | null
  grant?: import('../types/profile').CharacterStudyGrant | null
  sessionId: string
  createdAt: string
  updatedAt: string
  reviewedBy?: string | null
  reviewedAt?: string | null
}

export type CharacterStudiesWorkspace = {
  characterId: string
  characterName: string
  order: {
    orderKey: string
    orderName: string
    preyApproved: boolean
    sourcePreyText: string
  } | null
  allowedTargets: Array<{
    targetKind: 'monster' | 'category' | 'clue'
    targetId: string
    targetLabel: string
    creatureType?: string
  }>
  definitions: HunterStudyDefinition[]
  entries: HunterStudyEntry[]
  studyGrants: import('../types/profile').CharacterStudyGrant[]
  canSubmitLive: boolean
}

export type AdminHunterStudiesConfigPayload = {
  preyConfigs: AdminHunterPreyConfigWithSuggestions[]
  definitions: HunterStudyDefinition[]
  entries: HunterStudyEntry[]
  monsters: Array<{ id: string; name: string; creatureType: string; threatLevel: string }>
  aptitudes: Array<{ itemKey: string; name: string; groupName: string }>
}

export type NewsPost = {
  id: string
  title: string
  excerpt: string
  slug: string
  publishedAt: string
}

export type DashboardPayload = {
  activeChronicle?: { name: string; act: string } | null
  nextSession?: {
    id: string
    title: string
    scheduledAt: string
    timeZone?: string
    status?: string
    hasConfirmedPresence?: boolean
    hasUnlockedCode?: boolean
    scheduledTimeReached?: boolean
    canEnterLive?: boolean
    mySeat?: { characterId: string; characterName: string; joinedAt: string } | null
  } | null
  deceasedCount?: number
  characters: Array<{
    id: string
    name: string
    species: string
    clan?: string
    level?: number
    subclass?: string | null
    secondarySubclass?: string | null
    needsRuleReview?: boolean
    selected?: boolean
    isPrimary?: boolean
    activeTable?: import('../types/profile').ProfileCharacterSummary['activeTable']
    isActiveInTable?: boolean
    hp: { current: number; max: number }
    blood?: { current: number; max: number }
    will: { current: number; max: number }
    xp: { current: number; max: number }
  }>
}
