import { api } from '../services/api'
import { formatSpeciesDisplay } from './characterSheetKind'
import type { UserProfile } from '../types/profile'

export type PersonalDataExportPayload = Record<string, unknown> & {
  schemaVersion?: string
  exportedAt?: string
  operations?: Array<Record<string, unknown>>
  operationsMeta?: {
    total: number
    returned: number
    offset: number
    limit: number
    hasMore: boolean
    nextOffset: number | null
  }
}

/**
 * R08: Coleta o pacote integral autorizado paginando automaticamente todas as operações além das 200 iniciais.
 */
export async function fetchCompletePersonalData(): Promise<PersonalDataExportPayload> {
  const first = (await api.exportMyData({ operationsOffset: 0, operationsLimit: 200 })) as PersonalDataExportPayload
  const allOps: Array<Record<string, unknown>> = Array.isArray(first.operations) ? [...first.operations] : []
  const seenIds = new Set<string>(
    allOps.map((op) => (typeof op.id === 'string' ? op.id : '')).filter(Boolean),
  )

  let meta = first.operationsMeta
  let guard = 0
  while (meta?.hasMore && typeof meta.nextOffset === 'number' && guard < 25) {
    guard += 1
    const nextPage = (await api.exportMyData({
      operationsOffset: meta.nextOffset,
      operationsLimit: meta.limit || 200,
    })) as PersonalDataExportPayload
    const pageOps = Array.isArray(nextPage.operations) ? nextPage.operations : []
    for (const op of pageOps) {
      const id = typeof op.id === 'string' ? op.id : ''
      if (id && seenIds.has(id)) continue
      if (id) seenIds.add(id)
      allOps.push(op)
    }
    meta = nextPage.operationsMeta
    if (pageOps.length === 0) break
  }

  return {
    ...first,
    operations: allOps,
    operationsMeta: {
      total: meta?.total ?? allOps.length,
      returned: allOps.length,
      offset: 0,
      limit: allOps.length,
      hasMore: false,
      nextOffset: null,
    },
  }
}

export function triggerPersonalDataJsonDownload(payload: PersonalDataExportPayload): string {
  const filename = 'beladona-meus-dados.json'
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return filename
}

export function triggerPersonalDataSummaryTxtDownload(
  payload: PersonalDataExportPayload,
  profile: UserProfile,
): string {
  const filename = 'beladona-resumo-dados.txt'
  const prefs = profile.preferences
  const savedFilters = (payload.savedFilters ?? {}) as Record<string, unknown>
  const operations = Array.isArray(payload.operations) ? payload.operations : []
  const lines = [
    'RESUMO DE DADOS PESSOAIS LGPD — AS CRÔNICAS DE BELADONA',
    '(Para o registro estruturado integral, utilize a opção "Baixar dados completos (LGPD)".)',
    `Exportado em: ${new Date().toLocaleString('pt-BR')}`,
    `Titular: ${profile.displayName} — ${profile.handle}`,
    `E-mail: ${profile.email}`,
    `Membro desde: ${profile.memberSince}`,
    `Visibilidade do perfil: ${prefs.visibility}`,
    `Feudo de origem: ${prefs.fiefOrigin || 'Não informado'}`,
    `Estilo narrativo: ${prefs.narrativePreference || 'Não informado'}`,
    `Avisos de sessões: ${prefs.notifySessions ? 'Ativo' : 'Desativado'} · Avisos da crônica: ${prefs.notifyChronicle ? 'Ativo' : 'Desativado'}`,
    `Biografia: ${prefs.bio?.trim() || 'Não informada'}`,
    '',
    `--- PERSONAGENS (${profile.characters.length}) ---`,
    ...profile.characters.map(
      (c) =>
        `- ${c.name} · ${formatSpeciesDisplay(c.species, c.identity?.otherSpeciesType)}${c.clan ? ` · ${c.clan}` : ''} · Nível ${c.level} · HP ${c.hp.current} de ${c.hp.max} · XP total ${c.xp?.total ?? c.xp?.current ?? 0}`,
    ),
    '',
    `--- FILTROS E PREFERÊNCIAS SALVAS ---`,
    Object.keys(savedFilters).length > 0
      ? Object.entries(savedFilters)
          .map(([k, v]) => `- ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
          .join('\n')
      : 'Nenhum filtro salvo.',
    '',
    `--- HISTÓRICO DE OPERAÇÕES (${operations.length} registro(s)) ---`,
    ...operations.slice(0, 100).map((op) => {
      const at = typeof op.at === 'string' ? op.at : ''
      const summary = typeof op.summary === 'string' ? op.summary : ''
      return `- [${at}] ${summary}`
    }),
    ...(operations.length > 100
      ? [`... e mais ${operations.length - 100} operação(ões) disponíveis no pacote completo LGPD.`]
      : []),
    '',
    `Seções incluídas no pacote completo: ${Object.keys(payload).join(', ')}`,
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return filename
}
