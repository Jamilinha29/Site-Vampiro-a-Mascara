import { randomUUID } from 'node:crypto'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import { getEntity, listEntities, recordSessionAction, type ChronicleEntity } from './sessionsAndCatalogStore.js'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors.js'
import { scrubForPlayer } from './playerCatalogAccess.js'
import {
  applyHunterStudyRewardToCharacter,
  getCharacter,
  type CharacterStudyGrant,
  type ProfileCharacter,
} from './profileStore.js'
import { listEffectiveReference, type ReferenceEntry } from './compendiumCatalogStore.js'
import { publishSessionEvent } from './sessionRealtime.js'
import {
  HUNTER_FALLBACK_ATTRIBUTE_KEYS,
  HUNTER_STUDY_SOURCE_TYPES,
  foldLookup,
  isVampireSpecies,
  type HunterFallbackAttributeKey,
  type HunterStudySourceType,
} from './rpgRulesEngine.js'

const DOC_ID = 'hunter-studies'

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

export type StudyRevealField = 'signs' | 'habitat' | 'description' | 'resistances' | 'weaknesses'

export type HunterStudyMilestone = {
  milestoneId: string
  title: string
  acceptedSources: HunterStudySourceType[]
  requirementText: string
  pointsAmount: number
  relatedAptitudeKey: string | null
  fallbackAttributeKey: HunterFallbackAttributeKey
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

export type HunterStudyEvidence = {
  id: string
  sourceType: HunterStudySourceType
  note: string
  sessionId: string
  createdAt: string
}

export type HunterStudyRevealedDetail = {
  field: StudyRevealField
  label: string
  content: string
  revealedAt: string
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
  evidences: HunterStudyEvidence[]
  revealedDetails: HunterStudyRevealedDetail[]
  narratorFeedback?: string | null
  grantKey?: string | null
  grant?: CharacterStudyGrant | null
  sessionId: string
  createdAt: string
  updatedAt: string
  reviewedBy?: string | null
  reviewedAt?: string | null
  history: Array<{ at: string; actorEmail: string; action: string; note?: string }>
}

type HunterStudiesDocument = {
  preyConfigs: HunterOrderPreyConfig[]
  definitions: HunterStudyDefinition[]
  entries: HunterStudyEntry[]
}

let state: HunterStudiesDocument = {
  preyConfigs: [],
  definitions: [],
  entries: [],
}

const GENERIC_PREY_TOKENS = new Set(['monstro', 'monstros', 'criatura', 'criaturas', 'todos', 'todas', 'qualquer'])

const VOCABULARY_RULES: Array<{
  tokens: string[]
  categoryMatch?: string
  clueTarget?: HunterClueTarget
}> = [
  { tokens: ['demonio', 'demonios', 'infernal', 'abissal'], categoryMatch: 'demonio' },
  { tokens: ['possessao', 'possessoes', 'possuido'], clueTarget: { key: 'possessao', label: 'Possessões', kind: 'condition' } },
  { tokens: ['maldicao', 'maldicoes', 'ocultismo'], clueTarget: { key: 'maldicao', label: 'Maldições e Ritos', kind: 'clue' } },
  { tokens: ['vampiro', 'vampiros', 'cainita', 'morto-vivo', 'mortos-vivos', 'espectro', 'fantasma'], categoryMatch: 'morto-vivo' },
  { tokens: ['licantropo', 'lobisomem', 'fera', 'feras', 'besta', 'bestas'], categoryMatch: 'fera' },
  { tokens: ['bruxa', 'bruxas', 'cultista', 'cultistas', 'herege'], categoryMatch: 'cultista' },
  { tokens: ['feerico', 'fada', 'fadas'], categoryMatch: 'feerico' },
]

export async function hydrateHunterStudies() {
  const doc = await loadDocument<HunterStudiesDocument>(DOC_ID)
  if (doc?.body) {
    state = {
      preyConfigs: Array.isArray(doc.body.preyConfigs) ? doc.body.preyConfigs : [],
      definitions: Array.isArray(doc.body.definitions) ? doc.body.definitions : [],
      entries: Array.isArray(doc.body.entries) ? doc.body.entries : [],
    }
  }
}

export async function syncHunterStudiesIfStale(opts?: { fresh?: boolean }) {
  const remoteRev = await checkRemoteDocumentRevision(DOC_ID, opts)
  if (remoteRev > getLoadedDocumentRevision(DOC_ID)) {
    await hydrateHunterStudies()
  }
}

export function resetHunterStudiesForTests() {
  state = {
    preyConfigs: [],
    definitions: [],
    entries: [],
  }
}

export function normalizeHunterOrderKey(raw?: string | null): string {
  return foldLookup(raw)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/** Resolve a ordem de caça efetiva do personagem sem confundir clã vampírico nem ofício. */
export function resolveCharacterHunterOrder(
  character: Pick<ProfileCharacter, 'species' | 'clan' | 'identity'>,
): { orderKey: string; orderName: string; entry: ReferenceEntry | null } | null {
  if (isVampireSpecies(character.species)) return null
  const orders = listEffectiveReference('mortal_order', { includeProposed: true })
  const explicitKey = normalizeHunterOrderKey(character.identity?.hunterOrderKey)
  const explicitName = character.identity?.hunterOrderName?.trim() || ''

  if (explicitKey) {
    const matched =
      orders.find(
        (o) =>
          normalizeHunterOrderKey(o.itemKey) === explicitKey ||
          normalizeHunterOrderKey(o.name) === explicitKey,
      ) ?? null
    return {
      orderKey: explicitKey,
      orderName: explicitName || matched?.name || explicitKey,
      entry: matched,
    }
  }

  // Reconciliação inequívoca de fichas antigas que gravaram o nome da ordem em `clan`
  const legacyClan = character.clan?.trim()
  if (legacyClan) {
    const foldClan = foldLookup(legacyClan)
    const exact = orders.filter(
      (o) => foldLookup(o.name) === foldClan || (o.itemKey && foldLookup(o.itemKey) === foldClan),
    )
    if (exact.length === 1) {
      const matched = exact[0]!
      return {
        orderKey: normalizeHunterOrderKey(matched.itemKey || matched.name),
        orderName: matched.name,
        entry: matched,
      }
    }
  }
  return null
}

/** Gera sugestões revisáveis de presas sem jamais liberar todas as 188 fichas por termo genérico. */
export function suggestPreyMappingForOrder(order: {
  orderKey: string
  orderName: string
  sourcePreyText: string
}): {
  suggestedMonsterIds: string[]
  suggestedCategories: string[]
  suggestedClueTargets: HunterClueTarget[]
  warnings: string[]
} {
  const preyText = order.sourcePreyText.trim()
  if (!preyText) {
    return {
      suggestedMonsterIds: [],
      suggestedCategories: [],
      suggestedClueTargets: [],
      warnings: ['Sem coluna Presas preenchida — selecione alvos manualmente no painel.'],
    }
  }

  const folded = foldLookup(preyText)
  const warnings: string[] = []
  const tokens = folded.split(/[\s,;/+·-]+/).filter(Boolean)
  if (tokens.some((t) => GENERIC_PREY_TOKENS.has(t))) {
    warnings.push(
      'Categoria genérica como "Monstros" detectada — nenhuma abertura automática em massa foi aplicada. Selecione grupos ou IDs específicos.',
    )
  }

  const suggestedCategories = new Set<string>()
  const suggestedClues = new Map<string, HunterClueTarget>()
  const monsters = listEntities({ kind: 'monster' })
  const suggestedMonsterIds = new Set<string>()

  for (const rule of VOCABULARY_RULES) {
    const hit = rule.tokens.some((tok) => folded.includes(tok))
    if (!hit) continue
    if (rule.clueTarget) {
      suggestedClues.set(rule.clueTarget.key, rule.clueTarget)
    }
    if (rule.categoryMatch) {
      for (const m of monsters) {
        const hay = foldLookup(`${m.creatureType ?? ''} ${m.name}`)
        if (hay.includes(rule.categoryMatch)) {
          if (m.creatureType) suggestedCategories.add(m.creatureType)
          suggestedMonsterIds.add(m.id)
        }
      }
    }
  }

  return {
    suggestedMonsterIds: [...suggestedMonsterIds],
    suggestedCategories: [...suggestedCategories],
    suggestedClueTargets: [...suggestedClues.values()],
    warnings,
  }
}

export function listPreyConfigsForAdmin(): Array<
  HunterOrderPreyConfig & {
    suggestions: ReturnType<typeof suggestPreyMappingForOrder>
  }
> {
  const savedByKey = new Map<string, HunterOrderPreyConfig>()
  for (const cfg of state.preyConfigs) {
    savedByKey.set(normalizeHunterOrderKey(cfg.orderKey), cfg)
  }
  const orders = listEffectiveReference('mortal_order', { includeProposed: true })
  for (const order of orders) {
    const key = normalizeHunterOrderKey(order.itemKey || order.name)
    if (!key || savedByKey.has(key)) continue
    const preyText = typeof order.metadata?.prey === 'string' ? order.metadata.prey : ''
    savedByKey.set(key, {
      orderKey: key,
      orderName: order.name,
      sourcePreyText: preyText,
      allowedMonsterIds: [],
      allowedCategories: [],
      excludedMonsterIds: [],
      clueTargets: [],
      approved: false,
      updatedAt: order.updatedAt,
      approvedBy: null,
    })
  }
  return [...savedByKey.values()]
    .map((cfg) => ({
      ...cfg,
      suggestions: suggestPreyMappingForOrder(cfg),
    }))
    .sort((a, b) => a.orderName.localeCompare(b.orderName, 'pt-BR'))
}

export async function saveHunterOrderPreyConfig(input: {
  orderKey: string
  orderName: string
  sourcePreyText?: string
  allowedMonsterIds: string[]
  allowedCategories: string[]
  excludedMonsterIds?: string[]
  clueTargets?: HunterClueTarget[]
  approved: boolean
  actorEmail: string
}): Promise<HunterOrderPreyConfig> {
  return runExclusive('store:hunter-studies', async () => {
    await syncHunterStudiesIfStale({ fresh: true }).catch(() => undefined)
    const key = normalizeHunterOrderKey(input.orderKey)
    if (!key) throw new ValidationError('Informe a chave da ordem de caçadores.')

    const validCategories = [...new Set(input.allowedCategories.map((c) => c.trim()).filter(Boolean))].filter(
      (cat) => !GENERIC_PREY_TOKENS.has(foldLookup(cat)),
    )
    const validMonsterIds = [...new Set(input.allowedMonsterIds.map((id) => id.trim()).filter(Boolean))]
    const excludedIds = [...new Set((input.excludedMonsterIds ?? []).map((id) => id.trim()).filter(Boolean))]
    const clueTargets = (input.clueTargets ?? [])
      .map((c) => ({
        key: normalizeHunterOrderKey(c.key || c.label),
        label: c.label.trim(),
        kind: c.kind === 'condition' ? ('condition' as const) : ('clue' as const),
      }))
      .filter((c) => c.key && c.label)

    if (input.approved && validMonsterIds.length === 0 && validCategories.length === 0 && clueTargets.length === 0) {
      throw new ValidationError('Vincule ao menos um monstro, categoria específica ou pista/condição antes de aprovar as presas.')
    }

    const nowIso = new Date().toISOString()
    const saved: HunterOrderPreyConfig = {
      orderKey: key,
      orderName: input.orderName.trim() || key,
      sourcePreyText: input.sourcePreyText?.trim() ?? '',
      allowedMonsterIds: validMonsterIds,
      allowedCategories: validCategories,
      excludedMonsterIds: excludedIds,
      clueTargets,
      approved: Boolean(input.approved),
      updatedAt: nowIso,
      approvedBy: input.approved ? input.actorEmail : null,
    }

    const prev = state
    const next = state.preyConfigs.filter((c) => normalizeHunterOrderKey(c.orderKey) !== key)
    next.unshift(saved)
    state = { ...state, preyConfigs: next }
    try {
      await commitDocument(DOC_ID, state)
      return saved
    } catch (err) {
      state = prev
      throw err
    }
  })
}

export function listStudyDefinitions(orderKey?: string): HunterStudyDefinition[] {
  if (!orderKey) return [...state.definitions]
  const key = normalizeHunterOrderKey(orderKey)
  return state.definitions.filter((d) => normalizeHunterOrderKey(d.orderKey) === key)
}

export async function saveHunterStudyDefinition(input: {
  id?: string
  orderKey: string
  targetKind: 'monster' | 'category' | 'clue'
  targetId: string
  targetLabel: string
  stages: Array<{
    milestoneId?: string
    title: string
    acceptedSources?: HunterStudySourceType[]
    requirementText?: string
    pointsAmount?: number
    relatedAptitudeKey?: string | null
    fallbackAttributeKey?: HunterFallbackAttributeKey
    revealFields?: StudyRevealField[]
    allowWeaknessReveal?: boolean
  }>
}): Promise<HunterStudyDefinition> {
  return runExclusive('store:hunter-studies', async () => {
    await syncHunterStudiesIfStale({ fresh: true }).catch(() => undefined)
    const orderKey = normalizeHunterOrderKey(input.orderKey)
    if (!orderKey) throw new ValidationError('Informe a ordem de caça do estudo.')
    if (!input.targetId.trim() || !input.targetLabel.trim()) {
      throw new ValidationError('Informe o alvo do estudo.')
    }
    if (!input.stages.length) {
      throw new ValidationError('Configure ao menos uma etapa/marco para o estudo.')
    }
    const allowedFallbacks = new Set<string>(HUNTER_FALLBACK_ATTRIBUTE_KEYS as readonly string[])
    const allowedSources = new Set<string>(HUNTER_STUDY_SOURCE_TYPES as readonly string[])
    const stages: HunterStudyMilestone[] = input.stages.map((st, idx) => {
      const fallback = st.fallbackAttributeKey && allowedFallbacks.has(st.fallbackAttributeKey)
        ? st.fallbackAttributeKey
        : 'raciocinio'
      const sources = (st.acceptedSources ?? ['tomo', 'rastros', 'observacao', 'relatos', 'mentoria']).filter((s) =>
        allowedSources.has(s),
      ) as HunterStudySourceType[]
      return {
        milestoneId: st.milestoneId?.trim() || `marco_${idx + 1}`,
        title: st.title.trim() || `Etapa ${idx + 1}`,
        acceptedSources: sources.length > 0 ? sources : ['tomo', 'rastros'],
        requirementText: st.requirementText?.trim() || 'Registrar evidência válida em mesa.',
        pointsAmount: Math.max(1, Math.min(5, Math.floor(Number(st.pointsAmount ?? 1)))),
        relatedAptitudeKey: st.relatedAptitudeKey?.trim() || null,
        fallbackAttributeKey: fallback,
        revealFields: (st.revealFields ?? ['signs', 'habitat']).filter((f) =>
          f !== 'weaknesses' || Boolean(st.allowWeaknessReveal),
        ),
        allowWeaknessReveal: Boolean(st.allowWeaknessReveal),
      }
    })

    const saved: HunterStudyDefinition = {
      id: input.id?.trim() || randomUUID(),
      orderKey,
      targetKind: input.targetKind,
      targetId: input.targetId.trim(),
      targetLabel: input.targetLabel.trim(),
      stages,
      updatedAt: new Date().toISOString(),
    }

    const prev = state
    const next = state.definitions.filter((d) => d.id !== saved.id)
    next.unshift(saved)
    state = { ...state, definitions: next }
    try {
      await commitDocument(DOC_ID, state)
      return saved
    } catch (err) {
      state = prev
      throw err
    }
  })
}

function isTargetAllowedForOrder(
  cfg: HunterOrderPreyConfig | null,
  targetKind: 'monster' | 'category' | 'clue',
  targetId: string,
): boolean {
  if (!cfg || !cfg.approved) return false
  if (targetKind === 'monster') {
    if (cfg.excludedMonsterIds.includes(targetId)) return false
    if (cfg.allowedMonsterIds.includes(targetId)) return true
    const entity = getEntity(targetId)
    if (!entity || entity.kind !== 'monster') return false
    const catFold = foldLookup(entity.creatureType)
    return cfg.allowedCategories.some((c) => foldLookup(c) === catFold)
  }
  if (targetKind === 'category') {
    const f = foldLookup(targetId)
    return cfg.allowedCategories.some((c) => foldLookup(c) === f)
  }
  const clueKey = normalizeHunterOrderKey(targetId)
  return cfg.clueTargets.some((c) => normalizeHunterOrderKey(c.key) === clueKey)
}

function listAllowedTargetsForOrder(cfg: HunterOrderPreyConfig | null) {
  if (!cfg || !cfg.approved) return []
  const excluded = new Set(cfg.excludedMonsterIds)
  const allowedCats = new Set(cfg.allowedCategories.map((c) => foldLookup(c)))
  const allowedIds = new Set(cfg.allowedMonsterIds)
  const targets: Array<{
    targetKind: 'monster' | 'category' | 'clue'
    targetId: string
    targetLabel: string
    creatureType?: string
  }> = []

  for (const monster of listEntities({ kind: 'monster' })) {
    if (excluded.has(monster.id)) continue
    const matchesDirect = allowedIds.has(monster.id)
    const matchesCat = monster.creatureType ? allowedCats.has(foldLookup(monster.creatureType)) : false
    if (!matchesDirect && !matchesCat) continue
    targets.push({
      targetKind: 'monster',
      targetId: monster.id,
      targetLabel: monster.name,
      creatureType: monster.creatureType,
    })
  }
  for (const clue of cfg.clueTargets) {
    targets.push({
      targetKind: 'clue',
      targetId: clue.key,
      targetLabel: clue.label,
    })
  }
  return targets
}

/** Visão do Caderno de Estudos estritamente individual por personagem (sem vazamento entre jogadores). */
export function getCharacterStudiesWorkspace(params: {
  email: string
  characterId: string
  sessionId?: string
}) {
  const character = getCharacter(params.email, params.characterId)
  if (!character) throw new NotFoundError('Personagem não encontrado.')
  const order = resolveCharacterHunterOrder(character)
  const preyConfig = order
    ? state.preyConfigs.find((c) => normalizeHunterOrderKey(c.orderKey) === order.orderKey) ?? null
    : null
  const allowedTargets = listAllowedTargetsForOrder(preyConfig)
  const definitions = order
    ? state.definitions.filter((d) => {
        if (normalizeHunterOrderKey(d.orderKey) !== order.orderKey) return false
        return isTargetAllowedForOrder(preyConfig, d.targetKind, d.targetId)
      })
    : []
  const myEntries = state.entries
    .filter(
      (e) =>
        e.email.toLowerCase() === params.email.toLowerCase() &&
        e.characterId === character.id,
    )
    .map((entry) => scrubForPlayer(entry))

  return {
    characterId: character.id,
    characterName: character.name,
    order: order
      ? {
          orderKey: order.orderKey,
          orderName: order.orderName,
          preyApproved: Boolean(preyConfig?.approved),
          sourcePreyText: preyConfig?.sourcePreyText ?? (typeof order.entry?.metadata?.prey === 'string' ? order.entry.metadata.prey : ''),
        }
      : null,
    allowedTargets,
    definitions: definitions.map((d) => scrubForPlayer(d)),
    entries: myEntries,
    studyGrants: (character.studyGrants ?? []).map((g) => scrubForPlayer(g)),
    canSubmitLive: Boolean(params.sessionId),
  }
}

export async function recordHunterStudyEvidence(params: {
  email: string
  characterId: string
  sessionId: string
  studyId: string
  milestoneId: string
  sourceType: HunterStudySourceType
  note: string
  submitToNarrator?: boolean
  campaignScope?: string
}): Promise<HunterStudyEntry> {
  return runExclusive('store:hunter-studies', async () => {
    await syncHunterStudiesIfStale({ fresh: true }).catch(() => undefined)
    const character = getCharacter(params.email, params.characterId)
    if (!character) throw new NotFoundError('Personagem não encontrado.')
    const order = resolveCharacterHunterOrder(character)
    if (!order) {
      throw new ForbiddenError('Este personagem não pertence a uma ordem de caçadores habilitada para estudos.')
    }
    const preyConfig =
      state.preyConfigs.find((c) => normalizeHunterOrderKey(c.orderKey) === order.orderKey) ?? null
    const def = state.definitions.find(
      (d) => d.id === params.studyId && normalizeHunterOrderKey(d.orderKey) === order.orderKey,
    )
    if (!def) {
      throw new NotFoundError('Estudo não encontrado para a ordem deste personagem.')
    }
    if (!isTargetAllowedForOrder(preyConfig, def.targetKind, def.targetId)) {
      throw new ForbiddenError('Este alvo está fora das presas autorizadas para a sua ordem de caçadores.')
    }
    const stage = def.stages.find((s) => s.milestoneId === params.milestoneId)
    if (!stage) throw new NotFoundError('Etapa/marco de estudo não encontrado.')
    if (!stage.acceptedSources.includes(params.sourceType)) {
      throw new ValidationError(`Fonte "${params.sourceType}" não aceita nesta etapa do estudo.`)
    }
    const cleanNote = params.note.trim()
    if (cleanNote.length < 3) {
      throw new ValidationError('Descreva a evidência, pista ou observação obtida antes de registrar.')
    }

    const scope = params.campaignScope?.trim() || 'default'
    const nowIso = new Date().toISOString()
    let entry = state.entries.find(
      (e) =>
        e.campaignScope === scope &&
        e.characterId === character.id &&
        e.studyId === def.id &&
        e.milestoneId === stage.milestoneId,
    )

    if (entry && entry.status === 'approved') {
      throw new ConflictError('Este marco de estudo já foi validado pelo narrador.')
    }

    const evidence: HunterStudyEvidence = {
      id: randomUUID(),
      sourceType: params.sourceType,
      note: cleanNote,
      sessionId: params.sessionId,
      createdAt: nowIso,
    }

    if (!entry) {
      entry = {
        id: randomUUID(),
        campaignScope: scope,
        email: params.email.toLowerCase(),
        characterId: character.id,
        characterName: character.name,
        orderKey: order.orderKey,
        studyId: def.id,
        milestoneId: stage.milestoneId,
        targetKind: def.targetKind,
        targetId: def.targetId,
        targetLabel: def.targetLabel,
        status: params.submitToNarrator ? 'submitted' : 'in_progress',
        evidences: [evidence],
        revealedDetails: [],
        sessionId: params.sessionId,
        createdAt: nowIso,
        updatedAt: nowIso,
        history: [
          {
            at: nowIso,
            actorEmail: params.email,
            action: params.submitToNarrator ? 'submitted' : 'evidence_recorded',
            note: cleanNote,
          },
        ],
      }
      state.entries.unshift(entry)
    } else {
      entry.evidences.push(evidence)
      entry.sessionId = params.sessionId
      entry.updatedAt = nowIso
      if (params.submitToNarrator) entry.status = 'submitted'
      else if (entry.status === 'rejected' || entry.status === 'needs_revision') entry.status = 'in_progress'
      entry.history.unshift({
        at: nowIso,
        actorEmail: params.email,
        action: params.submitToNarrator ? 'submitted' : 'evidence_recorded',
        note: cleanNote,
      })
    }

    await commitDocument(DOC_ID, state)
    if (params.submitToNarrator) {
      await recordSessionAction({
        sessionId: params.sessionId,
        actorEmail: params.email,
        characterId: character.id,
        characterName: character.name,
        kind: 'declaration',
        summary: `${character.name} enviou estudo sobre ${def.targetLabel} (${stage.title}) ao narrador`,
      }).catch(() => undefined)
    }
    publishSessionEvent(params.sessionId, 'study_update', { entryId: entry.id })
    return scrubForPlayer(entry)
  })
}

export async function submitHunterStudyToNarrator(params: {
  email: string
  characterId: string
  sessionId: string
  entryId: string
}): Promise<HunterStudyEntry> {
  return runExclusive('store:hunter-studies', async () => {
    await syncHunterStudiesIfStale({ fresh: true }).catch(() => undefined)
    const entry = state.entries.find(
      (e) =>
        e.id === params.entryId &&
        e.email.toLowerCase() === params.email.toLowerCase() &&
        e.characterId === params.characterId,
    )
    if (!entry) throw new NotFoundError('Registro de estudo não encontrado.')
    if (entry.status === 'approved') return scrubForPlayer(entry)
    if (entry.evidences.length === 0) {
      throw new ValidationError('Registre ao menos uma evidência antes de enviar ao narrador.')
    }
    const nowIso = new Date().toISOString()
    entry.status = 'submitted'
    entry.sessionId = params.sessionId
    entry.updatedAt = nowIso
    entry.history.unshift({ at: nowIso, actorEmail: params.email, action: 'submitted' })
    await commitDocument(DOC_ID, state)
    publishSessionEvent(params.sessionId, 'study_update', { entryId: entry.id })
    return scrubForPlayer(entry)
  })
}

export function listHunterStudyQueueForAdmin(sessionId?: string) {
  return {
    preyConfigs: listPreyConfigsForAdmin(),
    definitions: listStudyDefinitions(),
    entries: state.entries
      .filter((e) => !sessionId || e.sessionId === sessionId || e.status === 'submitted')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  }
}

const FIELD_LABELS: Record<StudyRevealField, string> = {
  signs: 'Sinais e rastros',
  habitat: 'Habitat',
  description: 'Conhecimento de campo',
  resistances: 'Resistências',
  weaknesses: 'Fraquezas',
}

function extractAuthorizedDiscoveryFields(
  entity: ChronicleEntity | null,
  fields: StudyRevealField[],
  allowWeakness: boolean,
  customNote?: string,
): HunterStudyRevealedDetail[] {
  const nowIso = new Date().toISOString()
  const out: HunterStudyRevealedDetail[] = []
  for (const field of fields) {
    if (field === 'weaknesses' && !allowWeakness) continue
    let value = ''
    if (entity) {
      if (field === 'signs') value = entity.signs?.trim() ?? ''
      else if (field === 'habitat') value = entity.habitatText?.trim() || entity.location?.trim() || ''
      else if (field === 'description') value = entity.description?.trim() ?? ''
      else if (field === 'resistances') value = entity.resistances?.trim() ?? ''
      else if (field === 'weaknesses') value = entity.weaknesses?.trim() ?? ''
    }
    if (value) {
      out.push({ field, label: FIELD_LABELS[field], content: value, revealedAt: nowIso })
    }
  }
  if (customNote?.trim()) {
    out.push({
      field: 'description',
      label: 'Descoberta validada',
      content: customNote.trim(),
      revealedAt: nowIso,
    })
  }
  return out
}

export async function reviewHunterStudyByNarrator(params: {
  sessionId: string
  entryId: string
  decision: 'approve' | 'request_more' | 'reject'
  feedback?: string
  pointsAmountOverride?: number
  relatedAptitudeKeyOverride?: string | null
  fallbackAttributeKeyOverride?: HunterFallbackAttributeKey
  revealFieldsOverride?: StudyRevealField[]
  allowWeaknessReveal?: boolean
  discoveryNote?: string
  actorEmail: string
}): Promise<{ entry: HunterStudyEntry; grant: CharacterStudyGrant | null; replayed: boolean }> {
  return runExclusive('store:hunter-studies', async () => {
    await syncHunterStudiesIfStale({ fresh: true }).catch(() => undefined)
    const entry = state.entries.find((e) => e.id === params.entryId)
    if (!entry) throw new NotFoundError('Registro de estudo não encontrado.')

    const nowIso = new Date().toISOString()

    if (params.decision === 'request_more' || params.decision === 'reject') {
      if (entry.status === 'approved') {
        throw new ConflictError('Um marco de estudo já aprovado não pode ser rejeitado retroativamente.')
      }
      entry.status = params.decision === 'reject' ? 'rejected' : 'needs_revision'
      entry.narratorFeedback = params.feedback?.trim() || null
      entry.reviewedBy = params.actorEmail
      entry.reviewedAt = nowIso
      entry.updatedAt = nowIso
      entry.history.unshift({
        at: nowIso,
        actorEmail: params.actorEmail,
        action: params.decision,
        note: params.feedback?.trim() || undefined,
      })
      await commitDocument(DOC_ID, state)
      publishSessionEvent(params.sessionId, 'study_update', { entryId: entry.id })
      return { entry, grant: null, replayed: false }
    }

    // decision === 'approve'
    if (entry.status === 'approved' && entry.grant) {
      return { entry, grant: entry.grant, replayed: true }
    }

    const def = state.definitions.find((d) => d.id === entry.studyId)
    const stage = def?.stages.find((s) => s.milestoneId === entry.milestoneId)
    const preyConfig =
      state.preyConfigs.find((c) => normalizeHunterOrderKey(c.orderKey) === entry.orderKey) ?? null
    if (!def || !stage || !isTargetAllowedForOrder(preyConfig, entry.targetKind, entry.targetId)) {
      throw new ForbiddenError('Alvo ou marco fora das presas aprovadas da ordem de caça.')
    }

    const grantKey = `${entry.campaignScope}:${entry.characterId}:${entry.studyId}:${entry.milestoneId}`
    const pointsAmount = params.pointsAmountOverride ?? stage.pointsAmount
    const relatedAptitudeKey =
      params.relatedAptitudeKeyOverride !== undefined
        ? params.relatedAptitudeKeyOverride
        : stage.relatedAptitudeKey
    const fallbackAttributeKey = params.fallbackAttributeKeyOverride ?? stage.fallbackAttributeKey

    const rewardRes = await applyHunterStudyRewardToCharacter({
      email: entry.email,
      characterId: entry.characterId,
      grantKey,
      studyId: entry.studyId,
      milestoneId: entry.milestoneId,
      orderKey: entry.orderKey,
      targetLabel: entry.targetLabel,
      pointsAmount,
      relatedAptitudeKey,
      fallbackAttributeKey,
      sessionId: params.sessionId,
      approvedBy: params.actorEmail,
    })

    const targetEntity = entry.targetKind === 'monster' ? getEntity(entry.targetId) : null
    const revealFields = params.revealFieldsOverride ?? stage.revealFields
    const allowWeakness = params.allowWeaknessReveal ?? Boolean(stage.allowWeaknessReveal)
    const discovered = extractAuthorizedDiscoveryFields(
      targetEntity,
      revealFields,
      allowWeakness,
      params.discoveryNote,
    )

    entry.status = 'approved'
    entry.narratorFeedback = params.feedback?.trim() || null
    entry.grantKey = grantKey
    entry.grant = rewardRes.grant
    entry.revealedDetails = [...entry.revealedDetails, ...discovered]
    entry.reviewedBy = params.actorEmail
    entry.reviewedAt = nowIso
    entry.updatedAt = nowIso
    entry.history.unshift({
      at: nowIso,
      actorEmail: params.actorEmail,
      action: 'approved',
      note:
        rewardRes.grant.status === 'applied'
          ? `+${rewardRes.grant.delta} em ${rewardRes.grant.targetKey}`
          : rewardRes.grant.reason,
    })

    await commitDocument(DOC_ID, state)
    publishSessionEvent(params.sessionId, 'study_update', { entryId: entry.id, characterId: entry.characterId })
    publishSessionEvent(params.sessionId, 'vitals_update', { characterId: entry.characterId })
    return { entry, grant: rewardRes.grant, replayed: rewardRes.replayed }
  })
}
