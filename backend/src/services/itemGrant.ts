import { randomUUID } from 'node:crypto'
import type { ChronicleEntity } from './sessionsAndCatalogStore.js'
import { getCharacter, listCharacters, upsertCharacter, type CharacterInventoryItem } from './profileStore.js'

function resolveInventoryMeta(entity: ChronicleEntity): {
  category: CharacterInventoryItem['category']
  slot?: CharacterInventoryItem['slot']
} {
  const equipLower = (entity.equipmentType ?? '').toLowerCase()
  const relicLower = (entity.relicAmuletType ?? '').toLowerCase()
  const nameLower = entity.name.toLowerCase()

  if (entity.shopCategory === 'materials') {
    return { category: 'material' }
  }
  if (entity.shopCategory === 'food' || entity.consumableKind === 'food') {
    return { category: 'food' }
  }
  if (entity.shopCategory === 'consumables' || entity.kind === 'consumable') {
    if (entity.shopCategory === 'services') return { category: 'other' }
    if (equipLower.includes('aliment')) return { category: 'food' }
    return { category: 'elixir' }
  }
  if (equipLower === 'material' || equipLower === 'materiais' || equipLower.includes('reagente') || equipLower.includes('planta')) {
    return { category: 'material' }
  }
  if (entity.classification === 'relic' || Boolean(entity.relicAmuletType)) {
    const isRing = /anel|aneis|anéis/.test(`${relicLower} ${nameLower}`)
    return { category: 'trinket', slot: isRing ? 'rings' : 'accessory' }
  }
  if (entity.shopCategory === 'gear' || entity.kind === 'equipment') {
    if (equipLower.includes('elmo') || equipLower.includes('capacete') || equipLower.includes('coroa')) {
      return { category: 'armor', slot: 'head' }
    }
    if (equipLower.includes('armadura') || equipLower.includes('cota') || equipLower.includes('manto')) {
      return { category: 'armor', slot: 'torso' }
    }
    if (equipLower.includes('bota') || equipLower.includes('greva') || equipLower.includes('calç')) {
      return { category: 'armor', slot: 'feet' }
    }
    if (equipLower.includes('escudo')) {
      return { category: 'armor', slot: 'hands' }
    }
    if (equipLower.includes('grimório') || equipLower.includes('grimorio')) {
      return { category: 'ritual', slot: 'accessory' }
    }
    if (/anel|amuleto|talism/.test(`${equipLower} ${nameLower}`)) {
      return { category: 'trinket', slot: /anel/.test(`${equipLower} ${nameLower}`) ? 'rings' : 'accessory' }
    }
    return { category: 'weapon', slot: 'hands' }
  }
  return { category: 'other' }
}

export async function grantEntityToCharacter(
  email: string,
  characterId: string | undefined,
  entity: ChronicleEntity,
  copies = 1,
) {
  const characters = listCharacters(email)
  const exact = characterId ? getCharacter(email, characterId) : null
  if (characterId && !exact) return false
  const character = exact ?? characters.find((c) => c.isPrimary) ?? characters[0]
  if (!character) return false
  const inventory = [...(character.inventory ?? [])]
  const copiesToAdd = Math.max(1, Math.floor(copies))
  const meta = resolveInventoryMeta(entity)
  const modLabel = (entity.attributeMods ?? [])
    .map((m) => `${m.value > 0 ? '+' : ''}${m.value} ${m.attr}`)
    .join(', ')
  const statsLabel = modLabel || entity.statsText || undefined
  const healHp = entity.healHp
  const healMana = entity.healMana
  const healBlood = entity.healBlood
  const firstMod = entity.attributeMods?.[0]
  const bonusAttr = entity.bonusAttribute ?? firstMod?.attr
  const bonusVal = entity.bonusValue ?? firstMod?.value
  for (let i = 0; i < copiesToAdd; i++) {
    inventory.push({
      id: randomUUID(),
      sourceEntityId: entity.id,
      name: entity.name,
      description: entity.description,
      category: meta.category,
      slot: meta.slot,
      rarity: entity.rarity ?? 'comum',
      weightKg: entity.weightKg ?? 0.5,
      equipped: false,
      statsLabel,
      quantity: 1,
      ...(typeof healHp === 'number' && healHp > 0 ? { healHp: Math.floor(healHp) } : {}),
      ...(typeof healMana === 'number' && healMana > 0 ? { healMana: Math.floor(healMana) } : {}),
      ...(typeof healBlood === 'number' && healBlood > 0 ? { healBlood: Math.floor(healBlood) } : {}),
      ...(meta.category === 'food' && bonusAttr && typeof bonusVal === 'number'
        ? { bonusAttribute: bonusAttr, bonusValue: Math.floor(bonusVal) }
        : {}),
    })
  }
  await upsertCharacter(email, { ...character, inventory })
  return true
}
