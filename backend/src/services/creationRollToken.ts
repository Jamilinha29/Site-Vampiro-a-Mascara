import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { ConflictError, ForbiddenError, ValidationError } from './errors.js'
import {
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
  hpDie: string | null
  hpRoll: number | null
  manaDie: string | null
  manaRoll: number | null
  caDie: string | null
  caBaseRoll: number | null
  used: boolean
  createdAtMs: number
}

const DRAFT_TTL_MS = 24 * 60 * 60 * 1000
const draftRolls = new Map<string, DraftRollRecord>()
let runtimeEphemeralSecret: string | null = null

function getRollSigningSecret(): string {
  const fromEnv =
    process.env.CREATION_ROLL_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim()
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

function pruneExpiredDrafts(): void {
  const now = Date.now()
  for (const [key, val] of draftRolls.entries()) {
    if (now - val.createdAtMs > DRAFT_TTL_MS || val.used) {
      draftRolls.delete(key)
    }
  }
}

function randomDie(sides: number): number {
  const max = Math.max(1, Math.floor(sides))
  const byte = randomBytes(4).readUInt32BE(0)
  return (byte % max) + 1
}

function scaleRollProportionally(oldRoll: number | null, oldDie: string | null, newDie: string | null): number | null {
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

export function performSingleCreationRoll(params: {
  email: string
  draftRollToken?: string | null
  vitalKind: CreationVitalKind
  characterClass: string
  species: string
}) {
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
    if (!found || found.email !== ownerEmail) {
      throw new ForbiddenError('Token de rolagem não pertence ao jogador atual ou expirou.')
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
      record.classChanges += 1
      record.hpRoll = scaleRollProportionally(record.hpRoll, record.hpDie, profile.hpDie)
      record.hpDie = record.hpRoll != null ? profile.hpDie : record.hpDie
      record.manaRoll = scaleRollProportionally(record.manaRoll, record.manaDie, profile.manaDie)
      record.manaDie = record.manaRoll != null ? profile.manaDie : record.manaDie
      record.caBaseRoll = scaleRollProportionally(record.caBaseRoll, record.caDie, profile.caDie)
      record.caDie = record.caBaseRoll != null ? profile.caDie : record.caDie
      record.characterClass = cleanClass
    }
  } else {
    const draftId = randomUUID()
    record = {
      draftId,
      email: ownerEmail,
      characterClass: cleanClass,
      classChanges: 0,
      hpDie: null,
      hpRoll: null,
      manaDie: null,
      manaRoll: null,
      caDie: null,
      caBaseRoll: null,
      used: false,
      createdAtMs: Date.now(),
    }
    draftRolls.set(draftId, record)
  }

  const usesMana = speciesClassUsesMana(params.species, cleanClass)

  if (params.vitalKind === 'hp') {
    if (record.hpRoll != null) {
      throw new ConflictError('A rolagem de HP já foi realizada e está travada para esta criação.')
    }
    const sides = dieSidesFromNotation(profile.hpDie) ?? 8
    record.hpDie = profile.hpDie
    record.hpRoll = randomDie(sides)
  } else if (params.vitalKind === 'mana') {
    if (!usesMana) {
      throw new ValidationError('Esta combinação de espécie e classe não utiliza reserva de Mana ou Glamour.')
    }
    if (record.manaRoll != null) {
      throw new ConflictError('A rolagem de Mana já foi realizada e está travada para esta criação.')
    }
    const sides = dieSidesFromNotation(profile.manaDie) ?? 6
    record.manaDie = profile.manaDie
    record.manaRoll = randomDie(sides)
  } else if (params.vitalKind === 'ca') {
    if (record.caBaseRoll != null) {
      throw new ConflictError('A rolagem de CA Base já foi realizada e está travada para esta criação.')
    }
    const sides = dieSidesFromNotation(profile.caDie) ?? 8
    record.caDie = profile.caDie
    record.caBaseRoll = randomDie(sides)
  }

  const signedToken = signDraftId(record.draftId)
  return {
    draftRollToken: signedToken,
    characterClass: record.characterClass,
    usesMana,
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
}

export function verifyAndConsumeCreationRollToken(params: {
  token: string
  email: string
  characterClass: string | null | undefined
  species: string
  hpRoll: number | null | undefined
  manaRoll: number | null | undefined
  caBaseRoll: number | null | undefined
}): { hpRoll: number | null; manaRoll: number | null; caBaseRoll: number | null } {
  pruneExpiredDrafts()
  const draftId = verifyAndExtractDraftId(params.token)
  if (!draftId) {
    throw new ForbiddenError('Token de rolagem da criação inválido.')
  }
  const record = draftRolls.get(draftId)
  const ownerEmail = params.email.trim().toLowerCase()
  if (!record || record.email !== ownerEmail || record.used) {
    throw new ForbiddenError('Rolagem de criação expirada, já utilizada ou pertencente a outra conta.')
  }
  const profile = getOfficialClassProfile(params.characterClass)
  if (profile && foldLookup(record.characterClass) !== foldLookup(profile.className)) {
    // Recalcula proporcionalmente para classe final se diferente (max 2 trocas)
    record.hpRoll = scaleRollProportionally(record.hpRoll, record.hpDie, profile.hpDie)
    record.manaRoll = scaleRollProportionally(record.manaRoll, record.manaDie, profile.manaDie)
    record.caBaseRoll = scaleRollProportionally(record.caBaseRoll, record.caDie, profile.caDie)
  }

  const usesMana = speciesClassUsesMana(params.species, params.characterClass)
  if (record.hpRoll == null || record.caBaseRoll == null || (usesMana && record.manaRoll == null)) {
    throw new ValidationError('Conclua todas as rolagens obrigatórias antes de finalizar a ficha.')
  }
  if (
    params.hpRoll !== record.hpRoll ||
    params.caBaseRoll !== record.caBaseRoll ||
    (usesMana && params.manaRoll !== record.manaRoll)
  ) {
    throw new ForbiddenError(
      'Os valores de HP, Mana ou CA Base enviados não coincidem com as rolagens travadas no servidor.',
    )
  }

  record.used = true
  draftRolls.delete(draftId)
  return {
    hpRoll: record.hpRoll,
    manaRoll: usesMana ? record.manaRoll : null,
    caBaseRoll: record.caBaseRoll,
  }
}

export function resetCreationRollTokensForTests(): void {
  draftRolls.clear()
}
