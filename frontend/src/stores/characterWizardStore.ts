import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import {
  ATTRIBUTE_KEYS,
  CHARACTER_CLASS_OPTIONS,
  INITIAL_ATTRIBUTE_POINTS,
  initialVirtuesForClass,
  MAX_INITIAL_ATTRIBUTE,
} from '../lib/characterOptions'
import {
  foldLookup,
  getOfficialClassProfile,
  MAX_CRAFT_FAMILIES,
  MAX_SPECIALIZATIONS,
  MAX_SPECIALIZATIONS_PER_ORIGIN,
  normalizeCraftCompetenceKey,
  resolveCanonicalCraftFamily,
  dieSidesFromNotation,
} from '../lib/valdombraRules'
import {
  enforceLineAndCharLimit,
  LORE_SUMMARY_LIMIT,
} from '../lib/loreLimits'
import type { CraftSpecializationSelection, CreatedSkill } from '../types/profile'

export { ATTRIBUTE_KEYS, INITIAL_ATTRIBUTE_POINTS, initialVirtuesForClass, MAX_INITIAL_ATTRIBUTE }

export type WizardStepId =
  | 'lineage'
  | 'identity'
  | 'archetype'
  | 'attributes'
  | 'powers'
  | 'review'

export type AttributeCategory = 'Físicos' | 'Sociais' | 'Mentais'
export type AbilityCategory = 'Talentos' | 'Perícias' | 'Conhecimentos'
export type FaithOrientation = 'depois' | 'verdadeira' | 'paganismo'
export type FaithPathChoice = 'luz' | 'trevas'

export type SelectedWizardBlock = {
  step: WizardStepId
  id: string
  label: string
}

type WizardState = {
  species: string | null
  clanId: string | null
  clanName: string | null
  hunterOrderKey: string | null
  hunterOrderName: string | null
  vampireStage: string | null
  lineageCondition: string
  bloodlineId: string | null
  bloodlineName: string | null
  otherSpeciesKind: string | null
  otherSpeciesType: string | null
  playableFactionName: string | null
  faithOrientation: FaithOrientation | null
  faithPath: FaithPathChoice | null
  cathedralId: string | null
  cathedralName: string | null
  name: string
  title: string
  socialRank: string | null
  characterClass: string | null
  craftKey: string | null
  craftName: string | null
  craftFamilies: string[]
  craftSpecializations: CraftSpecializationSelection[]
  startLevel: 0 | 1
  sire: string
  concept: string
  loreSummary: string
  lore: string
  origin: string
  extraLanguage: string
  archetype: string | null
  demeanor: string | null
  ambition: string
  secretWeakness: string
  sireRelation: string
  attributes: Record<string, number>
  abilities: Record<string, number>
  specialties: Record<string, string[]>
  createdSkills: CreatedSkill[]
  virtues: { conscience: number; selfControl: number; courage: number }
  hpDie: string
  hpRoll: number | null
  hpValue: number | null
  hpRolledLocked: boolean
  manaDie: string
  manaRoll: number | null
  manaValue: number | null
  manaRolledLocked: boolean
  caDie: string | null
  caBaseRoll: number | null
  caValue: number | null
  caRolledLocked: boolean
  draftRollToken: string | null
  oathAccepted: boolean
  selectedBlock: SelectedWizardBlock | null
  setSelectedBlock: (block: SelectedWizardBlock | null) => void
  setSpecies: (species: string) => void
  setClan: (clanId: string | null, clanName: string | null) => void
  setHunterOrder: (orderKey: string | null, orderName: string | null) => void
  setVampireStage: (stage: string | null) => void
  setLineageCondition: (condition: string) => void
  setBloodline: (id: string | null, name: string | null) => void
  setOtherSpecies: (kind: string | null, type?: string | null) => void
  setPlayableFaction: (name: string | null) => void
  setFaithOrientation: (v: FaithOrientation | null) => void
  setFaithPath: (v: FaithPathChoice | null) => void
  setCathedral: (id: string | null, name: string | null) => void
  setSocialRank: (v: string | null) => void
  setCharacterClass: (v: string | null) => void
  applyServerRollConversion: (converted: {
    draftRollToken: string
    characterClass: string
    hpDie: string
    hpRoll: number | null
    manaDie: string
    manaRoll: number | null
    caDie: string | null
    caBaseRoll: number | null
  }) => void
  clearExpiredRollsPreservingDraft: () => void
  setCraft: (key: string | null, name: string | null) => void
  toggleCraftFamily: (family: string) => {
    action: 'added' | 'removed' | 'cap_reached'
    removedSpec?: CraftSpecializationSelection
  }
  toggleCraftSpecialization: (
    spec: Omit<CraftSpecializationSelection, 'role'>,
  ) => 'added' | 'removed' | 'origin_locked' | 'cap_reached'
  setStartLevel: (lv: 0 | 1) => void
  toggleSpecialty: (baseAbilityKey: string, specialtyName: string) => void
  setIdentity: (
    patch: Partial<
      Pick<
        WizardState,
        'name' | 'title' | 'sire' | 'concept' | 'loreSummary' | 'lore' | 'origin' | 'extraLanguage' | 'ambition' | 'secretWeakness' | 'sireRelation'
      >
    >,
  ) => void
  setArchetype: (archetype: string) => void
  setDemeanor: (demeanor: string) => void
  setAttribute: (key: string, value: number) => void
  setAbility: (key: string, value: number) => string[]
  setCreatedSkills: (skills: CreatedSkill[]) => void
  /** Virtudes são travadas na criação e derivadas automaticamente da Classe. */
  setVirtue: (key: keyof WizardState['virtues'], value: number) => void
  setVitals: (
    patch: Partial<
      Pick<
        WizardState,
        | 'hpDie'
        | 'hpRoll'
        | 'hpValue'
        | 'hpRolledLocked'
        | 'manaDie'
        | 'manaRoll'
        | 'manaValue'
        | 'manaRolledLocked'
        | 'caDie'
        | 'caBaseRoll'
        | 'caValue'
        | 'caRolledLocked'
        | 'draftRollToken'
      >
    >,
  ) => void
  setOathAccepted: (v: boolean) => void
  reset: () => void
}

export const defaultAttributes: Record<string, number> = {
  forca: 0,
  destreza: 0,
  vigor: 0,
  carisma: 0,
  manipulacao: 0,
  aparencia: 0,
  percepcao: 0,
  inteligencia: 0,
  raciocinio: 0,
}

export const defaultAbilities: Record<string, number> = {
  prontidao: 0,
  esportes: 0,
  briga: 0,
  esquiva: 0,
  empatia: 0,
  expressao: 0,
  intimidacao: 0,
  lideranca: 0,
  manha: 0,
  labia: 0,
  empatiaAnimais: 0,
  oficios: 0,
  etiqueta: 0,
  armasBrancas: 0,
  performance: 0,
  seguranca: 0,
  furtividade: 0,
  sobrevivencia: 0,
  academicos: 0,
  financas: 0,
  investigacao: 0,
  direito: 0,
  linguistica: 0,
  medicina: 0,
  ocultismo: 0,
  politica: 0,
  ciencia: 0,
}

const defaultVirtues = { conscience: 0, selfControl: 0, courage: 0 }

function defaultSocialRank(species: string | null) {
  if (species === 'mortal') return 'Civil'
  if (species === 'vampiro') return 'Servo'
  if (species === 'outros') return 'Livre'
  return null
}

function sumAttributePoints(attributes: Record<string, number>, excludeKey?: string): number {
  let total = 0
  for (const key of ATTRIBUTE_KEYS) {
    if (key === excludeKey) continue
    const val = attributes[key] ?? 0
    if (Number.isFinite(val) && val > 0) total += Math.floor(val)
  }
  return total
}

function clampPersistedAttributes(attributes: Record<string, number> | undefined): Record<string, number> {
  const next: Record<string, number> = { ...defaultAttributes }
  let remaining = INITIAL_ATTRIBUTE_POINTS
  for (const key of ATTRIBUTE_KEYS) {
    const raw = attributes?.[key] ?? 0
    const safe = Number.isFinite(raw) ? Math.max(0, Math.min(MAX_INITIAL_ATTRIBUTE, Math.floor(raw))) : 0
    const applied = Math.min(safe, remaining)
    next[key] = applied
    remaining -= applied
  }
  return next
}

function clampPersistedAbilities(abilities: Record<string, number> | undefined): Record<string, number> {
  const next: Record<string, number> = { ...defaultAbilities }
  if (!abilities || typeof abilities !== 'object') return next
  for (const [key, raw] of Object.entries(abilities)) {
    if (!key.trim()) continue
    const num = Number(raw)
    if (!Number.isFinite(num)) continue
    next[key] = Math.max(0, Math.min(5, Math.floor(num)))
  }
  return next
}

function sanitizePersistedSkills(skills: CreatedSkill[] | undefined): CreatedSkill[] {
  if (!Array.isArray(skills)) return []
  return skills
    .filter((s) => Boolean(s && typeof s.name === 'string' && s.name.trim()))
    .slice(0, 20)
    .map((s) => ({
      id: typeof s.id === 'string' && s.id.trim() ? s.id : crypto.randomUUID(),
      name: s.name.trim().slice(0, 120),
      die: typeof s.die === 'string' && s.die.trim() ? s.die.trim().slice(0, 40) : 'D10',
      attribute: typeof s.attribute === 'string' && s.attribute.trim() ? s.attribute.trim().slice(0, 80) : 'Força',
      attributeMod: Math.max(-10, Math.min(10, Math.floor(Number(s.attributeMod) || 0))),
      howItWorks: typeof s.howItWorks === 'string' ? s.howItWorks.slice(0, 2000) : '',
      ...(typeof s.description === 'string' && s.description.trim() ? { description: s.description.slice(0, 2000) } : {}),
      ...(typeof s.readySkillKey === 'string' && s.readySkillKey.trim()
        ? { readySkillKey: s.readySkillKey.trim().slice(0, 120) }
        : {}),
      ...(typeof s.resourceName === 'string' && s.resourceName.trim()
        ? { resourceName: s.resourceName.trim().slice(0, 80) }
        : {}),
      ...(s.maxCharges !== undefined
        ? { maxCharges: Math.max(0, Math.min(5, Math.floor(Number(s.maxCharges) || 0))) }
        : {}),
      ...(s.currentCharges !== undefined
        ? { currentCharges: Math.max(0, Math.min(5, Math.floor(Number(s.currentCharges) || 0))) }
        : {}),
      ...(s.manaCost !== undefined ? { manaCost: Math.max(0, Math.min(100, Math.floor(Number(s.manaCost) || 0))) } : {}),
      ...(s.bloodCost !== undefined ? { bloodCost: Math.max(0, Math.min(10, Math.floor(Number(s.bloodCost) || 0))) } : {}),
      ...(typeof s.prerequisiteKey === 'string' && s.prerequisiteKey.trim()
        ? { prerequisiteKey: s.prerequisiteKey.trim().slice(0, 120) }
        : {}),
    }))
}

const initial = {
  species: null as string | null,
  clanId: null as string | null,
  clanName: null as string | null,
  hunterOrderKey: null as string | null,
  hunterOrderName: null as string | null,
  vampireStage: 'Estabelecido' as string | null,
  lineageCondition: 'Nenhuma',
  bloodlineId: null as string | null,
  bloodlineName: null as string | null,
  otherSpeciesKind: null as string | null,
  otherSpeciesType: null as string | null,
  playableFactionName: null as string | null,
  faithOrientation: 'depois' as FaithOrientation | null,
  faithPath: null as FaithPathChoice | null,
  cathedralId: null as string | null,
  cathedralName: null as string | null,
  name: '',
  title: '',
  socialRank: null as string | null,
  characterClass: null as string | null,
  craftKey: null as string | null,
  craftName: null as string | null,
  craftFamilies: [] as string[],
  craftSpecializations: [] as CraftSpecializationSelection[],
  startLevel: 0 as 0 | 1,
  sire: '',
  concept: '',
  loreSummary: '',
  lore: '',
  origin: '',
  extraLanguage: '',
  archetype: null as string | null,
  demeanor: null as string | null,
  ambition: '',
  secretWeakness: '',
  sireRelation: '',
  attributes: { ...defaultAttributes },
  abilities: { ...defaultAbilities },
  specialties: {} as Record<string, string[]>,
  createdSkills: [] as CreatedSkill[],
  virtues: { ...defaultVirtues },
  hpDie: '1d10',
  hpRoll: null as number | null,
  hpValue: null as number | null,
  hpRolledLocked: false,
  manaDie: '1d8',
  manaRoll: null as number | null,
  manaValue: null as number | null,
  manaRolledLocked: false,
  caDie: null as string | null,
  caBaseRoll: null as number | null,
  caValue: null as number | null,
  caRolledLocked: false,
  draftRollToken: null as string | null,
  oathAccepted: false,
  selectedBlock: null as SelectedWizardBlock | null,
}

function resolveWizardScopeKey(): string {
  if (typeof window === 'undefined') return 'beladona-character-wizard:anon'
  try {
    const raw =
      window.localStorage.getItem('beladona-auth') ??
      window.sessionStorage.getItem('beladona-auth')
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { session?: { email?: string; userId?: string } | null } }
      const owner = parsed?.state?.session?.userId || parsed?.state?.session?.email
      if (owner) return `beladona-character-wizard:${owner.trim().toLowerCase()}`
    }
  } catch {
    // fallback anon
  }
  return 'beladona-character-wizard:anon'
}

export function isWizardDraftSessionScoped(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const hasLocal = Boolean(window.localStorage.getItem('beladona-auth'))
    const hasSession = Boolean(window.sessionStorage.getItem('beladona-auth'))
    return hasSession && !hasLocal
  } catch {
    return false
  }
}

const scopedWizardStorage: StateStorage = {
  getItem: (_name) => {
    if (typeof window === 'undefined') return null
    const key = resolveWizardScopeKey()
    if (isWizardDraftSessionScoped()) {
      return window.sessionStorage.getItem(key)
    }
    return window.localStorage.getItem(key) ?? window.localStorage.getItem('beladona-character-wizard')
  },
  setItem: (_name, value) => {
    if (typeof window === 'undefined') return
    const key = resolveWizardScopeKey()
    if (isWizardDraftSessionScoped()) {
      window.sessionStorage.setItem(key, value)
      window.localStorage.removeItem(key)
      window.localStorage.removeItem('beladona-character-wizard')
    } else {
      window.localStorage.setItem(key, value)
    }
  },
  removeItem: (_name) => {
    if (typeof window === 'undefined') return
    const key = resolveWizardScopeKey()
    window.sessionStorage.removeItem(key)
    window.localStorage.removeItem(key)
    window.localStorage.removeItem('beladona-character-wizard')
  },
}

export const useCharacterWizardStore = create<WizardState>()(
  persist(
    (set, get) => ({
      ...initial,
      setSelectedBlock: (selectedBlock) => set({ selectedBlock }),
      setSpecies: (species) =>
        set({
          species,
          clanId: null,
          clanName: null,
          hunterOrderKey: null,
          hunterOrderName: null,
          vampireStage: species === 'vampiro' ? 'Estabelecido' : null,
          lineageCondition: 'Nenhuma',
          bloodlineId: null,
          bloodlineName: null,
          otherSpeciesKind: null,
          otherSpeciesType: null,
          playableFactionName: null,
          socialRank: defaultSocialRank(species),
        }),
      setClan: (clanId, clanName) => set({ clanId, clanName }),
      setHunterOrder: (hunterOrderKey, hunterOrderName) => set({ hunterOrderKey, hunterOrderName }),
      setVampireStage: (vampireStage) => set({ vampireStage }),
      setLineageCondition: (lineageCondition) => set({ lineageCondition: lineageCondition || 'Nenhuma' }),
      setBloodline: (bloodlineId, bloodlineName) => set({ bloodlineId, bloodlineName }),
      setOtherSpecies: (kind, type = null) =>
        set({
          otherSpeciesKind: kind,
          otherSpeciesType: type ?? null,
        }),
      setPlayableFaction: (playableFactionName) => set({ playableFactionName }),
      setFaithOrientation: (faithOrientation) => {
        if (faithOrientation === 'verdadeira') {
          set({
            faithOrientation,
            faithPath: 'luz',
            cathedralId: null,
            cathedralName: null,
          })
          return
        }
        if (faithOrientation === 'paganismo') {
          set({
            faithOrientation,
            faithPath: 'trevas',
            cathedralId: null,
            cathedralName: null,
          })
          return
        }
        set({
          faithOrientation,
          faithPath: null,
          cathedralId: null,
          cathedralName: null,
        })
      },
      setFaithPath: (faithPath) =>
        set({
          faithPath,
          cathedralId: null,
          cathedralName: null,
        }),
      setCathedral: (cathedralId, cathedralName) => set({ cathedralId, cathedralName }),
      setSocialRank: (socialRank) =>
        set({
          socialRank,
          sire: socialRank === 'Nobre' ? get().sire : '',
        }),
      setCharacterClass: (characterClass) => {
        const prev = get()
        const oldProfile = getOfficialClassProfile(prev.characterClass)
        const nextProfile = getOfficialClassProfile(characterClass)
        const rescale = (val: number | null, oldDie: string | null | undefined, newDie: string | null | undefined) => {
          if (val == null || !prev.draftRollToken) return null
          const oldSides = dieSidesFromNotation(oldDie) ?? 8
          const newSides = dieSidesFromNotation(newDie) ?? 8
          if (oldSides <= 0 || newSides <= 0) return null
          // R11: mesma regra arredondada do servidor até resposta canônica de /creation-roll/convert
          return Math.max(1, Math.min(newSides, Math.round((val * newSides) / oldSides)))
        }
        const nextHp = rescale(prev.hpRoll, oldProfile?.hpDie ?? prev.hpDie, nextProfile?.hpDie ?? '1d8')
        const nextMana = rescale(prev.manaRoll, oldProfile?.manaDie ?? prev.manaDie, nextProfile?.manaDie ?? '1d8')
        const nextCa = rescale(prev.caBaseRoll, oldProfile?.caDie ?? prev.caDie, nextProfile?.caDie ?? null)
        set({
          characterClass,
          hpDie: nextProfile?.hpDie ?? '1d8',
          manaDie: nextProfile?.manaDie ?? '1d8',
          caDie: nextProfile?.caDie ?? null,
          hpRoll: nextHp,
          hpValue: nextHp,
          manaRoll: nextMana,
          manaValue: nextMana,
          caBaseRoll: nextCa,
          caValue: nextCa,
          virtues: initialVirtuesForClass(characterClass),
        })
      },
      applyServerRollConversion: (converted) =>
        set({
          draftRollToken: converted.draftRollToken,
          characterClass: converted.characterClass,
          hpDie: converted.hpDie,
          hpRoll: converted.hpRoll,
          hpValue: converted.hpRoll,
          hpRolledLocked: converted.hpRoll != null,
          manaDie: converted.manaDie,
          manaRoll: converted.manaRoll,
          manaValue: converted.manaRoll,
          manaRolledLocked: converted.manaRoll != null,
          caDie: converted.caDie,
          caBaseRoll: converted.caBaseRoll,
          caValue: converted.caBaseRoll,
          caRolledLocked: converted.caBaseRoll != null,
          virtues: initialVirtuesForClass(converted.characterClass),
        }),
      clearExpiredRollsPreservingDraft: () =>
        set({
          draftRollToken: null,
          hpRoll: null,
          hpValue: null,
          hpRolledLocked: false,
          manaRoll: null,
          manaValue: null,
          manaRolledLocked: false,
          caBaseRoll: null,
          caValue: null,
          caRolledLocked: false,
        }),
      setCraft: (craftKey, craftName) => set({ craftKey, craftName }),
      toggleCraftFamily: (family) => {
        const canonical = resolveCanonicalCraftFamily(family) ?? family.trim()
        if (!canonical) return { action: 'cap_reached' as const }
        const currentFamilies = get().craftFamilies ?? []
        const currentSpecs = get().craftSpecializations ?? []
        const canonicalFold = foldLookup(canonical)
        const exists = currentFamilies.some((f) => foldLookup(resolveCanonicalCraftFamily(f) ?? f) === canonicalFold)
        if (exists) {
          const nextFamilies = currentFamilies.filter(
            (f) => foldLookup(resolveCanonicalCraftFamily(f) ?? f) !== canonicalFold,
          )
          const removedSpec = currentSpecs.find(
            (s) => foldLookup(resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId) === canonicalFold,
          )
          const nextSpecs = currentSpecs
            .filter((s) => foldLookup(resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId) !== canonicalFold)
            .map((s, idx) => ({ ...s, role: idx === 0 ? ('primary' as const) : ('secondary' as const) }))
          set({
            craftFamilies: nextFamilies,
            craftSpecializations: nextSpecs,
            craftKey: nextSpecs[0]?.craftKey ?? null,
            craftName: nextSpecs[0]?.craftName ?? null,
          })
          return { action: 'removed' as const, removedSpec }
        }
        if (currentFamilies.length >= MAX_CRAFT_FAMILIES) {
          return { action: 'cap_reached' as const }
        }
        set({ craftFamilies: [...currentFamilies, canonical] })
        return { action: 'added' as const }
      },
      toggleCraftSpecialization: (spec) => {
        const currentSpecs = get().craftSpecializations ?? []
        const currentFamilies = get().craftFamilies ?? []
        const canonicalOrigin = resolveCanonicalCraftFamily(spec.oficioOrigemId) ?? spec.oficioOrigemId.trim()
        const originFold = foldLookup(canonicalOrigin)
        const keyFold = foldLookup(spec.craftKey)

        const existingIdx = currentSpecs.findIndex((s) => foldLookup(s.craftKey) === keyFold)
        if (existingIdx >= 0) {
          const nextSpecs = currentSpecs
            .filter((_, idx) => idx !== existingIdx)
            .map((s, idx) => ({ ...s, role: idx === 0 ? ('primary' as const) : ('secondary' as const) }))
          set({
            craftSpecializations: nextSpecs,
            craftKey: nextSpecs[0]?.craftKey ?? null,
            craftName: nextSpecs[0]?.craftName ?? null,
          })
          return 'removed' as const
        }

        // Trava central: 1 especialização por ofício distinto, máx. 2 no total
        const originCount = currentSpecs.filter(
          (s) => foldLookup(resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId) === originFold,
        ).length
        if (originCount >= MAX_SPECIALIZATIONS_PER_ORIGIN) {
          return 'origin_locked' as const
        }
        if (currentSpecs.length >= MAX_SPECIALIZATIONS) {
          return 'cap_reached' as const
        }

        const nextFamilies = currentFamilies.some(
          (f) => foldLookup(resolveCanonicalCraftFamily(f) ?? f) === originFold,
        )
          ? currentFamilies
          : [...currentFamilies, canonicalOrigin].slice(0, MAX_CRAFT_FAMILIES)

        const normalizedComp = spec.competenceKey ? normalizeCraftCompetenceKey(spec.competenceKey) : null
        const nextSpecs: CraftSpecializationSelection[] = [
          ...currentSpecs,
          {
            oficioOrigemId: canonicalOrigin,
            craftKey: spec.craftKey,
            craftName: spec.craftName,
            competenceKey: normalizedComp,
            role: currentSpecs.length === 0 ? 'primary' : 'secondary',
          },
        ].map((s, idx) => ({ ...s, role: idx === 0 ? 'primary' : 'secondary' }))

        set({
          craftFamilies: nextFamilies,
          craftSpecializations: nextSpecs,
          craftKey: nextSpecs[0]?.craftKey ?? null,
          craftName: nextSpecs[0]?.craftName ?? null,
        })
        return 'added' as const
      },
      setStartLevel: (startLevel) => set({ startLevel }),
      toggleSpecialty: (baseAbilityKey, specialtyName) => {
        const all = get().specialties
        const cur = all[baseAbilityKey] ?? []
        const exists = cur.includes(specialtyName)
        if (!exists) {
          // Trava de exclusividade: máx. 1 por aptidão/origem e máx. 2 no total
          if (cur.length >= MAX_SPECIALTIES_PER_ORIGIN) return
          const totalChosen = Object.values(all).reduce((sum, list) => sum + list.length, 0)
          if (totalChosen >= MAX_CREATION_SPECIALTIES) return
        }
        const nextList = exists ? cur.filter((s) => s !== specialtyName) : [...cur, specialtyName]
        const nextMap = { ...all }
        if (nextList.length > 0) nextMap[baseAbilityKey] = nextList
        else delete nextMap[baseAbilityKey]
        set({ specialties: nextMap })
      },
      setIdentity: (patch) => set(patch),
      setArchetype: (archetype) => set({ archetype }),
      setDemeanor: (demeanor) => set({ demeanor }),
      setAttribute: (key, value) => {
        const currentAttrs = get().attributes
        const currentVal = currentAttrs[key] ?? 0
        const requested = Math.max(0, Math.min(MAX_INITIAL_ATTRIBUTE, Math.floor(value)))
        const otherSum = sumAttributePoints(currentAttrs, key)
        if (requested > currentVal && otherSum + currentVal >= INITIAL_ATTRIBUTE_POINTS) {
          return
        }
        const maxAllowed = Math.max(0, Math.min(MAX_INITIAL_ATTRIBUTE, INITIAL_ATTRIBUTE_POINTS - otherSum))
        const clamped = Math.min(requested, maxAllowed)
        set({ attributes: { ...currentAttrs, [key]: clamped } })
      },
      setAbility: (key, value) => {
        const clamped = Math.max(0, Math.min(5, value))
        const nextAbilities = { ...(get().abilities ?? {}), [key]: clamped }
        const nextSpecs = { ...get().specialties }
        let removed: string[] = []
        if (clamped === 0 && nextSpecs[key]?.length) {
          removed = [...nextSpecs[key]]
          delete nextSpecs[key]
        }
        set({ abilities: nextAbilities, specialties: nextSpecs })
        return removed
      },
      setCreatedSkills: (createdSkills) => set({ createdSkills }),
      setVirtue: () => {
        set({ virtues: initialVirtuesForClass(get().characterClass) })
      },
      setVitals: (patch) => {
        const next: Partial<WizardState> = { ...patch }
        if (patch.hpRoll !== undefined && patch.hpValue === undefined) next.hpValue = patch.hpRoll
        if (patch.hpValue !== undefined && patch.hpRoll === undefined) next.hpRoll = patch.hpValue
        if (patch.manaRoll !== undefined && patch.manaValue === undefined) next.manaValue = patch.manaRoll
        if (patch.manaValue !== undefined && patch.manaRoll === undefined) next.manaRoll = patch.manaValue
        if (patch.caBaseRoll !== undefined && patch.caValue === undefined) next.caValue = patch.caBaseRoll
        if (patch.caValue !== undefined && patch.caBaseRoll === undefined) next.caBaseRoll = patch.caValue
        set(next)
      },
      setOathAccepted: (oathAccepted) => set({ oathAccepted }),
      reset: () =>
        set({
          ...initial,
          attributes: { ...defaultAttributes },
          abilities: { ...defaultAbilities },
          specialties: {},
          craftFamilies: [],
          craftSpecializations: [],
          virtues: { ...defaultVirtues },
          createdSkills: [],
          loreSummary: '',
          lore: '',
          hpRoll: null,
          hpValue: null,
          hpRolledLocked: false,
          manaRoll: null,
          manaValue: null,
          manaRolledLocked: false,
          caDie: null,
          caBaseRoll: null,
          caValue: null,
          caRolledLocked: false,
          draftRollToken: null,
        }),
    }),
    {
      name: 'beladona-character-wizard',
      storage: createJSONStorage(() => scopedWizardStorage),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<WizardState>
        const merged = { ...currentState, ...persisted }
        const legacySocialRank =
          merged.socialRank && /fera de baixo escal/i.test(merged.socialRank) ? 'Pessoa livre' : merged.socialRank
        const validClass =
          merged.characterClass &&
          (CHARACTER_CLASS_OPTIONS as readonly string[]).includes(merged.characterClass)
            ? merged.characterClass
            : null
        const classProfile = getOfficialClassProfile(validClass)
        const hpRoll = merged.hpRoll ?? merged.hpValue ?? null
        const manaRoll = merged.manaRoll ?? merged.manaValue ?? null
        const caBaseRoll = validClass ? (merged.caBaseRoll ?? merged.caValue ?? null) : null
        const craftFamilies = Array.isArray(merged.craftFamilies)
          ? merged.craftFamilies
              .map((f) => resolveCanonicalCraftFamily(f) ?? f)
              .filter((f, idx, arr) => Boolean(f) && arr.indexOf(f) === idx)
              .slice(0, MAX_CRAFT_FAMILIES)
          : []
        const seenOrigins = new Set<string>()
        const craftSpecializations = Array.isArray(merged.craftSpecializations)
          ? merged.craftSpecializations
              .filter((s) => {
                if (!s?.craftKey || !s?.oficioOrigemId) return false
                const canon = foldLookup(resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId)
                if (!canon || seenOrigins.has(canon)) return false
                seenOrigins.add(canon)
                return true
              })
              .slice(0, MAX_SPECIALIZATIONS)
              .map((s, idx) => ({
                ...s,
                oficioOrigemId: resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId,
                competenceKey: s.competenceKey ? normalizeCraftCompetenceKey(s.competenceKey) : null,
                role: idx === 0 ? ('primary' as const) : ('secondary' as const),
              }))
          : []
        return {
          ...merged,
          characterClass: validClass,
          hpDie: classProfile?.hpDie ?? merged.hpDie ?? '1d8',
          manaDie: classProfile?.manaDie ?? merged.manaDie ?? '1d8',
          caDie: classProfile?.caDie ?? null,
          hpRoll,
          hpValue: hpRoll,
          hpRolledLocked: Boolean(merged.hpRolledLocked && hpRoll != null && merged.draftRollToken),
          manaRoll,
          manaValue: manaRoll,
          manaRolledLocked: Boolean(merged.manaRolledLocked && manaRoll != null && merged.draftRollToken),
          caBaseRoll,
          caValue: caBaseRoll,
          caRolledLocked: Boolean(merged.caRolledLocked && caBaseRoll != null && merged.draftRollToken),
          draftRollToken: merged.draftRollToken ?? null,
          startLevel: merged.startLevel === 1 ? (1 as const) : (0 as const),
          loreSummary:
            typeof merged.loreSummary === 'string'
              ? enforceLineAndCharLimit(merged.loreSummary, LORE_SUMMARY_LIMIT)
              : '',
          lore: typeof merged.lore === 'string' ? merged.lore.slice(0, 4000) : '',
          craftFamilies,
          craftSpecializations,
          socialRank: legacySocialRank,
          vampireStage:
            merged.species === 'vampiro' ? (merged.vampireStage || 'Estabelecido') : (merged.vampireStage ?? null),
          lineageCondition: merged.lineageCondition || 'Nenhuma',
          attributes: clampPersistedAttributes(merged.attributes),
          abilities: clampPersistedAbilities(merged.abilities),
          createdSkills: sanitizePersistedSkills(merged.createdSkills),
          virtues: initialVirtuesForClass(validClass),
        }
      },
    },
  ),
)

export const MAX_CREATION_SPECIALTIES = MAX_SPECIALIZATIONS
export const MAX_SPECIALTIES_PER_ORIGIN = MAX_SPECIALIZATIONS_PER_ORIGIN

export function wizardHasFaith(state: {
  faithOrientation: FaithOrientation | null
  faithPath: FaithPathChoice | null
}) {
  if (state.faithPath === 'luz' || state.faithPath === 'trevas') return true
  return state.faithOrientation === 'verdadeira' || state.faithOrientation === 'paganismo'
}

export const ATTRIBUTE_GROUPS = [
  {
    category: 'Físicos' as AttributeCategory,
    items: [
      { key: 'forca', label: 'Força' },
      { key: 'destreza', label: 'Destreza' },
      { key: 'vigor', label: 'Vigor' },
    ],
  },
  {
    category: 'Sociais' as AttributeCategory,
    items: [
      { key: 'carisma', label: 'Carisma' },
      { key: 'manipulacao', label: 'Manipulação' },
      { key: 'aparencia', label: 'Aparência' },
    ],
  },
  {
    category: 'Mentais' as AttributeCategory,
    items: [
      { key: 'percepcao', label: 'Percepção' },
      { key: 'inteligencia', label: 'Inteligência' },
      { key: 'raciocinio', label: 'Raciocínio' },
    ],
  },
] as const

export const ABILITY_GROUPS = [
  {
    category: 'Talentos' as AbilityCategory,
    items: [
      { key: 'prontidao', label: 'Prontidão' },
      { key: 'esportes', label: 'Esportes' },
      { key: 'briga', label: 'Briga' },
      { key: 'esquiva', label: 'Esquiva' },
      { key: 'empatia', label: 'Empatia' },
      { key: 'expressao', label: 'Expressão' },
      { key: 'intimidacao', label: 'Intimidação' },
      { key: 'lideranca', label: 'Liderança' },
      { key: 'manha', label: 'Manha' },
      { key: 'labia', label: 'Lábia' },
      { key: 'improviso', label: 'Improviso' },
    ],
  },
  {
    category: 'Perícias' as AbilityCategory,
    items: [
      { key: 'empatiaAnimais', label: 'Empatia com Animais' },
      { key: 'oficios', label: 'Ofícios' },
      { key: 'etiqueta', label: 'Etiqueta' },
      { key: 'armasBrancas', label: 'Armas Brancas' },
      { key: 'arqueiria', label: 'Arqueiria' },
      { key: 'arremesso', label: 'Arremesso' },
      { key: 'performance', label: 'Performance' },
      { key: 'prestidigitacao', label: 'Prestidigitação' },
      { key: 'seguranca', label: 'Segurança' },
      { key: 'furtividade', label: 'Furtividade' },
      { key: 'sobrevivencia', label: 'Sobrevivência' },
    ],
  },
  {
    category: 'Conhecimentos' as AbilityCategory,
    items: [
      { key: 'academicos', label: 'Acadêmicos' },
      { key: 'financas', label: 'Finanças' },
      { key: 'investigacao', label: 'Investigação' },
      { key: 'direito', label: 'Direito' },
      { key: 'linguistica', label: 'Linguística' },
      { key: 'medicina', label: 'Medicina' },
      { key: 'ocultismo', label: 'Ocultismo' },
      { key: 'politica', label: 'Política' },
      { key: 'ciencia', label: 'Ciência' },
      { key: 'estrategia', label: 'Estratégia' },
    ],
  },
] as const
