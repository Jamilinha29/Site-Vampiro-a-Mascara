import { randomInt, randomUUID } from 'node:crypto'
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
  recordSessionAction,
  registerSessionClockListener,
  type ChronicleEntity,
} from './sessionsAndCatalogStore.js'
import { creditCoins, debitCoins, getCourtWallet } from './alliancesWalletsAndAuctionsStore.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import {
  consumeCharacterReservedMaterials,
  deliverCraftedItemToCharacter,
  getCharacter,
  releaseCharacterMaterialsForOrder,
  reserveCharacterMaterialsForOrder,
  type CharacterInventoryItem,
  type MaterialReservationRequest,
  type ReservedMaterialSnapshot,
} from './profileStore.js'
import { publishSessionEvent } from './sessionRealtime.js'
import {
  durabilityMaxForRarity,
  evaluateCraftActionPermission,
  findExactCraftSpecialization,
  foldLookup,
  getSpecialtyMasteryTier,
  normalizeCraftCompetenceKey,
  normalizeCraftExactKey,
  sumConditionRollModifiers,
  type OfficialAttributeKey,
  type OfficialRarityLabel,
} from './rpgRulesEngine.js'
import {
  getEffectiveWorkshopRecipe,
  getWorkshopConfig,
  listEnabledWorkshopNpcs,
  resolveRecipeDurationMinutes,
  syncWorkshopRecipesIfStale,
  type WorkshopCoin,
  type WorkshopFailurePolicy,
  type WorkshopRecipe,
} from './workshopRecipes.js'

const DOC_ID = 'workshop-orders'

export type WorkshopOrderStatus =
  | 'queued'
  | 'in_progress'
  | 'paused'
  | 'ready'
  | 'delivered'
  | 'cancelled'

export type WorkshopOrderRecipeSnapshot = {
  outputEntityId: string
  outputName: string
  outputKind: 'equipment' | 'consumable'
  outputType?: string
  rarity: CharacterInventoryItem['rarity']
  originalRarityLabel: OfficialRarityLabel
  weightKg: number
  durabilityMax: number | null
  description: string
  statsLabel?: string
  healHp?: number
  healMana?: number
  healBlood?: number
  requiredCrafts: string[]
  requiredMasteryLevel: number
  attributeKey: OfficialAttributeKey
  difficulty: number
  failurePolicy: WorkshopFailurePolicy
}

export type WorkshopOrderRollOutcome = {
  d20: number
  attribute: number
  aptitude: number
  specialtyBonus: number
  conditionMod: number
  total: number
  difficulty: number
  succeeded: boolean
  rolledAt: string
}

export type WorkshopOrder = {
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
  recipeSnapshot: WorkshopOrderRecipeSnapshot
  status: WorkshopOrderStatus
  durationMinutes: number
  durationMs: number
  elapsedActiveMs: number
  activeSinceIso: string | null
  pausedReason?: string | null
  manuallyPaused?: boolean
  reservedMaterials: ReservedMaterialSnapshot[]
  materialsConsumed: boolean
  reservedFee: { coin: WorkshopCoin; amount: number } | null
  feeRefunded: boolean
  rollOutcome: WorkshopOrderRollOutcome | null
  deliveredItemId?: string | null
  knowledgeGranted?: boolean
  cancelPolicy: 'refund_before_ready' | 'queue_only'
  createdAt: string
  updatedAt: string
  readyAt?: string | null
  deliveredAt?: string | null
  cancelledAt?: string | null
  history: Array<{ at: string; actorEmail: string; action: string; reason?: string }>
}

export type WorkshopOrderView = WorkshopOrder & {
  remainingMs: number
  remainingMinutes: number
  progressPercent: number
  canCancel: boolean
  canWithdraw: boolean
}

let orders: WorkshopOrder[] = []

export async function hydrateWorkshopOrders() {
  const doc = await loadDocument<WorkshopOrder[]>(DOC_ID)
  if (doc?.body && Array.isArray(doc.body)) {
    orders = doc.body
  }
}

export async function syncWorkshopOrdersIfStale(opts?: { fresh?: boolean }) {
  const remoteRev = await checkRemoteDocumentRevision(DOC_ID, opts)
  if (remoteRev > getLoadedDocumentRevision(DOC_ID)) {
    await hydrateWorkshopOrders()
  }
}

export function resetWorkshopOrdersForTests() {
  orders = []
}

export function snapshotWorkshopOrders(): WorkshopOrder[] {
  return JSON.parse(JSON.stringify(orders)) as WorkshopOrder[]
}

export async function restoreWorkshopOrdersDurable(snapshot: WorkshopOrder[]): Promise<void> {
  return runExclusive('store:workshop-orders', async () => {
    const next = Array.isArray(snapshot) ? (JSON.parse(JSON.stringify(snapshot)) as WorkshopOrder[]) : []
    orders = next
    await commitDocument(DOC_ID, orders)
  })
}

function effectiveElapsed(order: WorkshopOrder, nowMs: number): number {
  let elapsed = Math.max(0, Math.floor(order.elapsedActiveMs || 0))
  if (order.status === 'in_progress' && order.activeSinceIso) {
    const startMs = Date.parse(order.activeSinceIso)
    if (Number.isFinite(startMs)) {
      elapsed += Math.max(0, nowMs - startMs)
    }
  }
  return elapsed
}

export function toWorkshopOrderView(order: WorkshopOrder, nowMs = Date.now()): WorkshopOrderView {
  const elapsed = effectiveElapsed(order, nowMs)
  const remainingMs =
    order.status === 'ready' || order.status === 'delivered' || order.status === 'cancelled'
      ? 0
      : Math.max(0, order.durationMs - elapsed)
  const remainingMinutes = Math.ceil(remainingMs / 60_000)
  const progressPercent =
    order.durationMs <= 0
      ? order.status === 'cancelled'
        ? 0
        : 100
      : Math.min(100, Math.floor((Math.min(elapsed, order.durationMs) * 100) / order.durationMs))
  const canCancel =
    order.cancelPolicy === 'queue_only'
      ? order.status === 'queued'
      : order.status === 'queued' || order.status === 'in_progress' || order.status === 'paused'
  const canWithdraw = order.status === 'ready' || (order.status === 'in_progress' && remainingMs === 0)
  return {
    ...order,
    remainingMs,
    remainingMinutes,
    progressPercent,
    canCancel,
    canWithdraw,
  }
}

function resolveInventoryCategoryForEntity(entity: ChronicleEntity): {
  category: CharacterInventoryItem['category']
  slot?: CharacterInventoryItem['slot']
} {
  const equipLower = foldLookup(entity.equipmentType)
  if (entity.shopCategory === 'food' || entity.consumableKind === 'food') return { category: 'food' }
  if (entity.kind === 'consumable' || entity.shopCategory === 'consumables') return { category: 'elixir' }
  if (entity.shopCategory === 'materials') return { category: 'material' }
  if (equipLower.includes('elmo') || equipLower.includes('capacete')) return { category: 'armor', slot: 'head' }
  if (equipLower.includes('armadura') || equipLower.includes('cota') || equipLower.includes('veste') || equipLower.includes('tunica')) {
    return { category: 'armor', slot: 'torso' }
  }
  if (equipLower.includes('bota') || equipLower.includes('greva')) return { category: 'armor', slot: 'feet' }
  if (equipLower.includes('escudo')) return { category: 'armor', slot: 'hands' }
  if (equipLower.includes('ferramenta') || equipLower.includes('alforje') || equipLower.includes('bolsa') || equipLower.includes('kit')) {
    return { category: 'other', slot: 'accessory' }
  }
  if (equipLower.includes('anel') || equipLower.includes('amuleto')) {
    return { category: 'trinket', slot: equipLower.includes('anel') ? 'rings' : 'accessory' }
  }
  return { category: 'weapon', slot: 'hands' }
}

function extractExplicitDurabilityMax(entity: ChronicleEntity): number | null {
  const raw = entity.extraMetadata?.durabilidade ?? entity.extraMetadata?.durability
  if (raw === undefined || raw === null || String(raw).trim() === '') return null
  const num = Number(raw)
  if (!Number.isFinite(num) || num < 0) return null
  return Math.floor(num)
}

function findMatchingInventoryUnits(
  inventory: CharacterInventoryItem[],
  materialEntityId: string,
  materialName: string,
): { available: number; reserved: number; total: number; matches: CharacterInventoryItem[] } {
  const targetName = foldLookup(materialName)
  const matches = inventory.filter((item) => {
    if (item.missionProtected) return false
    if (item.sourceEntityId && item.sourceEntityId === materialEntityId) return true
    if (!item.sourceEntityId && foldLookup(item.name) === targetName) return true
    return false
  })
  let total = 0
  let reserved = 0
  for (const item of matches) {
    const qty = Math.max(0, Math.floor(item.quantity ?? 1))
    const res = Math.max(0, Math.floor(item.reservedQuantity ?? 0))
    total += qty
    reserved += Math.min(qty, res)
  }
  return {
    total,
    reserved,
    available: Math.max(0, total - reserved),
    matches,
  }
}

export function evaluateRecipeAvailabilityForCharacter(params: {
  recipe: WorkshopRecipe
  inventory: CharacterInventoryItem[]
  selectedAlternatives?: Record<string, string>
}): {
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
  reservationPlan: MaterialReservationRequest[]
} {
  const missingTools: string[] = []
  for (const tool of params.recipe.reusableTools) {
    const targetName = foldLookup(tool.name)
    const found = params.inventory.some((item) => {
      if (item.status === 'broken') return false
      if (tool.entityId && item.sourceEntityId === tool.entityId) return true
      return foldLookup(item.name) === targetName || foldLookup(item.name).includes(targetName)
    })
    if (!found) missingTools.push(tool.name)
  }

  const reservationPlan: MaterialReservationRequest[] = []
  const allocatedByItemId = new Map<string, number>()

  const pickUnits = (materialEntityId: string, materialName: string, need: number): boolean => {
    const { matches } = findMatchingInventoryUnits(params.inventory, materialEntityId, materialName)
    let remaining = need
    const tempAlloc: Array<{ id: string; take: number }> = []
    for (const item of matches) {
      if (remaining <= 0) break
      const qty = Math.max(0, Math.floor(item.quantity ?? 1))
      const alreadyRes = Math.max(0, Math.floor(item.reservedQuantity ?? 0)) + (allocatedByItemId.get(item.id) ?? 0)
      const free = Math.max(0, qty - alreadyRes)
      if (free <= 0) continue
      const take = Math.min(free, remaining)
      tempAlloc.push({ id: item.id, take })
      remaining -= take
    }
    if (remaining > 0) return false
    for (const row of tempAlloc) {
      allocatedByItemId.set(row.id, (allocatedByItemId.get(row.id) ?? 0) + row.take)
      reservationPlan.push({ inventoryItemId: row.id, quantity: row.take })
    }
    return true
  }

  const groups = params.recipe.ingredientGroups.map((group) => {
    const options = group.items.map((opt) => {
      const counts = findMatchingInventoryUnits(params.inventory, opt.materialEntityId, opt.materialName)
      const missing = Math.max(0, opt.quantity - counts.available)
      return {
        materialEntityId: opt.materialEntityId,
        materialName: opt.materialName,
        required: opt.quantity,
        inBag: counts.total,
        reserved: counts.reserved,
        available: counts.available,
        missing,
      }
    })

    if (group.mode === 'all') {
      let allOk = true
      for (const opt of group.items) {
        if (!pickUnits(opt.materialEntityId, opt.materialName, opt.quantity)) {
          allOk = false
        }
      }
      return {
        groupId: group.id,
        label: group.label,
        mode: group.mode,
        satisfied: allOk,
        options,
      }
    }

    // mode === 'any'
    const chosenId = params.selectedAlternatives?.[group.id]
    const ordered = chosenId
      ? [
          ...group.items.filter((i) => i.materialEntityId === chosenId),
          ...group.items.filter((i) => i.materialEntityId !== chosenId),
        ]
      : group.items
    let chosenOk = false
    for (const opt of ordered) {
      if (chosenId && opt.materialEntityId !== chosenId) continue
      if (pickUnits(opt.materialEntityId, opt.materialName, opt.quantity)) {
        chosenOk = true
        break
      }
    }
    return {
      groupId: group.id,
      label: group.label,
      mode: group.mode,
      satisfied: chosenOk,
      options,
    }
  })

  const ready = missingTools.length === 0 && groups.length > 0 && groups.every((g) => g.satisfied)
  return { ready, missingTools, groups, reservationPlan }
}

async function finalizeOrderIfClockComplete(order: WorkshopOrder, nowMs = Date.now()): Promise<boolean> {
  if (order.status !== 'in_progress') return false
  const elapsed = effectiveElapsed(order, nowMs)
  if (elapsed < order.durationMs) return false

  order.elapsedActiveMs = order.durationMs
  order.activeSinceIso = null
  const nowIso = new Date(nowMs).toISOString()

  if (!order.materialsConsumed && order.reservedMaterials.length > 0) {
    await consumeCharacterReservedMaterials({
      email: order.email,
      characterId: order.characterId,
      reserved: order.reservedMaterials,
    })
    order.materialsConsumed = true
  }

  // Para produção própria com CD > 0, resolve teste uma única vez (idempotente)
  if (order.artisanType === 'self' && !order.rollOutcome && order.recipeSnapshot.difficulty > 0) {
    const ch = getCharacter(order.email, order.characterId)
    const spec = findExactCraftSpecialization(ch?.identity, order.craftKey)
    const tier = getSpecialtyMasteryTier(spec?.specialtyLevel ?? 0)
    const attrVal = Math.max(0, Math.floor(ch?.balanceStats?.[order.recipeSnapshot.attributeKey] ?? 1))
    const compKey = spec?.competenceKey ? normalizeCraftCompetenceKey(spec.competenceKey) : 'oficios'
    const aptVal = Math.max(0, Math.floor(ch?.balanceStats?.[compKey] ?? ch?.balanceStats?.oficios ?? 0))
    const condMod = sumConditionRollModifiers(ch?.effects)
    const d20 = randomInt(1, 21)
    const total = d20 + attrVal + aptVal + tier.bonus + condMod
    const succeeded = total >= order.recipeSnapshot.difficulty
    order.rollOutcome = {
      d20,
      attribute: attrVal,
      aptitude: aptVal,
      specialtyBonus: tier.bonus,
      conditionMod: condMod,
      total,
      difficulty: order.recipeSnapshot.difficulty,
      succeeded,
      rolledAt: nowIso,
    }
  }

  order.status = 'ready'
  order.readyAt = nowIso
  order.updatedAt = nowIso
  order.history.unshift({
    at: nowIso,
    actorEmail: 'system',
    action: 'completed',
    reason: 'Prazo concluído no relógio ativo da mesa.',
  })
  return true
}

export async function listWorkshopOrdersForCharacter(params: {
  email: string
  characterId: string
  sessionId?: string
}): Promise<WorkshopOrderView[]> {
  return runExclusive('store:workshop-orders', async () => {
    await syncWorkshopOrdersIfStale().catch(() => undefined)
    const nowMs = Date.now()
    let mutated = false
    const matched = orders.filter(
      (o) =>
        o.email.toLowerCase() === params.email.toLowerCase() &&
        o.characterId === params.characterId &&
        (!params.sessionId || o.sessionId === params.sessionId),
    )
    for (const ord of matched) {
      if (await finalizeOrderIfClockComplete(ord, nowMs)) mutated = true
    }
    if (mutated) {
      await commitDocument(DOC_ID, orders).catch(() => undefined)
    }
    return matched
      .map((o) => toWorkshopOrderView(o, nowMs))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })
}

export async function listWorkshopOrdersForSessionAdmin(sessionId: string): Promise<WorkshopOrderView[]> {
  return runExclusive('store:workshop-orders', async () => {
    await syncWorkshopOrdersIfStale().catch(() => undefined)
    const nowMs = Date.now()
    let mutated = false
    const matched = orders.filter((o) => o.sessionId === sessionId)
    for (const ord of matched) {
      if (await finalizeOrderIfClockComplete(ord, nowMs)) mutated = true
    }
    if (mutated) {
      await commitDocument(DOC_ID, orders).catch(() => undefined)
    }
    return matched
      .map((o) => toWorkshopOrderView(o, nowMs))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })
}

export async function createWorkshopOrder(params: {
  email: string
  characterId: string
  sessionId: string
  recipeId: string
  artisanType: 'npc' | 'self'
  artisanNpcId?: string
  craftKey?: string
  selectedAlternatives?: Record<string, string>
  operationId?: string
  skipRollForTest?: boolean
}): Promise<{ order: WorkshopOrderView; replayed: boolean }> {
  return runExclusive('store:workshop-orders', async () => {
    await Promise.all([
      syncWorkshopOrdersIfStale({ fresh: true }).catch(() => undefined),
      syncWorkshopRecipesIfStale({ fresh: true }).catch(() => undefined),
    ])

    if (params.operationId) {
      const existing = orders.find(
        (o) =>
          o.operationId === params.operationId &&
          o.email.toLowerCase() === params.email.toLowerCase() &&
          o.characterId === params.characterId,
      )
      if (existing) {
        return { order: toWorkshopOrderView(existing), replayed: true }
      }
    }

    const session = getScheduledSession(params.sessionId)
    if (!session || session.status !== 'open') {
      throw new ForbiddenError('A fabricação e as encomendas exigem sessão aberta com o personagem sentado.')
    }
    if (session.modalidade === 'presencial') {
      throw new ForbiddenError(
        'Encomendas e fabricação online não estão disponíveis em sessões presenciais.',
      )
    }
    if (session.needsModalityChoice) {
      throw new ConflictError(
        'A narradora precisa definir se esta sessão é Online ou Presencial antes de liberar a oficina.',
      )
    }
    const character = getCharacter(params.email, params.characterId)
    if (!character) throw new NotFoundError('Personagem não encontrado.')
    if (character.hp.current <= 0) {
      throw new ForbiddenError('Personagem incapacitado não pode encomendar ou fabricar.')
    }

    const recipe = getEffectiveWorkshopRecipe(params.recipeId)
    if (!recipe) throw new NotFoundError('Receita não encontrada.')
    if (recipe.status === 'review_required') {
      throw new ValidationError(
        'Esta receita está marcada como "Revisar receita". O narrador precisa concluir os vínculos de materiais antes do consumo.',
      )
    }
    if (recipe.status !== 'approved') {
      throw new ValidationError('Esta receita está indisponível na campanha.')
    }
    if (!recipe.allowedSources.includes(params.artisanType)) {
      throw new ForbiddenError('Esta receita não permite esta modalidade de produção.')
    }

    const outputEntity = getEntity(recipe.outputEntityId)
    if (!outputEntity || outputEntity.visibility !== 'published') {
      throw new ForbiddenError('O item desta receita não está publicado para os jogadores.')
    }

    let craftKeyUsed = normalizeCraftExactKey(params.craftKey || recipe.requiredCrafts[0] || '')
    let artisanName = character.name
    let artisanNpcId: string | null = null
    let feeToCharge: { coin: WorkshopCoin; amount: number } | null = null

    if (params.artisanType === 'self') {
      if (!craftKeyUsed) {
        throw new ValidationError('Informe o ofício exato utilizado na oficina própria.')
      }
      if (!recipe.requiredCrafts.includes(craftKeyUsed)) {
        throw new ForbiddenError(
          `Esta receita exige ${recipe.requiredCrafts.join(recipe.craftMode === 'all' ? ' e ' : ' ou ')}, e não ${craftKeyUsed}.`,
        )
      }
      if (recipe.craftMode === 'all') {
        for (const reqCraft of recipe.requiredCrafts) {
          const owned = findExactCraftSpecialization(character.identity, reqCraft)
          if (!owned) {
            throw new ForbiddenError(
              `Receita conjunta exige a especialização exata "${reqCraft}", ausente na ficha.`,
            )
          }
          if (owned.specialtyLevel < recipe.requiredMasteryLevel) {
            throw new ForbiddenError(
              `Nível de maestria insuficiente em ${owned.craftName} (Nv. ${owned.specialtyLevel}; requer Nv. ${recipe.requiredMasteryLevel}). O nível de outro ofício não paga este requisito.`,
            )
          }
        }
      }
      const chosenSpec = findExactCraftSpecialization(character.identity, craftKeyUsed)
      if (!chosenSpec) {
        throw new ForbiddenError(
          `Acesso negado: o personagem precisa possuir o ofício exato "${craftKeyUsed}". Pertencer à mesma família, ter martelo ou texto no nome não basta.`,
        )
      }
      if (chosenSpec.specialtyLevel < recipe.requiredMasteryLevel) {
        throw new ForbiddenError(
          `Maestria insuficiente em ${chosenSpec.craftName} (Nv. ${chosenSpec.specialtyLevel}; requer Nv. ${recipe.requiredMasteryLevel}). O nível de outro ofício não substitui este requisito.`,
        )
      }
      const perm = evaluateCraftActionPermission({
        specialtyLevel: chosenSpec.specialtyLevel,
        actionKind: 'craft_full_gear',
        targetRarity: recipe.originalRarityLabel,
        familyLabel: chosenSpec.oficioOrigemId,
      })
      if (!perm.allowed) {
        throw new ForbiddenError(perm.reason || 'Maestria insuficiente para a raridade desta receita.')
      }
      artisanName = `${character.name} (${chosenSpec.craftName})`
    } else {
      const enabledNpcs = listEnabledWorkshopNpcs({ craftKey: craftKeyUsed || undefined })
      const matchedNpc = params.artisanNpcId
        ? enabledNpcs.find((n) => n.id === params.artisanNpcId)
        : enabledNpcs.find((n) => recipe.requiredCrafts.some((rk) => n.crafts.includes(rk)))
      if (!matchedNpc) {
        throw new ValidationError(
          'Nenhum NPC ferreiro ou artesão habilitado está disponível para esta receita na sessão.',
        )
      }
      if (recipe.craftMode === 'all') {
        const missingNpcCrafts = recipe.requiredCrafts.filter((rk) => !matchedNpc.crafts.includes(rk))
        if (missingNpcCrafts.length > 0) {
          throw new ValidationError(
            `O NPC ${matchedNpc.name} não possui todos os ofícios exigidos (${missingNpcCrafts.join(', ')}).`,
          )
        }
      } else if (!recipe.requiredCrafts.some((rk) => matchedNpc.crafts.includes(rk))) {
        throw new ValidationError(`O NPC ${matchedNpc.name} não está habilitado para esta especialidade.`)
      }
      craftKeyUsed = recipe.requiredCrafts.find((rk) => matchedNpc.crafts.includes(rk)) ?? craftKeyUsed
      artisanNpcId = matchedNpc.id
      artisanName = matchedNpc.name
      feeToCharge = recipe.npcFee ?? matchedNpc.fee ?? null
    }

    const avail = evaluateRecipeAvailabilityForCharacter({
      recipe,
      inventory: character.inventory ?? [],
      selectedAlternatives: params.selectedAlternatives,
    })
    if (avail.missingTools.length > 0) {
      throw new ValidationError(`Ferramentas reutilizáveis ausentes ou quebradas: ${avail.missingTools.join(', ')}.`)
    }
    if (!avail.ready) {
      const missingLabels = avail.groups
        .filter((g) => !g.satisfied)
        .map((g) => g.options.map((o) => `${o.materialName} (falta ${o.missing})`).join(' ou '))
      throw new ValidationError(`Materiais insuficientes na bolsa: ${missingLabels.join('; ')}.`)
    }

    if (feeToCharge && feeToCharge.amount > 0) {
      const wallet = getCourtWallet(params.email, params.characterId)
      const bal = wallet[feeToCharge.coin] ?? 0
      if (bal < feeToCharge.amount) {
        throw new ValidationError(
          `Saldo insuficiente para a tarifa de fabricação (${feeToCharge.amount} ${feeToCharge.coin}).`,
        )
      }
    }

    const reservedRes = await reserveCharacterMaterialsForOrder({
      email: params.email,
      characterId: params.characterId,
      items: avail.reservationPlan,
    })

    let feeDebited = false
    try {
      if (feeToCharge && feeToCharge.amount > 0) {
        const debit = await debitCoins(
          params.email,
          feeToCharge.coin,
          feeToCharge.amount,
          `Tarifa de encomenda · ${recipe.outputName} (${artisanName})`,
          { sessionId: params.sessionId, characterId: params.characterId },
        )
        if (!debit.ok) {
          throw new ValidationError(debit.error || 'Falha ao debitar a tarifa de fabricação.')
        }
        feeDebited = true
      }

      const config = getWorkshopConfig()
      const durationMinutes = resolveRecipeDurationMinutes(recipe)
      const durationMs = durationMinutes * 60_000
      const nowIso = new Date().toISOString()
      const modLabel = (outputEntity.attributeMods ?? [])
        .map((m) => `${m.value > 0 ? '+' : ''}${m.value} ${m.attr}`)
        .join(', ')

      const snapshot: WorkshopOrderRecipeSnapshot = {
        outputEntityId: outputEntity.id,
        outputName: outputEntity.name,
        outputKind: recipe.outputKind,
        outputType: outputEntity.equipmentType || recipe.outputType,
        rarity: recipe.rarity,
        originalRarityLabel: recipe.originalRarityLabel,
        weightKg: outputEntity.weightKg ?? 0.5,
        durabilityMax: extractExplicitDurabilityMax(outputEntity),
        description: outputEntity.description,
        statsLabel: modLabel || outputEntity.statsText || undefined,
        healHp: outputEntity.healHp,
        healMana: outputEntity.healMana,
        healBlood: outputEntity.healBlood,
        requiredCrafts: [...recipe.requiredCrafts],
        requiredMasteryLevel: recipe.requiredMasteryLevel,
        attributeKey: recipe.attributeKey,
        difficulty: params.skipRollForTest ? 0 : recipe.difficulty,
        failurePolicy: recipe.failurePolicy,
      }

      const order: WorkshopOrder = {
        id: randomUUID(),
        operationId: params.operationId ?? null,
        sessionId: params.sessionId,
        email: params.email.toLowerCase(),
        characterId: character.id,
        characterName: character.name,
        artisanType: params.artisanType,
        artisanNpcId,
        artisanName,
        craftKey: craftKeyUsed,
        recipeId: recipe.id,
        recipeVersion: recipe.version,
        recipeSnapshot: snapshot,
        status: 'in_progress',
        durationMinutes,
        durationMs,
        elapsedActiveMs: 0,
        activeSinceIso: nowIso,
        reservedMaterials: reservedRes.reserved,
        materialsConsumed: false,
        reservedFee: feeToCharge,
        feeRefunded: false,
        rollOutcome: null,
        deliveredItemId: null,
        knowledgeGranted: false,
        cancelPolicy: config.cancelPolicy,
        createdAt: nowIso,
        updatedAt: nowIso,
        history: [
          {
            at: nowIso,
            actorEmail: params.email,
            action: params.artisanType === 'npc' ? 'encomenda_criada' : 'fabricacao_iniciada',
            reason: `${recipe.outputName} (v${recipe.version}) · ${artisanName}`,
          },
        ],
      }

      if (durationMs === 0) {
        await finalizeOrderIfClockComplete(order, Date.now())
      }

      orders.unshift(order)
      await commitDocument(DOC_ID, orders)

      await recordSessionAction({
        sessionId: params.sessionId,
        actorEmail: params.email,
        characterId: character.id,
        characterName: character.name,
        kind: 'declaration',
        summary:
          params.artisanType === 'npc'
            ? `${character.name} encomendou ${recipe.outputName} com ${artisanName}`
            : `${character.name} iniciou fabricação de ${recipe.outputName} (${craftKeyUsed})`,
      }).catch(() => undefined)

      publishSessionEvent(params.sessionId, 'workshop_update', { orderId: order.id })
      return { order: toWorkshopOrderView(order), replayed: false }
    } catch (err) {
      await releaseCharacterMaterialsForOrder({
        email: params.email,
        characterId: params.characterId,
        reserved: reservedRes.reserved,
      }).catch(() => undefined)
      if (feeDebited && feeToCharge) {
        await creditCoins(
          params.email,
          feeToCharge.coin,
          feeToCharge.amount,
          `Estorno técnico · ${recipe.outputName}`,
          { sessionId: params.sessionId, characterId: params.characterId },
        ).catch(() => undefined)
      }
      throw err
    }
  })
}

export async function cancelWorkshopOrder(params: {
  orderId: string
  email: string
  characterId: string
  reason?: string
}): Promise<{ order: WorkshopOrderView; replayed: boolean }> {
  return runExclusive('store:workshop-orders', async () => {
    await syncWorkshopOrdersIfStale({ fresh: true }).catch(() => undefined)
    const order = orders.find(
      (o) =>
        o.id === params.orderId &&
        o.email.toLowerCase() === params.email.toLowerCase() &&
        o.characterId === params.characterId,
    )
    if (!order) throw new NotFoundError('Pedido não encontrado para este personagem.')
    if (order.status === 'cancelled') {
      return { order: toWorkshopOrderView(order), replayed: true }
    }
    await finalizeOrderIfClockComplete(order, Date.now())
    if (order.status === 'ready' || order.status === 'delivered') {
      throw new ConflictError('Pedidos prontos ou entregues não podem mais ser cancelados.')
    }
    if (order.cancelPolicy === 'queue_only' && order.status !== 'queued') {
      throw new ConflictError('A política atual da campanha só permite cancelar pedidos ainda em fila.')
    }

    const nowIso = new Date().toISOString()
    if (!order.materialsConsumed && order.reservedMaterials.length > 0) {
      await releaseCharacterMaterialsForOrder({
        email: order.email,
        characterId: order.characterId,
        reserved: order.reservedMaterials,
      })
    }
    if (order.reservedFee && !order.feeRefunded) {
      await creditCoins(
        order.email,
        order.reservedFee.coin,
        order.reservedFee.amount,
        `Cancelamento de encomenda · ${order.recipeSnapshot.outputName}`,
        { sessionId: order.sessionId, characterId: order.characterId },
      )
      order.feeRefunded = true
    }
    order.status = 'cancelled'
    order.activeSinceIso = null
    order.cancelledAt = nowIso
    order.updatedAt = nowIso
    order.history.unshift({
      at: nowIso,
      actorEmail: params.email,
      action: 'cancelled',
      reason: params.reason?.trim() || 'Cancelado pelo jogador com devolução dos insumos não consumidos.',
    })
    await commitDocument(DOC_ID, orders)
    publishSessionEvent(order.sessionId, 'workshop_update', { orderId: order.id })
    return { order: toWorkshopOrderView(order), replayed: false }
  })
}

export async function withdrawWorkshopOrder(params: {
  orderId: string
  email: string
  characterId: string
  sessionId: string
}): Promise<{ order: WorkshopOrderView; item: CharacterInventoryItem | null; failedCraft?: boolean; replayed: boolean }> {
  return runExclusive('store:workshop-orders', async () => {
    await syncWorkshopOrdersIfStale({ fresh: true }).catch(() => undefined)
    const order = orders.find((o) => o.id === params.orderId)
    if (!order) throw new NotFoundError('Pedido não encontrado.')
    if (order.email.toLowerCase() !== params.email.toLowerCase() || order.characterId !== params.characterId) {
      throw new ForbiddenError('Este pedido pertence a outro personagem e não pode ser retirado por esta ficha.')
    }
    if (order.status === 'delivered') {
      const ch = getCharacter(order.email, order.characterId)
      const existingItem = ch?.inventory.find((i) => i.id === order.deliveredItemId) ?? null
      return { order: toWorkshopOrderView(order), item: existingItem, replayed: true }
    }
    if (order.status === 'cancelled') {
      throw new ConflictError('Este pedido foi cancelado e não pode ser retirado.')
    }
    const ch = getCharacter(order.email, order.characterId)
    if (!ch || ch.hp.current <= 0) {
      throw new ForbiddenError('Personagem indisponível ou incapacitado para retirar o pedido.')
    }

    await finalizeOrderIfClockComplete(order, Date.now())
    if (order.status !== 'ready') {
      throw new ConflictError('O pedido ainda está em andamento e não está pronto para retirada.')
    }

    const nowIso = new Date().toISOString()
    if (order.artisanType === 'self' && order.rollOutcome && !order.rollOutcome.succeeded) {
      order.status = 'delivered'
      order.deliveredAt = nowIso
      order.updatedAt = nowIso
      order.history.unshift({
        at: nowIso,
        actorEmail: params.email,
        action: 'failed_outcome_recorded',
        reason: `Falha legítima no teste (${order.rollOutcome.total} vs CD ${order.rollOutcome.difficulty}).`,
      })
      await commitDocument(DOC_ID, orders)
      publishSessionEvent(order.sessionId, 'workshop_update', { orderId: order.id })
      return { order: toWorkshopOrderView(order), item: null, failedCraft: true, replayed: false }
    }

    const snap = order.recipeSnapshot
    const sourceEntity = getEntity(snap.outputEntityId)
    const catMeta = sourceEntity
      ? resolveInventoryCategoryForEntity(sourceEntity)
      : { category: snap.outputKind === 'consumable' ? ('elixir' as const) : ('weapon' as const), slot: 'hands' as const }

    const durMax =
      snap.durabilityMax !== null
        ? snap.durabilityMax
        : catMeta.category === 'weapon' || catMeta.category === 'armor'
          ? durabilityMaxForRarity(snap.rarity)
          : null

    const delivered = await deliverCraftedItemToCharacter({
      email: order.email,
      characterId: order.characterId,
      item: {
        sourceEntityId: snap.outputEntityId,
        recipeVersion: order.recipeVersion,
        name: snap.outputName,
        description: `${snap.description ? `${snap.description} · ` : ''}${order.artisanType === 'npc' ? `Encomendado com ${order.artisanName}` : `Fabricado na oficina (${order.craftKey})`} (v${order.recipeVersion})`,
        category: catMeta.category,
        slot: catMeta.slot,
        rarity: snap.rarity,
        weightKg: snap.weightKg,
        quantity: 1,
        status: 'ok',
        statsLabel: snap.statsLabel,
        ...(durMax && durMax > 0
          ? {
              durability: { current: durMax, max: durMax },
              durabilityMax: durMax,
              durabilityCurrent: durMax,
            }
          : {}),
        ...(snap.healHp ? { healHp: snap.healHp } : {}),
        ...(snap.healMana ? { healMana: snap.healMana } : {}),
        ...(snap.healBlood ? { healBlood: snap.healBlood } : {}),
      },
      grantKnowledgeCraftKey: order.artisanType === 'self' && !order.knowledgeGranted ? order.craftKey : null,
      historyTitle: `Retirou ${snap.outputName} (${order.artisanName})`,
      historyDetail: `Pedido ${order.id.slice(0, 8)} · receita v${order.recipeVersion}`,
      sessionId: params.sessionId,
    })

    order.status = 'delivered'
    order.deliveredItemId = delivered.item.id
    order.knowledgeGranted = order.artisanType === 'self' ? true : order.knowledgeGranted
    order.deliveredAt = nowIso
    order.updatedAt = nowIso
    order.history.unshift({
      at: nowIso,
      actorEmail: params.email,
      action: 'delivered',
      reason: `Entregue à bolsa de ${order.characterName}.`,
    })
    await commitDocument(DOC_ID, orders)
    publishSessionEvent(order.sessionId, 'workshop_update', { orderId: order.id })
    publishSessionEvent(order.sessionId, 'vitals_update', { characterId: order.characterId })
    return { order: toWorkshopOrderView(order), item: delivered.item, replayed: false }
  })
}

/** Pausa automaticamente pedidos em produção quando a mesa fecha ou entra em modo descanso. */
export async function pauseWorkshopOrdersForSession(sessionId: string, reason: string) {
  return runExclusive('store:workshop-orders', async () => {
    await syncWorkshopOrdersIfStale().catch(() => undefined)
    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()
    let changed = false
    for (const order of orders) {
      if (order.sessionId !== sessionId || order.status !== 'in_progress') continue
      const elapsed = effectiveElapsed(order, nowMs)
      if (elapsed >= order.durationMs) {
        await finalizeOrderIfClockComplete(order, nowMs)
      } else {
        order.elapsedActiveMs = elapsed
        order.activeSinceIso = null
        order.status = 'paused'
        order.pausedReason = reason
        order.updatedAt = nowIso
        order.history.unshift({ at: nowIso, actorEmail: 'system', action: 'paused', reason })
      }
      changed = true
    }
    if (changed) {
      await commitDocument(DOC_ID, orders).catch(() => undefined)
      publishSessionEvent(sessionId, 'workshop_update', { reason })
    }
  })
}

/** Retoma pedidos pausados pela sessão quando a mesa reabre ou sai do modo descanso. */
export async function resumeWorkshopOrdersForSession(sessionId: string) {
  return runExclusive('store:workshop-orders', async () => {
    await syncWorkshopOrdersIfStale().catch(() => undefined)
    const session = getScheduledSession(sessionId)
    const seatedCharIds = new Set(
      (session?.seats ?? []).filter((s) => !s.leftAt).map((s) => s.characterId),
    )
    const nowIso = new Date().toISOString()
    let changed = false
    for (const order of orders) {
      if (order.status !== 'paused' || order.manuallyPaused) continue
      if (order.sessionId !== sessionId && !seatedCharIds.has(order.characterId)) continue
      order.sessionId = sessionId
      order.status = 'in_progress'
      order.activeSinceIso = nowIso
      order.pausedReason = null
      order.updatedAt = nowIso
      order.history.unshift({ at: nowIso, actorEmail: 'system', action: 'resumed', reason: 'Mesa ativa retomada.' })
      changed = true
    }
    if (changed) {
      await commitDocument(DOC_ID, orders).catch(() => undefined)
      publishSessionEvent(sessionId, 'workshop_update', { resumed: true })
    }
  })
}

export async function interveneWorkshopOrderByNarrator(params: {
  sessionId: string
  orderId: string
  action: 'pause' | 'resume' | 'complete_now' | 'cancel'
  reason: string
  actorEmail: string
}): Promise<WorkshopOrderView> {
  const cleanReason = params.reason.trim()
  if (cleanReason.length < 3) {
    throw new ValidationError('Informe o motivo da intervenção do narrador no pedido.')
  }
  return runExclusive('store:workshop-orders', async () => {
    await syncWorkshopOrdersIfStale({ fresh: true }).catch(() => undefined)
    const order = orders.find((o) => o.id === params.orderId && o.sessionId === params.sessionId)
    if (!order) throw new NotFoundError('Pedido não encontrado nesta sessão.')
    if (order.status === 'delivered' || order.status === 'cancelled') {
      throw new ConflictError('Pedidos já entregues ou cancelados não admitem nova intervenção.')
    }
    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()

    if (params.action === 'pause') {
      if (order.status === 'in_progress') {
        order.elapsedActiveMs = effectiveElapsed(order, nowMs)
        order.activeSinceIso = null
        order.status = 'paused'
        order.manuallyPaused = true
        order.pausedReason = cleanReason
      }
    } else if (params.action === 'resume') {
      if (order.status === 'paused' || order.status === 'queued') {
        order.status = 'in_progress'
        order.activeSinceIso = nowIso
        order.manuallyPaused = false
        order.pausedReason = null
      }
    } else if (params.action === 'complete_now') {
      order.elapsedActiveMs = order.durationMs
      order.activeSinceIso = nowIso
      order.status = 'in_progress'
      await finalizeOrderIfClockComplete(order, nowMs)
    } else if (params.action === 'cancel') {
      if (!order.materialsConsumed && order.reservedMaterials.length > 0) {
        await releaseCharacterMaterialsForOrder({
          email: order.email,
          characterId: order.characterId,
          reserved: order.reservedMaterials,
        })
      }
      if (order.reservedFee && !order.feeRefunded) {
        await creditCoins(
          order.email,
          order.reservedFee.coin,
          order.reservedFee.amount,
          `Cancelamento pelo narrador · ${order.recipeSnapshot.outputName}`,
          { sessionId: order.sessionId, characterId: order.characterId, actorEmail: params.actorEmail },
        )
        order.feeRefunded = true
      }
      order.status = 'cancelled'
      order.activeSinceIso = null
      order.cancelledAt = nowIso
    }

    order.updatedAt = nowIso
    order.history.unshift({
      at: nowIso,
      actorEmail: params.actorEmail,
      action: `narrator_${params.action}`,
      reason: cleanReason,
    })
    await commitDocument(DOC_ID, orders)
    publishSessionEvent(order.sessionId, 'workshop_update', { orderId: order.id })
    return toWorkshopOrderView(order, nowMs)
  })
}

registerSessionClockListener(async (sessionId, event) => {
  if (event === 'close') {
    await pauseWorkshopOrdersForSession(sessionId, 'Sessão encerrada — relógio pausado.')
  } else if (event === 'rest_on') {
    await pauseWorkshopOrdersForSession(sessionId, 'Mesa em modo descanso — relógio pausado.')
  } else if (event === 'open' || event === 'rest_off') {
    await resumeWorkshopOrdersForSession(sessionId)
  }
})
