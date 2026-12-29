import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CurrencyVault } from '../../components/domain/CurrencyVault'
import { EmptyState } from '../../components/ui/EmptyState'
import { api } from '../../services/api'
import type { ChronicleEntity } from '../../types/sessionsAndCatalog'
import { playerQueryKeys } from '../../lib/queryKeys'
import {
  canAffordCoinPrice,
  computeQuotedTotalPriceParts,
  evaluateCraftActionPermission,
  matchCharacterCraftForShopItem,
  normalizeCoinsFromTotalBronze,
  subtractCoinsWithChange,
  totalBronzeFromCoins,
  type CoinPricePart,
} from '../../lib/rpgRulesEngine'
import { useToast } from '../../components/ui/useToast'

const PAGE_SIZE = 6

const CATEGORIES = [
  { id: 'gear' as const, label: 'Equipamentos' },
  { id: 'consumables' as const, label: 'Consumíveis' },
  { id: 'food' as const, label: 'Alimentação' },
  { id: 'materials' as const, label: 'Materiais' },
  { id: 'services' as const, label: 'Serviços' },
]

const rarityLabel: Record<string, string> = {
  ancestral: 'Ancestral',
  raro: 'Raro',
  proibido: 'Proibido',
  incomum: 'Incomum',
  comum: 'Comum',
}

const rarityFrameGradient: Record<string, string> = {
  proibido: 'from-[#2e0c14] via-[#1b080d] to-[#0e0b0d]',
  ancestral: 'from-[#2b1f0f] via-[#1a1309] to-[#0e0b0a]',
  raro: 'from-[#22101a] via-[#150b12] to-[#0d0b0d]',
  incomum: 'from-[#10201d] via-[#0c1614] to-[#0b0c0e]',
  comum: 'from-[#1a1816] via-[#12100f] to-[#0b0a0a]',
}

function cleanDisplayText(raw: string): string {
  return raw
    .replace(/\s*\/\s*/g, ' ou ')
    .replace(/[()]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function shopCategoryIcon(item: ChronicleEntity, fallbackCategory?: string): string {
  const cat = item.shopCategory ?? fallbackCategory
  const blob = `${item.name} ${item.equipmentType ?? ''} ${item.classification ?? ''}`.toLowerCase()
  if (cat === 'food' || item.consumableKind === 'food') return 'restaurant'
  if (cat === 'materials' || blob.includes('material') || blob.includes('minério') || blob.includes('planta')) {
    return 'diamond'
  }
  if (cat === 'consumables' || blob.includes('poção') || blob.includes('pocao') || blob.includes('veneno')) {
    return 'science'
  }
  if (item.classification === 'grimoire' || blob.includes('pergaminho') || blob.includes('grimório')) {
    return 'menu_book'
  }
  if (blob.includes('escudo') || blob.includes('armadura') || blob.includes('elmo') || blob.includes('cota')) {
    return 'shield'
  }
  if (cat === 'services') return 'handyman'
  if (item.classification === 'relic' || item.classification === 'amulet') return 'auto_awesome'
  return 'swords'
}

function parseTechnicalChips(item: ChronicleEntity): {
  narrative: string
  specs: Array<{ label: string; value: string }>
} {
  const specs: Array<{ label: string; value: string }> = []
  if (item.roleText) specs.push({ label: 'Função', value: cleanDisplayText(item.roleText) })
  if (item.handsText) specs.push({ label: 'Mãos', value: cleanDisplayText(item.handsText) })
  if (item.sizeText) specs.push({ label: 'Porte', value: cleanDisplayText(item.sizeText) })
  if (item.storageText) specs.push({ label: 'Armazenamento', value: cleanDisplayText(item.storageText) })
  if (item.evolutionText) specs.push({ label: 'Evolução', value: cleanDisplayText(item.evolutionText) })
  if (item.craftName) specs.push({ label: 'Ofício', value: cleanDisplayText(item.craftName) })
  if (item.regionText) specs.push({ label: 'Região', value: cleanDisplayText(item.regionText) })
  if ((item.healHp ?? 0) > 0) specs.push({ label: 'Cura HP', value: `+${Math.trunc(item.healHp!)}` })
  if ((item.healMana ?? 0) > 0) specs.push({ label: 'Cura Mana', value: `+${Math.trunc(item.healMana!)}` })
  if ((item.healBlood ?? 0) > 0) specs.push({ label: 'Cura Sangue', value: `+${Math.trunc(item.healBlood!)}` })

  const desc = cleanDisplayText(item.description || '')
  const knownKeys = ['Função', 'Mãos', 'Porte', 'Armazenamento', 'Evolução', 'Ofício', 'Região', 'Obtenção', 'Aplicação']
  const seen = new Set(specs.map((s) => s.label.toLowerCase()))
  const narrativeParts: string[] = []
  for (const segment of desc.split(/\s*[|·;]\s*/)) {
    const trimmed = segment.trim()
    if (!trimmed) continue
    const match = knownKeys.find((k) => trimmed.toLowerCase().startsWith(`${k.toLowerCase()}:`))
    if (match && !seen.has(match.toLowerCase())) {
      const val = trimmed.slice(match.length + 1).trim()
      if (val) {
        seen.add(match.toLowerCase())
        specs.push({ label: match, value: val })
        continue
      }
    }
    narrativeParts.push(trimmed)
  }

  return {
    narrative: narrativeParts.join(' · ') || desc || 'O narrador ainda não descreveu este item.',
    specs: specs.slice(0, 8),
  }
}

export default function ShopPage() {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('gear')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [qty, setQty] = useState(1)
  const filtersReady = useRef(false)
  const userEditedFilters = useRef(false)
  const qc = useQueryClient()
  const { push } = useToast()

  useEffect(() => {
    let active = true
    void api
      .getSavedFilters()
      .then((saved) => {
        if (!active || userEditedFilters.current) {
          filtersReady.current = true
          return
        }
        if (saved.shopCategory && CATEGORIES.some((c) => c.id === saved.shopCategory)) {
          setCategory(saved.shopCategory as (typeof CATEGORIES)[number]['id'])
        }
        if (typeof saved.shopQuery === 'string') setQuery(saved.shopQuery)
        setPage(1)
        filtersReady.current = true
      })
      .catch(() => {
        filtersReady.current = true
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!filtersReady.current) return
    const timer = window.setTimeout(() => {
      void api
        .saveFilters({ shopCategory: category, shopQuery: query })
        .catch(() => undefined)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [category, query])

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['content-shop', category],
    queryFn: () => api.getShopContent(category),
  })
  const { data: profile } = useQuery({
    queryKey: playerQueryKeys.profile,
    queryFn: () => api.getMeProfile(),
  })

  const seatedOrPrimary =
    profile?.characters.find((c) => c.isActiveInTable) ??
    profile?.characters.find((c) => c.isPrimary) ??
    profile?.characters[0] ??
    null

  const activeSessionId = seatedOrPrimary?.activeTable?.sessionId ?? undefined

  const { data: wallet } = useQuery({
    queryKey: ['wallet', 'active', seatedOrPrimary?.id ?? null],
    queryFn: () => api.getActiveWallet(seatedOrPrimary?.id),
  })

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (i) => i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q),
    )
  }, [items, query])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const selected = selectedId ? (filtered.find((i) => i.id === selectedId) ?? null) : null

  const safeQty = Math.max(1, Math.min(20, Math.floor(qty) || 1))

  const { data: stock, isLoading: stockLoading } = useQuery({
    queryKey: ['shop-stock', selected?.id, seatedOrPrimary?.id ?? null, activeSessionId ?? null, safeQty],
    queryFn: () =>
      api.getShopStock(selected!.id, {
        characterId: seatedOrPrimary?.id,
        sessionId: activeSessionId,
        quantity: safeQty,
      }),
    enabled: !!selected,
  })

  const opRef = useRef<{ entityId: string; quantity: number; operationId: string } | null>(null)

  const buy = useMutation({
    mutationFn: () => {
      if (
        !opRef.current ||
        opRef.current.entityId !== selected!.id ||
        opRef.current.quantity !== safeQty
      ) {
        opRef.current = {
          entityId: selected!.id,
          quantity: safeQty,
          operationId: crypto.randomUUID(),
        }
      }
      return api.buyShopItem({
        entityId: selected!.id,
        characterId: stock?.seatedCharacterId ?? seatedOrPrimary?.id,
        sessionId: stock?.openSessionId ?? activeSessionId,
        quantity: safeQty,
        operationId: opRef.current.operationId,
      })
    },
    onSuccess: (res) => {
      opRef.current = null
      push(`${res.itemName} entrou no inventário.`, 'success')
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: ['shop-stock'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
    },
    onError: (e: Error) => {
      const status = 'status' in e ? Number((e as { status?: number }).status) : 0
      if (status >= 400 && status < 500) {
        opRef.current = null
      }
      push(e.message, 'error')
    },
  })

  const selectedDiscountLocal = useMemo(
    () => (selected ? matchCharacterCraftForShopItem(seatedOrPrimary, selected) : null),
    [seatedOrPrimary, selected],
  )
  const effectiveDiscountPercent =
    stock?.discountPercent !== undefined
      ? stock.discountPercent
      : (selectedDiscountLocal?.discountPercent ?? 0)
  const effectiveDiscountCraftName =
    stock?.discountCraftName !== undefined
      ? stock.discountCraftName
      : (selectedDiscountLocal?.matchedCraftName ?? null)
  const effectiveDiscountBreakdown = useMemo(() => {
    if (effectiveDiscountPercent <= 0) return null
    const npcName =
      stock?.discountSourceNpcName !== undefined
        ? stock.discountSourceNpcName
        : (selectedDiscountLocal?.sourceNpcName ?? null)
    const basePct =
      stock?.discountBasePercent !== undefined && stock.discountBasePercent > 0
        ? stock.discountBasePercent
        : (selectedDiscountLocal?.basePercent ?? 0)
    const affBonus =
      stock?.discountAffinityBonus !== undefined
        ? stock.discountAffinityBonus
        : (selectedDiscountLocal?.affinityBonus ?? 0)
    const masteryBonus =
      stock?.discountMasteryBonus !== undefined
        ? stock.discountMasteryBonus
        : (selectedDiscountLocal?.masteryBonus ?? 0)
    if (!npcName && !basePct) return null
    const parts: string[] = []
    if (basePct > 0) parts.push(`Base ${basePct}%`)
    if (affBonus > 0) parts.push(`Afinidade +${affBonus}%`)
    if (masteryBonus > 0) parts.push(`Maestria +${masteryBonus}%`)
    return `${parts.join(' · ')}${npcName ? ` (${npcName})` : ''}`
  }, [effectiveDiscountPercent, stock, selectedDiscountLocal])

  const totalPriceCoins = useMemo(() => {
    if (!selected) return { gold: 0, silver: 0, bronze: 0 }
    if (
      stock &&
      stock.quotedQuantity === safeQty &&
      (stock.quotedTotalGold !== undefined ||
        stock.quotedTotalSilver !== undefined ||
        stock.quotedTotalCopper !== undefined)
    ) {
      return normalizeCoinsFromTotalBronze(
        totalBronzeFromCoins({
          gold: stock.quotedTotalGold ?? 0,
          silver: stock.quotedTotalSilver ?? 0,
          bronze: stock.quotedTotalCopper ?? 0,
        }),
      )
    }
    const rawParts: CoinPricePart[] = []
    if ((selected.priceGold ?? 0) > 0) rawParts.push({ coin: 'gold', amount: selected.priceGold ?? 0 })
    if ((selected.priceSilver ?? 0) > 0) rawParts.push({ coin: 'silver', amount: selected.priceSilver ?? 0 })
    if ((selected.priceCopper ?? 0) > 0) rawParts.push({ coin: 'copper', amount: selected.priceCopper ?? 0 })
    const quote = computeQuotedTotalPriceParts(rawParts, safeQty, effectiveDiscountPercent)
    return normalizeCoinsFromTotalBronze(
      totalBronzeFromCoins({
        gold: quote.finalParts.find((p) => p.coin === 'gold')?.amount ?? 0,
        silver: quote.finalParts.find((p) => p.coin === 'silver')?.amount ?? 0,
        bronze: quote.finalParts.find((p) => p.coin === 'copper')?.amount ?? 0,
      }),
    )
  }, [selected, stock, safeQty, effectiveDiscountPercent])

  const selectedMasteryLock = useMemo(() => {
    if (!selected) return null
    const blob = `${selected.name} ${selected.description} ${selected.serviceType ?? ''}`.toLowerCase()
    const isEvolution = blob.includes('evolu') || blob.includes('aprimor')
    const isFullRepair = blob.includes('reparo completo') || blob.includes('forja')
    if (!isEvolution && !isFullRepair && selected.shopCategory !== 'services') return null
    const primarySpec = seatedOrPrimary?.identity?.craftSpecializations?.[0]
    const perm = evaluateCraftActionPermission({
      specialtyLevel: primarySpec?.specialtyLevel ?? 0,
      actionKind: isEvolution ? 'evolve' : isFullRepair ? 'repair_full' : 'craft_full_gear',
      targetRarity: selected.rarity ?? 'comum',
      familyLabel: primarySpec?.oficioOrigemId,
    })
    return perm.allowed ? null : (perm.reason ?? null)
  }, [seatedOrPrimary, selected])

  const consultationOnly = Boolean(stock?.consultationOnly || selected?.consultationOnly)
  const walletCoins = {
    gold: wallet?.gold ?? 0,
    silver: wallet?.silver ?? 0,
    bronze: wallet?.copper ?? 0,
  }
  const canAfford = !selected || (!consultationOnly && canAffordCoinPrice(walletCoins, totalPriceCoins))
  const remainingStock = stock?.remaining ?? selected?.stockTotal ?? null
  const maxAllowedQty = Math.max(1, Math.min(20, remainingStock != null ? remainingStock : 20))
  const soldOut =
    (remainingStock != null && remainingStock <= 0) ||
    (remainingStock != null && safeQty > remainingStock)
  const requiredLevel = stock?.requiredLevel ?? 0
  const effectiveCharLevel = stock?.seatedCharacterLevel ?? seatedOrPrimary?.level ?? 0
  const levelOk = effectiveCharLevel >= requiredLevel
  const seatKnown = stock?.openSeatCount !== undefined
  const seatOk = !seatKnown || stock.openSeatCount === 1
  const restBlocked = Boolean(stock?.restMode)
  const commerceBlockedReason =
    stock?.commerceBlockedReason ??
    (!seatedOrPrimary?.isActiveInTable
      ? 'Modo vitrine: compras, lances e oficinas só ficam disponíveis durante uma sessão ONLINE aberta com personagem ativo na mesa.'
      : null)

  const showcaseCols = selected
    ? pageItems.length <= 1
      ? 'grid-cols-1'
      : 'grid-cols-1 sm:grid-cols-2'
    : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-headline-lg text-2xl text-on-surface">Mercado da crônica</h1>
          <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">
            Vitrine feudal publicada para o personagem sentado ou principal · 100 bronze equivalem a 1 prata e 500 prata equivalem a 1 ouro.
          </p>
        </div>
        <CurrencyVault variant="header" />
      </header>

      {commerceBlockedReason ? (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200"
        >
          <strong>Somente vitrine:</strong> {commerceBlockedReason}
        </div>
      ) : null}

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <span
            className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant"
            aria-hidden="true"
          >
            search
          </span>
          <input
            aria-label="Buscar itens na loja"
            className="input-feudal input-feudal--icon w-full"
            placeholder="Buscar item por nome ou função…"
            value={query}
            onChange={(e) => {
              userEditedFilters.current = true
              setQuery(e.target.value)
              setPage(1)
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`tab-feudal min-h-[2.625rem] px-3.5 uppercase tracking-wider ${
                category === c.id ? 'tab-feudal--active' : ''
              }`}
              onClick={() => {
                setCategory(c.id)
                setPage(1)
                setSelectedId(null)
                setQty(1)
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? <p className="text-sm text-on-surface-variant">Carregando vitrine…</p> : null}

      <div className={`grid items-start gap-4 ${selected ? 'xl:grid-cols-[minmax(0,1fr)_420px]' : ''}`}>
        <div className={`grid auto-rows-fr gap-3.5 ${showcaseCols}`}>
          {pageItems.map((item) => {
            const itemDiscount = matchCharacterCraftForShopItem(seatedOrPrimary, item)
            return (
              <ShopCard
                key={item.id}
                item={item}
                category={category}
                discountPercent={itemDiscount?.discountPercent ?? 0}
                discountCraftName={itemDiscount?.matchedCraftName ?? null}
                discountTooltip={
                  itemDiscount?.sourceNpcName
                    ? `Desconto ${itemDiscount.matchedCraftName} (${itemDiscount.sourceNpcName}: base ${itemDiscount.basePercent ?? 5}% + afinidade +${itemDiscount.affinityBonus ?? 0}% + maestria +${itemDiscount.masteryBonus ?? 0}%)`
                    : null
                }
                active={selected?.id === item.id}
                onOpen={() => {
                  setSelectedId(item.id)
                  setQty(1)
                }}
              />
            )
          })}
          {!isLoading && filtered.length === 0 ? (
            <div className="col-span-full">
              <EmptyState
                icon="storefront"
                title="Vitrine vazia"
                description="Nenhum item publicado nesta categoria."
              />
            </div>
          ) : null}
        </div>

        {selected ? (
          <aside className="z-10 self-start xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
            <PurchasePanel
              item={selected}
              category={category}
              primaryName={
                stock?.seatedCharacterName
                  ? `${stock.seatedCharacterName}${stock.openSessionTitle ? ` · ${stock.openSessionTitle}` : ''}`
                  : seatedOrPrimary
                    ? `${seatedOrPrimary.name}${seatedOrPrimary.clan ? ` · ${seatedOrPrimary.clan}` : ''}`
                    : null
              }
              quantity={safeQty}
              onChangeQuantity={(n) => setQty(Math.max(1, Math.min(maxAllowedQty, Math.floor(n) || 1)))}
              walletGold={walletCoins.gold}
              walletSilver={walletCoins.silver}
              walletCopper={walletCoins.bronze}
              discountPercent={effectiveDiscountPercent}
              discountCraftName={effectiveDiscountCraftName}
              discountBreakdown={effectiveDiscountBreakdown}
              masteryNotice={selectedMasteryLock}
              effectivePriceGold={totalPriceCoins.gold}
              effectivePriceSilver={totalPriceCoins.silver}
              effectivePriceCopper={totalPriceCoins.bronze}
              stockRemaining={stock?.remaining}
              requiredLevel={requiredLevel}
              levelOk={levelOk}
              openSeatCount={stock?.openSeatCount}
              restBlocked={restBlocked}
              owned={stock?.ownedByYou ?? 0}
              soldOut={soldOut}
              pending={buy.isPending}
              canBuy={
                !!seatedOrPrimary &&
                !consultationOnly &&
                !stockLoading &&
                stock !== undefined &&
                canAfford &&
                !soldOut &&
                levelOk &&
                seatOk &&
                !restBlocked &&
                !buy.isPending
              }
              onBuy={() => buy.mutate()}
              onClose={() => setSelectedId(null)}
            />
          </aside>
        ) : null}
      </div>

      {filtered.length > 0 ? (
        <nav className="flex flex-wrap items-center justify-center gap-2 pt-2" aria-label="Paginação da loja">
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={safePage <= 1}
            onClick={() => setPage(Math.max(1, safePage - 1))}
          >
            Página anterior
          </button>
          {visiblePageNumbers(safePage, pageCount).map((n) => (
            <button
              key={n}
              type="button"
              aria-current={n === safePage ? 'page' : undefined}
              className={`min-w-8 rounded-md border px-2 py-1 text-xs font-semibold transition ${
                n === safePage
                  ? 'border-accent-primary-hover bg-accent-primary text-white'
                  : 'border-border-subtle bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary'
              }`}
              onClick={() => setPage(n)}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={safePage >= pageCount}
            onClick={() => setPage(Math.min(pageCount, safePage + 1))}
          >
            Próxima página
          </button>
        </nav>
      ) : null}
    </div>
  )
}

function visiblePageNumbers(page: number, pageCount: number) {
  if (pageCount <= 3) return Array.from({ length: pageCount }, (_, i) => i + 1)
  const steps = page <= 3 ? 0 : Math.ceil((page - 3) / 2)
  let start = 1 + steps * 2
  let end = Math.min(pageCount, start + 2)
  if (end - start < 2) start = Math.max(1, end - 2)
  return Array.from({ length: end - start + 1 }, (_, i) => start + i)
}

function ShopCard({
  item,
  category,
  discountPercent = 0,
  discountCraftName = null,
  discountTooltip = null,
  active,
  onOpen,
}: {
  item: ChronicleEntity
  category: string
  discountPercent?: number
  discountCraftName?: string | null
  discountTooltip?: string | null
  active: boolean
  onOpen: () => void
}) {
  const rarityKey = item.rarity ?? 'comum'
  const rarity = rarityLabel[rarityKey] ?? 'Comum'
  const available = item.stockTotal == null || item.stockTotal > 0
  const { narrative } = useMemo(() => parseTechnicalChips(item), [item])
  const discountedItem = useMemo(() => {
    if (!discountPercent) return item
    const rawParts: CoinPricePart[] = []
    if ((item.priceGold ?? 0) > 0) rawParts.push({ coin: 'gold', amount: item.priceGold ?? 0 })
    if ((item.priceSilver ?? 0) > 0) rawParts.push({ coin: 'silver', amount: item.priceSilver ?? 0 })
    if ((item.priceCopper ?? 0) > 0) rawParts.push({ coin: 'copper', amount: item.priceCopper ?? 0 })
    const next = computeQuotedTotalPriceParts(rawParts, 1, discountPercent).finalParts
    return {
      ...item,
      priceGold: next.find((p) => p.coin === 'gold')?.amount ?? 0,
      priceSilver: next.find((p) => p.coin === 'silver')?.amount ?? 0,
      priceCopper: next.find((p) => p.coin === 'copper')?.amount ?? 0,
    }
  }, [item, discountPercent])

  return (
    <article
      className={`flex h-full flex-col overflow-hidden rounded-xl border bg-surface transition ${
        active
          ? 'border-accent-primary shadow-[0_0_0_1px_rgba(158,42,43,0.45)]'
          : 'border-border-subtle hover:border-border-strong'
      }`}
    >
      <div className="relative h-32 w-full shrink-0 overflow-hidden border-b border-outline-variant/25 bg-surface-container-lowest">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div
            className={`flex h-full items-center justify-center bg-gradient-to-br ${
              rarityFrameGradient[rarityKey] ?? rarityFrameGradient.comum
            }`}
          >
            <span className="material-symbols-outlined text-4xl text-secondary/45" aria-hidden="true">
              {shopCategoryIcon(item, category)}
            </span>
          </div>
        )}
        <span className="absolute top-2.5 left-2.5 rounded border border-white/20 bg-black/65 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white/90 uppercase">
          {rarity}
        </span>
        {discountPercent > 0 ? (
          <span
            title={
              discountTooltip ||
              (discountCraftName ? `Desconto de ofício — ${discountCraftName}` : 'Desconto de ofício')
            }
            className="absolute top-2.5 right-2.5 rounded border border-success/60 bg-black/75 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-success uppercase"
          >
            −{discountPercent}% Ofício
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col px-4 pt-3.5 pb-3.5">
        <h2 className="font-serif text-base font-semibold text-white">{cleanDisplayText(item.name)}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#d6b25e]">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">payments</span>
          <span className="font-semibold">{priceShort(discountedItem)}</span>
          {discountPercent > 0 && priceShort(discountedItem) !== priceShort(item) ? (
            <span className="text-[11px] text-white/40 line-through">{priceShort(item)}</span>
          ) : null}
        </p>
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-white/65">
          {narrative}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className={available ? 'badge-success' : 'badge-danger'}>
            {available ? 'Disponível' : 'Esgotado'}
          </span>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary transition hover:text-accent-gold"
            onClick={onOpen}
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">visibility</span>
            Ver detalhes
          </button>
        </div>
      </div>
    </article>
  )
}

function PurchasePanel({
  item,
  category,
  primaryName,
  quantity,
  onChangeQuantity,
  walletGold,
  walletSilver,
  walletCopper,
  discountPercent = 0,
  discountCraftName = null,
  discountBreakdown = null,
  masteryNotice = null,
  effectivePriceGold,
  effectivePriceSilver,
  effectivePriceCopper,
  stockRemaining,
  requiredLevel,
  levelOk,
  openSeatCount,
  restBlocked,
  owned,
  soldOut,
  pending,
  canBuy,
  onBuy,
  onClose,
}: {
  item: ChronicleEntity
  category: (typeof CATEGORIES)[number]['id']
  primaryName: string | null
  quantity: number
  onChangeQuantity: (n: number) => void
  walletGold: number
  walletSilver: number
  walletCopper: number
  discountPercent?: number
  discountCraftName?: string | null
  discountBreakdown?: string | null
  masteryNotice?: string | null
  effectivePriceGold: number
  effectivePriceSilver: number
  effectivePriceCopper: number
  stockRemaining: number | null | undefined
  requiredLevel: number
  levelOk: boolean
  openSeatCount?: number
  restBlocked?: boolean
  owned: number
  soldOut: boolean
  pending: boolean
  canBuy: boolean
  onBuy: () => void
  onClose: () => void
}) {
  const rarityKey = item.rarity ?? 'comum'
  const rarity = rarityLabel[rarityKey] ?? 'Comum'
  const kind = categoryLabel(item.shopCategory ?? category)
  const rawType = item.equipmentType || item.serviceType || item.relicAmuletType || kind
  const type = cleanDisplayText(rawType)
  const modifiers =
    item.attributeMods
      ?.map((m) => `${m.value > 0 ? '+' : ''}${Math.trunc(m.value)} ${m.attr}`)
      .join(', ') || null
  const shownStock = stockRemaining ?? item.stockTotal
  const parsed = useMemo(() => parseTechnicalChips(item), [item])

  const effectiveItemForLabel: ChronicleEntity = {
    ...item,
    priceGold: effectivePriceGold,
    priceSilver: effectivePriceSilver,
    priceCopper: effectivePriceCopper,
  }
  const walletCoins = { gold: walletGold, silver: walletSilver, bronze: walletCopper }
  const priceCoins = { gold: effectivePriceGold, silver: effectivePriceSilver, bronze: effectivePriceCopper }
  const changeResult = subtractCoinsWithChange(walletCoins, priceCoins)
  const afterCoins = changeResult.ok
    ? { gold: changeResult.gold, silver: changeResult.silver, bronze: changeResult.bronze }
    : null
  const missingBronze = !afterCoins
    ? Math.max(0, totalBronzeFromCoins(priceCoins) - totalBronzeFromCoins(walletCoins))
    : 0
  const missingParts = missingBronze > 0 ? normalizeCoinsFromTotalBronze(missingBronze) : null

  return (
    <div className="overflow-hidden rounded-2xl border border-outline-variant/45 bg-surface-container-low text-on-surface shadow-xl">
      <div className="flex items-center justify-between gap-3 border-b border-outline-variant/35 px-4 py-2.5">
        <p className="text-xs font-semibold tracking-wider text-secondary uppercase">
          {kind} · {type}
        </p>
        <button
          type="button"
          className="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          aria-label="Fechar detalhes"
          onClick={onClose}
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
        </button>
      </div>
      <div className="relative h-36 border-b border-outline-variant/25">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div
            className={`flex h-full items-center justify-center bg-gradient-to-br ${
              rarityFrameGradient[rarityKey] ?? rarityFrameGradient.comum
            }`}
          >
            <span className="material-symbols-outlined text-5xl text-secondary/45" aria-hidden="true">
              {shopCategoryIcon(item, category)}
            </span>
          </div>
        )}
        <span className="absolute top-3 right-3 rounded border border-white/20 bg-black/70 px-2 py-0.5 text-xs font-bold tracking-wide text-white uppercase">
          {rarity}
        </span>
      </div>
      <div className="space-y-4 px-4 py-4">
        <div>
          <h2 className="font-serif text-xl font-semibold text-on-surface">{cleanDisplayText(item.name)}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{parsed.narrative}</p>
        </div>

        {parsed.specs.length > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            {parsed.specs.map((spec) => (
              <div
                key={spec.label}
                className="rounded-md border border-outline-variant/30 bg-surface-container-lowest/55 px-2.5 py-1.5"
              >
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">{spec.label}</p>
                <p className="text-xs text-on-surface">{spec.value}</p>
              </div>
            ))}
          </div>
        ) : null}

        <div className="grid auto-rows-fr grid-cols-3 gap-2 text-center">
          <DetailStat icon="payments" label="Preço" value={priceLong(effectiveItemForLabel)} goldHighlight />
          <DetailStat icon="weight" label="Peso" value={item.weightKg != null ? `${item.weightKg} kg` : '—'} />
          <DetailStat
            icon="inventory_2"
            label="Estoque"
            value={shownStock == null ? 'Ilimitado' : String(shownStock)}
          />
        </div>

        <div className="rounded-lg border border-border-subtle bg-bg-inset/85 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-wider text-secondary uppercase">Compra</p>
            <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant">
              Qtd.
              <input
                type="number"
                min={1}
                max={Math.min(20, shownStock ?? 20)}
                step={1}
                disabled={Boolean(item.consultationOnly)}
                className="input-feudal min-h-[1.9rem] w-16 py-0.5 text-center text-xs"
                value={quantity}
                onChange={(e) => onChangeQuantity(Number(e.target.value))}
              />
            </label>
          </div>
          <dl className="mt-2.5 space-y-1.5">
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle/60 pb-1.5">
              <dt className="text-text-muted">Destino</dt>
              <dd className="text-right text-text-primary">
                {primaryName || 'Personagem sentado na mesa'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle/60 pb-1.5">
              <dt className="text-text-muted">Saldo</dt>
              <dd className="text-right font-medium text-text-primary">
                {walletGold} ouro · {walletSilver} prata · {walletCopper} bronze
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle/60 pb-1.5">
              <dt className="text-text-muted">Custo total</dt>
              <dd className="text-right font-semibold text-accent-gold">
                <span>{priceLong(effectiveItemForLabel)}</span>
                {discountPercent > 0 ? (
                  <span
                    title={discountBreakdown ?? undefined}
                    className="ml-1.5 inline-block rounded border border-success/45 bg-success/10 px-1.5 py-0 text-[10px] font-semibold text-success"
                  >
                    −{discountPercent}% {discountCraftName ?? 'Ofício'}
                  </span>
                ) : null}
                {discountPercent > 0 && discountBreakdown ? (
                  <span className="mt-0.5 block text-[10px] font-normal text-text-muted">{discountBreakdown}</span>
                ) : null}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle/60 pb-1.5">
              <dt className="text-text-muted">Após compra</dt>
              <dd className="text-right">
                {afterCoins ? (
                  <span className="font-medium text-success">
                    {afterCoins.gold} ouro · {afterCoins.silver} prata · {afterCoins.bronze} bronze
                  </span>
                ) : missingParts ? (
                  <span className="font-medium text-danger">
                    Falta equivalente a{' '}
                    {[
                      missingParts.gold > 0 ? `${missingParts.gold} ouro` : null,
                      missingParts.silver > 0 ? `${missingParts.silver} prata` : null,
                      missingParts.bronze > 0 ? `${missingParts.bronze} bronze` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                ) : null}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt className="text-text-muted">Posse · Nível</dt>
              <dd className="text-right text-text-secondary">
                Já possui: {owned} · Nv. {requiredLevel}
              </dd>
            </div>
            {modifiers ? (
              <div className="flex items-start justify-between gap-3 border-t border-border-subtle/60 pt-1.5">
                <dt className="text-text-muted">Atributos</dt>
                <dd className="text-right text-text-primary">{modifiers}</dd>
              </div>
            ) : null}
          </dl>
          {openSeatCount === 0 ? (
            <p className="mt-2.5 rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-danger">
              Sem assento ativo em sessão online aberta — sessões presenciais ou fechadas liberam apenas visualização da vitrine.
            </p>
          ) : openSeatCount && openSeatCount > 1 ? (
            <p className="mt-2.5 rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-danger">
              Você está sentado em múltiplas mesas abertas — deixe apenas uma ativa.
            </p>
          ) : null}
          {!levelOk ? (
            <p className="mt-2 rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-danger">
              Nível insuficiente para este item — exige Nível {requiredLevel}.
            </p>
          ) : null}
          {restBlocked ? (
            <p className="mt-2 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-warning">
              Mesa em modo descanso — compras pausadas pelo narrador.
            </p>
          ) : null}
          {masteryNotice ? (
            <p className="mt-2 flex items-start gap-1.5 rounded-md border border-secondary/40 bg-secondary/10 px-2.5 py-1.5 text-[11px] text-secondary">
              <span className="material-symbols-outlined shrink-0 text-sm" aria-hidden="true">lock</span>
              <span>Produção e Evolução própria bloqueada: {masteryNotice}</span>
            </p>
          ) : null}
        </div>

        <button
          type="button"
          className="btn-primary w-full text-xs disabled:border disabled:border-border-strong disabled:bg-surface-elevated disabled:text-text-secondary disabled:opacity-90"
          disabled={!canBuy}
          onClick={onBuy}
        >
          <span className="material-symbols-outlined text-sm" aria-hidden="true">shopping_cart</span>
          {pending ? 'Comprando…' : soldOut ? 'Esgotado ou acima do estoque' : 'Confirmar compra'}
        </button>
        {!canBuy && !pending ? (
          <p className="text-xs text-text-muted">Confira saldo, estoque, nível e assento ativo em mesa aberta.</p>
        ) : null}
      </div>
    </div>
  )
}

function DetailStat({
  icon,
  label,
  value,
  goldHighlight,
}: {
  icon: string
  label: string
  value: string
  goldHighlight?: boolean
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center rounded-lg border border-white/10 bg-black/25 px-2 py-2.5">
      <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">{icon}</span>
      <p className="mt-1 text-[10px] tracking-wider text-white/55 uppercase">{label}</p>
      <p className={`mt-0.5 text-[11px] font-semibold ${goldHighlight ? 'text-[#d6b25e]' : 'text-white/90'}`}>
        {value}
      </p>
    </div>
  )
}

function priceShort(item: ChronicleEntity) {
  if (item.consultationOnly) return item.priceText ? `Sob consulta (${item.priceText})` : 'Sob consulta'
  const parts: string[] = []
  if ((item.priceGold ?? 0) > 0) parts.push(`${item.priceGold} ouro`)
  if ((item.priceSilver ?? 0) > 0) parts.push(`${item.priceSilver} prata`)
  if ((item.priceCopper ?? 0) > 0) parts.push(`${item.priceCopper} bronze`)
  return parts.length ? parts.join(' · ') : item.priceText ? `Sob consulta (${item.priceText})` : 'Sem custo'
}

function priceLong(item: ChronicleEntity) {
  if (item.consultationOnly) return item.priceText ? `Sob consulta · ${item.priceText}` : 'Sob consulta'
  const parts: string[] = []
  if ((item.priceGold ?? 0) > 0) parts.push(`${item.priceGold} ouro`)
  if ((item.priceSilver ?? 0) > 0) parts.push(`${item.priceSilver} prata`)
  if ((item.priceCopper ?? 0) > 0) parts.push(`${item.priceCopper} bronze`)
  return parts.length ? parts.join(' · ') : item.priceText ? `Sob consulta · ${item.priceText}` : 'Sob consulta'
}

function categoryLabel(cat?: string) {
  if (cat === 'consumables') return 'Consumível'
  if (cat === 'food') return 'Alimentação'
  if (cat === 'materials') return 'Material'
  if (cat === 'services') return 'Serviço'
  return 'Equipamento'
}
