import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  api,
  type CoinCode,
  type WorkshopIngredientGroup,
  type WorkshopRecipeItem,
} from '../../services/api'
import { invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import {
  DEFAULT_RARITY_PRODUCTION_MINUTES,
  formatCampaignDurationMinutes,
  normalizeCraftExactKey,
} from '../../lib/valdombraRules'
import { useToast } from '../ui/useToast'

const RARITY_ROWS: Array<{ key: string; label: string }> = [
  { key: 'comum', label: 'Comum' },
  { key: 'incomum', label: 'Incomum' },
  { key: 'raro', label: 'Raro' },
  { key: 'ritualistico', label: 'Ritualístico' },
  { key: 'epico', label: 'Épico' },
]

export function AdminWorkshopRecipesPanel() {
  const qc = useQueryClient()
  const { push } = useToast()
  const [statusFilter, setStatusFilter] = useState<'all' | 'review_required' | 'approved' | 'disabled'>('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['admin-workshop-recipes'],
    queryFn: () => api.adminGetWorkshopRecipes(),
  })

  // Config state
  const [rarityMinsDraft, setRarityMinsDraft] = useState<Record<string, string>>({})
  const [cancelPolicyDraft, setCancelPolicyDraft] = useState<'refund_before_ready' | 'queue_only' | null>(null)

  // Quick-create material form
  const [newMatName, setNewMatName] = useState('')
  const [newMatRarity, setNewMatRarity] = useState('Comum')
  const [newMatWeight, setNewMatWeight] = useState('0.2')

  const recipes = useMemo(() => data?.recipes ?? [], [data?.recipes])
  const materials = useMemo(() => data?.materials ?? [], [data?.materials])
  const crafts = useMemo(() => data?.crafts ?? [], [data?.crafts])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return recipes.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (!q) return true
      return (
        r.outputName.toLowerCase().includes(q) ||
        (r.sourceMaterialsText ?? '').toLowerCase().includes(q) ||
        (r.sourceCraftText ?? '').toLowerCase().includes(q) ||
        r.requiredCrafts.some((c) => c.includes(q))
      )
    })
  }, [recipes, statusFilter, search])

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedId) ?? filtered[0] ?? null,
    [recipes, filtered, selectedId],
  )

  const saveConfig = useMutation({
    mutationFn: () => {
      const nextMins: Record<string, number> = {}
      for (const row of RARITY_ROWS) {
        const raw = rarityMinsDraft[row.key]
        const base =
          data?.config.rarityDurationMinutes[row.key] ?? DEFAULT_RARITY_PRODUCTION_MINUTES[row.key] ?? 30
        const parsed = raw !== undefined && raw.trim() !== '' ? Number(raw) : base
        nextMins[row.key] = Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : base
      }
      return api.adminUpdateWorkshopConfig({
        rarityDurationMinutes: nextMins,
        cancelPolicy: cancelPolicyDraft ?? data?.config.cancelPolicy ?? 'refund_before_ready',
      })
    },
    onSuccess: () => {
      push('Prazos por raridade e política de cancelamento salvos.', 'success')
      void qc.invalidateQueries({ queryKey: ['admin-workshop-recipes'] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const createMaterial = useMutation({
    mutationFn: () =>
      api.adminCreateWorkshopMaterial({
        name: newMatName.trim(),
        rarity: newMatRarity,
        weightKg: Number(newMatWeight) || 0.2,
        publish: true,
      }),
    onSuccess: (res) => {
      setNewMatName('')
      push(`Material "${res.material.name}" cadastrado e disponível para vínculo.`, 'success')
      void qc.invalidateQueries({ queryKey: ['admin-workshop-recipes'] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const reviewPendingCount = recipes.filter((r) => r.status === 'review_required').length

  return (
    <div className="space-y-5">
      <section className="mesa-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg text-on-surface">Prazos base de produção por raridade</h2>
            <p className="text-xs text-on-surface-variant">
              Tempo contado em minutos de mesa ativa (pausa quando a sessão fecha ou entra em descanso). Receitas individuais podem definir prazo próprio.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={saveConfig.isPending || isLoading}
            onClick={() => saveConfig.mutate()}
          >
            {saveConfig.isPending ? 'Salvando…' : 'Salvar prazos base'}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {RARITY_ROWS.map((row) => {
            const currentVal =
              rarityMinsDraft[row.key] ??
              String(data?.config.rarityDurationMinutes[row.key] ?? DEFAULT_RARITY_PRODUCTION_MINUTES[row.key] ?? 30)
            return (
              <label key={row.key} className="block text-xs uppercase text-on-surface-variant">
                {row.label} (min)
                <input
                  type="number"
                  min={1}
                  max={10080}
                  className="input-feudal mt-1"
                  value={currentVal}
                  onChange={(e) =>
                    setRarityMinsDraft((prev) => ({ ...prev, [row.key]: e.target.value }))
                  }
                />
                <span className="mt-0.5 block text-[10px] normal-case text-outline">
                  {formatCampaignDurationMinutes(Math.max(1, Number(currentVal) || 30))}
                </span>
              </label>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t border-outline-variant/30 pt-2.5 text-xs">
          <label className="flex items-center gap-2 text-on-surface-variant">
            Política de cancelamento:
            <select
              className="input-feudal py-1 text-xs normal-case"
              value={cancelPolicyDraft ?? data?.config.cancelPolicy ?? 'refund_before_ready'}
              onChange={(e) => setCancelPolicyDraft(e.target.value as 'refund_before_ready' | 'queue_only')}
            >
              <option value="refund_before_ready">Permitir cancelar antes de ficar pronto (reembolsa insumos e taxa)</option>
              <option value="queue_only">Permitir cancelar somente enquanto em fila</option>
            </select>
          </label>
        </div>
      </section>

      <section className="mesa-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg text-on-surface">
              Revisão de Receitas e Ofícios ({recipes.length})
            </h2>
            <p className="text-xs text-on-surface-variant">
              Receitas com texto livre da planilha ficam em <strong className="text-warning">Revisar receita</strong> ({reviewPendingCount} pendentes) e não consomem nada até vincular insumos reais e aprovar.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `Todas (${recipes.length})`],
                ['review_required', `Revisar (${reviewPendingCount})`],
                ['approved', 'Aprovadas'],
                ['disabled', 'Desativadas'],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                className={statusFilter === st ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
                onClick={() => setStatusFilter(st)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 rounded border border-outline-variant/35 bg-surface-container-low/45 p-3 md:grid-cols-[1fr_auto_auto_auto]">
          <input
            aria-label="Nome do novo material"
            className="input-feudal text-xs normal-case"
            placeholder="Cadastrar material faltante (ex.: Lingote de ferro, Pedra de amolar)…"
            value={newMatName}
            onChange={(e) => setNewMatName(e.target.value)}
          />
          <select
            aria-label="Raridade do novo material"
            className="input-feudal text-xs normal-case"
            value={newMatRarity}
            onChange={(e) => setNewMatRarity(e.target.value)}
          >
            <option value="Comum">Comum</option>
            <option value="Incomum">Incomum</option>
            <option value="Raro">Raro</option>
            <option value="Ritualístico">Ritualístico</option>
            <option value="Épico">Épico</option>
          </select>
          <input
            aria-label="Peso em kg do novo material"
            type="number"
            step="0.1"
            min="0"
            className="input-feudal w-24 text-xs"
            value={newMatWeight}
            onChange={(e) => setNewMatWeight(e.target.value)}
            placeholder="Peso kg"
          />
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={newMatName.trim().length < 2 || createMaterial.isPending}
            onClick={() => createMaterial.mutate()}
          >
            {createMaterial.isPending ? 'Criando…' : '+ Criar material'}
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <div className="space-y-2">
            <input
              aria-label="Buscar receita"
              className="input-feudal w-full text-xs normal-case"
              placeholder="Filtrar por nome, ofício ou material…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {isLoading ? (
              <p className="text-xs text-on-surface-variant">Carregando receitas…</p>
            ) : filtered.length === 0 ? (
              <p className="text-xs text-on-surface-variant">Nenhuma receita encontrada.</p>
            ) : (
              <ul className="max-h-[34rem] space-y-1.5 overflow-y-auto pr-1">
                {filtered.map((recipe) => {
                  const active = selectedRecipe?.id === recipe.id
                  return (
                    <li key={recipe.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(recipe.id)}
                        className={`w-full rounded border px-2.5 py-2 text-left text-xs transition ${
                          active
                            ? 'border-secondary bg-secondary/10 text-on-surface'
                            : 'border-outline-variant/35 bg-surface-container-low/40 text-on-surface-variant hover:border-outline'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate font-serif font-semibold text-on-surface">
                            {recipe.outputName}
                          </span>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0 text-[10px] font-semibold ${
                              recipe.status === 'approved'
                                ? 'bg-success/15 text-success'
                                : recipe.status === 'disabled'
                                  ? 'bg-primary/15 text-primary'
                                  : 'bg-warning/15 text-warning'
                            }`}
                          >
                            {recipe.status === 'approved'
                              ? 'Aprovada'
                              : recipe.status === 'disabled'
                                ? 'Desativada'
                                : 'Revisar'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-on-surface-variant">
                          {recipe.originalRarityLabel} · {recipe.durationPreviewLabel} · {recipe.requiredCrafts.join(', ') || 'sem ofício'}
                        </p>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div>
            {selectedRecipe ? (
              <WorkshopRecipeEditor
                key={`${selectedRecipe.id}:${selectedRecipe.version}`}
                recipe={selectedRecipe}
                materials={materials}
                crafts={crafts}
                onSaved={() => {
                  void qc.invalidateQueries({ queryKey: ['admin-workshop-recipes'] })
                  invalidatePlayerPublishedContent(qc)
                }}
              />
            ) : (
              <p className="rounded border border-outline-variant/35 p-4 text-xs text-on-surface-variant">
                Selecione uma peça na lista ao lado para revisar ou estruturar a receita.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

function WorkshopRecipeEditor({
  recipe,
  materials,
  crafts,
  onSaved,
}: {
  recipe: WorkshopRecipeItem
  materials: Array<{ id: string; name: string; rarity: string; originalRarityLabel?: string }>
  crafts: Array<{ itemKey: string; name: string; groupName: string }>
  onSaved: () => void
}) {
  const { push } = useToast()
  const [craftMode, setCraftMode] = useState<'any' | 'all'>(recipe.craftMode)
  const [requiredCraftsText, setRequiredCraftsText] = useState(recipe.requiredCrafts.join(', '))
  const [masteryLevel, setMasteryLevel] = useState<number>(recipe.requiredMasteryLevel)
  const [groups, setGroups] = useState<WorkshopIngredientGroup[]>(
    recipe.ingredientGroups.length > 0
      ? recipe.ingredientGroups
      : [{ id: 'grp-1', label: 'Insumos obrigatórios', mode: 'all', items: [] }],
  )
  const [toolsText, setToolsText] = useState(recipe.reusableTools.map((t) => t.name).join(', '))
  const [npcFeeAmount, setNpcFeeAmount] = useState(recipe.npcFee ? String(recipe.npcFee.amount) : '')
  const [npcFeeCoin, setNpcFeeCoin] = useState<CoinCode>(recipe.npcFee?.coin ?? 'silver')
  const [durationOverride, setDurationOverride] = useState(
    recipe.durationMinutes != null ? String(recipe.durationMinutes) : '',
  )
  const [difficulty, setDifficulty] = useState(String(recipe.difficulty))
  const [failurePolicy, setFailurePolicy] = useState<'consume_materials' | 'keep_materials'>(recipe.failurePolicy)
  const [allowNpc, setAllowNpc] = useState(recipe.allowedSources.includes('npc'))
  const [allowSelf, setAllowSelf] = useState(recipe.allowedSources.includes('self'))

  const saveMut = useMutation({
    mutationFn: (targetStatus: 'review_required' | 'approved' | 'disabled') => {
      const requiredCrafts = requiredCraftsText
        .split(/[,;]+/)
        .map((c) => normalizeCraftExactKey(c))
        .filter(Boolean)
      const cleanGroups = groups
        .map((g, idx) => ({
          id: g.id || `grp-${idx + 1}`,
          label: g.label?.trim() || undefined,
          mode: g.mode,
          items: g.items.filter((opt) => opt.materialEntityId && opt.quantity > 0),
        }))
        .filter((g) => g.items.length > 0)
      const reusableTools = toolsText
        .split(/[,;\n]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((name) => ({ name }))
      const parsedFee = Math.floor(Number(npcFeeAmount))
      const parsedDur = durationOverride.trim() !== '' ? Math.floor(Number(durationOverride)) : null
      const allowedSources: Array<'npc' | 'self'> = []
      if (allowNpc) allowedSources.push('npc')
      if (allowSelf) allowedSources.push('self')
      return api.adminSaveWorkshopRecipe({
        id: recipe.id,
        outputEntityId: recipe.outputEntityId,
        craftMode,
        requiredCrafts,
        requiredMasteryLevel: masteryLevel,
        ingredientGroups: cleanGroups,
        reusableTools,
        status: targetStatus,
        npcFee: Number.isInteger(parsedFee) && parsedFee > 0 ? { coin: npcFeeCoin, amount: parsedFee } : null,
        durationMinutes: parsedDur && parsedDur > 0 ? parsedDur : null,
        difficulty: Math.max(0, Math.min(30, Math.floor(Number(difficulty) || 10))),
        failurePolicy,
        allowedSources: allowedSources.length > 0 ? allowedSources : ['npc', 'self'],
      })
    },
    onSuccess: (res) => {
      push(
        res.recipe.status === 'approved'
          ? `Receita de ${res.recipe.outputName} aprovada (v${res.recipe.version}).`
          : `Receita de ${res.recipe.outputName} salva como ${res.recipe.status}.`,
        'success',
      )
      onSaved()
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  function addIngredientOption(groupIdx: number) {
    const firstMat = materials[0]
    if (!firstMat) return
    setGroups((prev) =>
      prev.map((g, idx) =>
        idx === groupIdx
          ? {
              ...g,
              items: [
                ...g.items,
                { materialEntityId: firstMat.id, materialName: firstMat.name, quantity: 1 },
              ],
            }
          : g,
      ),
    )
  }

  return (
    <div className="space-y-3 rounded-lg border border-outline-variant/45 bg-surface-container-low/50 p-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-outline-variant/30 pb-2.5">
        <div>
          <h3 className="font-serif text-base text-on-surface">{recipe.outputName}</h3>
          <p className="text-[11px] text-on-surface-variant">
            Raridade: <strong className="text-secondary">{recipe.originalRarityLabel}</strong> · Versão atual: v{recipe.version} · Prazo efetivo: {recipe.durationPreviewLabel}
          </p>
        </div>
        <span
          className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
            recipe.status === 'approved'
              ? 'border-success/50 bg-success/10 text-success'
              : recipe.status === 'disabled'
                ? 'border-primary/50 bg-primary/10 text-primary'
                : 'border-warning/60 bg-warning/15 text-warning'
          }`}
        >
          {recipe.status === 'approved'
            ? 'Aprovada'
            : recipe.status === 'disabled'
              ? 'Desativada'
              : 'Revisar receita'}
        </span>
      </div>

      {recipe.sourceMaterialsText || recipe.sourceCraftText ? (
        <div className="rounded border border-warning/40 bg-warning/10 p-2.5 text-[11px]">
          <p className="font-semibold text-warning">Texto original importado da planilha:</p>
          {recipe.sourceCraftText ? <p className="text-on-surface">Ofício origem: {recipe.sourceCraftText}</p> : null}
          {recipe.sourceMaterialsText ? <p className="text-on-surface">Materiais texto livre: {recipe.sourceMaterialsText}</p> : null}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-3">
        <label className="block text-xs uppercase text-on-surface-variant">
          Ofícios exatos (vírgula)
          <input
            className="input-feudal mt-1 text-xs normal-case"
            value={requiredCraftsText}
            onChange={(e) => setRequiredCraftsText(e.target.value)}
            placeholder="Ex.: ferreiro ou ferreiro, coureiro"
          />
          {crafts.length > 0 ? (
            <select
              aria-label="Adicionar ofício da lista"
              className="input-feudal mt-1 py-1 text-[11px] normal-case"
              value=""
              onChange={(e) => {
                if (!e.target.value) return
                const current = requiredCraftsText
                  .split(/[,;]+/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                if (!current.includes(e.target.value)) {
                  setRequiredCraftsText([...current, e.target.value].join(', '))
                }
              }}
            >
              <option value="">+ Inserir ofício do compêndio…</option>
              {crafts.map((c) => (
                <option key={c.itemKey} value={c.itemKey}>
                  {c.name} ({c.itemKey})
                </option>
              ))}
            </select>
          ) : null}
        </label>

        <label className="block text-xs uppercase text-on-surface-variant">
          Regra de ofício
          <select
            className="input-feudal mt-1 text-xs normal-case"
            value={craftMode}
            onChange={(e) => setCraftMode(e.target.value as 'any' | 'all')}
          >
            <option value="any">Qualquer um dos ofícios listados</option>
            <option value="all">Exige todos juntos (ofício conjunto)</option>
          </select>
        </label>

        <label className="block text-xs uppercase text-on-surface-variant">
          Maestria mínima (0–5)
          <input
            type="number"
            min={0}
            max={5}
            className="input-feudal mt-1 text-xs"
            value={masteryLevel}
            onChange={(e) => setMasteryLevel(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
          />
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="font-semibold uppercase text-secondary">Grupos de insumos reais (por ID de Material)</p>
          <button
            type="button"
            className="btn-secondary px-2 py-1 text-[11px]"
            onClick={() =>
              setGroups((prev) => [
                ...prev,
                { id: `grp-${prev.length + 1}`, label: 'Alternativa de insumo', mode: 'any', items: [] },
              ])
            }
          >
            + Novo grupo
          </button>
        </div>

        {groups.map((grp, gIdx) => (
          <div key={grp.id} className="space-y-2 rounded border border-outline-variant/35 bg-surface-container-lowest/50 p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                aria-label={`Rótulo do grupo ${gIdx + 1}`}
                className="input-feudal flex-1 py-1 text-xs normal-case"
                value={grp.label ?? ''}
                onChange={(e) =>
                  setGroups((prev) => prev.map((g, i) => (i === gIdx ? { ...g, label: e.target.value } : g)))
                }
                placeholder="Rótulo do grupo"
              />
              <select
                aria-label={`Modo do grupo ${gIdx + 1}`}
                className="input-feudal py-1 text-xs normal-case"
                value={grp.mode}
                onChange={(e) =>
                  setGroups((prev) =>
                    prev.map((g, i) => (i === gIdx ? { ...g, mode: e.target.value as 'all' | 'any' } : g)),
                  )
                }
              >
                <option value="all">Todos obrigatórios (E)</option>
                <option value="any">Alternativa equivalente (OU)</option>
              </select>
              <button
                type="button"
                className="btn-secondary px-2 py-1 text-[11px]"
                disabled={materials.length === 0}
                onClick={() => addIngredientOption(gIdx)}
              >
                + Material
              </button>
              {groups.length > 1 ? (
                <button
                  type="button"
                  className="btn-ghost-danger px-2 py-1 text-[11px]"
                  onClick={() => setGroups((prev) => prev.filter((_, i) => i !== gIdx))}
                >
                  Remover grupo
                </button>
              ) : null}
            </div>

            {grp.items.length === 0 ? (
              <p className="text-[11px] text-on-surface-variant">
                Nenhum material vinculado neste grupo. Clique em "+ Material".
              </p>
            ) : (
              <ul className="space-y-1.5">
                {grp.items.map((opt, oIdx) => (
                  <li key={`${opt.materialEntityId}-${oIdx}`} className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Material ${oIdx + 1} do grupo ${gIdx + 1}`}
                      className="input-feudal flex-1 py-1 text-xs normal-case"
                      value={opt.materialEntityId}
                      onChange={(e) => {
                        const found = materials.find((m) => m.id === e.target.value)
                        setGroups((prev) =>
                          prev.map((g, i) =>
                            i === gIdx
                              ? {
                                  ...g,
                                  items: g.items.map((item, j) =>
                                    j === oIdx
                                      ? {
                                          ...item,
                                          materialEntityId: e.target.value,
                                          materialName: found?.name ?? item.materialName,
                                        }
                                      : item,
                                  ),
                                }
                              : g,
                          ),
                        )
                      }}
                    >
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.originalRarityLabel ?? m.rarity})
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label={`Quantidade do material ${oIdx + 1}`}
                      type="number"
                      min={1}
                      max={999}
                      className="input-feudal w-20 py-1 text-xs"
                      value={opt.quantity}
                      onChange={(e) => {
                        const q = Math.max(1, Math.floor(Number(e.target.value) || 1))
                        setGroups((prev) =>
                          prev.map((g, i) =>
                            i === gIdx
                              ? {
                                  ...g,
                                  items: g.items.map((item, j) => (j === oIdx ? { ...item, quantity: q } : item)),
                                }
                              : g,
                          ),
                        )
                      }}
                    />
                    <button
                      type="button"
                      className="btn-ghost-danger px-2 py-1 text-[11px]"
                      onClick={() =>
                        setGroups((prev) =>
                          prev.map((g, i) =>
                            i === gIdx ? { ...g, items: g.items.filter((_, j) => j !== oIdx) } : g,
                          ),
                        )
                      }
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <label className="block text-xs uppercase text-on-surface-variant">
          Ferramentas reutilizáveis (vírgula)
          <input
            className="input-feudal mt-1 text-xs normal-case"
            value={toolsText}
            onChange={(e) => setToolsText(e.target.value)}
            placeholder="Ex.: Martelo de ferreiro, Bigorna"
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Taxa de serviço NPC (opcional)
          <div className="mt-1 flex gap-1.5">
            <input
              type="number"
              min={0}
              className="input-feudal w-20 text-xs"
              value={npcFeeAmount}
              onChange={(e) => setNpcFeeAmount(e.target.value)}
              placeholder="0"
            />
            <select
              className="input-feudal flex-1 text-xs normal-case"
              value={npcFeeCoin}
              onChange={(e) => setNpcFeeCoin(e.target.value as CoinCode)}
            >
              <option value="copper">Bronze</option>
              <option value="silver">Prata</option>
              <option value="gold">Ouro</option>
            </select>
          </div>
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Prazo próprio em min (vazio = raridade)
          <input
            type="number"
            min={1}
            className="input-feudal mt-1 text-xs"
            value={durationOverride}
            onChange={(e) => setDurationOverride(e.target.value)}
            placeholder={`Padrão: ${recipe.effectiveDurationMinutes} min`}
          />
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <label className="block text-xs uppercase text-on-surface-variant">
          CD do teste (oficina própria)
          <input
            type="number"
            min={0}
            max={30}
            className="input-feudal mt-1 text-xs"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Em caso de falha
          <select
            className="input-feudal mt-1 text-xs normal-case"
            value={failurePolicy}
            onChange={(e) => setFailurePolicy(e.target.value as 'consume_materials' | 'keep_materials')}
          >
            <option value="consume_materials">Consome insumos reservados</option>
            <option value="keep_materials">Devolve insumos reservados</option>
          </select>
        </label>
        <div className="flex flex-col justify-end gap-1.5 text-xs">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allowNpc} onChange={(e) => setAllowNpc(e.target.checked)} />
            <span>Permitir encomenda em NPC</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allowSelf} onChange={(e) => setAllowSelf(e.target.checked)} />
            <span>Permitir oficina própria</span>
          </label>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-outline-variant/30 pt-3">
        <button
          type="button"
          className="btn-primary text-xs"
          disabled={saveMut.isPending}
          onClick={() => saveMut.mutate('approved')}
        >
          {saveMut.isPending ? 'Salvando…' : 'Salvar e Aprovar receita'}
        </button>
        <button
          type="button"
          className="btn-secondary text-xs"
          disabled={saveMut.isPending}
          onClick={() => saveMut.mutate('review_required')}
        >
          Manter em Revisão
        </button>
        <button
          type="button"
          className="btn-ghost-danger text-xs"
          disabled={saveMut.isPending}
          onClick={() => saveMut.mutate('disabled')}
        >
          Desativar receita
        </button>
      </div>
    </div>
  )
}
