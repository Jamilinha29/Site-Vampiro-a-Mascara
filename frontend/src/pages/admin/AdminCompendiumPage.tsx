import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  draftToReferencePayload,
  extractCompendiumFromGrid,
  parseMultilineCsv,
  parseSingleKindCsv,
  parseXlsxWorkbook,
  type ParsedReferenceDraft,
  type ReferenceExtraMode,
} from '../../lib/compendiumWorkbookParser'
import {
  api,
  type ReferenceEntry,
  type ReferenceRemovedItem,
  type ReferenceSyncMode,
} from '../../services/api'
import { destinationState, expectedDestinations, type DestinationRow } from '../../lib/compendiumDestinations'
import { invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { FileDropzone } from '../../components/ui/FileDropzone'
import { AdminWorkshopRecipesPanel } from '../../components/admin/AdminWorkshopRecipesPanel'
import { AdminClanWeaponsPanel } from '../../components/admin/AdminClanWeaponsPanel'

type KindDef = {
  id: string
  label: string
  icon: string
  extra: ReferenceExtraMode
  groupLabel?: string
}

const KINDS: readonly KindDef[] = [
  { id: 'faith', label: 'Religiões', icon: 'church', extra: 'faith', groupLabel: 'Alinhamento' },
  { id: 'mortal_order', label: 'Caçadores', icon: 'shield', extra: 'rich', groupLabel: 'Classe sugerida' },
  { id: 'monster_type', label: 'Monstros', icon: 'pets', extra: 'rich', groupLabel: 'Categoria' },
  { id: 'equipment_type', label: 'Equipamentos', icon: 'swords', extra: 'rich', groupLabel: 'Categoria' },
  { id: 'grimoire', label: 'Grimório', icon: 'menu_book', extra: 'rich', groupLabel: 'Classificação' },
  { id: 'subclass', label: 'Subclasses', icon: 'account_tree', extra: 'class', groupLabel: 'Tipo' },
  { id: 'attribute', label: 'Atributos', icon: 'vital_signs', extra: 'compendium', groupLabel: 'Grupo' },
  { id: 'aptitude', label: 'Aptidões', icon: 'category', extra: 'compendium', groupLabel: 'Categoria' },
  { id: 'ability', label: 'Habilidades e Especialidades', icon: 'psychology', extra: 'compendium', groupLabel: 'Grupo' },
  { id: 'ready_skill', label: 'Habilidades Prontas', icon: 'auto_awesome', extra: 'rich', groupLabel: 'Perfil' },
  { id: 'craft', label: 'Ofícios', icon: 'handyman', extra: 'compendium', groupLabel: 'Família do ofício' },
  { id: 'resource', label: 'Recursos', icon: 'inventory_2', extra: 'compendium', groupLabel: 'Grupo' },
  { id: 'condition', label: 'Condições', icon: 'warning', extra: 'compendium', groupLabel: 'Grupo' },
  { id: 'material', label: 'Materiais', icon: 'construction', extra: 'rich', groupLabel: 'Categoria' },
  { id: 'npc', label: 'NPCs', icon: 'groups', extra: 'rich', groupLabel: 'Classificação' },
  { id: 'race', label: 'Raças', icon: 'diversity_3', extra: 'rich', groupLabel: 'Categoria' },
  { id: 'vampire_clan', label: 'Clãs Vampíricos', icon: 'bloodtype', extra: 'rich', groupLabel: 'Hierarquia' },
  { id: 'bloodline', label: 'Bloodlines', icon: 'hub', extra: 'rich', groupLabel: 'Clã de origem' },
  { id: 'myth', label: 'Contos e Mitos', icon: 'auto_stories', extra: 'rich', groupLabel: 'Categoria' },
  { id: 'xp_rule', label: 'Regras de XP', icon: 'military_tech', extra: 'rich', groupLabel: 'Categoria' },
] as const

const KIND_BY_ID = new Map<string, KindDef>(KINDS.map((item) => [item.id, item]))

const UTILITY_ITEMS: ReadonlyArray<{
  id: 'destinations' | 'clan_weapons' | 'recipes'
  label: string
  icon: string
}> = [
  { id: 'destinations', label: 'Conferir destinos', icon: 'fact_check' },
  { id: 'clan_weapons', label: 'Armas de Clã', icon: 'swords' },
  { id: 'recipes', label: 'Receitas de Ofícios', icon: 'handyman' },
]

const KIND_GROUPS: ReadonlyArray<{ title: string; ids: readonly string[] }> = [
  { title: 'Origens', ids: ['race', 'vampire_clan', 'bloodline', 'mortal_order'] },
  { title: 'Personagem', ids: ['attribute', 'aptitude', 'ability', 'ready_skill', 'subclass', 'craft'] },
  { title: 'Regras', ids: ['resource', 'condition', 'xp_rule'] },
  { title: 'Mundo', ids: ['faith', 'npc', 'myth', 'monster_type', 'grimoire'] },
  { title: 'Produção', ids: ['equipment_type', 'material'] },
]

const STATUS_LABELS: Record<string, string> = {
  approved: 'Aprovado e ativo',
  specialty: 'Especialidade',
  candidate: 'Candidata',
  partial: 'Parcial',
  proposed: 'Proposto',
}

const ERA_LABELS: Record<string, string> = {
  medieval: 'Medieval',
  fantasia: 'Fantasia medieval',
  moderna: 'Campanha moderna',
  depende_epoca: 'Depende da época',
}

type Draft = ParsedReferenceDraft

type WorkbookServerSummary = {
  syncMode: ReferenceSyncMode
  previewToken?: string
  added: number
  completed?: number
  updated: number
  skipped: number
  removed: number
  removedItems: ReferenceRemovedItem[]
  rejected: number
  sheets: Record<
    string,
    {
      kind: string
      added: number
      completed?: number
      updated: number
      skipped: number
      removed: number
      removedItems: ReferenceRemovedItem[]
      rejected: number
    }
  >
}

const emptyDraft = (): Draft => ({
  name: '',
  description: '',
  className: '',
  faithPath: '',
  itemKey: '',
  groupName: '',
  status: 'approved',
  parentKey: '',
  era: 'medieval',
})

function formatWorkbookPayload(sheets: Record<string, Draft[]>): Record<string, Array<Partial<ReferenceEntry>>> {
  const formatted: Record<string, Array<Partial<ReferenceEntry>>> = {}
  for (const [sheetKey, rows] of Object.entries(sheets)) {
    const def = KIND_BY_ID.get(sheetKey)
    const extra: ReferenceExtraMode = def?.extra ?? 'rich'
    formatted[sheetKey] = rows.map((r) => draftToReferencePayload(extra, r, undefined, sheetKey))
  }
  return formatted
}

function summarizeRowMetadata(kind: string, row: ReferenceEntry): string[] {
  const m = row.metadata
  if (!m) return []
  const str = (key: string) => (typeof m[key] === 'string' && m[key].trim() ? m[key].trim() : '')
  if (kind === 'faith') {
    return [
      str('deity') ? `Divindade: ${str('deity')}` : '',
      str('power') ? `Poder: ${str('power')}` : '',
      str('region') ? `Região: ${str('region')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'mortal_order') {
    return [
      str('suggestedClass') ? `Classe: ${str('suggestedClass')}` : '',
      str('prey') ? `Presas: ${str('prey')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'monster_type') {
    return [
      str('danger') ? `Perigo: ${str('danger')}` : '',
      str('hp') ? `HP: ${str('hp')}` : '',
      str('mana') ? `Mana: ${str('mana')}` : '',
      str('baseXp') ? `XP: ${str('baseXp')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'equipment_type') {
    return [
      str('rarity') ? `Raridade: ${str('rarity')}` : '',
      str('price') ? `Preço: ${str('price')}` : '',
      str('weight') ? `Peso: ${str('weight')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'subclass') {
    return [
      str('religion') ? `Religião: ${str('religion')}` : '',
      str('focusAttributes') ? `Atributos: ${str('focusAttributes')}` : '',
      str('hpDie') ? `HP: ${str('hpDie')}` : '',
      str('manaDie') ? `Mana: ${str('manaDie')}` : '',
      str('caDie') ? `CA: ${str('caDie')}` : '',
      str('initiativeClass') ? `Iniciativa: ${str('initiativeClass')}` : '',
      str('unlockLevel') ? `Desbloqueio: ${str('unlockLevel')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'craft') {
    const comp = str('competenceKey') || row.parentKey || ''
    return [
      comp ? `Competência: ${comp}` : '',
      str('rawCompetence') && str('rawCompetence') !== comp ? `Origem: ${str('rawCompetence')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'ability') {
    return [
      str('aptitudeName') ? `Aptidão: ${str('aptitudeName')}` : '',
      str('die') ? `Dado: ${str('die')}` : '',
      str('suggestedAttribute') ? `Atributo: ${str('suggestedAttribute')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'vampire_clan' || kind === 'bloodline') {
    return [
      str('epithet') ? `Epíteto: ${str('epithet')}` : '',
      str('disciplines') ? `Disciplinas: ${str('disciplines')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'npc') {
    return [
      str('npcSection') === 'arquetipo' ? 'Arquétipo' : str('npcSection') === 'campanha' ? 'Campanha' : '',
      str('role') ? `Função: ${str('role')}` : '',
      str('region') ? `Região: ${str('region')}` : '',
    ].filter(Boolean)
  }
  if (kind === 'xp_rule') {
    return [
      str('xp') ? `XP: ${str('xp')}` : '',
      str('reward') ? `Recompensa: ${str('reward')}` : '',
    ].filter(Boolean)
  }
  return []
}

export default function AdminReferencePage() {
  const qc = useQueryClient()
  const [viewMode, setViewMode] = useState<'catalog' | 'destinations' | 'clan_weapons' | 'recipes'>('catalog')
  const [kind, setKind] = useState<string>(KINDS[0].id)
  const [selectionSeq, setSelectionSeq] = useState(0)
  const contentTopRef = useRef<HTMLDivElement | null>(null)
  const [draft, setDraft] = useState<Draft>(emptyDraft())
  const [preview, setPreview] = useState<Draft[] | null>(null)
  const [previewRejections, setPreviewRejections] = useState<Array<{ line: number; message: string }>>([])
  const [workbookPreview, setWorkbookPreview] = useState<{
    sheets: Record<string, Draft[]>
    rejections: Array<{ sheet: string; line: number; message: string }>
    serverSummary?: WorkbookServerSummary
  } | null>(null)
  const [importSyncMode, setImportSyncMode] = useState<ReferenceSyncMode>('merge')
  const [refreshingPreview, setRefreshingPreview] = useState(false)
  const [readingFile, setReadingFile] = useState(false)
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [showRemovedList, setShowRemovedList] = useState(false)
  const [savedQuery, setSavedQuery] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [editingSavedId, setEditingSavedId] = useState<string | null>(null)
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<ReferenceEntry | null>(null)
  const [savedDraft, setSavedDraft] = useState<Draft>(emptyDraft())
  const [message, setMessage] = useState<string | null>(null)
  const [destinationAudit, setDestinationAudit] = useState<DestinationRow[] | null>(null)
  const [auditingDestinations, setAuditingDestinations] = useState(false)
  const meta = KIND_BY_ID.get(kind) ?? KINDS[0]
  const activeSectionLabel =
    viewMode === 'destinations'
      ? 'Conferir destinos'
      : viewMode === 'clan_weapons'
        ? 'Armas de Clã'
        : viewMode === 'recipes'
          ? 'Receitas de Ofícios'
          : meta.label

  useEffect(() => {
    if (selectionSeq === 0) return
    const el = contentTopRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const viewportHeight = window.innerHeight || 0
    const outOfTopView = rect.top < 64 || (viewportHeight > 0 && rect.top > viewportHeight * 0.45)
    if (outOfTopView && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [selectionSeq])

  function runDestinationAudit() {
    setAuditingDestinations(true)
    setMessage(null)
    void Promise.all(
      KINDS.map(async (item) => {
        const rows = await api.adminListReference(item.id)
        return rows.map((row) => ({
          id: row.id,
          kind: item.id,
          name: row.name,
          itemKey: row.itemKey,
          status: row.status,
          updatedAt: row.updatedAt,
          metadata: row.metadata,
        }))
      }),
    )
      .then((groups) => setDestinationAudit(groups.flat()))
      .catch((err: unknown) => setMessage(err instanceof Error ? err.message : 'Falha ao conferir destinos.'))
      .finally(() => setAuditingDestinations(false))
  }

  function selectCatalogKind(nextKind: string) {
    setViewMode('catalog')
    setKind(nextKind)
    setPreview(null)
    setPreviewRejections([])
    setWorkbookPreview(null)
    setShowRemovedList(false)
    setDraft(emptyDraft())
    setMessage(null)
    setSavedQuery('')
    setGroupFilter('')
    setStatusFilter('')
    setEditingSavedId(null)
    setSelectionSeq((seq) => seq + 1)
  }

  function selectUtilityView(nextView: 'destinations' | 'clan_weapons' | 'recipes') {
    setViewMode(nextView)
    setMessage(null)
    setSelectionSeq((seq) => seq + 1)
    if (nextView === 'destinations' && !auditingDestinations) {
      runDestinationAudit()
    }
  }

  const list = useQuery({
    queryKey: ['admin-reference', kind],
    queryFn: () => api.adminListReference(kind),
  })

  async function invalidateReferenceQueries(allKinds = false) {
    if (allKinds) {
      await qc.invalidateQueries({ queryKey: ['admin-reference'] })
      await qc.invalidateQueries({ queryKey: ['reference-catalog'] })
    } else {
      await qc.invalidateQueries({ queryKey: ['admin-reference', kind] })
      await qc.invalidateQueries({ queryKey: ['reference-catalog', kind] })
    }
    await qc.invalidateQueries({ queryKey: ['compendium'] })
    await qc.invalidateQueries({ queryKey: ['admin-entities'] })
    await qc.invalidateQueries({ queryKey: ['character-grimoire'] })
    await qc.invalidateQueries({ queryKey: ['catalog-cathedrals'] })
    await qc.invalidateQueries({ queryKey: ['catalog-clans'] })
    await qc.invalidateQueries({ queryKey: ['catalog-subclasses'] })
    invalidatePlayerPublishedContent(qc)
  }

  function startEditRow(row: ReferenceEntry) {
    setEditingSavedId(row.id)
    setSavedDraft({
      name: row.name,
      description: row.description,
      className: row.className,
      faithPath: row.faithPath,
      itemKey: row.itemKey ?? '',
      groupName: row.groupName ?? '',
      status: row.status ?? 'approved',
      parentKey: row.parentKey ?? '',
      era: row.era ?? 'medieval',
      metadata: row.metadata,
    })
  }

  const saveOne = useMutation({
    mutationFn: () => api.adminAddReference(kind, draftToReferencePayload(meta.extra, draft, undefined, kind)),
    onSuccess: async () => {
      setDraft(emptyDraft())
      setMessage('Item salvo no sistema.')
      await invalidateReferenceQueries()
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const moveFaith = useMutation({
    mutationFn: (row: ReferenceEntry & { faithPath: 'luz' | 'trevas' }) =>
      api.adminAddReference(kind, {
        id: row.id,
        name: row.name,
        description: row.description,
        faithPath: row.faithPath,
        ...(row.groupName ? { groupName: row.groupName } : {}),
        ...(row.metadata ? { metadata: row.metadata } : {}),
      }),
    onSuccess: async () => {
      setMessage('Religião movida para o caminho escolhido.')
      await invalidateReferenceQueries()
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const savePreview = useMutation({
    mutationFn: (rows: Draft[]) =>
      api.adminSaveReference(
        kind,
        rows.map((r) => draftToReferencePayload(meta.extra, r, undefined, kind)),
        importSyncMode,
      ),
    onSuccess: async (result) => {
      setPreview(null)
      setPreviewRejections([])
      const changedCount = importSyncMode === 'complement' ? (result.completed ?? result.updated) : result.updated
      const changedSingular = importSyncMode === 'complement' ? 'completado' : 'atualizado'
      const changedPlural = importSyncMode === 'complement' ? 'completados' : 'atualizados'
      const parts = [
        `${result.added} ${result.added === 1 ? 'novo' : 'novos'}`,
        `${changedCount} ${changedCount === 1 ? changedSingular : changedPlural}`,
        `${result.skipped} ${result.skipped === 1 ? 'já existente mantido' : 'já existentes mantidos'}`,
      ]
      if (result.removed) parts.push(`${result.removed} removidos`)
      if (result.rejected) parts.push(`${result.rejected} rejeições`)
      setMessage(parts.join(' · '))
      await invalidateReferenceQueries()
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const saveWorkbook = useMutation({
    mutationFn: ({
      sheets,
      syncMode,
      previewToken,
    }: {
      sheets: Record<string, Draft[]>
      syncMode: ReferenceSyncMode
      previewToken?: string
    }) =>
      api.adminImportWorkbook({
        preview: false,
        syncMode,
        ...(previewToken ? { previewToken } : {}),
        sheets: formatWorkbookPayload(sheets),
      }),
    onSuccess: async (result) => {
      setWorkbookPreview(null)
      setSelectedFileName(null)
      setImportError(null)
      setShowRemovedList(false)
      const isComplementMode = result.syncMode === 'complement'
      const changedCount = isComplementMode ? (result.completed ?? result.updated) : result.updated
      const changedLabel = isComplementMode ? 'completados' : 'atualizados'
      setMessage(
        `Planilha sincronizada — ${result.added} novos · ${changedCount} ${changedLabel} · ${result.skipped} já existentes mantidos${
          result.removed ? ` · ${result.removed} removidos` : ''
        }${result.rejected ? ` · ${result.rejected} rejeições` : ''}`,
      )
      await invalidateReferenceQueries(true)
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const seedCompendium = useMutation({
    mutationFn: () => api.adminSeedCompendium(),
    onSuccess: async (result) => {
      setMessage(
        `Catálogo padrão sincronizado — ${result.total} registros · ${result.added} inseridos · ${result.updated} completados · ${result.skipped} mantidos`,
      )
      await invalidateReferenceQueries(true)
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const saved = list.data ?? []
  const saveSaved = useMutation({
    mutationFn: (row: ReferenceEntry) => {
      if (meta.extra === 'compendium') {
        return api.adminAddReference(
          kind,
          draftToReferencePayload('compendium', { ...savedDraft, name: savedDraft.name.trim() || row.name }, row.id, kind),
        )
      }
      return api.adminAddReference(kind, {
        id: row.id,
        name: savedDraft.name.trim() || row.name,
        description: savedDraft.description,
        className: savedDraft.className,
        faithPath: savedDraft.faithPath || row.faithPath,
        ...(savedDraft.groupName?.trim() ? { groupName: savedDraft.groupName.trim() } : {}),
        ...(row.metadata ? { metadata: row.metadata } : {}),
      })
    },
    onSuccess: async () => {
      setEditingSavedId(null)
      setMessage('Item atualizado.')
      await invalidateReferenceQueries()
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const quickToggleStatus = useMutation({
    mutationFn: (row: ReferenceEntry) => {
      const nextStatus = row.status === 'approved' ? 'proposed' : 'approved'
      return api.adminAddReference(kind, {
        id: row.id,
        name: row.name,
        description: row.description,
        className: row.className,
        faithPath: row.faithPath,
        itemKey: row.itemKey,
        groupName: row.groupName,
        status: nextStatus,
        parentKey: row.parentKey,
        era: row.era,
        metadata: row.metadata,
      })
    },
    onSuccess: async (updated) => {
      setMessage(
        updated.status === 'approved'
          ? `“${updated.name}” aprovado para as telas da crônica.`
          : `“${updated.name}” marcado como proposto.`,
      )
      await invalidateReferenceQueries()
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const deleteSaved = useMutation({
    mutationFn: (row: ReferenceEntry) => api.adminDeleteReference(kind, row.id),
    onSuccess: async (_data, deletedRow) => {
      if (editingSavedId === deletedRow.id) {
        setEditingSavedId(null)
      }
      setMessage('Item excluído.')
      await invalidateReferenceQueries()
    },
    onError: (error: Error) => setMessage(error.message),
  })

  const faithGroups = {
    luz: saved.filter((row) => row.faithPath === 'luz'),
    trevas: saved.filter((row) => row.faithPath === 'trevas'),
    none: saved.filter((row) => row.faithPath !== 'luz' && row.faithPath !== 'trevas'),
  }

  const availableGroups = useMemo(() => {
    const set = new Set<string>()
    for (const r of list.data ?? []) {
      const val = meta.extra === 'class' ? r.className : r.groupName
      if (val?.trim()) set.add(val.trim())
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [meta.extra, list.data])

  const savedQueryText = savedQuery.trim().toLowerCase()
  const visibleSaved = saved.filter((row) => {
    if (groupFilter) {
      const target = meta.extra === 'class' ? row.className : (row.groupName ?? '')
      if (target !== groupFilter) return false
    }
    if (meta.extra === 'compendium' && statusFilter && (row.status ?? 'approved') !== statusFilter) {
      return false
    }
    if (!savedQueryText) return true
    return (
      row.name.toLowerCase().includes(savedQueryText) ||
      row.description.toLowerCase().includes(savedQueryText) ||
      row.className.toLowerCase().includes(savedQueryText) ||
      (row.itemKey ?? '').toLowerCase().includes(savedQueryText) ||
      (row.groupName ?? '').toLowerCase().includes(savedQueryText) ||
      (row.parentKey ?? '').toLowerCase().includes(savedQueryText)
    )
  })
  const faithNeedsPath = meta.extra === 'faith' && !draft.faithPath
  const previewNeedsPath = meta.extra === 'faith' && (preview?.some((row) => !row.faithPath) ?? false)
  const columns = useMemo(() => {
    if (meta.extra === 'compendium') {
      return ['Chave', 'Nome', meta.groupLabel ?? 'Grupo', 'Situação', 'Época', 'Descrição']
    }
    if (meta.extra === 'faith') return ['Religião', 'Alinhamento', 'Descrição']
    if (meta.extra === 'class') return ['Classe', 'Subclasse', 'Tipo e Religião', 'Descrição']
    return ['Nome', meta.groupLabel ?? 'Categoria', 'Descrição']
  }, [meta.extra, meta.groupLabel])

  async function requestWorkbookServerPreview(
    sheets: Record<string, Draft[]>,
    syncMode: ReferenceSyncMode,
  ): Promise<WorkbookServerSummary | undefined> {
    const formatted = formatWorkbookPayload(sheets)
    const serverPreview = await api
      .adminImportWorkbook({ preview: true, syncMode, sheets: formatted })
      .catch(() => null)
    if (!serverPreview) return undefined
    return {
      syncMode: serverPreview.syncMode,
      previewToken: serverPreview.previewToken,
      added: serverPreview.added,
      completed: serverPreview.completed,
      updated: serverPreview.updated,
      skipped: serverPreview.skipped,
      removed: serverPreview.removed,
      removedItems: serverPreview.removedItems,
      rejected: serverPreview.rejected,
      sheets: serverPreview.sheets,
    }
  }

  async function changeImportSyncMode(nextMode: ReferenceSyncMode) {
    setImportSyncMode(nextMode)
    setShowRemovedList(false)
    if (!workbookPreview) return
    setRefreshingPreview(true)
    try {
      const summary = await requestWorkbookServerPreview(workbookPreview.sheets, nextMode)
      setWorkbookPreview((prev) => (prev ? { ...prev, serverSummary: summary } : null))
    } finally {
      setRefreshingPreview(false)
    }
  }

  async function handleSpreadsheetFile(file: File) {
    setPreview(null)
    setPreviewRejections([])
    setWorkbookPreview(null)
    setShowRemovedList(false)
    setImportError(null)
    setSelectedFileName(file.name)
    setReadingFile(true)
    const lowerName = file.name.toLowerCase()
    try {
      const buffer = await file.arrayBuffer()
      const bytes = new Uint8Array(buffer)
      const isLegacyXls =
        bytes.length >= 4 &&
        bytes[0] === 0xd0 &&
        bytes[1] === 0xcf &&
        bytes[2] === 0x11 &&
        bytes[3] === 0xe0
      if (isLegacyXls || (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx'))) {
        const msg =
          'Formato legado .xls não suportado. Salve no Excel como Pasta de Trabalho .xlsx ou CSV UTF-8.'
        setImportError(msg)
        setMessage(msg)
        return
      }
      const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
      if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xlsm') || isZip) {
        const parsed = await parseXlsxWorkbook(buffer)
        const sheetCount = Object.values(parsed.sheets).reduce((acc, arr) => acc + arr.length, 0)
        if (!sheetCount) {
          const seenTabs = parsed.detectedSheetNames?.length
            ? ` Abas encontradas: ${parsed.detectedSheetNames.join(', ')}.`
            : ''
          const msg = `Nenhuma aba compatível do catálogo foi reconhecida na planilha Excel.${seenTabs}`
          setImportError(msg)
          setMessage(msg)
          return
        }
        const serverSummary = await requestWorkbookServerPreview(parsed.sheets, importSyncMode)
        setWorkbookPreview({
          sheets: parsed.sheets,
          rejections: parsed.rejections,
          serverSummary,
        })
        setMessage(
          `Prévia carregada — ${sheetCount} registros em ${Object.keys(parsed.sheets).length} abas. Revise antes de confirmar.`,
        )
        return
      }

      const text = new TextDecoder('utf-8').decode(bytes)
      const grid = parseMultilineCsv(text)
      const multi = extractCompendiumFromGrid(grid)
      if (Object.keys(multi.sheets).length > 1) {
        const total = Object.values(multi.sheets).reduce((acc, arr) => acc + arr.length, 0)
        const serverSummary = await requestWorkbookServerPreview(multi.sheets, importSyncMode)
        setWorkbookPreview({
          sheets: multi.sheets,
          rejections: multi.rejections,
          serverSummary,
        })
        setMessage(
          `Prévia multi-aba carregada — ${total} registros em ${Object.keys(multi.sheets).length} categorias.`,
        )
        return
      }

      const parsed = parseSingleKindCsv(kind, meta.extra, text)
      setPreview(parsed.rows)
      setPreviewRejections(parsed.rejections)
      if (!parsed.rows.length) {
        setImportError('Nenhuma linha válida encontrada no CSV selecionado.')
      }
      setMessage(
        parsed.rows.length
          ? `Revise a prévia — ${parsed.rows.length} linhas${parsed.rejections.length ? ` e ${parsed.rejections.length} rejeitadas` : ''} — antes de salvar.`
          : 'Nenhuma linha válida no CSV.',
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao ler arquivo da planilha.'
      setImportError(msg)
      setMessage(msg)
    } finally {
      setReadingFile(false)
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
            <span>Compêndio</span>
            <span aria-hidden="true">›</span>
            <span className="font-medium text-accent-gold">{activeSectionLabel}</span>
          </div>
          <h1 className="mt-1 font-headline-lg text-2xl text-text-primary">Compêndio · Catálogos</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {KINDS.length} catálogos. A aba da planilha é a origem; o tipo alimenta a tela; a entidade da campanha guarda publicação, estoque e a cena. Sincronize com prévia antes de gravar.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary shrink-0 text-xs"
          disabled={seedCompendium.isPending}
          onClick={() => seedCompendium.mutate()}
        >
          <span className="material-symbols-outlined text-sm text-accent-gold" aria-hidden="true">sync</span>
          {seedCompendium.isPending ? 'Sincronizando…' : 'Sincronizar planilha padrão'}
        </button>
      </header>

      <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
        <aside
          className="mesa-panel flex flex-col p-2 lg:sticky lg:top-16 lg:max-h-[calc(100dvh-5rem)] lg:overflow-hidden"
          aria-label="Categorias do compêndio"
        >
          <p className="shrink-0 px-2.5 pb-1.5 pt-1 font-label-sm text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
            Catálogos — {KINDS.length}
          </p>
          <nav className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
            <div className="space-y-1 border-b border-border-subtle pb-2.5">
              <p className="px-2 pt-1 text-[10px] font-semibold tracking-[0.14em] text-accent-gold uppercase">
                Gestão
              </p>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
                {UTILITY_ITEMS.map((item) => {
                  const active = viewMode === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition ${
                        active
                          ? 'border-accent-primary-hover bg-accent-primary font-semibold text-white shadow-[0_2px_10px_-3px_rgba(158,42,43,0.48)]'
                          : 'border-transparent text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
                      }`}
                      onClick={() => selectUtilityView(item.id)}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`material-symbols-outlined text-base shrink-0 ${active ? 'text-white' : 'text-text-muted'}`}
                          aria-hidden="true"
                        >
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'destinations' && auditingDestinations ? (
                        <span
                          aria-hidden="true"
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            active ? 'bg-white/20 text-white' : 'bg-bg-inset text-text-muted'
                          }`}
                        >
                          …
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </div>
            {KIND_GROUPS.map((group) => (
              <div key={group.title} className="space-y-1">
                <p className="px-2 pt-1 text-[10px] font-semibold tracking-[0.14em] text-accent-gold uppercase">
                  {group.title}
                </p>
                <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
                  {group.ids
                    .map((id) => KIND_BY_ID.get(id))
                    .filter((item): item is KindDef => Boolean(item))
                    .map((item) => {
                      const active = viewMode === 'catalog' && item.id === kind
                      const cachedRows = qc.getQueryData<ReferenceEntry[]>(['admin-reference', item.id])
                      const itemCount = item.id === kind ? saved.length : cachedRows?.length
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-label={item.label}
                          aria-current={active ? 'page' : undefined}
                          className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition ${
                            active
                              ? 'border-accent-primary-hover bg-accent-primary font-semibold text-white shadow-[0_2px_10px_-3px_rgba(158,42,43,0.48)]'
                              : 'border-transparent text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
                          }`}
                          onClick={() => selectCatalogKind(item.id)}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className={`material-symbols-outlined text-base shrink-0 ${active ? 'text-white' : 'text-text-muted'}`}
                              aria-hidden="true"
                            >
                              {item.icon}
                            </span>
                            <span className="truncate">{item.label}</span>
                          </span>
                          {itemCount != null ? (
                            <span
                              aria-hidden="true"
                              className={`shrink-0 rounded-full px-1.5 py-0.5 font-numeric-stat text-[10px] font-semibold ${
                                active ? 'bg-white/20 text-white' : 'bg-bg-inset text-text-muted'
                              }`}
                            >
                              {itemCount}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <div ref={contentTopRef} className="min-w-0 scroll-mt-20 space-y-5">
          {viewMode !== 'catalog' && message ? <p className="text-sm text-secondary">{message}</p> : null}
          {viewMode === 'destinations' ? (
            <section className="mesa-panel space-y-3 p-4" aria-label="Conferir destinos">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-lg text-text-primary">Destinos dos registros já importados</h2>
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={auditingDestinations}
                  onClick={() => runDestinationAudit()}
                >
                  {auditingDestinations ? 'Conferindo…' : 'Atualizar'}
                </button>
              </div>
              {auditingDestinations && !destinationAudit ? (
                <p className="text-sm text-text-secondary">Conferindo destinos dos catálogos…</p>
              ) : destinationAudit ? (
                <>
                  <p className="text-xs text-text-secondary">
                    A contagem restrita fica neste painel. Abrir o cadastro não publica nem duplica o registro.
                    {` Restritos: ${destinationAudit.filter((row) => destinationState(row).state === 'Restrito').length}.`}
                  </p>
                  <div className="max-h-96 overflow-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-text-muted">
                          <th className="py-1 pr-2">Origem</th>
                          <th className="py-1 pr-2">Chave</th>
                          <th className="py-1 pr-2">Situação</th>
                          <th className="py-1 pr-2">Destinos</th>
                          <th className="py-1">Cadastro</th>
                        </tr>
                      </thead>
                      <tbody>
                        {destinationAudit.slice(0, 80).map((row) => {
                          const verdict = destinationState(row)
                          return (
                            <tr key={`${row.kind}:${row.id ?? row.name}`} className="border-t border-border-subtle">
                              <td className="py-1 pr-2">{String(row.metadata?.originSheet ?? row.kind)}</td>
                              <td className="py-1 pr-2">{row.itemKey || row.name}</td>
                              <td className="py-1 pr-2" title={verdict.reason}>
                                {verdict.state}
                              </td>
                              <td className="py-1 pr-2">{expectedDestinations(row.kind, row.metadata).join(' · ')}</td>
                              <td className="py-1">
                                <button
                                  type="button"
                                  className="underline"
                                  onClick={() => selectCatalogKind(row.kind)}
                                >
                                  Abrir
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {destinationAudit.length > 80 ? (
                    <p className="text-xs text-text-muted">
                      Mostrando 80 de {destinationAudit.length}. A busca do catálogo aberto percorre o restante.
                    </p>
                  ) : null}
                </>
              ) : null}
            </section>
          ) : viewMode === 'clan_weapons' ? (
            <AdminClanWeaponsPanel />
          ) : viewMode === 'recipes' ? (
            <AdminWorkshopRecipesPanel />
          ) : (
            <>
          <div className="mesa-paineis-independentes grid gap-4 xl:grid-cols-2">
            <section className="mesa-panel flex flex-col space-y-3 p-4">
              <h2 className="font-serif text-lg text-on-surface">Novo item</h2>
              <div className="grid flex-1 gap-3 md:grid-cols-2">
                {meta.extra === 'class' ? (
                  <label className="text-xs uppercase text-on-surface-variant">
                    Classe
                    <input
                      className="input-feudal mt-1 normal-case"
                      value={draft.className}
                      onChange={(event) => setDraft((row) => ({ ...row, className: event.target.value }))}
                    />
                  </label>
                ) : null}
                {meta.extra === 'compendium' ? (
                  <>
                    <label className="text-xs uppercase text-on-surface-variant">
                      Chave estável
                      <input
                        className="input-feudal mt-1 normal-case"
                        placeholder="Ex.: ferreiro, arqueiria"
                        value={draft.itemKey ?? ''}
                        onChange={(event) => setDraft((row) => ({ ...row, itemKey: event.target.value }))}
                      />
                    </label>
                    <label className="text-xs uppercase text-on-surface-variant">
                      {meta.groupLabel ?? 'Grupo'}
                      <input
                        className="input-feudal mt-1 normal-case"
                        placeholder={
                          kind === 'craft'
                            ? 'Ex.: Metalurgia e Armamento'
                            : kind === 'aptitude'
                              ? 'Ex.: Talentos, Perícias, Conhecimentos'
                              : 'Ex.: Físico, Perícia, Social'
                        }
                        value={draft.groupName ?? ''}
                        onChange={(event) => setDraft((row) => ({ ...row, groupName: event.target.value }))}
                      />
                    </label>
                  </>
                ) : null}
                {meta.extra === 'rich' ? (
                  <label className="text-xs uppercase text-on-surface-variant">
                    {meta.groupLabel ?? 'Categoria'}
                    <input
                      className="input-feudal mt-1 normal-case"
                      placeholder={
                        kind === 'equipment_type'
                          ? 'Ex.: Arma, Armadura, Relíquia, Magia, Poção, Veneno'
                          : kind === 'vampire_clan'
                            ? 'Ex.: Alto Clã, Baixo Clã'
                            : 'Categoria ou classificação'
                      }
                      value={draft.groupName ?? ''}
                      onChange={(event) => setDraft((row) => ({ ...row, groupName: event.target.value }))}
                    />
                  </label>
                ) : null}
                <label
                  className={`text-xs uppercase text-on-surface-variant ${
                    meta.extra === 'class' || meta.extra === 'rich' ? '' : 'md:col-span-2'
                  }`}
                >
                  Nome do item
                  <input
                    className="input-feudal mt-1 normal-case"
                    value={draft.name}
                    onChange={(event) => setDraft((row) => ({ ...row, name: event.target.value }))}
                  />
                </label>
                {meta.extra === 'compendium' ? (
                  <>
                    <label className="text-xs uppercase text-on-surface-variant">
                      Situação
                      <select
                        className="input-feudal mt-1 normal-case"
                        value={draft.status ?? 'approved'}
                        onChange={(event) =>
                          setDraft((row) => ({ ...row, status: event.target.value as Draft['status'] }))
                        }
                      >
                        <option value="approved">Aprovado e ativo</option>
                        <option value="specialty">Especialidade sugerida</option>
                        <option value="candidate">Habilidade candidata</option>
                        <option value="partial">Parcial</option>
                        <option value="proposed">Proposto</option>
                      </select>
                    </label>
                    <label className="text-xs uppercase text-on-surface-variant">
                      Época e Ambientação
                      <select
                        className="input-feudal mt-1 normal-case"
                        value={draft.era ?? 'medieval'}
                        onChange={(event) =>
                          setDraft((row) => ({ ...row, era: event.target.value as Draft['era'] }))
                        }
                      >
                        <option value="medieval">Base medieval</option>
                        <option value="fantasia">Fantasia medieval</option>
                        <option value="depende_epoca">Depende da época</option>
                      </select>
                    </label>
                    {kind === 'ability' || kind === 'craft' ? (
                      <label className="text-xs uppercase text-on-surface-variant md:col-span-2">
                        {kind === 'ability' ? 'Chave da aptidão vinculada' : 'Chave da competência vinculada'}
                        <input
                          className="input-feudal mt-1 normal-case"
                          placeholder={kind === 'ability' ? 'Ex.: labia, esportes, ocultismo' : 'Ex.: oficios, medicina'}
                          value={draft.parentKey ?? ''}
                          onChange={(event) => setDraft((row) => ({ ...row, parentKey: event.target.value }))}
                        />
                      </label>
                    ) : null}
                  </>
                ) : null}
                <label className="text-xs uppercase text-on-surface-variant md:col-span-2">
                  Descrição
                  <textarea
                    className="input-feudal mt-1 min-h-20 normal-case"
                    value={draft.description}
                    onChange={(event) => setDraft((row) => ({ ...row, description: event.target.value }))}
                  />
                </label>
                {meta.extra === 'faith' ? (
                  <label className="text-xs uppercase text-on-surface-variant md:col-span-2">
                    Caminho e Alinhamento
                    <select
                      className="input-feudal mt-1 normal-case"
                      value={draft.faithPath}
                      onChange={(event) =>
                        setDraft((row) => ({ ...row, faithPath: event.target.value as Draft['faithPath'] }))
                      }
                    >
                      <option value="">Escolher caminho</option>
                      <option value="luz">Luz — Branca</option>
                      <option value="trevas">Trevas — Negra</option>
                    </select>
                  </label>
                ) : null}
              </div>
              <div className="mt-auto pt-1">
                <button
                  type="button"
                  className="btn-primary text-xs"
                  disabled={
                    !draft.name.trim() ||
                    (meta.extra === 'class' && !draft.className.trim()) ||
                    faithNeedsPath ||
                    saveOne.isPending
                  }
                  onClick={() => saveOne.mutate()}
                >
                  Salvar item
                </button>
              </div>
            </section>

            <section className="mesa-panel flex flex-col space-y-3 p-4">
              <h2 className="font-serif text-lg text-on-surface">Importar catálogo</h2>
              <FileDropzone
                icon="table_view"
                label={
                  readingFile
                    ? 'Lendo planilha Excel ou CSV…'
                    : 'Arraste a planilha Excel ou CSV aqui, ou clique para escolher'
                }
                hint="Padrão inteligente — sem duplicar nomes: entra o que é novo, atualiza o que mudou (ex.: descrição) e mantém intacto o que não mudou"
                fileName={selectedFileName}
                disabled={readingFile || saveWorkbook.isPending}
                accept=".csv,.xlsx,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className={!workbookPreview && !preview ? 'flex-1 py-8' : ''}
                onFilesSelected={async (files) => {
                  const file = files[0]
                  if (!file) return
                  await handleSpreadsheetFile(file)
                }}
              />

              {readingFile ? (
                <p
                  role="status"
                  className="rounded-md border border-accent-gold/40 bg-accent-gold/10 px-3 py-2 text-xs text-accent-gold"
                >
                  Lendo abas de <strong>{selectedFileName}</strong> e montando prévia…
                </p>
              ) : null}

              {importError ? (
                <p
                  role="alert"
                  className="rounded-md border border-danger/45 bg-danger/10 px-3 py-2 text-xs text-danger"
                >
                  {importError}
                </p>
              ) : null}

              {workbookPreview ? (
                <div className="space-y-3">
                  <div className="space-y-3 rounded-lg border border-border-subtle bg-bg-inset/70 p-3.5 text-xs text-on-surface">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-accent-gold">
                        Prévia da planilha — {Object.keys(workbookPreview.sheets).length} abas
                      </p>
                      {refreshingPreview ? (
                        <span className="text-[11px] text-text-muted">Recalculando prévia…</span>
                      ) : null}
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                        Como aplicar alterações desta planilha
                      </span>
                      <select
                        aria-label="Modo de importação da planilha"
                        className="input-feudal w-full text-xs"
                        value={importSyncMode}
                        disabled={refreshingPreview || saveWorkbook.isPending}
                        onChange={(e) => void changeImportSyncMode(e.target.value as ReferenceSyncMode)}
                      >
                        <option value="merge">
                          Atualizar novos e alterados (padrão — sem duplicar nem apagar antigos)
                        </option>
                        <option value="complement">
                          Somente preencher campos vazios (não sobrescreve descrições existentes)
                        </option>
                        <option value="sync">
                          Sincronizar tudo e remover itens antigos ausentes desta planilha
                        </option>
                      </select>
                      <span className="block text-[11px] text-text-muted">
                        {importSyncMode === 'merge'
                          ? 'Itens idênticos não são tocados; itens com mesmo nome e dados/descrição atualizados recebem a versão mais nova sem duplicar e preservando imagens e campos vazios.'
                          : importSyncMode === 'complement'
                            ? 'Cria apenas itens novos e preenche somente lacunas vazias, preservando todos os textos já cadastrados.'
                            : 'Atualiza novos e alterados e retira da oferta itens antigos ausentes nesta planilha (revise a lista abaixo antes de confirmar).'}
                      </span>
                    </label>

                    {workbookPreview.serverSummary ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="badge-success">{workbookPreview.serverSummary.added} novos</span>
                        <span className="badge-gold">
                          {importSyncMode === 'complement'
                            ? `${workbookPreview.serverSummary.completed ?? workbookPreview.serverSummary.updated} completados`
                            : `${workbookPreview.serverSummary.updated} atualizados`}
                        </span>
                        <span className="badge-neutral">
                          {workbookPreview.serverSummary.skipped} já existentes mantidos
                        </span>
                        {workbookPreview.serverSummary.removed > 0 ? (
                          <span className="badge-danger">{workbookPreview.serverSummary.removed} removidos</span>
                        ) : null}
                        {workbookPreview.serverSummary.rejected > 0 ? (
                          <span className="badge-warning">{workbookPreview.serverSummary.rejected} rejeições</span>
                        ) : null}
                      </div>
                    ) : null}

                    <ul className="max-h-40 space-y-1 overflow-y-auto border-t border-border-subtle pt-2">
                      {Object.entries(workbookPreview.sheets).map(([k, rows]) => {
                        const report = workbookPreview.serverSummary?.sheets[k]
                        const comp = report
                          ? importSyncMode === 'complement'
                            ? (report.completed ?? report.updated)
                            : report.updated
                          : 0
                        const compLabel = importSyncMode === 'complement' ? 'completados' : 'atualizados'
                        return (
                          <li key={k} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-text-primary">
                              {KIND_BY_ID.get(k)?.label ?? k}
                            </span>
                            <span className="text-text-muted">
                              {rows.length} linhas
                              {report
                                ? ` · ${report.added} novos · ${comp} ${compLabel} · ${report.skipped} mantidos${
                                    report.removed > 0 ? ` · ${report.removed} removidos` : ''
                                  }`
                                : ''}
                            </span>
                          </li>
                        )
                      })}
                    </ul>

                    {workbookPreview.serverSummary && workbookPreview.serverSummary.removed > 0 ? (
                      <div className="border-t border-border-subtle pt-2">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-danger hover:underline"
                          aria-expanded={showRemovedList}
                          onClick={() => setShowRemovedList((v) => !v)}
                        >
                          <span className="material-symbols-outlined text-sm" aria-hidden="true">
                            {showRemovedList ? 'expand_less' : 'expand_more'}
                          </span>
                          {showRemovedList
                            ? 'Ocultar itens que serão removidos'
                            : `Ver ${workbookPreview.serverSummary.removed} itens antigos que serão removidos`}
                        </button>
                        {showRemovedList ? (
                          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded border border-danger/30 bg-danger/10 p-2 text-[11px] text-text-primary">
                            {workbookPreview.serverSummary.removedItems.map((rem) => (
                              <li key={`${rem.kind}-${rem.id}`} className="flex flex-wrap items-center justify-between gap-1">
                                <span>
                                  <strong className="text-danger">[{KIND_BY_ID.get(rem.kind)?.label ?? rem.kind}]</strong>{' '}
                                  {rem.className ? `${rem.className} · ` : ''}
                                  {rem.name}
                                </span>
                                {rem.groupName ? (
                                  <span className="text-[10px] text-text-muted">{rem.groupName}</span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {workbookPreview.rejections.length > 0 ? (
                    <ul className="max-h-24 overflow-y-auto rounded border border-danger/40 bg-danger/10 p-2 text-xs text-danger">
                      {workbookPreview.rejections.slice(0, 12).map((r, i) => (
                        <li key={`${r.sheet}-${r.line}-${i}`}>
                          [{r.sheet} · linha {r.line}] {r.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      disabled={saveWorkbook.isPending || refreshingPreview}
                      onClick={() =>
                        saveWorkbook.mutate({
                          sheets: workbookPreview.sheets,
                          syncMode: importSyncMode,
                          previewToken: workbookPreview.serverSummary?.previewToken,
                        })
                      }
                    >
                      {saveWorkbook.isPending
                        ? 'Sincronizando abas…'
                        : importSyncMode === 'sync'
                          ? 'Confirmar sincronização e remover ausentes'
                          : importSyncMode === 'complement'
                            ? 'Confirmar entrada complementar'
                            : 'Confirmar novos e atualizações'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary text-xs"
                      onClick={() => {
                        setWorkbookPreview(null)
                        setSelectedFileName(null)
                        setImportError(null)
                        setShowRemovedList(false)
                      }}
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              ) : preview ? (
                <>
                  <PreviewTable extra={meta.extra} rows={preview} onChange={setPreview} />
                  {previewRejections.length > 0 ? (
                    <ul className="max-h-24 overflow-y-auto rounded border border-danger/40 bg-danger/10 p-2 text-xs text-danger">
                      {previewRejections.slice(0, 10).map((rej) => (
                        <li key={`${rej.line}-${rej.message}`}>
                          Linha {rej.line}: {rej.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      disabled={savePreview.isPending || preview.length === 0 || previewNeedsPath}
                      onClick={() => savePreview.mutate(preview)}
                    >
                      Salvar importação
                    </button>
                    <button
                      type="button"
                      className="btn-secondary text-xs"
                      onClick={() => {
                        setPreview(null)
                        setPreviewRejections([])
                      }}
                    >
                      Descartar
                    </button>
                  </div>
                  {previewNeedsPath ? (
                    <p className="mt-auto text-xs text-danger">
                      Escolha Luz ou Trevas em cada religião antes de salvar.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-center text-xs text-text-muted">
                  Envie a planilha Excel .xlsx completa ou um arquivo CSV para revisar a prévia antes de gravar.
                </p>
              )}
            </section>
          </div>

          {message ? <p className="text-sm text-secondary">{message}</p> : null}

          <section className="mesa-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg text-on-surface">Salvos — {visibleSaved.length}</h2>
                <p className="mt-1 text-xs text-on-surface-variant">{columns.join(' · ')}</p>
              </div>
            </div>
            {list.isLoading ? <p className="mt-3 text-sm text-on-surface-variant">Carregando…</p> : null}
            {meta.extra === 'faith' ? (
              <div className="mt-4 space-y-4">
                <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
                  <FaithColumn
                    title="Luz"
                    hint="Estas religiões e catedrais aparecem no Caminho Iluminado — Branca."
                    rows={faithGroups.luz}
                    busy={moveFaith.isPending || saveSaved.isPending || deleteSaved.isPending}
                    editingId={editingSavedId}
                    draft={savedDraft}
                    onStartEdit={startEditRow}
                    onChangeDraft={setSavedDraft}
                    onCancelEdit={() => setEditingSavedId(null)}
                    onSaveEdit={(row) => saveSaved.mutate(row)}
                    onDelete={(row) => setConfirmDeleteRow(row)}
                    onMove={(row, faithPath) => moveFaith.mutate({ ...row, faithPath })}
                  />
                  <FaithColumn
                    title="Trevas"
                    hint="Estas religiões e catedrais aparecem no Caminho Negro — Negra."
                    rows={faithGroups.trevas}
                    busy={moveFaith.isPending || saveSaved.isPending || deleteSaved.isPending}
                    editingId={editingSavedId}
                    draft={savedDraft}
                    onStartEdit={startEditRow}
                    onChangeDraft={setSavedDraft}
                    onCancelEdit={() => setEditingSavedId(null)}
                    onSaveEdit={(row) => saveSaved.mutate(row)}
                    onDelete={(row) => setConfirmDeleteRow(row)}
                    onMove={(row, faithPath) => moveFaith.mutate({ ...row, faithPath })}
                  />
                </div>
                {faithGroups.none.length ? (
                  <FaithColumn
                    title="Sem caminho"
                    hint="Escolha Luz ou Trevas. Enquanto estiverem aqui, não entram na ficha."
                    rows={faithGroups.none}
                    busy={moveFaith.isPending || saveSaved.isPending || deleteSaved.isPending}
                    editingId={editingSavedId}
                    draft={savedDraft}
                    onStartEdit={startEditRow}
                    onChangeDraft={setSavedDraft}
                    onCancelEdit={() => setEditingSavedId(null)}
                    onSaveEdit={(row) => saveSaved.mutate(row)}
                    onDelete={(row) => setConfirmDeleteRow(row)}
                    onMove={(row, faithPath) => moveFaith.mutate({ ...row, faithPath })}
                  />
                ) : null}
                {!list.isLoading && saved.length === 0 ? (
                  <EmptyState
                    compact
                    icon="church"
                    title="Nenhuma religião salva"
                    description="Cadastre manualmente ou importe a aba Religiões da planilha v13."
                  />
                ) : null}
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[220px] flex-1">
                    <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
                      search
                    </span>
                    <input
                      aria-label="Buscar itens salvos no catálogo"
                      className="input-feudal input-feudal--icon w-full"
                      placeholder="Buscar por nome, chave, categoria ou descrição…"
                      value={savedQuery}
                      onChange={(event) => setSavedQuery(event.target.value)}
                    />
                  </div>
                  {availableGroups.length > 0 ? (
                    <select
                      className="input-feudal w-auto pr-8 text-xs"
                      aria-label={
                        meta.extra === 'class'
                          ? 'Filtrar por classe'
                          : kind === 'equipment_type'
                            ? 'Filtrar por categoria'
                            : kind === 'craft'
                              ? 'Filtrar por família'
                              : 'Filtrar por grupo'
                      }
                      value={groupFilter}
                      onChange={(e) => setGroupFilter(e.target.value)}
                    >
                      <option value="">
                        {meta.extra === 'class'
                          ? 'Todas as classes'
                          : kind === 'equipment_type'
                            ? 'Todas as categorias'
                            : kind === 'craft'
                              ? 'Todas as famílias'
                              : 'Todos os grupos'}
                      </option>
                      {availableGroups.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {meta.extra === 'compendium' ? (
                    <select
                      className="input-feudal w-auto pr-8 text-xs"
                      aria-label="Filtrar por situação"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="">Todas as situações</option>
                      <option value="approved">Aprovado e ativo</option>
                      <option value="specialty">Especialidade</option>
                      <option value="candidate">Candidata</option>
                      <option value="partial">Parcial</option>
                      <option value="proposed">Proposto</option>
                    </select>
                  ) : null}
                </div>

                <ul className="space-y-2">
                  {visibleSaved.map((row) => {
                    const metaChips = summarizeRowMetadata(kind, row)
                    return (
                      <li key={row.id} className="rounded border border-outline-variant/40 px-3 py-2">
                        {editingSavedId === row.id ? (
                          <div className="space-y-2">
                            {meta.extra === 'class' ? (
                              <label className="block text-[10px] uppercase text-on-surface-variant">
                                Classe
                                <input
                                  className="input-feudal mt-1 normal-case"
                                  value={savedDraft.className}
                                  onChange={(event) =>
                                    setSavedDraft((current) => ({ ...current, className: event.target.value }))
                                  }
                                />
                              </label>
                            ) : null}
                            {meta.extra === 'compendium' ? (
                              <div className="grid gap-2 sm:grid-cols-3">
                                <label className="block text-[10px] uppercase text-on-surface-variant">
                                  Chave
                                  <input
                                    className="input-feudal mt-1 normal-case"
                                    value={savedDraft.itemKey ?? ''}
                                    onChange={(event) =>
                                      setSavedDraft((current) => ({ ...current, itemKey: event.target.value }))
                                    }
                                  />
                                </label>
                                <label className="block text-[10px] uppercase text-on-surface-variant">
                                  {meta.groupLabel ?? 'Grupo'}
                                  <input
                                    className="input-feudal mt-1 normal-case"
                                    value={savedDraft.groupName ?? ''}
                                    onChange={(event) =>
                                      setSavedDraft((current) => ({ ...current, groupName: event.target.value }))
                                    }
                                  />
                                </label>
                                <label className="block text-[10px] uppercase text-on-surface-variant">
                                  Situação
                                  <select
                                    className="input-feudal mt-1 normal-case"
                                    value={savedDraft.status ?? 'approved'}
                                    onChange={(event) =>
                                      setSavedDraft((current) => ({
                                        ...current,
                                        status: event.target.value as Draft['status'],
                                      }))
                                    }
                                  >
                                    <option value="approved">Aprovado</option>
                                    <option value="specialty">Especialidade</option>
                                    <option value="candidate">Candidata</option>
                                    <option value="partial">Parcial</option>
                                    <option value="proposed">Proposto</option>
                                  </select>
                                </label>
                              </div>
                            ) : meta.extra === 'rich' ? (
                              <label className="block text-[10px] uppercase text-on-surface-variant">
                                {meta.groupLabel ?? 'Categoria'}
                                <input
                                  className="input-feudal mt-1 normal-case"
                                  value={savedDraft.groupName ?? ''}
                                  onChange={(event) =>
                                    setSavedDraft((current) => ({ ...current, groupName: event.target.value }))
                                  }
                                />
                              </label>
                            ) : null}
                            <label className="block text-[10px] uppercase text-on-surface-variant">
                              Nome
                              <input
                                className="input-feudal mt-1 normal-case"
                                value={savedDraft.name}
                                onChange={(event) => setSavedDraft((current) => ({ ...current, name: event.target.value }))}
                              />
                            </label>
                            <label className="block text-[10px] uppercase text-on-surface-variant">
                              Descrição
                              <textarea
                                className="input-feudal mt-1 min-h-20 normal-case"
                                value={savedDraft.description}
                                onChange={(event) =>
                                  setSavedDraft((current) => ({ ...current, description: event.target.value }))
                                }
                              />
                            </label>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                className="btn-primary text-xs"
                                disabled={
                                  saveSaved.isPending ||
                                  !savedDraft.name.trim() ||
                                  (meta.extra === 'class' && !savedDraft.className.trim())
                                }
                                onClick={() => saveSaved.mutate(row)}
                              >
                                Salvar
                              </button>
                              <button type="button" className="btn-secondary text-xs" onClick={() => setEditingSavedId(null)}>
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-medium text-on-surface">
                                  {row.className ? `${row.className} · ` : ''}
                                  {row.name}
                                </p>
                                {row.itemKey ? (
                                  <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 font-mono text-[10px] text-on-surface-variant">
                                    {row.itemKey}
                                  </span>
                                ) : null}
                                {row.groupName ? (
                                  <span className="badge-gold">{row.groupName}</span>
                                ) : null}
                                {meta.extra === 'compendium' && row.status ? (
                                  <span
                                    className={
                                      row.status === 'approved'
                                        ? 'badge-success'
                                        : row.status === 'specialty'
                                          ? 'badge-crimson'
                                          : 'badge-warning'
                                    }
                                  >
                                    {STATUS_LABELS[row.status] ?? row.status}
                                  </span>
                                ) : null}
                                {meta.extra === 'compendium' && row.era && row.era !== 'medieval' ? (
                                  <span className="badge-neutral">{ERA_LABELS[row.era] ?? row.era}</span>
                                ) : null}
                                {row.parentKey ? (
                                  <span className="text-[10px] text-on-surface-variant">
                                    Base: <code>{row.parentKey}</code>
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-xs text-on-surface-variant">
                                {row.description || 'Sem descrição.'}
                              </p>
                              {metaChips.length > 0 ? (
                                <p className="mt-1 text-[11px] text-text-muted">{metaChips.join(' · ')}</p>
                              ) : null}
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              {meta.extra === 'compendium' && (row.status === 'candidate' || row.status === 'proposed') ? (
                                <button
                                  type="button"
                                  className="btn-primary text-xs"
                                  disabled={quickToggleStatus.isPending}
                                  onClick={() => quickToggleStatus.mutate(row)}
                                >
                                  Aprovar
                                </button>
                              ) : null}
                              <button type="button" className="btn-secondary text-xs" onClick={() => startEditRow(row)}>
                                Editar
                              </button>
                              <button
                                type="button"
                                className="btn-ghost-danger"
                                disabled={deleteSaved.isPending}
                                onClick={() => setConfirmDeleteRow(row)}
                              >
                                Excluir
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    )
                  })}
                  {!list.isLoading && visibleSaved.length === 0 ? (
                    <li>
                      <EmptyState
                        compact
                        icon="menu_book"
                        title={saved.length === 0 ? 'Nenhum item salvo nesta categoria' : 'Nenhum item corresponde aos filtros'}
                        description={
                          saved.length === 0
                            ? 'Cadastre manualmente ou importe a planilha v13 acima para popular este catálogo.'
                            : 'Ajuste a busca ou limpe os filtros selecionados.'
                        }
                      />
                    </li>
                  ) : null}
                </ul>
              </div>
            )}
          </section>
            </>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={Boolean(confirmDeleteRow)}
        title="Excluir item do catálogo?"
        description={
          confirmDeleteRow
            ? `O registro “${confirmDeleteRow.name}” será removido permanentemente desta categoria.`
            : ''
        }
        confirmLabel="Excluir"
        busy={deleteSaved.isPending}
        onCancel={() => setConfirmDeleteRow(null)}
        onConfirm={() => {
          if (!confirmDeleteRow) return
          const row = confirmDeleteRow
          setConfirmDeleteRow(null)
          deleteSaved.mutate(row)
        }}
      />
    </div>
  )
}

function FaithColumn({
  title,
  hint,
  rows,
  busy,
  editingId,
  draft,
  onStartEdit,
  onChangeDraft,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  onMove,
}: {
  title: string
  hint: string
  rows: ReferenceEntry[]
  busy: boolean
  editingId: string | null
  draft: Draft
  onStartEdit: (row: ReferenceEntry) => void
  onChangeDraft: (updater: (current: Draft) => Draft) => void
  onCancelEdit: () => void
  onSaveEdit: (row: ReferenceEntry) => void
  onDelete: (row: ReferenceEntry) => void
  onMove: (row: ReferenceEntry, faithPath: 'luz' | 'trevas') => void
}) {
  return (
    <section className="flex h-full flex-col rounded-lg border border-border-subtle bg-bg-inset/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif text-base text-on-surface">{title}</h3>
        <span
          className={
            title.toLowerCase().includes('luz')
              ? 'badge-gold'
              : title.toLowerCase().includes('trevas')
                ? 'badge-crimson'
                : 'badge-neutral'
          }
        >
          {title.toLowerCase().includes('luz') ? 'LUZ' : title.toLowerCase().includes('trevas') ? 'TREVAS' : 'SEM CAMINHO'} · {rows.length}
        </span>
      </div>
      <p className="mt-1 text-xs text-on-surface-variant">{hint}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-on-surface-variant">Nenhuma religião neste caminho.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((row) => {
            const metaChips = summarizeRowMetadata('faith', row)
            return (
              <li key={row.id} className="rounded border border-outline-variant/30 px-3 py-2">
                {editingId === row.id ? (
                  <div className="space-y-2">
                    <label className="block text-[10px] uppercase text-on-surface-variant">
                      Nome
                      <input
                        className="input-feudal mt-1 normal-case"
                        value={draft.name}
                        onChange={(event) => onChangeDraft((current) => ({ ...current, name: event.target.value }))}
                      />
                    </label>
                    <label className="block text-[10px] uppercase text-on-surface-variant">
                      Descrição
                      <textarea
                        className="input-feudal mt-1 min-h-16 normal-case"
                        value={draft.description}
                        onChange={(event) => onChangeDraft((current) => ({ ...current, description: event.target.value }))}
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn-primary text-xs"
                        disabled={busy || !draft.name.trim()}
                        onClick={() => onSaveEdit(row)}
                      >
                        Salvar
                      </button>
                      <button type="button" className="btn-secondary text-xs" onClick={onCancelEdit}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-on-surface">{row.name}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className="btn-secondary text-xs" onClick={() => onStartEdit(row)}>
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn-ghost-danger"
                          disabled={busy}
                          onClick={() => onDelete(row)}
                        >
                          Excluir
                        </button>
                        <select
                          className="input-feudal w-auto text-xs"
                          value={row.faithPath}
                          disabled={busy}
                          aria-label={`Caminho de ${row.name}`}
                          onChange={(event) => {
                            const next = event.target.value
                            if (next !== 'luz' && next !== 'trevas') return
                            onMove(row, next)
                          }}
                        >
                          {row.faithPath !== 'luz' && row.faithPath !== 'trevas' ? (
                            <option value="">Escolher caminho</option>
                          ) : null}
                          <option value="luz">Luz</option>
                          <option value="trevas">Trevas</option>
                        </select>
                      </div>
                    </div>
                    {row.description ? <p className="mt-1 text-xs text-on-surface-variant">{row.description}</p> : null}
                    {metaChips.length > 0 ? (
                      <p className="mt-1 text-[11px] text-text-muted">{metaChips.join(' · ')}</p>
                    ) : null}
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function PreviewTable({
  extra,
  rows,
  onChange,
}: {
  extra: ReferenceExtraMode
  rows: Draft[]
  onChange: (rows: Draft[]) => void
}) {
  function patch(index: number, partial: Partial<Draft>) {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...partial } : row)))
  }
  const showGroup = extra === 'compendium' || extra === 'rich'
  return (
    <div className="max-h-64 overflow-auto">
      <table className="w-full min-w-[42rem] text-left text-sm">
        <thead className="text-xs uppercase text-on-surface-variant">
          <tr>
            {extra === 'class' ? <th className="py-2 pr-2">Classe</th> : null}
            {extra === 'compendium' ? <th className="py-2 pr-2">Chave</th> : null}
            <th className="py-2 pr-2">Nome</th>
            {showGroup ? <th className="py-2 pr-2">Categoria e Família</th> : null}
            <th className="py-2 pr-2">Descrição</th>
            {extra === 'faith' ? <th className="py-2">Caminho</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.itemKey || row.name}-${index}`} className="border-t border-outline-variant/30">
              {extra === 'class' ? (
                <td className="py-2 pr-2">
                  <input
                    className="input-feudal"
                    value={row.className}
                    onChange={(event) => patch(index, { className: event.target.value })}
                  />
                </td>
              ) : null}
              {extra === 'compendium' ? (
                <td className="py-2 pr-2">
                  <input
                    className="input-feudal font-mono text-xs"
                    value={row.itemKey ?? ''}
                    onChange={(event) => patch(index, { itemKey: event.target.value })}
                  />
                </td>
              ) : null}
              <td className="py-2 pr-2">
                <input
                  className="input-feudal"
                  value={row.name}
                  onChange={(event) => patch(index, { name: event.target.value })}
                />
              </td>
              {showGroup ? (
                <td className="py-2 pr-2">
                  <input
                    className="input-feudal text-xs"
                    value={row.groupName ?? ''}
                    onChange={(event) => patch(index, { groupName: event.target.value })}
                  />
                </td>
              ) : null}
              <td className="py-2 pr-2">
                <input
                  className="input-feudal"
                  value={row.description}
                  onChange={(event) => patch(index, { description: event.target.value })}
                />
              </td>
              {extra === 'faith' ? (
                <td className="py-2">
                  <select
                    className="input-feudal"
                    value={row.faithPath}
                    onChange={(event) => patch(index, { faithPath: event.target.value as Draft['faithPath'] })}
                  >
                    <option value="">Escolher caminho</option>
                    <option value="luz">Luz</option>
                    <option value="trevas">Trevas</option>
                  </select>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
