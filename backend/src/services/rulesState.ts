import { MAX_CHARACTER_LEVEL, SUBCLASS_CHOICE_LEVEL, SECOND_SUBCLASS_CHOICE_LEVEL } from './progressionRules.js'
import type { InitiativeRuleMode } from './valdombraRules.js'

export type { InitiativeRuleMode }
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
  allowLevelZero: false,
  initiativeRule: 'by_class',
  enabledOptionalGroups: ['Social', 'Ferimentos', 'Sobrenatural', 'Cansaço', 'Mentais', 'Benefícios', 'Posição', 'Movimento'],
  updatedAt: '',
}

let rules: CampaignRules = { ...fallback }

export function readRules(): CampaignRules {
  return { ...rules, enabledOptionalGroups: [...rules.enabledOptionalGroups] }
}

export function writeRules(next: Partial<CampaignRules> & Pick<CampaignRules, 'version' | 'maxLevel' | 'subclassLevel'>) {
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
    enabledOptionalGroups: Array.isArray(next.enabledOptionalGroups)
      ? [...new Set(next.enabledOptionalGroups.map((s) => s.trim()).filter(Boolean))]
      : [...rules.enabledOptionalGroups],
  }
}

export function resetRulesForTests() {
  rules = { ...fallback, enabledOptionalGroups: [...fallback.enabledOptionalGroups] }
}
