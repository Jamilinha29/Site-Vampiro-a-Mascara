import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import { AppError, ConflictError, ForbiddenError, ValidationError } from './errors.js'
import {
  computeCaBaseFromRoll,
  computeMaxHp,
  computeMaxMana,
  dieSidesFromNotation,
  foldLookup,
  getOfficialClassProfile,
  isMagicClassProfile,
  isVampireSpecies,
  resolveSpeciesTraitRaceKey,
} from './valdombraRules.js'

export type CreationVitalKind = 'hp' | 'mana' | 'ca'

type DraftRollRecord = {
  draftId: string
  email: string
  characterClass: string
  classChanges: number
  baseHpDie: string | null
  baseHpRoll: number | null
  baseManaDie: string | null
  baseManaRoll: number | null
  baseCaDie: string | null
  baseCaBaseRoll: number | null
  hpDie: string | null
  hpRoll: number | null
  manaDie: string | null
  manaRoll: number | null
  caDie: string | null
  caBaseRoll: number | null
  used: boolean
  createdAtMs: number
  expiresAtMs: number
}

const DOC_ID = 'creation-roll-tokens'
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000
const MAX_STORED_DRAFTS = 400
const draftRolls = new Map<string, DraftRollRecord>()
let runtimeEphemeralSecret: string | null = null

function getRollSigningSecret(): string {
  const fromEnv =
    process.env.CREATION_ROLL_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (fromEnv) return fromEnv
  if (!runtimeEphemeralSecret) {
    runtimeEphemeralSecret = randomBytes(32).toString('hex')
  }
  return runtimeEphemeralSecret
}

function signDraftId(draftId: string): string {
  const sig = createHmac('sha256', getRollSigningSecret()).update(draftId).digest('base64url')
  return `${draftId}.${sig}`
}

function verifyAndExtractDraftId(token: string): string | null {
  const trimmed = token.trim()
  const dot = trimmed.indexOf('.')
  if (dot <= 0) return null
  const draftId = trimmed.slice(0, dot)
  const providedSig = trimmed.slice(dot + 1)
  if (!draftId || !providedSig) return null
  const expectedSig = createHmac('sha256', getRollSigningSecret()).update(draftId).digest('base64url')
  const a = Buffer.from(providedSig, 'utf8')
  const b = Buffer.from(expectedSig, 'utf8')
  if (a.length !== b.length) return null
  return timingSafeEqual(a, b) ? draftId : null
}

function pruneExpiredDrafts(now = Date.now()): boolean {
  let changed = false
  for (const [key, val] of draftRolls.entries()) {
    const exp = val.expiresAtMs || val.createdAtMs + DRAFT_TTL_MS
    if (now > exp || val.used) {
      draftRolls.delete(key)
      changed = true
    }
  }
  return changed
}

export async function hydrateCreationRollTokens(): Promise<void> {
  const doc = await loadDocument<DraftRollRecord[]>(DOC_ID)
  if (!doc || !Array.isArray(doc.body)) return
  draftRolls.clear()
  const now = Date.now()
  for (const row of doc.body) {
    if (!row?.draftId || !row?.email) continue
    const exp = row.expiresAtMs || row.createdAtMs + DRAFT_TTL_MS
    if (row.used || now > exp) continue
    draftRolls.set(row.draftId, {
      ...row,
      baseHpDie: row.baseHpDie ?? row.hpDie,
      baseHpRoll: row.baseHpRoll ?? row.hpRoll,
      baseManaDie: row.baseManaDie ?? row.manaDie,
      baseManaRoll: row.baseManaRoll ?? row.manaRoll,
      baseCaDie: row.baseCaDie ?? row.caDie,
      baseCaBaseRoll: row.baseCaBaseRoll ?? row.caBaseRoll,
      expiresAtMs: exp,
    })
  }
}

async function syncCreationRollTokensIfStale(opts?: { fresh?: boolean }): Promise<void> {
  const remoteRev = await checkRemoteDocumentRevision(DOC_ID, opts)
  if (remoteRev > getLoadedDocumentRevision(DOC_ID)) {
    await hydrateCreationRollTokens()
  }
}

async function persistDraftRolls(removedDraftIds?: ReadonlySet<string>): Promise<void> {
  pruneExpiredDrafts()
  const list = [...draftRolls.values()]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, MAX_STORED_DRAFTS)
  try {
    await commitDocument(DOC_ID, list)
  } catch (err) {
    if (err instanceof ConflictError) {
      const remoteDoc = await loadDocument<DraftRollRecord[]>(DOC_ID).catch(() => null)
      if (remoteDoc && Array.isArray(remoteDoc.body)) {
        const merged = new Map<string, DraftRollRecord>()
        for (const r of remoteDoc.body) {
          if (
            r?.draftId &&
            !r.used &&
            !removedDraftIds?.has(r.draftId) &&
            Date.now() <= (r.expiresAtMs || r.createdAtMs + DRAFT_TTL_MS)
          ) {
            merged.set(r.draftId, r)
          }
        }
        for (const [k, v] of draftRolls.entries()) {
          if (!v.used && !removedDraftIds?.has(k)) merged.set(k, v)
          else merged.delete(k)
        }
        if (removedDraftIds) {
          for (const removedId of removedDraftIds) merged.delete(removedId)
        }
        draftRolls.clear()
        for (const [k, v] of merged.entries()) draftRolls.set(k, v)
        await commitDocument(DOC_ID, [...draftRolls.values()].slice(0, MAX_STORED_DRAFTS)).catch(() => undefined)
      }
      return
    }
    throw err
  }
}

function randomDie(sides: number): number {
  const max = Math.max(1, Math.floor(sides))
  const byte = randomBytes(4).readUInt32BE(0)
  return (byte % max) + 1
}

export function scaleRollProportionally(oldRoll: number | null, oldDie: string | null, newDie: string | null): number | null {
  if (oldRoll == null || !newDie) return oldRoll
  const oldSides = dieSidesFromNotation(oldDie) ?? 10
  const newSides = dieSidesFromNotation(newDie) ?? oldSides
  if (oldSides === newSides) return oldRoll
  const scaled = Math.round((oldRoll * newSides) / oldSides)
  return Math.max(1, Math.min(newSides, Math.trunc(scaled)))
}

export function speciesClassUsesMana(species?: string | null, characterClass?: string | null): boolean {
  if (isVampireSpecies(species)) return false
  if (resolveSpeciesTraitRaceKey(species) === 'feerico') return true
  return isMagicClassProfile(characterClass)
}

function applyClassConversionFromBase(record: DraftRollRecord, targetClass: string) {
  const profile = getOfficialClassProfile(targetClass)
  if (!profile) {
    throw new ValidationError('Escolha uma classe oficial válida antes de converter os dados vitais.')
  }
  const hpRoll = scaleRollProportionally(record.baseHpRoll ?? record.hpRoll, record.baseHpDie ?? record.hpDie, profile.hpDie)
  const manaRoll = scaleRollProportionally(
    record.baseManaRoll ?? record.manaRoll,
    record.baseManaDie ?? record.manaDie,
    profile.manaDie,
  )
  const caBaseRoll = scaleRollProportionally(
    record.baseCaBaseRoll ?? record.caBaseRoll,
    record.baseCaDie ?? record.caDie,
    profile.caDie,
  )
  return {
    profile,
    hpDie: hpRoll != null ? profile.hpDie : record.hpDie,
    hpRoll,
    manaDie: manaRoll != null ? profile.manaDie : record.manaDie,
    manaRoll,
    caDie: caBaseRoll != null ? profile.caDie : record.caDie,
    caBaseRoll,
  }
}

function buildExpiredRollError() {
  return new AppError(
    410,
    'ROLL_TOKEN_EXPIRED',
    'O registro travado das rolagens vitais expirou. Seus textos e escolhas foram preservados; refaça apenas as rolagens vitais.',
    { expose: true },
  )
}

export async function performSingleCreationRoll(params: {
  email: string
  draftRollToken?: string | null
  vitalKind: CreationVitalKind
  characterClass: string
  species: string
}) {
  return runExclusive('store:creation-rolls', async () => {
    await syncCreationRollTokensIfStale({ fresh: true }).catch(() => undefined)
    pruneExpiredDrafts()
    const ownerEmail = params.email.trim().toLowerCase()
    const cleanClass = params.characterClass.trim()
    const profile = getOfficialClassProfile(cleanClass)
    if (!profile) {
      throw new ValidationError('Escolha uma classe oficial válida antes de rolar os dados vitais.')
    }

    let record: DraftRollRecord | null = null
    if (params.draftRollToken?.trim()) {
      const draftId = verifyAndExtractDraftId(params.draftRollToken)
      if (!draftId) {
        throw new ForbiddenError('Registro de rolagem inicial inválido ou adulterado.')
      }
      const found = draftRolls.get(draftId)
      if (!found) {
        throw buildExpiredRollError()
      }
      if (found.email !== ownerEmail) {
        throw new ForbiddenError('Token de rolagem não pertence ao jogador atual.')
      }
      if (found.used) {
        throw new ConflictError('Esta criação já foi concluída; inicie uma nova ficha para rolar novamente.')
      }
      record = found

      if (foldLookup(record.characterClass) !== foldLookup(cleanClass)) {
        if (record.classChanges >= 2) {
          throw new ConflictError(
            'Limite de alterações de classe após rolagens atingido para esta ficha em criação.',
          )
        }
        const converted = applyClassConversionFromBase(record, cleanClass)
        record.classChanges += 1
        record.hpRoll = converted.hpRoll
        record.hpDie = converted.hpDie
        record.manaRoll = converted.manaRoll
        record.manaDie = converted.manaDie
        record.caBaseRoll = converted.caBaseRoll
        record.caDie = converted.caDie
        record.characterClass = cleanClass
      }
    } else {
      const draftId = randomUUID()
      const now = Date.now()
      record = {
        draftId,
        email: ownerEmail,
        characterClass: cleanClass,
        classChanges: 0,
        baseHpDie: null,
        baseHpRoll: null,
        baseManaDie: null,
        baseManaRoll: null,
        baseCaDie: null,
        baseCaBaseRoll: null,
        hpDie: null,
        hpRoll: null,
        manaDie: null,
        manaRoll: null,
        caDie: null,
        caBaseRoll: null,
        used: false,
        createdAtMs: now,
        expiresAtMs: now + DRAFT_TTL_MS,
      }
      draftRolls.set(draftId, record)
    }

    const usesMana = speciesClassUsesMana(params.species, cleanClass)

    if (params.vitalKind === 'hp') {
      if (record.hpRoll != null) {
        throw new ConflictError('A rolagem de HP já foi realizada e está travada para esta criação.')
      }
      const sides = dieSidesFromNotation(profile.hpDie) ?? 8
      const rolled = randomDie(sides)
      record.hpDie = profile.hpDie
      record.hpRoll = rolled
      record.baseHpDie = profile.hpDie
      record.baseHpRoll = rolled
    } else if (params.vitalKind === 'mana') {
      if (!usesMana) {
        throw new ValidationError('Esta combinação de espécie e classe não utiliza reserva de Mana ou Glamour.')
      }
      if (record.manaRoll != null) {
        throw new ConflictError('A rolagem de Mana já foi realizada e está travada para esta criação.')
      }
      const sides = dieSidesFromNotation(profile.manaDie) ?? 6
      const rolled = randomDie(sides)
      record.manaDie = profile.manaDie
      record.manaRoll = rolled
      record.baseManaDie = profile.manaDie
      record.baseManaRoll = rolled
    } else if (params.vitalKind === 'ca') {
      if (record.caBaseRoll != null) {
        throw new ConflictError('A rolagem de CA Base já foi realizada e está travada para esta criação.')
      }
      const sides = dieSidesFromNotation(profile.caDie) ?? 8
      const rolled = randomDie(sides)
      record.caDie = profile.caDie
      record.caBaseRoll = rolled
      record.baseCaDie = profile.caDie
      record.baseCaBaseRoll = rolled
    }

    await persistDraftRolls()
    const signedToken = signDraftId(record.draftId)
    return {
      draftRollToken: signedToken,
      characterClass: record.characterClass,
      usesMana,
      expiresAt: new Date(record.expiresAtMs).toISOString(),
      locked: {
        hp: record.hpRoll != null,
        mana: record.manaRoll != null,
        ca: record.caBaseRoll != null,
      },
      rolls: {
        hpDie: record.hpDie,
        hpRoll: record.hpRoll,
        manaDie: record.manaDie,
        manaRoll: record.manaRoll,
        caDie: record.caDie,
        caBaseRoll: record.caBaseRoll,
      },
    }
  })
}

/**
 * R11: Conversão canônica única no servidor ao trocar classe durante a criação,
 * derivando sempre das rolagens originais para impedir desvio em idas e voltas.
 */
export async function convertCreationRollForClass(params: {
  email: string
  draftRollToken: string
  characterClass: string
  species: string
  attributes?: Record<string, number>
}) {
  return runExclusive('store:creation-rolls', async () => {
    await syncCreationRollTokensIfStale({ fresh: true }).catch(() => undefined)
    pruneExpiredDrafts()
    const ownerEmail = params.email.trim().toLowerCase()
    const draftId = verifyAndExtractDraftId(params.draftRollToken)
    if (!draftId) {
      throw new ForbiddenError('Token de rolagem da criação inválido.')
    }
    const record = draftRolls.get(draftId)
    if (!record) {
      throw buildExpiredRollError()
    }
    if (record.email !== ownerEmail || record.used) {
      throw new ForbiddenError('Rolagem de criação já utilizada ou pertencente a outra conta.')
    }
    const cleanClass = params.characterClass.trim()
    const converted = applyClassConversionFromBase(record, cleanClass)
    const usesMana = speciesClassUsesMana(params.species, cleanClass)
    const attrs = params.attributes ?? {}
    const hpMax = converted.hpRoll != null ? computeMaxHp(converted.hpRoll, attrs) : null
    const manaMax = usesMana && converted.manaRoll != null ? computeMaxMana(converted.manaRoll, cleanClass, attrs) : null
    const caBase = converted.caBaseRoll != null ? computeCaBaseFromRoll(converted.caBaseRoll) : null

    return {
      draftRollToken: signDraftId(record.draftId),
      characterClass: converted.profile.className,
      usesMana,
      hpDie: converted.profile.hpDie,
      hpRoll: converted.hpRoll,
      manaDie: converted.profile.manaDie,
      manaRoll: usesMana ? converted.manaRoll : null,
      caDie: converted.profile.caDie,
      caBaseRoll: converted.caBaseRoll,
      hpMax,
      manaMax,
      caBase,
    }
  })
}

export async function validateCreationRollToken(params: {
  token: string
  email: string
  characterClass: string | null | undefined
  species: string
  hpRoll: number | null | undefined
  manaRoll: number | null | undefined
  caBaseRoll: number | null | undefined
}): Promise<{ draftId: string; hpRoll: number | null; manaRoll: number | null; caBaseRoll: number | null }> {
  await syncCreationRollTokensIfStale({ fresh: true }).catch(() => undefined)
  pruneExpiredDrafts()
  const draftId = verifyAndExtractDraftId(params.token)
  if (!draftId) {
    throw new ForbiddenError('Token de rolagem da criação inválido.')
  }
  const record = draftRolls.get(draftId)
  const ownerEmail = params.email.trim().toLowerCase()
  if (!record) {
    throw buildExpiredRollError()
  }
  if (record.email !== ownerEmail || record.used) {
    throw new ForbiddenError('Rolagem de criação já utilizada ou pertencente a outra conta.')
  }
  const profile = getOfficialClassProfile(params.characterClass)
  let effectiveHp = record.hpRoll
  let effectiveMana = record.manaRoll
  let effectiveCa = record.caBaseRoll
  if (profile && foldLookup(record.characterClass) !== foldLookup(profile.className)) {
    const converted = applyClassConversionFromBase(record, profile.className)
    effectiveHp = converted.hpRoll
    effectiveMana = converted.manaRoll
    effectiveCa = converted.caBaseRoll
  }

  const usesMana = speciesClassUsesMana(params.species, params.characterClass)
  if (effectiveHp == null || effectiveCa == null || (usesMana && effectiveMana == null)) {
    throw new ValidationError('Conclua todas as rolagens obrigatórias antes de finalizar a ficha.')
  }
  if (
    params.hpRoll !== effectiveHp ||
    params.caBaseRoll !== effectiveCa ||
    (usesMana && params.manaRoll !== effectiveMana)
  ) {
    throw new ForbiddenError(
      'Os valores de HP, Mana ou CA Base enviados não coincidem com as rolagens travadas no servidor.',
    )
  }

  return {
    draftId,
    hpRoll: effectiveHp,
    manaRoll: usesMana ? effectiveMana : null,
    caBaseRoll: effectiveCa,
  }
}

export async function consumeCreationRollToken(token: string, email: string): Promise<void> {
  return runExclusive('store:creation-rolls', async () => {
    await syncCreationRollTokensIfStale({ fresh: true }).catch(() => undefined)
    const draftId = verifyAndExtractDraftId(token)
    if (!draftId) return
    const record = draftRolls.get(draftId)
    if (record && record.email === email.trim().toLowerCase()) {
      record.used = true
      draftRolls.delete(draftId)
      await persistDraftRolls(new Set([draftId])).catch(() => undefined)
    }
  })
}

export async function verifyAndConsumeCreationRollToken(params: {
  token: string
  email: string
  characterClass: string | null | undefined
  species: string
  hpRoll: number | null | undefined
  manaRoll: number | null | undefined
  caBaseRoll: number | null | undefined
}): Promise<{ hpRoll: number | null; manaRoll: number | null; caBaseRoll: number | null }> {
  const validated = await validateCreationRollToken(params)
  await consumeCreationRollToken(params.token, params.email)
  return {
    hpRoll: validated.hpRoll,
    manaRoll: validated.manaRoll,
    caBaseRoll: validated.caBaseRoll,
  }
}

export function resetCreationRollTokensForTests(): void {
  draftRolls.clear()
}
