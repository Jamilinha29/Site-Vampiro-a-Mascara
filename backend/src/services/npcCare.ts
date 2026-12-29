import { createHash, randomUUID } from 'node:crypto'
import { getEntity, listEntities } from './sessionsAndCatalogStore.js'
import { getCourtWallet } from './alliancesWalletsAndAuctionsStore.js'
import { ValidationError } from './errors.js'
import {
  applyNpcCareOnCharacter,
  getCharacter,
  type ActiveEffect,
  type ChurchFavor,
} from './profileStore.js'
import { foldLookup } from './rpgRulesEngine.js'

export type CareType = 'baixa' | 'media' | 'completa' | 'gratis'
export type CareCoin = 'gold' | 'silver' | 'copper'

export type CareNpcOption = {
  id: string
  name: string
  specialty: string
  churchName: string | null
  conditions: string[]
  tariffs: Record<'baixa' | 'media' | 'completa', { coin: CareCoin; amount: number } | null>
  favorDifficulty: string | null
  favorObjective: string | null
}

const COINS = new Set<CareCoin>(['gold', 'silver', 'copper'])

export function listSessionCareNpcs(): CareNpcOption[] {
  return listEntities({ kind: 'npc' })
    .filter((npc) => foldLookup(npc.extraMetadata?.careEnabled ?? '') === 'sim')
    .map((npc) => toCareOption(npc.id, npc.name, npc.extraMetadata ?? {}, npc.roleText))
}

export function quoteNpcCare(input: {
  email: string
  characterId: string
  npcId: string
  careType: CareType
  conditionIds: string[]
}) {
  const character = getCharacter(input.email, input.characterId)
  if (!character) throw new ValidationError('Personagem não encontrado na ficha.')
  const npc = resolveCareNpc(input.npcId)
  const effects = character.effects ?? []
  const selected = effects.filter((effect) => input.conditionIds.includes(effect.id))
  if (selected.length !== input.conditionIds.length) {
    throw new ValidationError('A seleção de condições está desatualizada.')
  }
  const hpMax = Math.max(1, Math.trunc(character.hp.max))
  const hpBefore = Math.max(0, Math.trunc(character.hp.current))
  if (hpBefore <= 0) throw new ValidationError('O atendimento comum não restaura um personagem morto.')
  const missing = Math.max(0, hpMax - hpBefore)
  const healCap = input.careType === 'media' ? 5 : input.careType === 'completa' ? missing : 2
  const healBy = Math.min(missing, healCap)
  const compatible = input.careType === 'completa' ? selected.filter((effect) => effectMatchesNpc(effect, npc.conditions)) : []
  const rejected = input.careType === 'completa' ? selected.filter((effect) => !effectMatchesNpc(effect, npc.conditions)) : selected
  if (input.careType !== 'completa' && selected.length > 0) {
    throw new ValidationError('Só a cura completa remove condições, e apenas as compatíveis com o NPC.')
  }
  if (rejected.length > 0 && input.careType === 'completa') {
    throw new ValidationError(
      `Condição incompatível com ${npc.name}: ${rejected.map((effect) => effect.name).join(', ')}.`,
    )
  }
  if (healBy === 0 && compatible.length === 0) {
    throw new ValidationError('Não há HP faltante nem condição tratável. Nada será cobrado.')
  }
  const tariff = input.careType === 'gratis' ? null : npc.tariffs[input.careType]
  if (input.careType !== 'gratis' && !tariff) {
    throw new ValidationError(`A tarifa da cura ${input.careType} não está configurada neste NPC.`)
  }
  if (input.careType === 'gratis' && !npc.churchName) {
    throw new ValidationError('A cura grátis exige um curador vinculado a uma igreja responsável.')
  }
  const wallet = getCourtWallet(input.email, input.characterId)
  const quoteVersion = hashQuote({
    npcId: npc.id,
    careType: input.careType,
    healBy,
    coin: tariff?.coin ?? null,
    amount: tariff?.amount ?? 0,
    effectIds: compatible.map((effect) => effect.id).sort(),
    hpBefore,
    sheetRevision: character.sheetRevision ?? 0,
  })
  return {
    npc,
    character,
    hpBefore,
    hpAfter: hpBefore + healBy,
    hpMax,
    healBy,
    level: Math.max(0, Math.trunc(character.level)),
    removed: compatible,
    kept: effects.filter((effect) => !compatible.some((row) => row.id === effect.id)),
    tariff,
    churchName: npc.churchName,
    wallet,
    quoteVersion,
  }
}

export async function performNpcCare(input: {
  email: string
  characterId: string
  npcId: string
  careType: CareType
  conditionIds: string[]
  quoteVersion: string
  operationId?: string
  sessionId: string
  actorEmail: string
}) {
  const quote = quoteNpcCare(input)
  if (quote.quoteVersion !== input.quoteVersion) {
    throw new ValidationError('A cotação mudou. Atualize a prévia antes de confirmar.')
  }
  if (quote.tariff && quote.tariff.amount > 0) {
    const balance = quote.wallet[quote.tariff.coin] ?? 0
    if (balance < quote.tariff.amount) {
      throw new ValidationError('Saldo insuficiente para a tarifa do atendimento.')
    }
  }
  const snapshot = {
    hp: { ...quote.character.hp },
    effects: quote.character.effects?.map((effect) => ({ ...effect })),
    churchFavors: quote.character.churchFavors?.map((favor) => ({ ...favor })),
    history: quote.character.history,
    sheetRevision: quote.character.sheetRevision,
  }
  const levelBand = quote.level <= 4 ? 'iniciante' : 'avançado'
  const favor: ChurchFavor | null =
    input.careType === 'gratis'
      ? {
          id: randomUUID(),
          sessionId: input.sessionId,
          npcId: quote.npc.id,
          churchName: quote.npc.churchName ?? '',
          levelBand,
          difficulty: quote.npc.favorDifficulty || (quote.level <= 4 ? 'serviço local' : 'missão de risco maior'),
          objective:
            quote.npc.favorObjective ||
            `Favor à igreja ${quote.npc.churchName} pelo atendimento gratuito. O narrador define o trabalho.`,
          status: 'open',
          createdAt: new Date().toISOString(),
          operationId: input.operationId,
        }
      : null
  const feeLabel = quote.tariff ? `${quote.tariff.amount} ${quote.tariff.coin}` : null
  const detail = [
    `${quote.npc.name} · ${input.careType}`,
    `HP ${quote.hpBefore} para ${quote.hpAfter}`,
    feeLabel ? `tarifa ${feeLabel}` : 'sem moedas',
    favor ? `favor para ${favor.churchName}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const applied = await applyNpcCareOnCharacter({
    email: input.email,
    characterId: input.characterId,
    healBy: quote.healBy,
    removeEffectIds: quote.removed.map((effect) => effect.id),
    favor,
    historyDetail: detail,
    sessionId: input.sessionId,
  })
  return { quote, applied, snapshot, feeLabel, favor: applied.favor }
}

function resolveCareNpc(npcId: string): CareNpcOption {
  const entity = getEntity(npcId)
  if (!entity || entity.kind !== 'npc' || foldLookup(entity.extraMetadata?.careEnabled ?? '') !== 'sim') {
    throw new ValidationError('Este NPC não está habilitado como curador. Um título religioso sozinho não autoriza o atendimento.')
  }
  return toCareOption(entity.id, entity.name, entity.extraMetadata ?? {}, entity.roleText)
}

function toCareOption(
  id: string,
  name: string,
  extra: Record<string, string>,
  roleText?: string,
): CareNpcOption {
  return {
    id,
    name,
    specialty: extra.careSpecialty || roleText || '',
    churchName: extra.careChurch?.trim() || null,
    conditions: (extra.careConditions ?? '')
      .split(/[;,|]/)
      .map((part) => part.trim())
      .filter(Boolean),
    tariffs: {
      baixa: readTariff(extra, 'Baixa'),
      media: readTariff(extra, 'Media'),
      completa: readTariff(extra, 'Completa'),
    },
    favorDifficulty: extra.careFavorDifficulty?.trim() || null,
    favorObjective: extra.careFavorObjective?.trim() || null,
  }
}

function readTariff(extra: Record<string, string>, tier: 'Baixa' | 'Media' | 'Completa') {
  const amount = Number(extra[`careTariff${tier}Amount`] ?? '')
  const coin = extra[`careTariff${tier}Coin`] as CareCoin
  if (!Number.isInteger(amount) || amount < 0 || !COINS.has(coin)) return null
  if (amount === 0) return null
  return { coin, amount }
}

function effectMatchesNpc(effect: ActiveEffect, allowed: string[]): boolean {
  if (!allowed.length) return false
  const keys = new Set(
    [effect.conditionKey, effect.name]
      .filter((value): value is string => Boolean(value))
      .flatMap((value) => conditionAliases(value)),
  )
  return allowed.some((entry) => conditionAliases(entry).some((alias) => keys.has(alias)))
}

function conditionAliases(value: string): string[] {
  const folded = foldLookup(value)
  if (folded.startsWith('fratur')) return ['fratura', 'fraturado']
  return [folded]
}

function hashQuote(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24)
}
