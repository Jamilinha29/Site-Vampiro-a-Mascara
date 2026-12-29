export type LootGrant = {
  itemId: string
  name: string
  quantity: number
  rarity: string
  rank: number
}

export type D5Prize =
  | { kind: 'coins'; coin: 'copper' | 'silver'; amount: number; label: string }
  | { kind: 'item'; item: LootGrant; label: string }
  | { kind: 'pending'; reason: string; label: string }

const RARITY_RANK: Record<string, number> = {
  comum: 1,
  incomum: 2,
  raro: 3,
  epico: 4,
  ancestral: 5,
  ritualistico: 6,
  proibido: 6,
}

export function parseLootGrants(raw: string | null | undefined): LootGrant[] {
  if (!raw?.trim()) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const grants: LootGrant[] = []
  for (const row of parsed) {
    if (!row || typeof row !== 'object') continue
    const rec = row as Record<string, unknown>
    const itemId = typeof rec.itemId === 'string' ? rec.itemId.trim() : ''
    const name = typeof rec.name === 'string' ? rec.name.trim() : ''
    const quantity = typeof rec.quantity === 'number' ? Math.floor(rec.quantity) : 0
    const rarity = typeof rec.rarity === 'string' ? rec.rarity.trim().toLowerCase() : ''
    const rank = typeof rec.rank === 'number' && Number.isFinite(rec.rank) ? Math.floor(rec.rank) : (RARITY_RANK[rarity] ?? 0)
    if (!itemId || !name || quantity <= 0 || rank <= 0) continue
    grants.push({ itemId, name, quantity, rarity: rarity || 'comum', rank })
  }
  const seen = new Set<string>()
  return grants.filter((g) => {
    if (seen.has(g.itemId)) return false
    seen.add(g.itemId)
    return true
  })
}

function pick(items: LootGrant[], face: number): LootGrant {
  const sorted = [...items].sort((a, b) => a.rank - b.rank || a.itemId.localeCompare(b.itemId))
  return sorted[(face * 3) % sorted.length]!
}

function bands(items: LootGrant[]): { low: LootGrant[]; mid: LootGrant[]; high: LootGrant[]; top: LootGrant } | null {
  const sorted = [...items].sort((a, b) => a.rank - b.rank || a.itemId.localeCompare(b.itemId))
  const ranks = [...new Set(sorted.map((i) => i.rank))]
  if (ranks.length < 3) return null
  const lowRank = ranks[0]!
  const highRank = ranks[ranks.length - 1]!
  const midRanks = new Set(ranks.slice(1, -1))
  const low = sorted.filter((i) => i.rank === lowRank)
  const mid = sorted.filter((i) => midRanks.has(i.rank))
  const high = sorted.filter((i) => i.rank === highRank)
  if (!low.length || !mid.length || !high.length) return null
  return { low, mid, high, top: high[high.length - 1]! }
}

export function resolveD5Prize(face: number, items: LootGrant[], twoPhases: boolean): D5Prize {
  if (!Number.isInteger(face) || face < 1 || face > 5) {
    return { kind: 'pending', reason: 'A face precisa ser um inteiro de 1 a 5.', label: 'Face inválida' }
  }
  const distinct = items.length
  if (distinct === 2) {
    const top = [...items].sort((a, b) => b.rank - a.rank || a.itemId.localeCompare(b.itemId))[0]!
    if (face === 1) return { kind: 'coins', coin: 'copper', amount: 5, label: '5 moedas de Bronze' }
    if (face === 2) return { kind: 'coins', coin: 'silver', amount: 3, label: '3 moedas de Prata' }
    if (face === 5) return { kind: 'item', item: { ...top, quantity: 1 }, label: `1 ${top.name}` }
    const chosen = pick(items, face)
    return { kind: 'item', item: { ...chosen, quantity: 1 }, label: `1 ${chosen.name}` }
  }
  if (twoPhases && distinct > 2) {
    const grouped = bands(items)
    if (!grouped) {
      return {
        kind: 'pending',
        reason: 'A tabela desta criatura não tem três faixas de raridade aprovadas.',
        label: 'Entrega pendente de configuração',
      }
    }
    if (face === 1) return { kind: 'coins', coin: 'copper', amount: 5, label: '5 moedas de Bronze' }
    if (face === 5) return { kind: 'item', item: { ...grouped.top, quantity: 1 }, label: `1 ${grouped.top.name}` }
    const pool = face === 2 ? grouped.low : face === 3 ? grouped.mid : grouped.high
    const chosen = pick(pool, face)
    return { kind: 'item', item: { ...chosen, quantity: 1 }, label: `1 ${chosen.name}` }
  }
  return {
    kind: 'pending',
    reason: 'Esta criatura não está na tabela de dois itens nem na tabela de duas fases com mais de dois itens.',
    label: 'Entrega pendente de configuração',
  }
}
