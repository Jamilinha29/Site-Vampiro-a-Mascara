import { MAX_CHARACTER_LEVEL, SUBCLASS_CHOICE_LEVEL, SECOND_SUBCLASS_CHOICE_LEVEL } from './progressionRules.js'
import type { ClanWeaponLink, CombatTurnOrderMode, InitiativeRuleMode } from './valdombraRules.js'

export type { ClanWeaponLink, CombatTurnOrderMode, InitiativeRuleMode }
export type CampaignEra = 'medieval' | 'fantasia_medieval' | 'moderna' | 'todas'

export type CampaignRules = {
  version: number
  maxLevel: number
  subclassLevel: number
  secondarySubclassLevel: number
  startingXp: number
  shopBudgetCopper: number
  era: CampaignEra
  allowEpochDependent: boolean
  allowLevelZero: boolean
  initiativeRule: InitiativeRuleMode
  combatTurnOrderMode: CombatTurnOrderMode
  defaultTimeZone: string
  /** Vínculos configuráveis Clã → Arma representativa (Seção 13.8 — vazio até aprovação/cadastro da mestra). */
  clanWeaponLinks: ClanWeaponLink[]
  enabledOptionalGroups: string[]
  updatedAt: string
}

const fallback: CampaignRules = {
  version: 1,
  maxLevel: MAX_CHARACTER_LEVEL,
  subclassLevel: SUBCLASS_CHOICE_LEVEL,
  secondarySubclassLevel: SECOND_SUBCLASS_CHOICE_LEVEL,
  startingXp: 0,
  shopBudgetCopper: 0,
  era: 'fantasia_medieval',
  allowEpochDependent: false,
  allowLevelZero: true,
  initiativeRule: 'by_class',
  combatTurnOrderMode: 'alternate_1_1',
  defaultTimeZone: 'America/Sao_Paulo',
  clanWeaponLinks: [],
  enabledOptionalGroups: ['Social', 'Ferimentos', 'Sobrenatural', 'Cansaço', 'Mentais', 'Benefícios', 'Posição', 'Movimento'],
  updatedAt: '',
}

let rules: CampaignRules = { ...fallback }

export function readRules(): CampaignRules {
  return {
    ...rules,
    enabledOptionalGroups: [...rules.enabledOptionalGroups],
    clanWeaponLinks: (rules.clanWeaponLinks ?? []).map((link) => ({ ...link })),
  }
}

export function writeRules(next: Partial<CampaignRules> & Pick<CampaignRules, 'version' | 'maxLevel' | 'subclassLevel'>) {
  const nextTurnOrder: CombatTurnOrderMode =
    next.combatTurnOrderMode === 'alternate_1_1' ||
    next.combatTurnOrderMode === 'alternate_2_1' ||
    next.combatTurnOrderMode === 'initiative_overall'
      ? next.combatTurnOrderMode
      : rules.combatTurnOrderMode ?? fallback.combatTurnOrderMode

  const nextClanLinks = Array.isArray(next.clanWeaponLinks)
    ? next.clanWeaponLinks
        .filter((item) => item && typeof item.clanKey === 'string' && item.clanKey.trim() && typeof item.weaponEntityId === 'string')
        .map((item) => ({
          clanKey: item.clanKey.trim(),
          clanName: (item.clanName || item.clanKey).trim(),
          weaponEntityId: item.weaponEntityId.trim(),
          weaponName: (item.weaponName || item.weaponEntityId).trim(),
          active: Boolean(item.active),
          ...(item.handsText ? { handsText: item.handsText.trim() } : {}),
          ...(item.note ? { note: item.note.trim() } : {}),
          updatedAt: item.updatedAt || new Date().toISOString(),
        }))
    : (rules.clanWeaponLinks ?? []).map((link) => ({ ...link }))

  rules = {
    ...fallback,
    ...rules,
    ...next,
    maxLevel: Math.min(MAX_CHARACTER_LEVEL, Math.max(1, next.maxLevel)),
    subclassLevel: Math.min(MAX_CHARACTER_LEVEL, Math.max(1, next.subclassLevel)),
    secondarySubclassLevel: Math.min(
      MAX_CHARACTER_LEVEL,
      Math.max(1, next.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL),
    ),
    era: next.era ?? rules.era ?? fallback.era,
    allowEpochDependent: next.allowEpochDependent ?? rules.allowEpochDependent ?? fallback.allowEpochDependent,
    allowLevelZero: next.allowLevelZero ?? rules.allowLevelZero ?? fallback.allowLevelZero,
    initiativeRule:
      next.initiativeRule === 'uniform' || next.initiativeRule === 'by_class'
        ? next.initiativeRule
        : rules.initiativeRule ?? fallback.initiativeRule,
    combatTurnOrderMode: nextTurnOrder,
    defaultTimeZone:
      typeof next.defaultTimeZone === 'string' && next.defaultTimeZone.trim()
        ? next.defaultTimeZone.trim()
        : rules.defaultTimeZone || fallback.defaultTimeZone,
    clanWeaponLinks: nextClanLinks,
    enabledOptionalGroups: Array.isArray(next.enabledOptionalGroups)
      ? [...new Set(next.enabledOptionalGroups.map((s) => s.trim()).filter(Boolean))]
      : [...rules.enabledOptionalGroups],
  }
}

export function resetRulesForTests() {
  rules = {
    ...fallback,
    enabledOptionalGroups: [...fallback.enabledOptionalGroups],
    clanWeaponLinks: [],
  }
}
