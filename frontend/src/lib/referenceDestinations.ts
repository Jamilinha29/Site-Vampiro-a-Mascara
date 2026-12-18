export type DestinationState =
  | 'Disponível'
  | 'Rascunho'
  | 'Restrito'
  | 'Incompatível'
  | 'Desatualizado'
  | 'Sem vínculo'
  | 'Erro'

export type DestinationRow = {
  id?: string
  kind: string
  name: string
  itemKey?: string
  status?: string
  updatedAt?: string
  metadata?: Record<string, unknown>
}

const DESTINATIONS: Record<string, string[]> = {
  faith: ['Referências', 'Glossário · Religiões', 'Criação'],
  mortal_order: ['Referências', 'Criação', 'Estudos'],
  monster_type: ['Bestiário', 'Editor', 'Mesa'],
  equipment_type: ['Glossário', 'Mercado', 'Inventário'],
  grimoire: ['Arquivo', 'Ficha', 'Mesa'],
  subclass: ['Criação', 'Evolução', 'Compêndio'],
  attribute: ['Compêndio', 'Ficha', 'Impressão'],
  aptitude: ['Compêndio', 'Criação', 'Recompensa'],
  ability: ['Compêndio', 'Criação', 'Ficha'],
  ready_skill: ['Compêndio', 'Seleção'],
  craft: ['Compêndio', 'Ficha', 'Fabricação'],
  resource: ['Compêndio', 'Ficha'],
  condition: ['Compêndio', 'Ficha', 'Atendimento'],
  material: ['Fabricação', 'Mercado'],
  npc: ['Editor', 'Mesa', 'Atendimento'],
  race: ['Glossário', 'Criação'],
  vampire_clan: ['Glossário', 'Criação'],
  bloodline: ['Linhagens', 'Criação'],
  myth: ['Acervo do narrador', 'Crônicas'],
  xp_rule: ['Compêndio', 'Encontro'],
  magic: ['Arquivo', 'Ficha'],
  relic: ['Arquivo', 'Mercado'],
}

export function expectedDestinations(kind: string, metadata?: Record<string, unknown>): string[] {
  const base = DESTINATIONS[kind] ?? []
  const origin = typeof metadata?.originSheet === 'string' ? metadata.originSheet : ''
  if (kind === 'equipment_type' && /consum/i.test(origin)) return ['Mercado', 'Uso na mesa', 'Bolsa']
  if (origin) return [`Aba ${origin}`, ...base]
  return base
}

export function destinationState(row: DestinationRow): { state: DestinationState; reason: string } {
  if (!row.name.trim()) return { state: 'Erro', reason: 'Registro sem nome.' }
  if (!row.id) return { state: 'Sem vínculo', reason: 'Ainda não há cadastro gravado para esta linha.' }
  if (!DESTINATIONS[row.kind]) return { state: 'Incompatível', reason: 'O tipo não tem destino conhecido.' }
  const publish = String(row.metadata?.publishToPlayers ?? '').trim().toLowerCase()
  if (publish === 'nao' || publish === 'não') {
    return { state: 'Restrito', reason: 'A planilha marcou este registro como não publicado.' }
  }
  const status = (row.status ?? '').toLowerCase()
  if (status === 'proposed' || status === 'candidate' || status === 'partial') {
    return { state: 'Rascunho', reason: 'O registro existe, mas ainda não está na oferta do jogador.' }
  }
  return { state: 'Disponível', reason: 'O cadastro pode alimentar as telas autorizadas.' }
}
