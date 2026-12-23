import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  api,
  ApiError,
  type CoinCode,
  type WorkshopNpcOption,
  type WorkshopOrderStatus,
  type WorkshopOrderView,
  type WorkshopRecipeItem,
} from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import {
  canAffordCoinPrice,
  findExactCraftSpecialization,
  formatCampaignDurationMinutes,
  getWorkshopShortcutMeta,
  normalizeCraftExactKey,
} from '../../lib/valdombraRules'
import type { CraftSpecializationSelection, ProfileCharacterSummary } from '../../types/profile'
import { useToast } from '../ui/useToast'
import { CraftWorkbenchPanel } from '../characters/CraftWorkbenchPanel'

const COIN_LABELS: Record<CoinCode, string> = {
  gold: 'ouro',
  silver: 'prata',
  copper: 'bronze',
}

const ORDER_STATUS_META: Record<WorkshopOrderStatus, { label: string; tone: string }> = {
  queued: { label: 'Em fila', tone: 'border-outline-variant/50 text-on-surface-variant' },
  in_progress: { label: 'Em produção', tone: 'border-secondary/60 bg-secondary/10 text-secondary' },
  paused: { label: 'Pausado', tone: 'border-warning/60 bg-warning/10 text-warning' },
  ready: { label: 'Pronto', tone: 'border-success/60 bg-success/15 text-success' },
  delivered: { label: 'Entregue', tone: 'border-outline-variant/40 text-on-surface-variant' },
  cancelled: { label: 'Cancelado', tone: 'border-primary/50 bg-primary/10 text-primary' },
}

function formatFeeLabel(fee: { coin: CoinCode; amount: number } | null | undefined): string {
  if (!fee || fee.amount <= 0) return 'Sem taxa extra (somente insumos)'
  return `${fee.amount} ${COIN_LABELS[fee.coin]}`
}

function formatShopPrice(price?: { gold: number; silver: number; copper: number }): string {
  if (!price) return '—'
  const parts = [
    price.gold > 0 ? `${price.gold} ouro` : null,
    price.silver > 0 ? `${price.silver} prata` : null,
    price.copper > 0 ? `${price.copper} bronze` : null,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' + ') : 'Sem preço pronto'
}

export type WorkshopRecipesViewProps = {
  sessionId: string
  character?: ProfileCharacterSummary
  mode: 'commission' | 'self'
  craftKey?: string
  activeSpec?: CraftSpecializationSelection | null
  recipes: WorkshopRecipeItem[]
  npcs?: WorkshopNpcOption[]
  isLive: boolean
  restMode?: boolean
  onOrderCreated?: (order: WorkshopOrderView) => void
  onOpenOrders?: () => void
}

export function WorkshopRecipesView({
  sessionId,
  character,
  mode,
  craftKey,
  activeSpec,
  recipes,
  npcs = [],
  isLive,
  restMode = false,
  onOrderCreated,
  onOpenOrders,
}: WorkshopRecipesViewProps) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [query, setQuery] = useState('')
  const [selectedNpcId, setSelectedNpcId] = useState<string>('')
  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null)
  const [alternativesByRecipe, setAlternativesByRecipe] = useState<Record<string, Record<string, string>>>({})
  const opRef = useRef<{ key: string; operationId: string } | null>(null)

  const { data: wallet } = useQuery({
    queryKey: ['wallet', 'active'],
    queryFn: () => api.getActiveWallet(),
  })

  const activeNpc = useMemo(() => {
    if (npcs.length === 0) return null
    const chosen = npcs.find((n) => n.id === selectedNpcId)
    return chosen ?? npcs.find((n) => n.availableInSession) ?? npcs[0] ?? null
  }, [npcs, selectedNpcId])

  const filteredRecipes = useMemo(() => {
    const q = query.trim().toLowerCase()
    return recipes.filter((r) => {
      if (mode === 'commission' && !r.allowedSources.includes('npc')) return false
      if (mode === 'self' && !r.allowedSources.includes('self')) return false
      if (craftKey) {
        const normCraft = normalizeCraftExactKey(craftKey)
        if (!r.requiredCrafts.includes(normCraft)) return false
      }
      if (!q) return true
      return (
        r.outputName.toLowerCase().includes(q) ||
        (r.outputType ?? '').toLowerCase().includes(q) ||
        (r.originalRarityLabel ?? '').toLowerCase().includes(q)
      )
    })
  }, [recipes, mode, craftKey, query])

  const createOrder = useMutation({
    mutationFn: (recipe: WorkshopRecipeItem) => {
      if (!character) throw new Error('Selecione um personagem sentado na mesa.')
      const opKey = `${recipe.id}:${mode}:${activeNpc?.id ?? 'self'}`
      if (!opRef.current || opRef.current.key !== opKey) {
        opRef.current = { key: opKey, operationId: crypto.randomUUID() }
      }
      return api.createWorkshopOrder(sessionId, {
        characterId: character.id,
        recipeId: recipe.id,
        artisanType: mode === 'commission' ? 'npc' : 'self',
        artisanNpcId: mode === 'commission' ? activeNpc?.id : undefined,
        craftKey: craftKey || recipe.requiredCrafts[0],
        selectedAlternatives: alternativesByRecipe[recipe.id],
        operationId: opRef.current.operationId,
      })
    },
    onSuccess: (res) => {
      opRef.current = null
      push(
        res.order.artisanType === 'npc'
          ? `Encomenda de ${res.order.recipeSnapshot.outputName} registrada com ${res.order.artisanName}.`
          : `Produção de ${res.order.recipeSnapshot.outputName} iniciada na sua oficina.`,
        'success',
      )
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
      void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
      void qc.invalidateQueries({ queryKey: ['admin-workshop-orders', sessionId] })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
      onOrderCreated?.(res.order)
    },
    onError: (e: Error) => {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        opRef.current = null
      }
      push(e.message, 'error')
    },
  })

  const effectiveSpec =
    activeSpec ?? (craftKey ? findExactCraftSpecialization(character?.identity, craftKey) : null)

  return (
    <div className="space-y-3">
      {mode === 'commission' ? (
        <div className="rounded-lg border border-outline-variant/40 bg-surface-container-low/50 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-on-surface">Encomendar em NPC artesão</p>
              <p className="text-[11px] text-on-surface-variant">
                Materiais saem da sua bolsa na hora e ficam reservados; taxa de serviço é cobrada separada do preço pronto.
              </p>
            </div>
            {npcs.length > 0 ? (
              <label className="flex items-center gap-2 text-[11px] uppercase text-on-surface-variant">
                Artesão:
                <select
                  aria-label="Selecionar NPC artesão"
                  className="input-feudal w-auto py-1 pl-2 text-xs normal-case"
                  value={activeNpc?.id ?? ''}
                  onChange={(e) => setSelectedNpcId(e.target.value)}
                >
                  {npcs.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                      {n.fee ? ` (${n.fee.amount} ${COIN_LABELS[n.fee.coin]})` : ' (sem taxa extra)'}
                      {!n.availableInSession ? ' — fora de cena' : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="rounded border border-warning/50 bg-warning/10 px-2 py-1 text-[11px] text-warning">
                Nenhum NPC artesão habilitado para este ofício
              </span>
            )}
          </div>
          {activeNpc ? (
            <p className="mt-1.5 text-[11px] text-secondary">
              {activeNpc.name}
              {activeNpc.location ? ` · ${activeNpc.location}` : ''} · Taxa base: {formatFeeLabel(activeNpc.fee)}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="rounded-lg border border-secondary/40 bg-secondary/5 p-3 text-xs">
          <p className="font-semibold text-secondary">
            Oficina pessoal · {effectiveSpec?.craftName ?? (craftKey ? getWorkshopShortcutMeta(craftKey).workshopTitle : 'Ofício')}
          </p>
          <p className="mt-0.5 text-[11px] text-on-surface-variant">
            Nível de especialização: <strong className="text-on-surface">{effectiveSpec?.specialtyLevel ?? 0}</strong> ·
            Pontos de conhecimento: <strong className="text-on-surface">{effectiveSpec?.knowledgePoints ?? 0}</strong> ·
            A produção própria não cobra taxa de NPC e valida somente a maestria deste ofício.
          </p>
        </div>
      )}

      {restMode ? (
        <p className="rounded border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
          Mesa em modo descanso — o relógio de produção permanece pausado até a retomada.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          aria-label="Filtrar receitas da oficina"
          className="input-feudal min-w-[12rem] flex-1 py-1.5 text-xs normal-case"
          placeholder="Buscar peça, tipo ou raridade…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {onOpenOrders ? (
          <button type="button" className="btn-secondary text-xs" onClick={onOpenOrders}>
            Ver pedidos em andamento
          </button>
        ) : null}
      </div>

      {filteredRecipes.length === 0 ? (
        <p className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-4 text-xs text-on-surface-variant">
          Nenhuma receita disponível para este filtro.
        </p>
      ) : (
        <ul className="space-y-3">
          {filteredRecipes.map((recipe) => {
            const isReviewRequired = recipe.status !== 'approved'
            const effectiveFee = mode === 'commission' ? (recipe.npcFee ?? activeNpc?.fee ?? null) : null
            const canAffordFee =
              !effectiveFee ||
              canAffordCoinPrice(
                { gold: wallet?.gold ?? 0, silver: wallet?.silver ?? 0, bronze: wallet?.copper ?? 0 },
                {
                  gold: effectiveFee.coin === 'gold' ? effectiveFee.amount : 0,
                  silver: effectiveFee.coin === 'silver' ? effectiveFee.amount : 0,
                  bronze: effectiveFee.coin === 'copper' ? effectiveFee.amount : 0,
                },
              )

            // Valida maestria separadamente por ofício no modo pessoal
            let masteryBlockedReason: string | null = null
            if (mode === 'self') {
              const required = recipe.requiredCrafts
              const specs = required.map((k) => ({
                key: k,
                spec: findExactCraftSpecialization(character?.identity, k),
              }))
              if (recipe.craftMode === 'all') {
                const missing = specs.filter((s) => !s.spec)
                if (missing.length > 0) {
                  masteryBlockedReason = `Exige ofício conjunto: ${missing.map((m) => m.key).join(' e ')}`
                } else {
                  const low = specs.find((s) => (s.spec?.specialtyLevel ?? 0) < recipe.requiredMasteryLevel)
                  if (low) {
                    masteryBlockedReason = `Exige nível ${recipe.requiredMasteryLevel} em ${low.spec?.craftName ?? low.key}`
                  }
                }
              } else {
                const chosenSpec =
                  (craftKey ? findExactCraftSpecialization(character?.identity, craftKey) : null) ??
                  specs.find((s) => s.spec)?.spec ??
                  null
                if (!chosenSpec || !required.includes(normalizeCraftExactKey(chosenSpec.craftKey))) {
                  masteryBlockedReason = `Exige o ofício exato: ${required.join(' ou ')}`
                } else if ((chosenSpec.specialtyLevel ?? 0) < recipe.requiredMasteryLevel) {
                  masteryBlockedReason = `Exige nível ${recipe.requiredMasteryLevel} em ${chosenSpec.craftName} (atual: ${chosenSpec.specialtyLevel ?? 0})`
                }
              }
            }

            const missingTools = recipe.availability?.missingTools ?? []
            const missingMaterials = recipe.availability ? !recipe.availability.ready : false
            const npcUnavailable = mode === 'commission' && (!activeNpc || !activeNpc.availableInSession)

            let lockReason: string | null = null
            if (!isLive) lockReason = 'Disponível apenas em mesa aberta e sentado'
            else if (isReviewRequired) lockReason = 'Revisar receita — aguardando vínculo de insumos pelo narrador'
            else if (npcUnavailable) lockReason = 'NPC artesão indisponível nesta sessão'
            else if (masteryBlockedReason) lockReason = masteryBlockedReason
            else if (missingTools.length > 0) lockReason = `Falta ferramenta: ${missingTools.join(', ')}`
            else if (missingMaterials) lockReason = 'Faltam insumos disponíveis na bolsa'
            else if (!canAffordFee) lockReason = `Saldo insuficiente para taxa (${formatFeeLabel(effectiveFee)})`

            const expanded = expandedRecipeId === recipe.id
            const attrEntries = Object.entries(recipe.outputAttributeMods ?? {}).filter(([, v]) => Number(v) !== 0)

            return (
              <li
                key={recipe.id}
                className="rounded-lg border border-outline-variant/40 bg-surface-container-low/45 p-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 gap-3">
                    {recipe.imageUrl ? (
                      <img
                        src={recipe.imageUrl}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded border border-outline-variant/40 object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-serif text-sm font-semibold text-on-surface">{recipe.outputName}</p>
                        <span className="rounded border border-secondary/45 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-medium text-secondary">
                          {recipe.originalRarityLabel}
                        </span>
                        {recipe.outputType ? (
                          <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] text-on-surface-variant">
                            {recipe.outputType}
                          </span>
                        ) : null}
                        {isReviewRequired ? (
                          <span className="rounded border border-warning/60 bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                            Revisar receita
                          </span>
                        ) : null}
                      </div>
                      {recipe.outputDescription ? (
                        <p className="line-clamp-2 text-[11px] text-on-surface-variant">{recipe.outputDescription}</p>
                      ) : null}
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-on-surface-variant">
                        <span>Prazo: <strong className="text-on-surface">{recipe.durationPreviewLabel}</strong></span>
                        <span>Peso: {recipe.outputWeightKg ?? 0.5} kg</span>
                        {recipe.outputDurabilityMax != null ? <span>Durab.: {recipe.outputDurabilityMax}</span> : null}
                        <span>
                          Ofício: {recipe.requiredCrafts.join(recipe.craftMode === 'all' ? ' + ' : ' / ')}
                          {recipe.requiredMasteryLevel > 0 ? ` (Nv ${recipe.requiredMasteryLevel})` : ''}
                        </span>
                        {mode === 'commission' ? (
                          <span>
                            Taxa de serviço: <strong className="text-secondary">{formatFeeLabel(effectiveFee)}</strong>
                            <span className="ml-1 text-outline">(pronto na banca: {formatShopPrice(recipe.outputPrice)})</span>
                          </span>
                        ) : (
                          <span>CD {recipe.difficulty}</span>
                        )}
                      </div>
                      {attrEntries.length > 0 ? (
                        <p className="text-[11px] text-success">
                          Atributos: {attrEntries.map(([k, v]) => `${k} ${v > 0 ? `+${v}` : v}`).join(' · ')}
                        </p>
                      ) : null}
                      {recipe.outputRestriction ? (
                        <p className="text-[11px] text-warning">Restrição: {recipe.outputRestriction}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-secondary px-2.5 py-1 text-[11px]"
                      onClick={() => setExpandedRecipeId(expanded ? null : recipe.id)}
                    >
                      {expanded ? 'Ocultar materiais' : 'Ver materiais'}
                    </button>
                    <button
                      type="button"
                      className="btn-primary px-3 py-1 text-xs"
                      disabled={Boolean(lockReason) || createOrder.isPending}
                      title={lockReason ?? undefined}
                      onClick={() => createOrder.mutate(recipe)}
                    >
                      {createOrder.isPending
                        ? 'Processando…'
                        : mode === 'commission'
                          ? 'Encomendar'
                          : 'Fabricar'}
                    </button>
                  </div>
                </div>

                {lockReason ? (
                  <p className="mt-2 rounded border border-outline-variant/35 bg-surface-container-lowest/50 px-2.5 py-1 text-[11px] text-warning">
                    {lockReason}
                  </p>
                ) : null}

                {expanded ? (
                  <div className="mt-2.5 space-y-2 border-t border-outline-variant/30 pt-2.5">
                    {recipe.reusableTools.length > 0 ? (
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-secondary">Ferramentas reutilizáveis (não consumidas)</p>
                        <ul className="mt-1 flex flex-wrap gap-1.5">
                          {recipe.reusableTools.map((tool, idx) => {
                            const isMissing = missingTools.includes(tool.name)
                            return (
                              <li
                                key={`${tool.name}-${idx}`}
                                className={`rounded border px-2 py-0.5 text-[11px] ${
                                  isMissing
                                    ? 'border-primary/50 bg-primary/10 text-primary'
                                    : 'border-success/45 bg-success/10 text-success'
                                }`}
                              >
                                {tool.name} {isMissing ? '(ausente)' : '(na bolsa)'}
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    ) : null}

                    {recipe.status !== 'approved' && recipe.sourceMaterialsText ? (
                      <p className="text-[11px] text-on-surface-variant">
                        Texto original da planilha: <em>{recipe.sourceMaterialsText}</em>
                      </p>
                    ) : null}

                    {(recipe.availability?.groups ?? []).map((group) => {
                      const selectedAlt = alternativesByRecipe[recipe.id]?.[group.groupId] ?? group.options[0]?.materialEntityId ?? ''
                      return (
                        <div key={group.groupId} className="rounded border border-outline-variant/30 bg-surface-container-lowest/40 p-2">
                          <p className="text-[10px] font-semibold uppercase text-secondary">
                            {group.label || (group.mode === 'any' ? 'Escolha 1 insumo equivalente' : 'Insumos obrigatórios')}
                          </p>
                          <ul className="mt-1 space-y-1">
                            {group.options.map((opt) => (
                              <li key={opt.materialEntityId} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <label className="flex items-center gap-1.5">
                                  {group.mode === 'any' ? (
                                    <input
                                      type="radio"
                                      name={`alt-${recipe.id}-${group.groupId}`}
                                      checked={selectedAlt === opt.materialEntityId}
                                      onChange={() =>
                                        setAlternativesByRecipe((prev) => ({
                                          ...prev,
                                          [recipe.id]: {
                                            ...(prev[recipe.id] ?? {}),
                                            [group.groupId]: opt.materialEntityId,
                                          },
                                        }))
                                      }
                                    />
                                  ) : null}
                                  <span className="font-medium text-on-surface">
                                    {opt.required}× {opt.materialName}
                                  </span>
                                </label>
                                <span className={opt.missing > 0 ? 'text-primary' : 'text-success'}>
                                  Bolsa: {opt.inBag} · Reservado: {opt.reserved} · Livre: {opt.available}
                                  {opt.missing > 0 ? ` · Faltam ${opt.missing}` : ' · OK'}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )
                    })}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function WorkshopOrdersList({
  sessionId,
  characterId,
  orders,
  isLive,
}: {
  sessionId: string
  characterId?: string
  orders: WorkshopOrderView[]
  isLive: boolean
}) {
  const qc = useQueryClient()
  const { push } = useToast()

  const cancelMut = useMutation({
    mutationFn: (orderId: string) => {
      if (!characterId) throw new Error('Personagem não identificado.')
      return api.cancelWorkshopOrder(sessionId, orderId, { characterId })
    },
    onSuccess: (res) => {
      push(`Pedido de ${res.order.recipeSnapshot.outputName} cancelado e insumos liberados.`, 'success')
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
      void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
      void qc.invalidateQueries({ queryKey: ['admin-workshop-orders', sessionId] })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const withdrawMut = useMutation({
    mutationFn: (orderId: string) => {
      if (!characterId) throw new Error('Personagem não identificado.')
      return api.withdrawWorkshopOrder(sessionId, orderId, { characterId })
    },
    onSuccess: (res) => {
      if (res.failedCraft) {
        push(`A produção de ${res.order.recipeSnapshot.outputName} falhou no teste de ofício.`, 'error')
      } else {
        push(`${res.order.recipeSnapshot.outputName} retirado e adicionado à bolsa.`, 'success')
      }
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
      void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
      void qc.invalidateQueries({ queryKey: ['admin-workshop-orders', sessionId] })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  if (orders.length === 0) {
    return (
      <p className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-4 text-xs text-on-surface-variant">
        Nenhum pedido ou encomenda registrada nesta campanha.
      </p>
    )
  }

  return (
    <ul className="space-y-3">
      {orders.map((order) => {
        const meta = ORDER_STATUS_META[order.status]
        return (
          <li
            key={order.id}
            className="space-y-2 rounded-lg border border-outline-variant/40 bg-surface-container-low/50 p-3 text-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-serif text-sm font-semibold text-on-surface">
                    {order.recipeSnapshot.outputName}
                  </p>
                  <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] text-secondary">
                    {order.recipeSnapshot.originalRarityLabel}
                  </span>
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.tone}`}>
                    {meta.label}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  {order.artisanType === 'npc' ? `NPC: ${order.artisanName}` : `Oficina própria (${order.craftKey})`} ·
                  Receita v{order.recipeVersion} ·
                  Prazo total: {formatCampaignDurationMinutes(order.durationMinutes)}
                  {order.reservedFee ? ` · Taxa: ${order.reservedFee.amount} ${COIN_LABELS[order.reservedFee.coin]}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {order.canWithdraw ? (
                  <button
                    type="button"
                    className="btn-primary px-3 py-1 text-xs"
                    disabled={!isLive || withdrawMut.isPending}
                    onClick={() => withdrawMut.mutate(order.id)}
                  >
                    {withdrawMut.isPending ? 'Retirando…' : 'Retirar'}
                  </button>
                ) : null}
                {order.canCancel ? (
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-xs"
                    disabled={!isLive || cancelMut.isPending}
                    onClick={() => cancelMut.mutate(order.id)}
                  >
                    Cancelar
                  </button>
                ) : null}
              </div>
            </div>

            {order.status === 'in_progress' || order.status === 'paused' || order.status === 'queued' ? (
              <div className="space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-highest">
                  <div
                    className="h-full bg-secondary transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, order.progressPercent))}%` }}
                  />
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  {order.status === 'paused'
                    ? `Pausado${order.pausedReason ? ` (${order.pausedReason})` : ''} · `
                    : ''}
                  Restante em mesa ativa: {formatCampaignDurationMinutes(order.remainingMinutes)} ({order.progressPercent}%)
                </p>
              </div>
            ) : null}

            {order.reservedMaterials.length > 0 ? (
              <p className="text-[11px] text-on-surface-variant">
                Insumos {order.materialsConsumed ? 'consumidos' : order.status === 'cancelled' ? 'devolvidos' : 'reservados'}:{' '}
                {order.reservedMaterials.map((m) => `${m.quantity}× ${m.materialName}`).join(', ')}
              </p>
            ) : null}

            {order.rollOutcome ? (
              <p className={`text-[11px] ${order.rollOutcome.succeeded ? 'text-success' : 'text-primary'}`}>
                Teste de ofício: d20({order.rollOutcome.d20}) + atr({order.rollOutcome.attribute}) + apt({order.rollOutcome.aptitude}) + esp({order.rollOutcome.specialtyBonus}) = {order.rollOutcome.total} vs CD {order.rollOutcome.difficulty} ({order.rollOutcome.succeeded ? 'Sucesso' : 'Falha'})
              </p>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

export function WorkshopRepairView({
  sessionId,
  character,
  onCharacterUpdated,
}: {
  sessionId: string
  character?: ProfileCharacterSummary
  onCharacterUpdated?: (updated: ProfileCharacterSummary) => void
}) {
  if (!character) {
    return <p className="text-xs text-on-surface-variant">Selecione um personagem para reparar equipamentos.</p>
  }
  const damagedItems = (character.inventory ?? []).filter(
    (item) =>
      item.status === 'broken' ||
      (item.durability && item.durability.current < item.durability.max),
  )

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-outline-variant/40 bg-surface-container-low/50 p-3 text-xs">
        <p className="font-semibold text-on-surface">Equipamentos danificados na bolsa ({damagedItems.length})</p>
        {damagedItems.length === 0 ? (
          <p className="mt-1 text-[11px] text-on-surface-variant">
            Nenhum item com durabilidade reduzida ou quebrado no momento.
          </p>
        ) : (
          <ul className="mt-2 space-y-1">
            {damagedItems.map((item) => (
              <li key={item.id} className="flex items-center justify-between rounded border border-outline-variant/30 px-2.5 py-1.5">
                <span className="font-medium text-on-surface">{item.name}</span>
                <span className="text-[11px] text-warning">
                  {item.status === 'broken'
                    ? 'Quebrado'
                    : item.durability
                      ? `Durabilidade ${item.durability.current}/${item.durability.max}`
                      : 'Danificado'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <CraftWorkbenchPanel
        character={character}
        sessionId={sessionId}
        onCharacterUpdated={(updated) => onCharacterUpdated?.(updated)}
      />
    </div>
  )
}

/** Painel completo para os atalhos personalizados de Ofícios (Laboratório, Herbário, Cozinha, Ateliê, Oficina, Ferraria). */
export function WorkshopShortcutPanel({
  sessionId,
  craftKey,
  character,
  isLive,
  restMode,
  onCharacterUpdated,
}: {
  sessionId: string
  craftKey: string
  character?: ProfileCharacterSummary
  isLive: boolean
  restMode?: boolean
  onCharacterUpdated?: (updated: ProfileCharacterSummary) => void
}) {
  const [subTab, setSubTab] = useState<'fabricar' | 'pedidos' | 'reparar'>('fabricar')
  const meta = getWorkshopShortcutMeta(craftKey)
  const { data, isLoading } = useQuery({
    queryKey: ['workshops', sessionId, craftKey, character?.id],
    queryFn: () => api.getWorkshops(sessionId, { craftKey, characterId: character?.id }),
    refetchInterval: isLive ? 15_000 : false,
    refetchIntervalInBackground: false,
  })

  const craftOrders = useMemo(
    () => (data?.orders ?? []).filter((o) => normalizeCraftExactKey(o.craftKey) === normalizeCraftExactKey(craftKey)),
    [data?.orders, craftKey],
  )
  const readyCount = craftOrders.filter((o) => o.status === 'ready').length

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-secondary/40 bg-surface-container-low p-3.5">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-lg text-secondary" aria-hidden="true">{meta.icon}</span>
          <div>
            <h3 className="font-serif text-base text-on-surface">{meta.workshopTitle}</h3>
            <p className="text-xs text-on-surface-variant">
              {data?.activeSpec
                ? `${data.activeSpec.craftName} · Nível ${data.activeSpec.specialtyLevel ?? 0} · Conhecimento ${data.activeSpec.knowledgePoints ?? 0}`
                : 'Acesso validado somente para detentores deste ofício exato.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className={subTab === 'fabricar' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
            onClick={() => setSubTab('fabricar')}
          >
            Fabricar
          </button>
          <button
            type="button"
            className={subTab === 'pedidos' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
            onClick={() => setSubTab('pedidos')}
          >
            Pedidos{readyCount > 0 ? ` (${readyCount} pronto)` : ''}
          </button>
          <button
            type="button"
            className={subTab === 'reparar' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
            onClick={() => setSubTab('reparar')}
          >
            Reparar
          </button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-on-surface-variant">Abrindo bancada da oficina…</p>
      ) : !data?.hasOwnWorkshopAccess ? (
        <p className="rounded border border-primary/50 bg-primary/10 p-3 text-xs text-primary">
          Este personagem não possui a especialização exata exigida para acessar {meta.workshopTitle}.
        </p>
      ) : subTab === 'fabricar' ? (
        <WorkshopRecipesView
          sessionId={sessionId}
          character={character}
          mode="self"
          craftKey={craftKey}
          activeSpec={data.activeSpec}
          recipes={data.recipes}
          isLive={isLive}
          restMode={restMode}
          onOpenOrders={() => setSubTab('pedidos')}
        />
      ) : subTab === 'pedidos' ? (
        <WorkshopOrdersList
          sessionId={sessionId}
          characterId={character?.id}
          orders={craftOrders}
          isLive={isLive}
        />
      ) : (
        <WorkshopRepairView
          sessionId={sessionId}
          character={character}
          onCharacterUpdated={onCharacterUpdated}
        />
      )}
    </section>
  )
}
