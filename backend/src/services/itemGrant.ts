import { randomUUID } from 'node:crypto'
import type { ChronicleEntity } from './chronicleStore.js'
import { getCharacter, listCharacters, upsertCharacter, type CharacterInventoryItem } from './profileStore.js'

function resolveInventoryMeta(entity: ChronicleEntity): {
  category: CharacterInventoryItem['category']
  slot?: CharacterInventoryItem['slot']
} {
  const equipLower = (entity.equipmentType ?? '').toLowerCase()
  const relicLower = (entity.relicAmuletType ?? '').toLowerCase()
  const nameLower = entity.name.toLowerCase()

  if (entity.consumableKind === 'food' || entity.shopCategory === 'consumables' || entity.kind === 'consumable') {
    if (entity.shopCategory === 'services') return { category: 'other' }
    return { category: 'elixir' }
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
  for (let i = 0; i < copiesToAdd; i++) {
    inventory.push({
      id: randomUUID(),
      name: entity.name,
      description: entity.description,
      category: meta.category,
      slot: meta.slot,
      rarity: entity.rarity ?? 'comum',
      weightKg: entity.weightKg ?? 0.5,
      equipped: false,
      statsLabel,
    })
  }
  await upsertCharacter(email, { ...character, inventory })
  return true
}
