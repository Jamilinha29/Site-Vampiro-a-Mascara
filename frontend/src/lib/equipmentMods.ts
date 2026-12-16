import type { CharacterInventoryItem, ProfileCharacterSummary } from '../types/profile'
import {
  computeArmorClassFromState,
  computeEquipmentDefenseBonus,
  computeItemPotentialDefenseBonus,
} from './valdombraRules'

export { computeEquipmentDefenseBonus, computeItemPotentialDefenseBonus }

export type EquipmentBonuses = {
  mana: number
  defense: number
  hp: number
  skills: Record<string, number>
}

const emptyBonuses = (): EquipmentBonuses => ({ mana: 0, defense: 0, hp: 0, skills: {} })

/**
 * Interpreta `statsLabel` do inventário (ex.: "+10 mana, +2 defesa, +1 furtividade").
 */
export function parseStatsLabel(statsLabel?: string | null): EquipmentBonuses {
  const out = emptyBonuses()
  if (!statsLabel?.trim()) return out

  const cleaned = statsLabel.replace(/\([^)]*\)/g, '')
  const segments = cleaned.split(/[,;·|]+/)
  for (const segment of segments) {
    const match = /^\s*([+-]?\d+)\s*([a-zà-úA-ZÀ-Ú_/.\s]+?)\s*$/i.exec(segment)
    if (!match) continue
    const value = Number(match[1])
    if (!Number.isFinite(value)) continue
    const raw = match[2].trim().toLowerCase().replace(/\s+/g, ' ')
    if (/^(mana|pe|energia|glamour)$/.test(raw) || /(?:^|\s)mana(?:\s|$)/.test(raw)) {
      out.mana += value
      continue
    }
    if (
      /^(defesa|ca|armadura|armor|classe de armadura)$/.test(raw) ||
      /(?:^|\s)(defesa|ca|armadura)(?:\s|$)/.test(raw)
    ) {
      out.defense += value
      continue
    }
    if (
      /^(hp|vida|vitalidade|pv)$/.test(raw) ||
      /(?:^|\s)(hp|vida|vitalidade|pv)(?:\s|$)/.test(raw)
    ) {
      out.hp += value
      continue
    }
    if (raw) out.skills[raw] = (out.skills[raw] ?? 0) + value
  }
  return out
}

export function sumEquippedBonuses(inventory?: CharacterInventoryItem[] | null): EquipmentBonuses {
  const total = emptyBonuses()
  for (const item of inventory ?? []) {
    if (!item.equipped || item.status === 'broken') continue
    const mod = parseStatsLabel(item.statsLabel)
    total.mana += mod.mana
    // Usa campo explícito/statsLabel quando houver; caso contrário deriva por raridade/slot para itens defensivos.
    total.defense += computeEquipmentDefenseBonus(item)
    total.hp += mod.hp
    for (const [k, v] of Object.entries(mod.skills)) {
      total.skills[k] = (total.skills[k] ?? 0) + v
    }
  }
  return total
}

/**
 * CA = caBaseRoll (Dado CA Base da Classe) + soma dos bônus de defesa dos itens equipados
 * (sem somar Destreza automaticamente). Em fichas legadas sem caBaseRoll, preserva caValue.
 */
export function computeArmorClass(character: ProfileCharacterSummary, bonuses?: EquipmentBonuses) {
  const computed = computeArmorClassFromState({
    caBaseRoll: character.vitals?.caBaseRoll,
    caValue: character.vitals?.caValue,
    level: character.level,
    inventory: character.inventory,
  })
  const bonus = bonuses ? bonuses.defense : computed.bonus
  return {
    base: computed.base,
    bonus,
    total: computed.base + bonus,
    hasBaseRoll: computed.hasBaseRoll,
  }
}

export function formatBonus(n: number) {
  if (n === 0) return ''
  return n > 0 ? `+${n}` : `${n}`
}

export function sessionDeadKey(sessionId: string, characterId: string) {
  return `session-dead:${sessionId}:${characterId}`
}

export function isSessionDead(sessionId: string, characterId: string) {
  try {
    return sessionStorage.getItem(sessionDeadKey(sessionId, characterId)) === '1'
  } catch {
    return false
  }
}

export function setSessionDead(sessionId: string, characterId: string, dead: boolean) {
  try {
    if (dead) sessionStorage.setItem(sessionDeadKey(sessionId, characterId), '1')
    else sessionStorage.removeItem(sessionDeadKey(sessionId, characterId))
  } catch {
    /* ignore */
  }
}
