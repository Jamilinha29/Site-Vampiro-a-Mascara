import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseXlsxWorkbook, workbookToEntityCandidates } from '../../lib/compendiumWorkbookParser'
import { parseSpreadsheetFile } from '../../lib/catalogSpreadsheetParser'
import { useToast } from '../ui/useToast'
import { FileDropzone } from '../ui/FileDropzone'
import { invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import { api } from '../../services/api'

const DEFAULT_FIELD_MAP: Record<string, string> = {
  nome: 'name',
  name: 'name',
  tipo: 'kind',
  kind: 'kind',
  descricao: 'description',
  description: 'description',
  categoria_loja: 'shopCategory',
  shopCategory: 'shopCategory',
  categoria_arquivo: 'archiveCategory',
  archiveCategory: 'archiveCategory',
  raridade: 'rarity',
  rarity: 'rarity',
  preco_ouro: 'priceGold',
  priceGold: 'priceGold',
  escopo_cronica: 'chronicleScope',
  chronicleScope: 'chronicleScope',
  narrador: 'narratorScope',
  narratorScope: 'narratorScope',
}

const TARGET_FIELDS = [
  { key: 'name', label: 'Nome' },
  { key: 'kind', label: 'Tipo do registro' },
  { key: 'description', label: 'Descrição' },
  { key: 'shopCategory', label: 'Categoria da loja' },
  { key: 'archiveCategory', label: 'Categoria do glossário' },
  { key: 'rarity', label: 'Raridade' },
  { key: 'priceGold', label: 'Preço em ouro' },
] as const

type Preview = {
  preview: true
  mode?: 'complement' | 'update' | 'sync' | 'skip'
  create: number
  completed?: number
  kept?: number
  duplicate: number
  removed?: number
  rejected: number
  rejections: Array<{ line: number; name?: string; message: string }>
  total: number
}

export function AdminEntityImportPanel() {
  const { push } = useToast()
  const qc = useQueryClient()
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([])
  const [fileName, setFileName] = useState<string>('')
  const [columns, setColumns] = useState<string[]>([])
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({})
  const [defaultKind, setDefaultKind] = useState<'npc' | 'monster' | 'equipment' | 'consumable' | 'archive'>('equipment')
  const [fromWorkbook, setFromWorkbook] = useState(false)
  const [importMode, setImportMode] = useState<'update' | 'complement' | 'sync'>('update')
  const [preview, setPreview] = useState<Preview | null>(null)

  async function handleFileLoad(file: File) {
    try {
      const lower = file.name.toLowerCase()
      if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
        const buffer = await file.arrayBuffer()
        const wb = await parseXlsxWorkbook(buffer)
        const entityCandidates = workbookToEntityCandidates(wb.sheets)
        if (entityCandidates.length > 0) {
          setRows(entityCandidates)
          setColumns([])
          setColumnMapping({})
          setFromWorkbook(true)
          setFileName(file.name)
          setPreview(null)
          push(`${entityCandidates.length} itens reconhecidos na planilha ${file.name}.`, 'success')
          return
        }
      }
      const parsedRows = await parseSpreadsheetFile(file)
      if (parsedRows.length === 0) {
        push('A planilha selecionada está vazia ou sem linhas de dados.', 'error')
        return
      }
      const headers = Object.keys(parsedRows[0]!)
      const initialMap: Record<string, string> = {}
      for (const h of headers) {
        const norm = h.trim().toLowerCase()
        if (DEFAULT_FIELD_MAP[norm]) initialMap[h] = DEFAULT_FIELD_MAP[norm]!
      }
      setRows(parsedRows)
      setColumns(headers)
      setColumnMapping(initialMap)
      setFromWorkbook(false)
      setFileName(file.name)
      setPreview(null)
      push(`${parsedRows.length} linhas carregadas de ${file.name}.`, 'success')
    } catch {
      push('Não foi possível ler a planilha. Envie um arquivo .xlsx ou .csv válido.', 'error')
    }
  }

  const importMutation = useMutation({
    mutationFn: async (previewOnly: boolean) => {
      const prepared = fromWorkbook
        ? rows
        : rows.map((row) => ({
            kind: defaultKind,
            ...row,
          }))
      const fieldMap: Record<string, string> = { ...DEFAULT_FIELD_MAP }
      for (const [colName, target] of Object.entries(columnMapping)) {
        if (target) fieldMap[colName] = target
      }
      return api.adminImportEntities(prepared, {
        ...(fromWorkbook ? {} : { fieldMap }),
        preview: previewOnly,
        mode: importMode,
      })
    },
    onSuccess: (result, previewOnly) => {
      const changedLabel = importMode === 'complement' ? 'completados' : 'atualizados'
      if (previewOnly && 'preview' in result && result.preview) {
        setPreview(result as Preview)
        const comp = result.completed ?? 0
        const kept = result.kept ?? result.duplicate
        push(
          `Prévia: ${result.create} novos · ${comp} ${changedLabel} · ${kept} já existentes mantidos`,
          'success',
        )
        return
      }
      const commit = 'imported' in result ? result : null
      const imported = commit?.imported ?? 0
      const completed = commit?.completed ?? 0
      const kept = commit?.kept ?? commit?.skipped ?? 0
      push(
        `Importação concluída: ${imported} novos · ${completed} ${changedLabel} · ${kept} já existentes mantidos.`,
        'success',
      )
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      void qc.invalidateQueries({ queryKey: ['admin-shop-levels'] })
      invalidatePlayerPublishedContent(qc)
      setPreview(null)
      setRows([])
      setColumns([])
      setFromWorkbook(false)
      setFileName('')
    },
    onError: (error: Error) => push(error.message, 'error'),
  })

  return (
    <section className="admin-form-panel admin-form-panel--compact flex h-full flex-col gap-3" aria-labelledby="import-heading">
      <h2 id="import-heading" className="text-xs uppercase tracking-wide text-secondary">
        Importar rascunhos
      </h2>
      <p className="text-xs text-on-surface-variant">
        Esta ação só cria rascunhos da campanha. Ela não grava o catálogo de referência. Use Importar catálogo em Referências para a planilha oficial.
      </p>

      {!fromWorkbook ? (
        <label className="block text-xs text-on-surface-variant">
          Tipo padrão das linhas — quando não houver coluna Tipo
          <select
            className="input-feudal mt-1 w-full text-xs normal-case"
            value={defaultKind}
            onChange={(e) => setDefaultKind(e.target.value as typeof defaultKind)}
          >
            <option value="equipment">Equipamento</option>
            <option value="consumable">Consumível</option>
            <option value="monster">Monstro</option>
            <option value="npc">NPC</option>
            <option value="archive">Grimório</option>
          </select>
        </label>
      ) : null}

      <FileDropzone
        variant="compact"
        icon="table_view"
        ariaLabel="Selecionar planilha Excel ou CSV"
        label={fileName ? `Planilha carregada: ${fileName} — ${rows.length} linhas` : 'Carregar planilha .xlsx ou .csv'}
        hint="Padrão inteligente — entra o que é novo, atualiza o que mudou e mantém intacto o que não mudou"
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onFilesSelected={(files) => {
          const file = files[0]
          if (file) void handleFileLoad(file)
        }}
      />

      <label className="block space-y-1 text-xs text-on-surface-variant">
        <span>Modo de importação</span>
        <select
          aria-label="Modo de importação de rascunhos"
          className="input-feudal w-full text-xs normal-case"
          value={importMode}
          disabled={importMutation.isPending}
          onChange={(e) => {
            setImportMode(e.target.value as 'update' | 'complement' | 'sync')
            setPreview(null)
          }}
        >
          <option value="update">Atualizar novos e alterados (padrão — sem duplicar nem apagar antigos)</option>
          <option value="complement">Somente preencher campos vazios (não sobrescreve descrições existentes)</option>
          <option value="sync">Sincronizar e remover itens ausentes desta planilha</option>
        </select>
        <span className="block text-[11px] text-on-surface-variant/85">
          {importMode === 'update'
            ? 'Preserva imagens enviadas, estoque e itens idênticos; atualiza apenas registros com descrição ou dados alterados na nova planilha.'
            : importMode === 'complement'
              ? 'Cria itens novos e preenche somente campos vazios sem alterar textos já salvos.'
              : 'Atualiza novos e alterados e retira itens ausentes desta planilha.'}
        </span>
      </label>

      {columns.length > 0 && !fromWorkbook ? (
        <div className="space-y-2 rounded border border-outline-variant/35 bg-surface-container-low/40 p-3">
          <p className="text-[11px] font-semibold uppercase text-secondary">Associação visual de colunas</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {columns.slice(0, 10).map((col) => (
              <label key={col} className="text-[11px] text-on-surface-variant">
                Coluna &ldquo;{col}&rdquo;
                <select
                  className="input-feudal mt-1 w-full py-1 pl-2 text-xs normal-case"
                  value={columnMapping[col] ?? ''}
                  onChange={(e) => {
                    setColumnMapping((prev) => ({ ...prev, [col]: e.target.value }))
                    setPreview(null)
                  }}
                >
                  <option value="">Ignorar ou automático</option>
                  {TARGET_FIELDS.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      ) : null}

      {preview ? (
        <div className="rounded border border-white/10 p-3 text-sm" role="status">
          <p>
            Prévia: {preview.create} novos · {preview.completed ?? 0}{' '}
            {importMode === 'complement' ? 'completados' : 'atualizados'} ·{' '}
            {preview.kept ?? preview.duplicate} já existentes mantidos
            {preview.removed ? ` · ${preview.removed} removidos` : ''}
            {preview.rejected ? ` · ${preview.rejected} rejeitados` : ''}
          </p>
          {preview.rejections.length ? (
            <ul className="mt-2 max-h-32 overflow-auto text-xs text-primary">
              {preview.rejections.slice(0, 8).map((row) => (
                <li key={`${row.line}-${row.message}`}>
                  Linha {row.line}
                  {row.name ? ` · ${row.name}` : ''}: {row.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap gap-2 pt-2">
        <button
          type="button"
          className="btn-secondary text-xs"
          disabled={rows.length === 0 || importMutation.isPending}
          onClick={() => importMutation.mutate(true)}
        >
          Pré-visualizar
        </button>
        <button
          type="button"
          className="btn-primary text-xs"
          disabled={rows.length === 0 || importMutation.isPending}
          onClick={() => importMutation.mutate(false)}
        >
          {importMutation.isPending ? 'Importando…' : 'Confirmar importação'}
        </button>
      </div>
    </section>
  )
}
