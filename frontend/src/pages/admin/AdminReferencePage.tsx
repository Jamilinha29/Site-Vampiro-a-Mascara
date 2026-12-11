import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import {
 draftToReferencePayload,
 parseMultilineCsv,
 parseSingleKindCsv,
 parseXlsxWorkbook,
 extractCompendiumFromGrid,
 type ParsedReferenceDraft,
} from '../../lib/spreadsheetImport'
import { api, type ReferenceEntry } from '../../services/api'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

const KINDS = [
 { id: 'faith', label: 'Fé', extra: 'faith' as const },
 { id: 'mortal_order', label: 'Ordens mortais', extra: 'none' as const },
 { id: 'monster_type', label: 'Tipos de monstro', extra: 'none' as const },
 { id: 'equipment_type', label: 'Tipos de equipamento', extra: 'none' as const },
 { id: 'magic', label: 'Magia', extra: 'none' as const },
 { id: 'relic', label: 'Relíquias', extra: 'none' as const },
 { id: 'subclass', label: 'Subclasses', extra: 'class' as const },
 { id: 'attribute', label: 'Atributos', extra: 'compendium' as const },
 { id: 'ability', label: 'Habilidades', extra: 'compendium' as const },
 { id: 'craft', label: 'Ofícios', extra: 'compendium' as const },
 { id: 'resource', label: 'Recursos', extra: 'compendium' as const },
 { id: 'condition', label: 'Condições', extra: 'compendium' as const },
]

const STATUS_LABELS: Record<string, string> = {
 approved: 'Aprovado / Existe',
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

export default function AdminReferencePage() {
 const qc = useQueryClient()
 const [kind, setKind] = useState(KINDS[0].id)
 const [draft, setDraft] = useState<Draft>(emptyDraft())
 const [preview, setPreview] = useState<Draft[] | null>(null)
 const [previewRejections, setPreviewRejections] = useState<Array<{ line: number; message: string }>>([])
 const [workbookPreview, setWorkbookPreview] = useState<{
 sheets: Record<string, Draft[]>
 rejections: Array<{ sheet: string; line: number; message: string }>
 serverSummary?: { added: number; updated: number; skipped: number; rejected: number }
 } | null>(null)
 const [savedQuery, setSavedQuery] = useState('')
 const [groupFilter, setGroupFilter] = useState('')
 const [statusFilter, setStatusFilter] = useState('')
 const [editingSavedId, setEditingSavedId] = useState<string | null>(null)
 const [confirmDeleteRow, setConfirmDeleteRow] = useState<ReferenceEntry | null>(null)
 const [savedDraft, setSavedDraft] = useState<Draft>(emptyDraft())
 const [message, setMessage] = useState<string | null>(null)
 const meta = KINDS.find((item) => item.id === kind) ?? KINDS[0]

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
 if (kind === 'faith' || allKinds) await qc.invalidateQueries({ queryKey: ['catalog-cathedrals'] })
 if (kind === 'subclass' || allKinds) await qc.invalidateQueries({ queryKey: ['catalog-subclasses'] })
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
 mutationFn: () => api.adminAddReference(kind, draftToReferencePayload(meta.extra, draft)),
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
 }),
 onSuccess: async () => {
 setMessage('Catedral movida para o caminho escolhido.')
 await invalidateReferenceQueries()
 },
 onError: (error: Error) => setMessage(error.message),
 })

 const savePreview = useMutation({
 mutationFn: (rows: Draft[]) =>
 api.adminSaveReference(
 kind,
 rows.map((r) => draftToReferencePayload(meta.extra, r)),
 ),
 onSuccess: async (result) => {
 setPreview(null)
 setPreviewRejections([])
 setMessage(
 `${result.added} ${result.added === 1 ? 'novo' : 'novos'}, ${result.updated} ${
 result.updated === 1 ? 'atualizado' : 'atualizados'
 }, ${result.skipped} ${result.skipped === 1 ? 'duplicata ignorada' : 'duplicatas ignoradas'}${
 result.rejected ? `, ${result.rejected} rejeitado(s)` : ''
 }. O que já estava salvo continua.`,
 )
 await invalidateReferenceQueries()
 },
 onError: (error: Error) => setMessage(error.message),
 })

 const saveWorkbook = useMutation({
 mutationFn: (sheets: Record<string, Draft[]>) => {
 const formatted: Record<string, Array<Partial<ReferenceEntry>>> = {}
 for (const [k, rows] of Object.entries(sheets)) {
 formatted[k] = rows.map((r) => draftToReferencePayload('compendium', r))
 }
 return api.adminImportWorkbook({ preview: false, sheets: formatted })
 },
 onSuccess: async (result) => {
 setWorkbookPreview(null)
 setMessage(
 `Planilha importada no banco: ${result.added} novos, ${result.updated} atualizados, ${result.skipped} duplicatas ignoradas e ${result.rejected} rejeições.`,
 )
 await invalidateReferenceQueries(true)
 },
 onError: (error: Error) => setMessage(error.message),
 })

 const seedCompendium = useMutation({
 mutationFn: () => api.adminSeedCompendium(),
 onSuccess: async (result) => {
 setMessage(
 `Catálogo oficial sincronizado (${result.total} registros): ${result.added} inseridos, ${result.updated} atualizados, ${result.skipped} já sincronizados.`,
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
 draftToReferencePayload('compendium', { ...savedDraft, name: savedDraft.name.trim() || row.name }, row.id),
 )
 }
 return api.adminAddReference(kind, {
 id: row.id,
 name: savedDraft.name.trim() || row.name,
 description: savedDraft.description,
 className: savedDraft.className,
 faithPath: savedDraft.faithPath || row.faithPath,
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
 if (meta.extra !== 'compendium') return []
 const set = new Set<string>()
 for (const r of list.data ?? []) {
 if (r.groupName) set.add(r.groupName)
 }
 return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'))
 }, [meta.extra, list.data])

 const savedQueryText = savedQuery.trim().toLowerCase()
 const visibleSaved = saved.filter((row) => {
 if (meta.extra === 'compendium') {
 if (groupFilter && (row.groupName ?? '') !== groupFilter) return false
 if (statusFilter && (row.status ?? 'approved') !== statusFilter) return false
 }
 if (!savedQueryText) return true
 return (
 row.name.toLowerCase().includes(savedQueryText) ||
 row.description.toLowerCase().includes(savedQueryText) ||
 row.className.toLowerCase().includes(savedQueryText) ||
 (row.itemKey ?? '').toLowerCase().includes(savedQueryText) ||
 (row.groupName ?? '').toLowerCase().includes(savedQueryText)
 )
 })
 const faithNeedsPath = meta.extra === 'faith' && !draft.faithPath
 const previewNeedsPath = meta.extra === 'faith' && (preview?.some((row) => !row.faithPath) ?? false)
 const columns = useMemo(() => {
 if (meta.extra === 'compendium') return ['Chave', 'Nome', 'Grupo (1 palavra)', 'Situação', 'Época', 'Descrição']
 const base = ['Tipo', 'Descrição']
 if (meta.extra === 'faith') base.push('Caminho')
 if (meta.extra === 'class') base.unshift('Classe')
 return base
 }, [meta.extra])

 async function handleSpreadsheetFile(file: File) {
 setPreview(null)
 setPreviewRejections([])
 setWorkbookPreview(null)
 const lowerName = file.name.toLowerCase()
 try {
 if (lowerName.endsWith('.xlsx')) {
 const parsed = await parseXlsxWorkbook(await file.arrayBuffer())
 const sheetCount = Object.values(parsed.sheets).reduce((acc, arr) => acc + arr.length, 0)
 if (!sheetCount) {
 setMessage('Nenhuma aba de Atributos, Habilidades, Ofícios, Recursos ou Condições encontrada no .xlsx.')
 return
 }
 const formatted: Record<string, Array<Partial<ReferenceEntry>>> = {}
 for (const [k, rows] of Object.entries(parsed.sheets)) {
 formatted[k] = rows.map((r) => draftToReferencePayload('compendium', r))
 }
 const serverPreview = await api.adminImportWorkbook({ preview: true, sheets: formatted }).catch(() => null)
 setWorkbookPreview({
 sheets: parsed.sheets,
 rejections: parsed.rejections,
 serverSummary: serverPreview
 ? {
 added: serverPreview.added,
 updated: serverPreview.updated,
 skipped: serverPreview.skipped,
 rejected: serverPreview.rejected,
 }
 : undefined,
 })
 setMessage(`Prévia da planilha .xlsx carregada (${sheetCount} registros nas abas detectadas). Revise antes de gravar.`)
 return
 }

 const text = await file.text()
 // Se o CSV contiver múltiplas abas empilhadas do Excel completo, oferece importação multi-aba
 const grid = parseMultilineCsv(text)
 const multi = extractCompendiumFromGrid(grid)
 if (Object.keys(multi.sheets).length > 1) {
 const total = Object.values(multi.sheets).reduce((acc, arr) => acc + arr.length, 0)
 setWorkbookPreview({
 sheets: multi.sheets,
 rejections: multi.rejections,
 })
 setMessage(`Prévia de planilha multi-aba carregada (${total} registros em ${Object.keys(multi.sheets).length} categorias).`)
 return
 }

 const parsed = parseSingleKindCsv(kind, meta.extra, text)
 setPreview(parsed.rows)
 setPreviewRejections(parsed.rejections)
 setMessage(
 parsed.rows.length
 ? `Revise a prévia (${parsed.rows.length} linha(s)${parsed.rejections.length ? `, ${parsed.rejections.length} rejeitada(s)` : ''}) antes de salvar.`
 : 'Nenhuma linha válida no CSV.',
 )
 } catch (err) {
 setMessage(err instanceof Error ? err.message : 'Falha ao ler arquivo da planilha.')
 }
 }

 return (
 <div className="space-y-6">
 <header className="flex flex-wrap items-start justify-between gap-4">
 <div>
 <h1 className="font-headline-lg text-2xl text-on-surface">Catálogos</h1>
 <p className="mt-2 max-w-3xl text-sm text-on-surface-variant">
 Crie um item ou importe a planilha (`.xlsx` ou `.csv`), revise a prévia e só então salve no banco. Chaves
 estáveis e grupos de uma palavra alimentam Criação, Ficha, NPCs/Monstros e Mesa ao Vivo.
 {meta.extra === 'faith' ? ' Caminho luz ou trevas obrigatório.' : ''}
 {meta.extra === 'class' ? ' Informe class_name.' : ''}
 </p>
 </div>
 <button
 type="button"
 className="btn-secondary text-xs"
 disabled={seedCompendium.isPending}
 onClick={() => seedCompendium.mutate()}
 >
 {seedCompendium.isPending ? 'Sincronizando…' : 'Sincronizar planilha padrão (411 itens)'}
 </button>
 </header>

 <div className="flex flex-wrap gap-2">
 {KINDS.map((item) => (
 <button
 key={item.id}
 type="button"
 className={item.id === kind ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
 onClick={() => {
 setKind(item.id)
 setPreview(null)
 setPreviewRejections([])
 setWorkbookPreview(null)
 setDraft(emptyDraft())
 setMessage(null)
 setSavedQuery('')
 setGroupFilter('')
 setStatusFilter('')
 setEditingSavedId(null)
 }}
 >
 {item.label}
 </button>
 ))}
 </div>

 <div className="grid auto-rows-fr gap-4 lg:grid-cols-2 lg:items-stretch">
 <section className="mesa-panel flex h-full flex-col space-y-3 p-4">
 <h2 className="font-serif text-lg text-on-surface">Novo item</h2>
 <div className="grid flex-1 gap-3 md:grid-cols-2">
 {meta.extra === 'class' ? (
 <label className="text-xs uppercase text-on-surface-variant">
 Classe
 <input
 className="input-feudal mt-1 pl-4 normal-case"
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
 className="input-feudal mt-1 pl-4 normal-case"
 placeholder="Ex.: ferreiro, arqueiria"
 value={draft.itemKey ?? ''}
 onChange={(event) => setDraft((row) => ({ ...row, itemKey: event.target.value }))}
 />
 </label>
 <label className="text-xs uppercase text-on-surface-variant">
 Grupo / Família (1 palavra)
 <input
 className="input-feudal mt-1 pl-4 normal-case"
 placeholder="Ex.: Metalurgia, Perícia, Social"
 value={draft.groupName ?? ''}
 onChange={(event) => setDraft((row) => ({ ...row, groupName: event.target.value }))}
 />
 </label>
 </>
 ) : null}
 <label
 className={`text-xs uppercase text-on-surface-variant ${
 meta.extra === 'class' ? '' : 'md:col-span-2'
 }`}
 >
 Tipo / Nome
 <input
 className="input-feudal mt-1 pl-4 normal-case"
 value={draft.name}
 onChange={(event) => setDraft((row) => ({ ...row, name: event.target.value }))}
 />
 </label>
 {meta.extra === 'compendium' ? (
 <>
 <label className="text-xs uppercase text-on-surface-variant">
 Situação
 <select
 className="input-feudal mt-1 pl-4 normal-case"
 value={draft.status ?? 'approved'}
 onChange={(event) =>
 setDraft((row) => ({ ...row, status: event.target.value as Draft['status'] }))
 }
 >
 <option value="approved">Aprovado / Existe</option>
 <option value="specialty">Especialidade sugerida</option>
 <option value="candidate">Habilidade candidata</option>
 <option value="partial">Parcial</option>
 <option value="proposed">Proposto</option>
 </select>
 </label>
 <label className="text-xs uppercase text-on-surface-variant">
 Época / Ambientação
 <select
 className="input-feudal mt-1 pl-4 normal-case"
 value={draft.era ?? 'medieval'}
 onChange={(event) =>
 setDraft((row) => ({ ...row, era: event.target.value as Draft['era'] }))
 }
 >
 <option value="medieval">Base medieval</option>
 <option value="fantasia">Fantasia medieval</option>
 <option value="depende_epoca">Depende da época</option>
 <option value="moderna">Campanha moderna</option>
 </select>
 </label>
 {(kind === 'ability' || kind === 'craft') ? (
 <label className="text-xs uppercase text-on-surface-variant md:col-span-2">
 {kind === 'ability' ? 'Habilidade-base (para especialidade)' : 'Competência vinculada (chave de habilidade)'}
 <input
 className="input-feudal mt-1 pl-4 normal-case"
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
 className="input-feudal mt-1 min-h-20 pl-4 normal-case"
 value={draft.description}
 onChange={(event) => setDraft((row) => ({ ...row, description: event.target.value }))}
 />
 </label>
 {meta.extra === 'faith' ? (
 <label className="text-xs uppercase text-on-surface-variant md:col-span-2">
 Caminho
 <select
 className="input-feudal mt-1 pl-4 normal-case"
 value={draft.faithPath}
 onChange={(event) =>
 setDraft((row) => ({ ...row, faithPath: event.target.value as Draft['faithPath'] }))
 }
 >
 <option value="">Escolher caminho</option>
 <option value="luz">Luz</option>
 <option value="trevas">Trevas</option>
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

 <section className="mesa-panel flex h-full flex-col space-y-3 p-4">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <h2 className="font-serif text-lg text-on-surface">Importar planilha</h2>
 <label className="btn-secondary cursor-pointer text-xs">
 Escolher CSV / XLSX
 <input
 type="file"
 accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
 className="sr-only"
 onChange={async (event) => {
 const file = event.target.files?.[0]
 event.target.value = ''
 if (!file) return
 await handleSpreadsheetFile(file)
 }}
 />
 </label>
 </div>

 {workbookPreview ? (
 <div className="space-y-3">
 <div className="rounded border border-secondary/35 bg-secondary/10 p-3 text-xs text-on-surface">
 <p className="font-semibold text-secondary">Prévia multi-aba detectada</p>
 <ul className="mt-1.5 space-y-1">
 {Object.entries(workbookPreview.sheets).map(([k, rows]) => (
 <li key={k} className="flex justify-between">
 <span className="uppercase">{KINDS.find((item) => item.id === k)?.label ?? k}</span>
 <span>{rows.length} linha(s)</span>
 </li>
 ))}
 </ul>
 {workbookPreview.serverSummary ? (
 <p className="mt-2 text-[11px] text-on-surface-variant">
 Servidor: {workbookPreview.serverSummary.added} novos · {workbookPreview.serverSummary.updated}{' '}
 atualizados · {workbookPreview.serverSummary.skipped} duplicatas ·{' '}
 {workbookPreview.serverSummary.rejected} rejeições.
 </p>
 ) : null}
 </div>
 {workbookPreview.rejections.length > 0 ? (
 <ul className="max-h-24 overflow-y-auto rounded border border-primary/40 bg-primary/10 p-2 text-xs text-primary">
 {workbookPreview.rejections.slice(0, 12).map((r, i) => (
 <li key={`${r.sheet}-${r.line}-${i}`}>
 [{r.sheet} · linha {r.line}] {r.message}
 </li>
 ))}
 </ul>
 ) : null}
 <div className="flex gap-2">
 <button
 type="button"
 className="btn-primary text-xs"
 disabled={saveWorkbook.isPending}
 onClick={() => saveWorkbook.mutate(workbookPreview.sheets)}
 >
 {saveWorkbook.isPending ? 'Salvando abas…' : 'Salvar todas as abas no banco'}
 </button>
 <button type="button" className="btn-secondary text-xs" onClick={() => setWorkbookPreview(null)}>
 Descartar
 </button>
 </div>
 </div>
 ) : preview ? (
 <>
 <PreviewTable extra={meta.extra} rows={preview} onChange={setPreview} />
 {previewRejections.length > 0 ? (
 <ul className="max-h-24 overflow-y-auto rounded border border-primary/40 bg-primary/10 p-2 text-xs text-primary">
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
 <p className="mt-auto text-xs text-primary">
 Escolha Luz ou Trevas em cada catedral antes de salvar.
 </p>
 ) : null}
 </>
 ) : (
 <p className="mt-auto text-xs text-on-surface-variant">
 Nenhum arquivo selecionado no momento. Envie o Excel (`.xlsx`) completo ou um `.csv` com descrições em uma
 ou várias linhas para pré-visualizar antes de gravar.
 </p>
 )}
 </section>
 </div>

 {message ? <p className="text-sm text-secondary">{message}</p> : null}

 <section className="mesa-panel p-4">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <h2 className="font-serif text-lg text-on-surface">Salvos ({visibleSaved.length})</h2>
 <p className="mt-1 text-xs text-on-surface-variant">{columns.join(' · ')}</p>
 </div>
 </div>
 {list.isLoading ? <p className="mt-3 text-sm text-on-surface-variant">Carregando…</p> : null}
 {meta.extra === 'faith' ? (
 <div className="mt-4 space-y-4">
 <div className="grid auto-rows-fr gap-4 lg:grid-cols-2 lg:items-stretch">
 <FaithColumn
 title="Luz"
 hint="Estas catedrais só aparecem no Caminho Iluminado."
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
 hint="Estas catedrais só aparecem no Caminho Negro."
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
 <p className="text-sm text-on-surface-variant">Nenhuma catedral salva.</p>
 ) : null}
 </div>
 ) : (
 <div className="mt-3 space-y-3">
 <div className="flex flex-wrap gap-3">
 <div className="relative min-w-[220px] flex-1 max-w-md">
 <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
 search
 </span>
 <input
 aria-label="Buscar itens salvos no catálogo"
 className="input-feudal w-full pl-10"
 placeholder="Buscar por nome, chave ou descrição…"
 value={savedQuery}
 onChange={(event) => setSavedQuery(event.target.value)}
 />
 </div>
 {meta.extra === 'compendium' ? (
 <>
 <select
 className="input-feudal w-auto pl-3 text-xs"
 aria-label="Filtrar por grupo"
 value={groupFilter}
 onChange={(e) => setGroupFilter(e.target.value)}
 >
 <option value="">Todos os grupos</option>
 {availableGroups.map((g) => (
 <option key={g} value={g}>
 {g}
 </option>
 ))}
 </select>
 <select
 className="input-feudal w-auto pl-3 text-xs"
 aria-label="Filtrar por situação"
 value={statusFilter}
 onChange={(e) => setStatusFilter(e.target.value)}
 >
 <option value="">Todas as situações</option>
 <option value="approved">Aprovado / Existe</option>
 <option value="specialty">Especialidade</option>
 <option value="candidate">Candidata</option>
 <option value="partial">Parcial</option>
 <option value="proposed">Proposto</option>
 </select>
 </>
 ) : null}
 </div>

 <ul className="space-y-2">
 {visibleSaved.map((row) => (
 <li key={row.id} className="rounded border border-outline-variant/40 px-3 py-2">
 {editingSavedId === row.id ? (
 <div className="space-y-2">
 {meta.extra === 'class' ? (
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Classe
 <input
 className="input-feudal mt-1 pl-3 normal-case"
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
 className="input-feudal mt-1 pl-3 normal-case"
 value={savedDraft.itemKey ?? ''}
 onChange={(event) =>
 setSavedDraft((current) => ({ ...current, itemKey: event.target.value }))
 }
 />
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Grupo (1 palavra)
 <input
 className="input-feudal mt-1 pl-3 normal-case"
 value={savedDraft.groupName ?? ''}
 onChange={(event) =>
 setSavedDraft((current) => ({ ...current, groupName: event.target.value }))
 }
 />
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Situação
 <select
 className="input-feudal mt-1 pl-3 normal-case"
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
 ) : null}
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Nome
 <input
 className="input-feudal mt-1 pl-3 normal-case"
 value={savedDraft.name}
 onChange={(event) => setSavedDraft((current) => ({ ...current, name: event.target.value }))}
 />
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Descrição
 <textarea
 className="input-feudal mt-1 min-h-20 pl-3 normal-case"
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
 <p className="text-sm text-on-surface">
 {row.className ? `${row.className} · ` : ''}
 {row.name}
 </p>
 {meta.extra === 'compendium' ? (
 <>
 {row.itemKey ? (
 <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 font-mono text-[10px] text-on-surface-variant">
 {row.itemKey}
 </span>
 ) : null}
 {row.groupName ? (
 <span className="rounded bg-secondary/15 px-1.5 py-0.5 text-[10px] font-semibold text-secondary uppercase">
 {row.groupName}
 </span>
 ) : null}
 {row.status ? (
 <span
 className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
 row.status === 'approved'
 ? 'bg-emerald-950/60 text-emerald-300'
 : row.status === 'specialty'
 ? 'bg-sky-950/60 text-sky-300'
 : 'bg-amber-950/60 text-amber-300'
 }`}
 >
 {STATUS_LABELS[row.status] ?? row.status}
 </span>
 ) : null}
 {row.era && row.era !== 'medieval' ? (
 <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] text-on-surface-variant">
 {ERA_LABELS[row.era] ?? row.era}
 </span>
 ) : null}
 {row.parentKey ? (
 <span className="text-[10px] text-on-surface-variant">
 Base: <code>{row.parentKey}</code>
 </span>
 ) : null}
 </>
 ) : null}
 </div>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 {row.description || 'Sem descrição.'}
 </p>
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
 className="text-xs text-on-surface-variant underline transition hover:text-primary disabled:opacity-50"
 disabled={deleteSaved.isPending}
 onClick={() => setConfirmDeleteRow(row)}
 >
 Excluir
 </button>
 </div>
 </div>
 )}
 </li>
 ))}
 {!list.isLoading && visibleSaved.length === 0 ? (
 <li className="text-sm text-on-surface-variant">
 {saved.length === 0
 ? 'Nenhum item salvo. As telas usam a lista do código até a primeira importação.'
 : 'Nenhum item encontrado.'}
 </li>
 ) : null}
 </ul>
 </div>
 )}
 </section>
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
 <section className="flex h-full flex-col rounded border border-outline-variant/40 p-3">
 <h3 className="font-serif text-base text-on-surface">{title}</h3>
 <p className="mt-1 text-xs text-on-surface-variant">{hint}</p>
 {rows.length === 0 ? (
 <p className="mt-3 text-sm text-on-surface-variant">Nenhuma catedral neste caminho.</p>
 ) : (
 <ul className="mt-3 space-y-2">
 {rows.map((row) => (
 <li key={row.id} className="rounded border border-outline-variant/30 px-3 py-2">
 {editingId === row.id ? (
 <div className="space-y-2">
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Nome
 <input
 className="input-feudal mt-1 pl-3 normal-case"
 value={draft.name}
 onChange={(event) => onChangeDraft((current) => ({ ...current, name: event.target.value }))}
 />
 </label>
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Descrição
 <textarea
 className="input-feudal mt-1 min-h-16 pl-3 normal-case"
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
 <p className="text-sm text-on-surface">{row.name}</p>
 <div className="flex flex-wrap items-center gap-2">
 <button type="button" className="btn-secondary text-xs" onClick={() => onStartEdit(row)}>
 Editar
 </button>
 <button
 type="button"
 className="text-xs text-on-surface-variant underline transition hover:text-primary disabled:opacity-50"
 disabled={busy}
 onClick={() => onDelete(row)}
 >
 Excluir
 </button>
 <select
 className="input-feudal w-auto pl-3 text-xs"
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
 </>
 )}
 </li>
 ))}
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
 extra: 'faith' | 'class' | 'compendium' | 'none'
 rows: Draft[]
 onChange: (rows: Draft[]) => void
}) {
 function patch(index: number, partial: Partial<Draft>) {
 onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...partial } : row)))
 }
 return (
 <div className="max-h-64 overflow-auto">
 <table className="w-full min-w-[42rem] text-left text-sm">
 <thead className="text-xs uppercase text-on-surface-variant">
 <tr>
 {extra === 'class' ? <th className="py-2 pr-2">Classe</th> : null}
 {extra === 'compendium' ? <th className="py-2 pr-2">Chave</th> : null}
 <th className="py-2 pr-2">Nome</th>
 {extra === 'compendium' ? <th className="py-2 pr-2">Grupo</th> : null}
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
 className="input-feudal pl-3"
 value={row.className}
 onChange={(event) => patch(index, { className: event.target.value })}
 />
 </td>
 ) : null}
 {extra === 'compendium' ? (
 <td className="py-2 pr-2">
 <input
 className="input-feudal pl-2 font-mono text-xs"
 value={row.itemKey ?? ''}
 onChange={(event) => patch(index, { itemKey: event.target.value })}
 />
 </td>
 ) : null}
 <td className="py-2 pr-2">
 <input
 className="input-feudal pl-3"
 value={row.name}
 onChange={(event) => patch(index, { name: event.target.value })}
 />
 </td>
 {extra === 'compendium' ? (
 <td className="py-2 pr-2">
 <input
 className="input-feudal pl-2 text-xs"
 value={row.groupName ?? ''}
 onChange={(event) => patch(index, { groupName: event.target.value })}
 />
 </td>
 ) : null}
 <td className="py-2 pr-2">
 <input
 className="input-feudal pl-3"
 value={row.description}
 onChange={(event) => patch(index, { description: event.target.value })}
 />
 </td>
 {extra === 'faith' ? (
 <td className="py-2">
 <select
 className="input-feudal pl-3"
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
