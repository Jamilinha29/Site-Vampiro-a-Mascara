import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseSpreadsheetFile } from '../../lib/spreadsheetParser'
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
  { key: 'kind', label: 'Tipo (npc, monster, equipment, consumable, archive)' },
  { key: 'description', label: 'Descrição' },
  { key: 'shopCategory', label: 'Categoria da loja' },
  { key: 'archiveCategory', label: 'Categoria do glossário' },
  { key: 'rarity', label: 'Raridade' },
  { key: 'priceGold', label: 'Preço em ouro' },
] as const

type Preview = {
  preview: true
  create: number
  duplicate: number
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
  const [preview, setPreview] = useState<Preview | null>(null)

  async function handleFileLoad(file: File) {
    try {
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
      setFileName(file.name)
      setPreview(null)
      push(`${parsedRows.length} linha(s) carregadas de ${file.name}.`, 'success')
    } catch {
      push('Não foi possível ler a planilha. Envie um arquivo .xlsx ou .csv válido.', 'error')
    }
  }

  const importMutation = useMutation({
    mutationFn: async (previewOnly: boolean) => {
      const prepared = rows.map((row) => ({
        kind: defaultKind,
        ...row,
      }))
      const fieldMap: Record<string, string> = { ...DEFAULT_FIELD_MAP }
      for (const [colName, target] of Object.entries(columnMapping)) {
        if (target) fieldMap[colName] = target
      }
      return api.adminImportEntities(prepared, { fieldMap, preview: previewOnly })
    },
    onSuccess: (result, previewOnly) => {
      if (previewOnly && 'preview' in result && result.preview) {
        setPreview(result as Preview)
        push(
          `Prévia: ${result.create} novos, ${result.duplicate} duplicados, ${result.rejected} rejeitados.`,
          'success',
        )
        return
      }
      const imported = 'imported' in result ? result.imported : 0
      const skipped = 'skipped' in result ? result.skipped : 0
      push(`Importados ${imported} itens · ${skipped} ignorados por duplicata.`, 'success')
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      void qc.invalidateQueries({ queryKey: ['admin-shop-levels'] })
      invalidatePlayerPublishedContent(qc)
      setPreview(null)
      setRows([])
      setColumns([])
      setFileName('')
    },
    onError: (error: Error) => push(error.message, 'error'),
  })

  return (
    <section className="admin-form-panel admin-form-panel--compact flex h-full flex-col gap-3" aria-labelledby="import-heading">
      <h2 id="import-heading" className="text-xs uppercase tracking-wide text-secondary">
        Importar catálogo por planilha
      </h2>
      <p className="text-xs text-on-surface-variant">
        Envie uma planilha Excel (.xlsx / .xls) ou CSV e associe as colunas visualmente abaixo.
      </p>

      <label className="block text-xs text-on-surface-variant">
        Tipo padrão das linhas (quando não houver coluna Tipo)
        <select
          className="input-feudal mt-1 w-full text-xs normal-case"
          value={defaultKind}
          onChange={(e) => setDefaultKind(e.target.value as typeof defaultKind)}
        >
          <option value="equipment">Equipamento</option>
          <option value="consumable">Consumível</option>
          <option value="monster">Monstro</option>
          <option value="npc">NPC</option>
          <option value="archive">Glossário / Grimório</option>
        </select>
      </label>

      <FileDropzone
        variant="compact"
        icon="table_view"
        ariaLabel="Selecionar planilha Excel ou CSV"
        label={fileName ? `Planilha carregada: ${fileName} (${rows.length} linhas)` : 'Carregar planilha (.xlsx, .xls ou .csv)'}
        hint="Importação 100% visual com prévia antes de confirmar"
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onFilesSelected={(files) => {
          const file = files[0]
          if (file) void handleFileLoad(file)
        }}
      />

      {columns.length > 0 ? (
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
                  <option value="">Ignorar / automático</option>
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
            Prévia: {preview.create} criar · {preview.duplicate} duplicados · {preview.rejected} rejeitados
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
