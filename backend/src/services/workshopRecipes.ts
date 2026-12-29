import { randomUUID } from 'node:crypto'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import {
  createEntity,
  entityMatchesCatalogScope,
  getEntity,
  listEntities,
  resolveCatalogScopeForViewer,
  type ChronicleEntity,
} from './sessionsAndCatalogStore.js'
import { ValidationError } from './errors.js'
import { entityHiddenByPublishDecision, scrubForPlayer } from './playerCatalogAccess.js'
import {
  DEFAULT_RARITY_PRODUCTION_MINUTES,
  foldLookup,
  formatCampaignDurationMinutes,
  normalizeCraftExactKey,
  normalizeRarityWithOriginal,
  type InternalRarityCode,
  type OfficialAttributeKey,
  type OfficialRarityLabel,
} from './rpgRulesEngine.js'

const DOC_ID = 'workshop-recipes'

export type WorkshopCoin = 'gold' | 'silver' | 'copper'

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

export type WorkshopRecipeStatus = 'review_required' | 'approved' | 'disabled'
export type WorkshopFailurePolicy = 'consume_materials' | 'keep_materials'
export type WorkshopCancelPolicy = 'refund_before_ready' | 'queue_only'

export type WorkshopRecipe = {
  id: string
  outputEntityId: string
  outputName: string
  outputKind: 'equipment' | 'consumable'
  outputType?: string
  imageUrl?: string | null
  rarity: InternalRarityCode
  originalRarityLabel: OfficialRarityLabel
  rarityKey: string
  craftMode: 'any' | 'all'
  requiredCrafts: string[]
  requiredMasteryLevel: 0 | 1 | 2 | 3 | 4 | 5
  ingredientGroups: WorkshopIngredientGroup[]
  reusableTools: WorkshopReusableTool[]
  sourceMaterialsText?: string | null
  sourceCraftText?: string | null
  status: WorkshopRecipeStatus
  reviewReason?: string | null
  npcFee?: { coin: WorkshopCoin; amount: number } | null
  durationMinutes: number | null
  attributeKey: OfficialAttributeKey
  difficulty: number
  failurePolicy: WorkshopFailurePolicy
  allowedSources: Array<'npc' | 'self'>
  version: number
  updatedAt: string
  approvedBy?: string | null
  approvedAt?: string | null
}

export type WorkshopConfig = {
  rarityDurationMinutes: Record<string, number>
  cancelPolicy: WorkshopCancelPolicy
  updatedAt: string
}

type WorkshopRecipesDocument = {
  config: WorkshopConfig
  recipes: WorkshopRecipe[]
}

export type WorkshopNpcOption = {
  id: string
  name: string
  description: string
  roleText?: string
  location?: string
  crafts: string[]
  fee: { coin: WorkshopCoin; amount: number } | null
  availableInSession: boolean
}

const VALID_COINS = new Set<WorkshopCoin>(['gold', 'silver', 'copper'])

function defaultConfig(): WorkshopConfig {
  return {
    rarityDurationMinutes: { ...DEFAULT_RARITY_PRODUCTION_MINUTES },
    cancelPolicy: 'refund_before_ready',
    updatedAt: new Date().toISOString(),
  }
}

let state: WorkshopRecipesDocument = {
  config: defaultConfig(),
  recipes: [],
}

export async function hydrateWorkshopRecipes() {
  const doc = await loadDocument<WorkshopRecipesDocument>(DOC_ID)
  if (doc?.body) {
    state = {
      config: {
        ...defaultConfig(),
        ...(doc.body.config ?? {}),
        rarityDurationMinutes: {
          ...DEFAULT_RARITY_PRODUCTION_MINUTES,
          ...(doc.body.config?.rarityDurationMinutes ?? {}),
        },
      },
      recipes: Array.isArray(doc.body.recipes) ? doc.body.recipes : [],
    }
  }
}

export async function syncWorkshopRecipesIfStale(opts?: { fresh?: boolean }) {
  const remoteRev = await checkRemoteDocumentRevision(DOC_ID, opts)
  if (remoteRev > getLoadedDocumentRevision(DOC_ID)) {
    await hydrateWorkshopRecipes()
  }
}

export function resetWorkshopRecipesForTests() {
  state = {
    config: defaultConfig(),
    recipes: [],
  }
}

export function getWorkshopConfig(): WorkshopConfig {
  return {
    ...state.config,
    rarityDurationMinutes: { ...state.config.rarityDurationMinutes },
  }
}

export async function updateWorkshopConfig(patch: {
  rarityDurationMinutes?: Record<string, number>
  cancelPolicy?: WorkshopCancelPolicy
}): Promise<WorkshopConfig> {
  return runExclusive('store:workshop-recipes', async () => {
    await syncWorkshopRecipesIfStale({ fresh: true }).catch(() => undefined)
    const prev = state
    const nextDurations = { ...state.config.rarityDurationMinutes }
    if (patch.rarityDurationMinutes) {
      for (const [k, raw] of Object.entries(patch.rarityDurationMinutes)) {
        const key = foldLookup(k)
        const val = Math.floor(Number(raw))
        if (!key || !Number.isFinite(val) || val < 0 || val > 10_080) continue
        nextDurations[key] = val
      }
    }
    const nextConfig: WorkshopConfig = {
      rarityDurationMinutes: nextDurations,
      cancelPolicy: patch.cancelPolicy ?? state.config.cancelPolicy,
      updatedAt: new Date().toISOString(),
    }
    state = { ...state, config: nextConfig }
    try {
      await commitDocument(DOC_ID, state)
      return getWorkshopConfig()
    } catch (err) {
      state = prev
      throw err
    }
  })
}

export function resolveRecipeDurationMinutes(recipe: Pick<WorkshopRecipe, 'durationMinutes' | 'rarityKey' | 'rarity'>): number {
  if (typeof recipe.durationMinutes === 'number' && Number.isFinite(recipe.durationMinutes) && recipe.durationMinutes >= 0) {
    return Math.floor(recipe.durationMinutes)
  }
  const byKey = state.config.rarityDurationMinutes[foldLookup(recipe.rarityKey)]
  if (typeof byKey === 'number' && Number.isFinite(byKey)) return Math.max(0, Math.floor(byKey))
  const byInternal = state.config.rarityDurationMinutes[foldLookup(recipe.rarity)]
  if (typeof byInternal === 'number' && Number.isFinite(byInternal)) return Math.max(0, Math.floor(byInternal))
  return DEFAULT_RARITY_PRODUCTION_MINUTES[foldLookup(recipe.rarityKey)] ?? 30
}

function parseExplicitCraftKeysFromText(raw?: string | null): { keys: string[]; mode: 'any' | 'all'; ambiguous: boolean } {
  if (!raw?.trim()) return { keys: [], mode: 'any', ambiguous: false }
  const text = raw.trim()
  const folded = foldLookup(text)
  const hasAnd = /\be\b|\+/.test(folded)
  const hasOr = /\bou\b|\//.test(folded)
  const parts = text
    .split(/[,;+|/]|\s+e\s+|\s+ou\s+/i)
    .map((p) => normalizeCraftExactKey(p))
    .filter(Boolean)
  const unique = [...new Set(parts)]
  return {
    keys: unique,
    mode: hasAnd && !hasOr && unique.length > 1 ? 'all' : 'any',
    ambiguous: hasAnd && hasOr,
  }
}

function deriveDraftRecipeFromEntity(entity: ChronicleEntity): WorkshopRecipe | null {
  if (entity.kind !== 'equipment' && entity.kind !== 'consumable') return null
  if (entity.shopCategory === 'materials' || entity.shopCategory === 'services') return null
  const hasCraftOrMat = Boolean(entity.materialsText?.trim() || entity.craftName?.trim())
  if (!hasCraftOrMat) return null
  const rarityMeta = normalizeRarityWithOriginal(entity.extraMetadata?.originalRarity || entity.rarity)
  const parsedCraft = parseExplicitCraftKeysFromText(entity.craftName)
  const needsReviewReason = entity.materialsText?.trim()
    ? 'Materiais vindos da planilha em texto livre: vincule insumos por ID/quantidade e aprove antes de liberar consumo.'
    : 'Receita sem insumos vinculados: revise e aprove no painel do narrador.'

  return {
    id: `recipe:${entity.id}`,
    outputEntityId: entity.id,
    outputName: entity.name,
    outputKind: entity.kind,
    outputType: entity.equipmentType || entity.shopCategory || undefined,
    imageUrl: entity.imageUrl ?? null,
    rarity: rarityMeta.internal,
    originalRarityLabel: rarityMeta.originalLabel,
    rarityKey: rarityMeta.rarityKey,
    craftMode: parsedCraft.mode,
    requiredCrafts: parsedCraft.keys,
    requiredMasteryLevel: 0,
    ingredientGroups: [],
    reusableTools: [],
    sourceMaterialsText: entity.materialsText ?? null,
    sourceCraftText: entity.craftName ?? null,
    status: 'review_required',
    reviewReason: parsedCraft.ambiguous
      ? `${needsReviewReason} Ofício em texto composto exige definição (qualquer um ou conjunto).`
      : needsReviewReason,
    npcFee: null,
    durationMinutes: null,
    attributeKey: 'inteligencia',
    difficulty: 10,
    failurePolicy: 'consume_materials',
    allowedSources: ['npc', 'self'],
    version: 1,
    updatedAt: entity.updatedAt,
    approvedBy: null,
    approvedAt: null,
  }
}

function hydrateRecipeMetadata(recipe: WorkshopRecipe): WorkshopRecipe {
  const output = getEntity(recipe.outputEntityId)
  const rarityMeta = normalizeRarityWithOriginal(
    output?.extraMetadata?.originalRarity || recipe.originalRarityLabel || output?.rarity || recipe.rarity,
  )
  return {
    ...recipe,
    outputName: output?.name ?? recipe.outputName,
    outputType: output?.equipmentType ?? recipe.outputType,
    imageUrl: output?.imageUrl ?? recipe.imageUrl ?? null,
    rarity: rarityMeta.internal,
    originalRarityLabel: rarityMeta.originalLabel,
    rarityKey: rarityMeta.rarityKey,
    sourceMaterialsText: output?.materialsText ?? recipe.sourceMaterialsText ?? null,
    sourceCraftText: output?.craftName ?? recipe.sourceCraftText ?? null,
  }
}

export function listAllWorkshopRecipesForAdmin(): Array<
  WorkshopRecipe & {
    effectiveDurationMinutes: number
    durationPreviewLabel: string
    outputPublished: boolean
    outputDurabilityMax: number | null
    outputWeightKg: number
    outputPrice: { gold: number; silver: number; copper: number }
    outputDescription: string
    outputRestriction?: string
    outputAttributeMods?: Array<{ attr: string; value: number }>
  }
> {
  const byOutput = new Map<string, WorkshopRecipe>()
  for (const saved of state.recipes) {
    byOutput.set(saved.outputEntityId, hydrateRecipeMetadata(saved))
  }
  for (const entity of listEntities()) {
    if (byOutput.has(entity.id)) continue
    const derived = deriveDraftRecipeFromEntity(entity)
    if (derived) byOutput.set(entity.id, derived)
  }
  return [...byOutput.values()]
    .map((recipe) => {
      const entity = getEntity(recipe.outputEntityId)
      const effectiveDurationMinutes = resolveRecipeDurationMinutes(recipe)
      const durRaw = entity?.extraMetadata?.durabilidade ?? entity?.extraMetadata?.durability
      const durParsed = durRaw != null ? Number(durRaw) : NaN
      const outputDurabilityMax = Number.isFinite(durParsed) && durParsed >= 0 ? Math.floor(durParsed) : null
      return {
        ...recipe,
        effectiveDurationMinutes,
        durationPreviewLabel: formatCampaignDurationMinutes(effectiveDurationMinutes),
        outputPublished: Boolean(entity && entity.visibility === 'published' && !entityHiddenByPublishDecision(entity.extraMetadata)),
        outputDurabilityMax,
        outputWeightKg: entity?.weightKg ?? 0.5,
        outputPrice: {
          gold: entity?.priceGold ?? 0,
          silver: entity?.priceSilver ?? 0,
          copper: entity?.priceCopper ?? 0,
        },
        outputDescription: entity?.description ?? '',
        outputRestriction: entity?.restrictionText,
        outputAttributeMods: entity?.attributeMods,
      }
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        if (a.status === 'review_required') return -1
        if (b.status === 'review_required') return 1
      }
      return a.outputName.localeCompare(b.outputName, 'pt-BR')
    })
}

export function getEffectiveWorkshopRecipe(recipeIdOrOutputId: string): WorkshopRecipe | null {
  const direct = state.recipes.find(
    (r) => r.id === recipeIdOrOutputId || r.outputEntityId === recipeIdOrOutputId,
  )
  if (direct) return hydrateRecipeMetadata(direct)
  const entityId = recipeIdOrOutputId.startsWith('recipe:')
    ? recipeIdOrOutputId.slice('recipe:'.length)
    : recipeIdOrOutputId
  const entity = getEntity(entityId)
  if (!entity) return null
  return deriveDraftRecipeFromEntity(entity)
}

export function listWorkshopRecipesForPlayer(params: {
  email: string
  sessionId?: string
  craftKey?: string | null
  includePendingReview?: boolean
}) {
  const contexts = params.sessionId
    ? resolveCatalogScopeForViewer(params.email, params.sessionId)
    : resolveCatalogScopeForViewer(params.email)
  const targetCraft = params.craftKey ? normalizeCraftExactKey(params.craftKey) : null

  return listAllWorkshopRecipesForAdmin()
    .filter((recipe) => {
      if (recipe.status === 'disabled') return false
      if (!params.includePendingReview && recipe.status !== 'approved') return false
      const entity = getEntity(recipe.outputEntityId)
      if (!entity) return false
      if (entity.visibility !== 'published' || entityHiddenByPublishDecision(entity.extraMetadata)) return false
      if (!entityMatchesCatalogScope(entity, contexts)) return false
      if (targetCraft) {
        return recipe.requiredCrafts.includes(targetCraft)
      }
      return true
    })
    .map((recipe) => scrubForPlayer(recipe))
}

export type SaveWorkshopRecipeInput = {
  id?: string
  outputEntityId: string
  craftMode?: 'any' | 'all'
  requiredCrafts: string[]
  requiredMasteryLevel?: number
  ingredientGroups: WorkshopIngredientGroup[]
  reusableTools?: WorkshopReusableTool[]
  status?: WorkshopRecipeStatus
  npcFee?: { coin: WorkshopCoin; amount: number } | null
  durationMinutes?: number | null
  attributeKey?: OfficialAttributeKey
  difficulty?: number
  failurePolicy?: WorkshopFailurePolicy
  allowedSources?: Array<'npc' | 'self'>
  actorEmail: string
}

export async function saveWorkshopRecipe(input: SaveWorkshopRecipeInput): Promise<WorkshopRecipe> {
  return runExclusive('store:workshop-recipes', async () => {
    await syncWorkshopRecipesIfStale({ fresh: true }).catch(() => undefined)
    const entity = getEntity(input.outputEntityId)
    if (!entity || (entity.kind !== 'equipment' && entity.kind !== 'consumable')) {
      throw new ValidationError('Peça de saída da receita não encontrada em Equipamentos/Consumíveis.')
    }

    const requiredCrafts = [...new Set(input.requiredCrafts.map((c) => normalizeCraftExactKey(c)).filter(Boolean))]
    if (requiredCrafts.length === 0) {
      throw new ValidationError('Informe ao menos um ofício exato exigido para a receita.')
    }

    const groups: WorkshopIngredientGroup[] = []
    for (const g of input.ingredientGroups) {
      const cleanItems: WorkshopIngredientOption[] = []
      for (const opt of g.items ?? []) {
        const mat = getEntity(opt.materialEntityId)
        if (!mat || (mat.kind !== 'equipment' && mat.kind !== 'consumable')) {
          throw new ValidationError(`Insumo "${opt.materialName || opt.materialEntityId}" não existe no catálogo de Materiais.`)
        }
        const qty = Math.floor(Number(opt.quantity))
        if (!Number.isInteger(qty) || qty <= 0) {
          throw new ValidationError(`Quantidade inválida para o insumo "${mat.name}". Informe um inteiro positivo.`)
        }
        cleanItems.push({
          materialEntityId: mat.id,
          materialName: mat.name,
          quantity: qty,
        })
      }
      if (cleanItems.length === 0) continue
      groups.push({
        id: g.id?.trim() || randomUUID(),
        label: g.label?.trim() || undefined,
        mode: g.mode === 'any' ? 'any' : 'all',
        items: cleanItems,
      })
    }

    const requestedStatus: WorkshopRecipeStatus = input.status ?? 'review_required'
    if (requestedStatus === 'approved' && groups.length === 0) {
      throw new ValidationError(
        'Não é possível aprovar a receita sem ao menos um insumo vinculado por ID e quantidade.',
      )
    }

    let npcFee: { coin: WorkshopCoin; amount: number } | null = null
    if (input.npcFee && input.npcFee.amount > 0) {
      const amt = Math.floor(Number(input.npcFee.amount))
      if (!VALID_COINS.has(input.npcFee.coin) || !Number.isInteger(amt) || amt <= 0) {
        throw new ValidationError('Tarifa do serviço inválida.')
      }
      npcFee = { coin: input.npcFee.coin, amount: amt }
    }

    const durationMinutes =
      input.durationMinutes == null
        ? null
        : Math.max(0, Math.min(10_080, Math.floor(Number(input.durationMinutes))))

    const mastery = Math.max(0, Math.min(5, Math.floor(Number(input.requiredMasteryLevel ?? 0)))) as
      | 0
      | 1
      | 2
      | 3
      | 4
      | 5
    const rarityMeta = normalizeRarityWithOriginal(entity.extraMetadata?.originalRarity || entity.rarity)
    const existingIdx = state.recipes.findIndex(
      (r) => r.outputEntityId === entity.id || (input.id && r.id === input.id),
    )
    const prevRecipe = existingIdx >= 0 ? state.recipes[existingIdx]! : null
    const nowIso = new Date().toISOString()

    const saved: WorkshopRecipe = {
      id: prevRecipe?.id ?? input.id ?? `recipe:${entity.id}`,
      outputEntityId: entity.id,
      outputName: entity.name,
      outputKind: entity.kind,
      outputType: entity.equipmentType || entity.shopCategory || undefined,
      imageUrl: entity.imageUrl ?? null,
      rarity: rarityMeta.internal,
      originalRarityLabel: rarityMeta.originalLabel,
      rarityKey: rarityMeta.rarityKey,
      craftMode: input.craftMode === 'all' ? 'all' : 'any',
      requiredCrafts,
      requiredMasteryLevel: mastery,
      ingredientGroups: groups,
      reusableTools: (input.reusableTools ?? [])
        .map((t) => ({
          name: t.name.trim(),
          entityId: t.entityId ?? null,
          craftKey: t.craftKey ? normalizeCraftExactKey(t.craftKey) : null,
        }))
        .filter((t) => t.name.length > 0),
      sourceMaterialsText: entity.materialsText ?? prevRecipe?.sourceMaterialsText ?? null,
      sourceCraftText: entity.craftName ?? prevRecipe?.sourceCraftText ?? null,
      status: requestedStatus,
      reviewReason:
        requestedStatus === 'approved'
          ? null
          : 'Aguardando conclusão dos vínculos de materiais e aprovação do narrador.',
      npcFee,
      durationMinutes,
      attributeKey: input.attributeKey ?? prevRecipe?.attributeKey ?? 'inteligencia',
      difficulty: Math.max(0, Math.min(30, Math.floor(Number(input.difficulty ?? prevRecipe?.difficulty ?? 10)))),
      failurePolicy: input.failurePolicy === 'keep_materials' ? 'keep_materials' : 'consume_materials',
      allowedSources:
        input.allowedSources && input.allowedSources.length > 0 ? input.allowedSources : ['npc', 'self'],
      version: (prevRecipe?.version ?? 0) + 1,
      updatedAt: nowIso,
      approvedBy: requestedStatus === 'approved' ? input.actorEmail : prevRecipe?.approvedBy ?? null,
      approvedAt: requestedStatus === 'approved' ? nowIso : prevRecipe?.approvedAt ?? null,
    }

    const prevDoc = state
    const nextRecipes = [...state.recipes]
    if (existingIdx >= 0) nextRecipes[existingIdx] = saved
    else nextRecipes.unshift(saved)
    state = { ...state, recipes: nextRecipes }
    try {
      await commitDocument(DOC_ID, state)
      return saved
    } catch (err) {
      state = prevDoc
      throw err
    }
  })
}

export async function createMaterialFromRecipeReview(params: {
  name: string
  description?: string
  rarity?: string
  weightKg?: number
  craftName?: string
  ownerEmail: string
  publish?: boolean
}): Promise<ChronicleEntity> {
  const cleanName = params.name.trim()
  if (cleanName.length < 2) throw new ValidationError('Informe um nome válido para o novo material.')
  const existing = listEntities({ kind: 'equipment' }).find(
    (e) => e.shopCategory === 'materials' && foldLookup(e.name) === foldLookup(cleanName),
  )
  if (existing) return existing
  const rarityMeta = normalizeRarityWithOriginal(params.rarity ?? 'Comum')
  return createEntity({
    kind: 'equipment',
    name: cleanName,
    description: params.description?.trim() || 'Material cadastrado durante a revisão de receita.',
    visibility: params.publish === false ? 'draft' : 'published',
    shopCategory: 'materials',
    equipmentType: 'Material',
    rarity: rarityMeta.internal,
    weightKg: typeof params.weightKg === 'number' && params.weightKg >= 0 ? Number(params.weightKg.toFixed(2)) : 0.2,
    craftName: params.craftName?.trim() || undefined,
    stockTotal: 10,
    ownerEmail: params.ownerEmail.toLowerCase(),
    extraMetadata: {
      originalRarity: rarityMeta.originalLabel,
      publishDecision: params.publish === false ? 'nao' : 'sim',
    },
  })
}

/** Lista NPCs explicitamente habilitados como ferreiros ou artesãos de oficina. */
export function listEnabledWorkshopNpcs(params?: {
  craftKey?: string | null
  sessionNpcEntityIds?: Set<string> | null
}): WorkshopNpcOption[] {
  const targetCraft = params?.craftKey ? normalizeCraftExactKey(params.craftKey) : null
  const out: WorkshopNpcOption[] = []
  for (const npc of listEntities({ kind: 'npc' })) {
    const extra = npc.extraMetadata ?? {}
    if (foldLookup(extra.workshopEnabled ?? '') !== 'sim') continue
    const crafts = (extra.workshopCrafts ?? npc.craftKey ?? npc.craftName ?? '')
      .split(/[;,|]+/)
      .map((part) => normalizeCraftExactKey(part))
      .filter(Boolean)
    if (crafts.length === 0) continue
    if (targetCraft && !crafts.includes(targetCraft)) continue
    const feeAmt = Math.floor(Number(extra.workshopFeeAmount ?? 0))
    const feeCoin = extra.workshopFeeCoin as WorkshopCoin
    const fee =
      Number.isInteger(feeAmt) && feeAmt > 0 && VALID_COINS.has(feeCoin)
        ? { coin: feeCoin, amount: feeAmt }
        : null
    const availableInSession = params?.sessionNpcEntityIds
      ? params.sessionNpcEntityIds.size === 0 || params.sessionNpcEntityIds.has(npc.id)
      : true
    out.push({
      id: npc.id,
      name: npc.name,
      description: npc.description,
      roleText: npc.roleText,
      location: npc.location,
      crafts,
      fee,
      availableInSession,
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}
