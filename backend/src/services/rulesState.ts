import { MAX_CHARACTER_LEVEL, SUBCLASS_CHOICE_LEVEL, SECOND_SUBCLASS_CHOICE_LEVEL } from './progressionRules.js'
import { foldLookup, type ClanWeaponLink, type CombatTurnOrderMode, type InitiativeRuleMode } from './valdombraRules.js'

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
  /** Vínculos Clã/Ordem/Fação → arma representativa (Seção 13.8). */
  clanWeaponLinks: ClanWeaponLink[]
  enabledOptionalGroups: string[]
  updatedAt: string
}

const DEFAULT_REPRESENTATIVE_WEAPONS: ClanWeaponLink[] = [
  ['vampire_clan', 'Brujah', 'Gládio da Guarda de Valedorn', 'comum'],
  ['vampire_clan', 'Cappadocian', 'Foice Curva dos Campos de Morvain', 'incomum'],
  ['vampire_clan', 'Lasombra', 'Alabarda dos Portões de Lasombra', 'raro'],
  ['vampire_clan', 'Toreador', 'Lâmina Juramentada da Aurora', 'raro'],
  ['vampire_clan', 'Tzimisce', 'Montante dos Salões de Ferro Antigo', 'ancestral'],
  ['vampire_clan', 'Ventrue', 'Espada de Duas Linhas das Marchas', 'incomum'],
  ['vampire_clan', 'Banu Haqim', 'Sabre Curvo dos Nômades de Sol-Sahir', 'incomum'],
  ['vampire_clan', 'Seguidores de Set', 'Punhal das Vielas de Nocturnia', 'incomum'],
  ['vampire_clan', 'Gangrel', 'Cutelo de Caça do Bosque Encharcado', 'comum'],
  ['vampire_clan', 'Nosferatu', 'Besta Oculta da Irmandade da Noite', 'raro'],
  ['vampire_clan', 'Ravnos', 'Virote de Mão das Sombras', 'incomum'],
  ['vampire_clan', 'Tremere', 'Bordão de Raiz de Elarien', 'raro'],
  ['mortal_order', 'Inquisidores', 'Estrela da Manhã dos Inquisidores', 'incomum'],
  ['mortal_order', 'Caçadores da Aurora', 'Lâmina Juramentada da Aurora', 'raro'],
  ['mortal_order', 'Guardiões do Véu', 'Besta de Patrulha das Marchas', 'comum'],
  ['mortal_order', 'Irmandade do Martelo', 'Malho Quebra-Pedra de Karad-Vhar', 'comum'],
  ['mortal_order', 'Vigilantes de Santiago', 'Lança de Infantaria da Rota Real', 'comum'],
  ['mortal_order', 'Companhia da Cruz Quebrada', 'Mangual de Corrente do Penitente', 'raro'],
  ['mortal_order', 'Ordem do Lumen', 'Maça de Ferro do Claustro', 'incomum'],
  ['mortal_order', 'Mercenários da Máscara', 'Gládio da Guarda de Valedorn', 'comum'],
  ['playable_faction', 'Clã Belmont', 'Besta de Patrulha das Marchas', 'comum'],
  ['playable_faction', 'Clã Vaelor dos Caçadores', 'Azagaia Longa do Javali Negro', 'comum'],
  ['playable_faction', 'Ordem do Martelo de Prata', 'Maça de Ferro do Claustro', 'incomum'],
  ['playable_faction', 'Vanguarda do Sino Escarlate', 'Lâmina Juramentada da Aurora', 'raro'],
  ['playable_faction', 'Alcateia de Ferro de Skjoldheim', 'Machadinha de Arremesso de Skjoldheim', 'comum'],
  ['playable_faction', 'Ordem das Lanças Dracônicas', 'Lança de Torneio de Valedorn', 'incomum'],
  ['playable_faction', 'Irmandade da Chama Branca', 'Maça de Ferro do Claustro', 'incomum'],
  ['playable_faction', 'Sentinelas do Véu Sombrio', 'Besta de Patrulha das Marchas', 'comum'],
  ['playable_faction', 'Guarda Real da Aurora', 'Lâmina Juramentada da Aurora', 'raro'],
  ['playable_faction', 'Santa Inquisição de Aethel', 'Estrela da Manhã dos Inquisidores', 'incomum'],
  ['playable_faction', 'Clã Sylvaris do Véu Verde', 'Arco Longo das Sentinelas de Elarien', 'raro'],
  ['playable_faction', 'Flechas Prateadas de Elarien', 'Arco Longo das Sentinelas de Elarien', 'raro'],
  ['playable_faction', 'Casa Umbra das Lâminas Ocultas', 'Besta Oculta da Irmandade da Noite', 'raro'],
  ['playable_faction', 'Sussurros do Abismo Profundo', 'Punhal das Vielas de Nocturnia', 'incomum'],
  ['playable_faction', 'Clã Durin dos Martelos de Karad-Vhar', 'Malho Quebra-Pedra de Karad-Vhar', 'comum'],
  ['playable_faction', 'Forja Negra dos Matadores de Wyrm', 'Balestra de Ferro de Karad-Vhar', 'raro'],
].map(([originType, originName, weaponName, weaponRarity]) => {
  const originKey = foldLookup(originName)
  return {
    originType: originType as ClanWeaponLink['originType'],
    clanKey: originKey,
    clanName: originName,
    weaponEntityId: `builtin-weapon:${originType}:${originKey.replace(/\s+/g, '-')}`,
    weaponName,
    weaponRarity: weaponRarity as ClanWeaponLink['weaponRarity'],
    active: true,
    builtIn: true,
  }
})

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
  clanWeaponLinks: DEFAULT_REPRESENTATIVE_WEAPONS,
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

export function findActiveRepresentativeWeaponLink(
  origins: Array<string | null | undefined>,
  links: readonly ClanWeaponLink[] = rules.clanWeaponLinks,
) {
  const normalizeOrigin = (value: string) =>
    foldLookup(value)
      .replace(/^(?:clã|cla|clan)\s+/, '')
      .replace(/^ordem\s+(?:de|do|da|dos|das)\s+/, '')
  const originKeys = new Set(origins.filter((value): value is string => Boolean(value?.trim())).map(normalizeOrigin))
  if (originKeys.size === 0) return null
  return (
    links.find(
      (link) =>
        link.active &&
        [link.clanKey, link.clanName].some((value) => originKeys.has(normalizeOrigin(value))),
    ) ?? null
  )
}

export function writeRules(next: Partial<CampaignRules> & Pick<CampaignRules, 'version' | 'maxLevel' | 'subclassLevel'>) {
  const nextTurnOrder: CombatTurnOrderMode =
    next.combatTurnOrderMode === 'alternate_1_1' ||
    next.combatTurnOrderMode === 'alternate_2_1' ||
    next.combatTurnOrderMode === 'initiative_overall'
      ? next.combatTurnOrderMode
      : rules.combatTurnOrderMode ?? fallback.combatTurnOrderMode

  const configuredLinks = Array.isArray(next.clanWeaponLinks)
    ? next.clanWeaponLinks
    : (rules.clanWeaponLinks ?? [])
  const normalizedLinks = configuredLinks
    .filter((item) => item && typeof item.clanKey === 'string' && item.clanKey.trim() && typeof item.weaponEntityId === 'string')
    .map((item) => {
      const originType: ClanWeaponLink['originType'] =
        item.originType === 'mortal_order' || item.originType === 'playable_faction'
          ? item.originType
          : 'vampire_clan'
      return {
        originType,
        clanKey: item.clanKey.trim(),
        clanName: (item.clanName || item.clanKey).trim(),
        weaponEntityId: item.weaponEntityId.trim(),
        weaponName: (item.weaponName || item.weaponEntityId).trim(),
        ...(item.weaponRarity ? { weaponRarity: item.weaponRarity } : {}),
        active: Boolean(item.active),
        ...(item.builtIn ? { builtIn: true } : {}),
        ...(item.handsText ? { handsText: item.handsText.trim() } : {}),
        ...(item.note ? { note: item.note.trim() } : {}),
        updatedAt: item.updatedAt || new Date().toISOString(),
      }
    })
  const linkKey = (link: ClanWeaponLink) =>
    `${link.originType ?? 'vampire_clan'}:${foldLookup(link.clanKey || link.clanName)}`
  const nextLinkMap = new Map(DEFAULT_REPRESENTATIVE_WEAPONS.map((link) => [linkKey(link), { ...link }]))
  for (const link of normalizedLinks) nextLinkMap.set(linkKey(link), link)
  const nextClanLinks = [...nextLinkMap.values()]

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
    clanWeaponLinks: fallback.clanWeaponLinks.map((link) => ({ ...link })),
  }
}
