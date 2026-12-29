import { ValidationError } from './errors.js'
import { listEffectiveReference } from './compendiumCatalogStore.js'
import {
  INITIAL_APTITUDE_POINTS,
  MAX_APTITUDE_DOTS,
  MAX_CRAFT_FAMILIES,
  MAX_SPECIALIZATIONS,
  MAX_SPECIALIZATIONS_PER_ORIGIN,
  OFFICIAL_APTITUDE_KEYS,
  OFFICIAL_ATTRIBUTE_KEYS,
  OFFICIAL_BACKGROUND_KEYS,
  OFFICIAL_VIRTUE_AND_PATH_KEYS,
  canonicalizeAptitudeKey,
  dieSidesFromNotation,
  foldLookup,
  getOfficialClassProfile,
  isSpecialtyCompatibleWithCharacter,
  isVampireSpecies,
  normalizeCraftCompetenceKey,
  normalizeDieNotation,
  resolveCanonicalCraftFamily,
  resolveCanonicalPlayableOtherRaceId,
} from './rpgRulesEngine.js'
import type { CraftSpecializationSelection } from './profileStore.js'

export const INITIAL_ATTRIBUTE_POINTS = 6
export const MAX_INITIAL_ATTRIBUTE = 6
export { INITIAL_APTITUDE_POINTS, MAX_APTITUDE_DOTS }

export const ATTRIBUTE_KEYS = OFFICIAL_ATTRIBUTE_KEYS

const ALLOWED_BALANCE_STAT_KEYS = new Set<string>([
  ...OFFICIAL_ATTRIBUTE_KEYS,
  ...OFFICIAL_APTITUDE_KEYS,
  ...OFFICIAL_VIRTUE_AND_PATH_KEYS,
  ...OFFICIAL_BACKGROUND_KEYS,
])

export type InitialVirtues = {
  conscience: number
  selfControl: number
  courage: number
}

function normalizeClassKey(characterClass: string | null | undefined): string {
  return (characterClass ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/**
 * Virtudes iniciais automáticas por classe na criação de personagem:
 * - Assassino, Caçador, Ladino: { conscience: 0, selfControl: 0, courage: 2 }
 * - Cavaleiro: { conscience: 3, selfControl: 1, courage: 2 }
 * - Demais classes: { conscience: 0, selfControl: 0, courage: 0 }
 */
export function initialVirtuesForClass(characterClass: string | null | undefined): InitialVirtues {
  const key = normalizeClassKey(characterClass)
  if (key === 'assassino' || key === 'cacador' || key === 'ladino' || key === 'ladrao') {
    return { conscience: 0, selfControl: 0, courage: 2 }
  }
  if (key === 'cavaleiro') {
    return { conscience: 3, selfControl: 1, courage: 2 }
  }
  return { conscience: 0, selfControl: 0, courage: 0 }
}

/**
 * Valida a espécie informada na criação (Seção 12):
 * para Outras espécies, aceita apenas Licantropo, Feérico, Elfo ou Anão habilitados no catálogo.
 * Se o catálogo desabilitou todas as outras raças, não restaura lista padrão.
 */
export function validatePlayableOtherSpecies(species: string | null | undefined): void {
  const folded = foldLookup(species)
  if (!folded) return
  if (
    folded.includes('vampir') ||
    folded.includes('cainit') ||
    folded.includes('mortal') ||
    folded.includes('mortai') ||
    folded.includes('human') ||
    folded.includes('cacad')
  ) {
    return
  }
  const canonicalId = resolveCanonicalPlayableOtherRaceId(species)
  if (!canonicalId) {
    throw new ValidationError(
      `A espécie "${species?.trim() || 'informada'}" não é uma raça jogável autorizada.`,
    )
  }
  const catalogRaces = listEffectiveReference('race', { includeProposed: false })
  if (catalogRaces.length > 0) {
    const enabledCanonicals = new Set<string>()
    for (const row of catalogRaces) {
      const rid = resolveCanonicalPlayableOtherRaceId(row.name)
      if (!rid) continue
      const playableFlag = foldLookup(
        String(row.metadata?.playable ?? row.metadata?.jogavel ?? row.groupName ?? ''),
      )
      if (
        playableFlag &&
        (playableFlag.startsWith('nao') ||
          playableFlag.includes('monstro') ||
          playableFlag === 'false' ||
          playableFlag === '0' ||
          playableFlag.includes('desativ') ||
          playableFlag.includes('bloque'))
      ) {
        continue
      }
      enabledCanonicals.add(rid)
    }
    if (!enabledCanonicals.has(canonicalId)) {
      throw new ValidationError(
        `A raça "${species?.trim()}" não está habilitada no catálogo da campanha para criação.`,
      )
    }
  }
}

/**
 * Valida a distribuição inicial rígida de 6 pontos nos 9 atributos fundamentais
 * (cada atributo entre 0 e 6, soma total <= 6).
 */
export function validateInitialAttributes(balanceStats: Record<string, number> | null | undefined): void {
  if (!balanceStats) return
  for (const key of Object.keys(balanceStats)) {
    if (!ALLOWED_BALANCE_STAT_KEYS.has(key)) {
      throw new ValidationError(`Chave de ficha não reconhecida no sistema: ${key}.`)
    }
    const v = balanceStats[key]
    if (v !== undefined && (!Number.isFinite(v) || !Number.isInteger(v) || v < 0)) {
      throw new ValidationError(`Valor inválido em ${key}. Utilize apenas números inteiros não negativos.`)
    }
  }

  let total = 0
  for (const key of ATTRIBUTE_KEYS) {
    const raw = balanceStats[key]
    if (raw === undefined) continue
    if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0 || raw > MAX_INITIAL_ATTRIBUTE) {
      throw new ValidationError(
        `Cada atributo inicial deve ser um número inteiro entre 0 e ${MAX_INITIAL_ATTRIBUTE} pontos.`,
      )
    }
    total += raw
  }
  if (total > INITIAL_ATTRIBUTE_POINTS) {
    throw new ValidationError(
      `A criação inicial permite no máximo ${INITIAL_ATTRIBUTE_POINTS} pontos distribuídos entre os 9 atributos — enviado: ${total}.`,
    )
  }

  let aptitudeTotal = 0
  for (const key of OFFICIAL_APTITUDE_KEYS) {
    const raw = balanceStats[key]
    if (raw === undefined) continue
    if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0 || raw > MAX_APTITUDE_DOTS) {
      throw new ValidationError(
        `Cada aptidão deve ser um número inteiro entre 0 e ${MAX_APTITUDE_DOTS} pontos.`,
      )
    }
    aptitudeTotal += raw
  }
  if (aptitudeTotal > INITIAL_APTITUDE_POINTS) {
    throw new ValidationError(
      `A criação inicial permite no máximo ${INITIAL_APTITUDE_POINTS} pontos distribuídos entre as aptidões — enviado: ${aptitudeTotal}.`,
    )
  }
}

/**
 * Aplica de forma autoritativa as Virtudes e a Humanidade iniciais na criação:
 * - Vampiro inicia com Humanidade 0
 * - Humano e demais espécies iniciam com Humanidade 10
 * - Antecedentes iniciais iniciam em 0 e são controlados pelo Narrador
 */
export function applyInitialVirtuesToStats(
  balanceStats: Record<string, number> | null | undefined,
  characterClass: string | null | undefined,
  species?: string | null,
): Record<string, number> | null {
  const virtues = initialVirtuesForClass(characterClass)
  const humanityInitial = isVampireSpecies(species) ? 0 : 10
  const base = { ...(balanceStats ?? {}) }
  return {
    ...base,
    consciencia: virtues.conscience,
    autocontrole: virtues.selfControl,
    coragem: virtues.courage,
    nobreza: virtues.conscience,
    esperteza: virtues.selfControl,
    humanidade: humanityInitial,
    recursos: 0,
    aliados: 0,
    contatos: 0,
  }
}

export type ClassVitalRollInput = {
  characterClass?: string | null
  hpDie?: string | null
  hpRoll?: number | null
  manaDie?: string | null
  manaRoll?: number | null
  caDie?: string | null
  caBaseRoll?: number | null
  caValue?: number | null
}

/**
 * Valida rolagens de HP, Mana e CA Base contra os dados oficiais da Classe (ou o dado informado para classes legadas).
 * Rejeita qualquer rolagem fora do intervalo [1, lados] do dado correspondente.
 */
export function validateClassVitalRolls(input: ClassVitalRollInput): void {
  const profile = getOfficialClassProfile(input.characterClass)

  const checkRoll = (
    label: string,
    roll: number | null | undefined,
    providedDie: string | null | undefined,
    classDie: string | null,
  ) => {
    const normProvided = normalizeDieNotation(providedDie)
    if (providedDie && providedDie.trim() && !normProvided) {
      throw new ValidationError(`Dado de ${label} inválido — ${providedDie}. Use d4, d6, d8, d10, d12 ou d20.`)
    }
    if (classDie && normProvided && normProvided !== classDie && roll != null) {
      throw new ValidationError(
        `A classe ${input.characterClass} usa ${classDie} para ${label} — enviado: ${providedDie}.`,
      )
    }
    if (roll == null) return
    const effectiveDie = classDie ?? normProvided
    const sides = dieSidesFromNotation(effectiveDie)
    if (!Number.isInteger(roll) || roll < 1 || (sides != null && roll > sides)) {
      throw new ValidationError(
        sides != null
          ? `A rolagem de ${label} — ${roll} — deve ficar entre 1 e ${sides} no dado ${effectiveDie}.`
          : `A rolagem de ${label} — ${roll} — deve ser um inteiro positivo.`,
      )
    }
  }

  checkRoll('HP', input.hpRoll, input.hpDie, profile?.hpDie ?? null)
  checkRoll('Mana ou Glamour', input.manaRoll, input.manaDie, profile?.manaDie ?? null)
  checkRoll('CA Base', input.caBaseRoll, input.caDie, profile?.caDie ?? null)

  // Compatibilidade: quando caBaseRoll não é enviado mas caValue e caDie/classe sim
  if (input.caBaseRoll == null && input.caValue != null) {
    const caDie = profile?.caDie ?? normalizeDieNotation(input.caDie)
    const caSides = dieSidesFromNotation(caDie)
    if (caSides != null && (input.caValue < 1 || input.caValue > caSides)) {
      throw new ValidationError(`A CA rolada — ${input.caValue} — deve ficar entre 1 e ${caSides} no dado ${caDie}.`)
    }
  }
}

/**
 * Valida ofícios escolhidos e suas especializações (máx. 2 no total, máx. 1 por ofício distinto).
 * Rejeita duplicidades, 2 especializações no mesmo ofício/família ou especializações fora dos ofícios selecionados.
 */
export function validateCraftSpecializations(input: {
  craftFamilies?: string[] | null
  craftSpecializations?: CraftSpecializationSelection[] | null
}): {
  craftFamilies?: string[]
  craftSpecializations?: CraftSpecializationSelection[]
} {
  const rawFamilies = input.craftFamilies
  const rawSpecs = input.craftSpecializations

  let normalizedFamilies: string[] | undefined
  if (rawFamilies !== undefined && rawFamilies !== null) {
    if (!Array.isArray(rawFamilies)) {
      throw new ValidationError('Lista de ofícios escolhidos inválida.')
    }
    const uniqueFams: string[] = []
    const seenFams = new Set<string>()
    for (const fam of rawFamilies) {
      const canonical = resolveCanonicalCraftFamily(fam) ?? fam.trim()
      if (!canonical) continue
      const token = foldLookup(canonical)
      if (seenFams.has(token)) {
        throw new ValidationError(`Ofício duplicado selecionado: ${canonical}.`)
      }
      seenFams.add(token)
      uniqueFams.push(canonical)
    }
    if (uniqueFams.length > MAX_CRAFT_FAMILIES) {
      throw new ValidationError(`É permitido selecionar no máximo ${MAX_CRAFT_FAMILIES} ofícios distintos.`)
    }
    normalizedFamilies = uniqueFams
  }

  let normalizedSpecs: CraftSpecializationSelection[] | undefined
  if (rawSpecs !== undefined && rawSpecs !== null) {
    if (!Array.isArray(rawSpecs)) {
      throw new ValidationError('Lista de especializações de ofício inválida.')
    }
    if (rawSpecs.length > MAX_SPECIALIZATIONS) {
      throw new ValidationError(
        `O personagem pode escolher no máximo ${MAX_SPECIALIZATIONS} especializações de ofício no total.`,
      )
    }

    const catalogCrafts = listEffectiveReference('craft')
    const catalogByKey = new Map(
      catalogCrafts.map((row) => [foldLookup(row.itemKey || row.name), row]),
    )
    const catalogByName = new Map(catalogCrafts.map((row) => [foldLookup(row.name), row]))

    const seenSpecKeys = new Set<string>()
    const seenOrigins = new Set<string>()
    const allowedFamilies = normalizedFamilies
      ? new Set(normalizedFamilies.map((f) => foldLookup(f)))
      : null

    normalizedSpecs = rawSpecs.map((spec, idx) => {
      const cleanKey = (spec.craftKey ?? '').trim()
      const cleanName = (spec.craftName ?? '').trim()
      if (!cleanKey && !cleanName) {
        throw new ValidationError('Especialização de ofício sem nome ou chave.')
      }

      const catalogMatch =
        (cleanKey ? catalogByKey.get(foldLookup(cleanKey)) : undefined) ??
        (cleanName ? catalogByName.get(foldLookup(cleanName)) : undefined)

      const catalogFamily = catalogMatch?.groupName
        ? resolveCanonicalCraftFamily(catalogMatch.groupName) ?? catalogMatch.groupName.trim()
        : null
      const declaredFamily = spec.oficioOrigemId?.trim()
        ? resolveCanonicalCraftFamily(spec.oficioOrigemId) ?? spec.oficioOrigemId.trim()
        : null

      if (catalogFamily && declaredFamily && foldLookup(catalogFamily) !== foldLookup(declaredFamily)) {
        throw new ValidationError(
          `A especialização "${cleanName || cleanKey}" pertence ao ofício "${catalogFamily}", não a "${declaredFamily}".`,
        )
      }

      const originFamily = catalogFamily ?? declaredFamily
      if (!originFamily) {
        throw new ValidationError(
          `A especialização "${cleanName || cleanKey}" precisa informar o ofício de origem (oficioOrigemId).`,
        )
      }

      const originToken = foldLookup(originFamily)
      if (allowedFamilies && !allowedFamilies.has(originToken)) {
        throw new ValidationError(
          `A especialização "${cleanName || cleanKey}" (${originFamily}) não pertence aos ofícios selecionados na ficha.`,
        )
      }

      const specToken = foldLookup(cleanKey || cleanName)
      if (seenSpecKeys.has(specToken)) {
        throw new ValidationError(`Especialização duplicada não permitida: "${cleanName || cleanKey}".`)
      }
      seenSpecKeys.add(specToken)

      if (seenOrigins.has(originToken)) {
        throw new ValidationError(
          `Limite de ${MAX_SPECIALIZATIONS_PER_ORIGIN} especialização por ofício violado em "${originFamily}". Escolha a 2ª especialização em outro ofício distinto.`,
        )
      }
      seenOrigins.add(originToken)

      const rawCompetence =
        spec.competenceKey ||
        catalogMatch?.parentKey ||
        (typeof catalogMatch?.metadata?.competenceKey === 'string' ? catalogMatch.metadata.competenceKey : '')
      const normalizedComp = normalizeCraftCompetenceKey(rawCompetence) || null

      return {
        oficioOrigemId: originFamily,
        craftKey: catalogMatch?.itemKey || cleanKey || cleanName,
        craftName: catalogMatch?.name || cleanName || cleanKey,
        competenceKey: normalizedComp,
        role: idx === 0 ? 'primary' : 'secondary',
      }
    })
  }

  return {
    ...(normalizedFamilies !== undefined ? { craftFamilies: normalizedFamilies } : {}),
    ...(normalizedSpecs !== undefined ? { craftSpecializations: normalizedSpecs } : {}),
  }
}

/**
 * Valida especialidades derivadas de Aptidões com a mesma trava de exclusividade:
 * - Máx. 2 especialidades no total
 * - Máx. 1 especialidade por Aptidão-mãe (origem)
 * - Sem duplicidades
 * - Quando `balanceStats` é enviado, a aptidão vinculada precisa cumprir o pré-requisito mínimo (ao menos 1 ponto na criação, ou >= 3 quando explícito no catálogo fora da criação inicial).
 */
export function validateAptitudeSpecialties(input: {
  specialties?: Record<string, string[]> | null
  balanceStats?: Record<string, number> | null
  enforceMinDots?: number
  species?: string | null
  clan?: string | null
  characterClass?: string | null
  subclass?: string | null
  secondarySubclass?: string | null
  religion?: string | null
}): void {
  const specialties = input.specialties
  if (!specialties || typeof specialties !== 'object') return

  let total = 0
  const seenNames = new Set<string>()
  const seenAptitudes = new Set<string>()

  for (const [rawAptKey, rawList] of Object.entries(specialties)) {
    const rawTrimmed = rawAptKey.trim()
    const aptKey = canonicalizeAptitudeKey(rawTrimmed) ?? rawTrimmed
    const list = (rawList ?? []).map((s) => s.trim()).filter(Boolean)
    if (list.length === 0) continue

    const aptToken = foldLookup(aptKey)
    if (seenAptitudes.has(aptToken) || list.length > MAX_SPECIALIZATIONS_PER_ORIGIN) {
      throw new ValidationError(
        `Limite de ${MAX_SPECIALIZATIONS_PER_ORIGIN} especialidade por aptidão violado em "${aptKey}". Escolha a 2ª especialidade em outra aptidão.`,
      )
    }
    seenAptitudes.add(aptToken)

    for (const specName of list) {
      const specToken = foldLookup(specName)
      if (seenNames.has(specToken)) {
        throw new ValidationError(`Especialidade duplicada não permitida: "${specName}".`)
      }
      if (
        (input.species || input.characterClass || input.religion) &&
        !isSpecialtyCompatibleWithCharacter({
          specialtyName: specName,
          aptitudeKey: aptKey,
          species: input.species,
          clan: input.clan,
          characterClass: input.characterClass,
          subclass: input.subclass,
          secondarySubclass: input.secondarySubclass,
          religion: input.religion,
        })
      ) {
        throw new ValidationError(
          `A especialidade "${specName}" não pertence à classe, espécie ou religião deste personagem.`,
        )
      }
      seenNames.add(specToken)
      total += 1
      if (total > MAX_SPECIALIZATIONS) {
        throw new ValidationError(
          `O personagem pode escolher no máximo ${MAX_SPECIALIZATIONS} especialidades no total.`,
        )
      }
    }

    if (input.balanceStats && input.enforceMinDots && input.enforceMinDots > 0) {
      const currentDots = Number(input.balanceStats[aptKey] ?? input.balanceStats[rawTrimmed] ?? 0)
      if (!Number.isFinite(currentDots) || currentDots < input.enforceMinDots) {
        throw new ValidationError(
          `A aptidão "${aptKey}" precisa ter ao menos ${input.enforceMinDots} ponto para receber especialidade.`,
        )
      }
    }
  }
}
