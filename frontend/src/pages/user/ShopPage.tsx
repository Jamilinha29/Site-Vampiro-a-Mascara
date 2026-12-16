import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CurrencyVault } from '../../components/domain/CurrencyVault'
import { EmptyState } from '../../components/ui/EmptyState'
import { api } from '../../services/api'
import type { ChronicleEntity } from '../../types/chronicle'
import { playerQueryKeys } from '../../lib/queryKeys'
import {
 applyCraftDiscountToPriceParts,
 evaluateCraftActionPermission,
 matchCharacterCraftForShopItem,
 type CoinPricePart,
} from '../../lib/valdombraRules'
import { useToast } from '../../components/ui/useToast'

const PAGE_SIZE = 6

const CATEGORIES = [
 { id: 'gear' as const, label: 'Equipamentos' },
 { id: 'consumables' as const, label: 'Consumíveis' },
 { id: 'services' as const, label: 'Serviços' },
]

const rarityLabel: Record<string, string> = {
 ancestral: 'Ancestral',
 raro: 'Raro',
 proibido: 'Proibido',
 incomum: 'Incomum',
 comum: 'Comum',
}

export default function ShopPage() {
 const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('gear')
 const [query, setQuery] = useState('')
 const [page, setPage] = useState(1)
 const [selectedId, setSelectedId] = useState<string | null>(null)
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
 if (saved.shopCategory) setCategory(saved.shopCategory)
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
 void api.saveFilters({ shopCategory: category, shopQuery: query }).catch(() => undefined)
 }, 400)
 return () => window.clearTimeout(timer)
 }, [category, query])

 const { data: items = [], isLoading } = useQuery({
 queryKey: ['content-shop', category],
 queryFn: () => api.getShopContent(category),
 })
 const { data: wallet } = useQuery({
 queryKey: ['wallet', 'active'],
 queryFn: () => api.getActiveWallet(),
 })
 const { data: profile } = useQuery({
 queryKey: playerQueryKeys.profile,
 queryFn: () => api.getMeProfile(),
 })

 const primary =
 profile?.characters.find((c) => c.isPrimary) ?? profile?.characters[0] ?? null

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

 const { data: stock, isLoading: stockLoading } = useQuery({
 queryKey: ['shop-stock', selected?.id],
 queryFn: () => api.getShopStock(selected!.id),
 enabled: !!selected,
 })

 const opRef = useRef<{ entityId: string; operationId: string } | null>(null)

 const buy = useMutation({
 mutationFn: () => {
 if (!opRef.current || opRef.current.entityId !== selected!.id) {
 opRef.current = { entityId: selected!.id, operationId: crypto.randomUUID() }
 }
 return api.buyShopItem({
 entityId: selected!.id,
 quantity: 1,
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
 // Limpa operationId em erros 4xx de regra de negócio para não travar retentativa depois que o jogador corrigir
 const status = 'status' in e ? Number((e as { status?: number }).status) : 0
 if (status >= 400 && status < 500) {
 opRef.current = null
 }
 push(e.message, 'error')
 },
 })

 const selectedDiscountLocal = useMemo(
 () => (selected ? matchCharacterCraftForShopItem(primary, selected) : null),
 [primary, selected],
 )
 const effectiveDiscountPercent =
 stock?.discountPercent !== undefined
 ? stock.discountPercent
 : (selectedDiscountLocal?.discountPercent ?? 0)
 const effectiveDiscountCraftName =
 stock?.discountCraftName !== undefined
 ? stock.discountCraftName
 : (selectedDiscountLocal?.matchedCraftName ?? null)

 const effectiveSelectedPrice = useMemo(() => {
 if (!selected) return { gold: 0, silver: 0, copper: 0 }
 if (
 stock &&
 (stock.discountedPriceGold !== undefined ||
 stock.discountedPriceSilver !== undefined ||
 stock.discountedPriceCopper !== undefined)
 ) {
 return {
 gold: stock.discountedPriceGold ?? 0,
 silver: stock.discountedPriceSilver ?? 0,
 copper: stock.discountedPriceCopper ?? 0,
 }
 }
 const rawParts: CoinPricePart[] = []
 if ((selected.priceGold ?? 0) > 0) rawParts.push({ coin: 'gold', amount: selected.priceGold ?? 0 })
 if ((selected.priceSilver ?? 0) > 0) rawParts.push({ coin: 'silver', amount: selected.priceSilver ?? 0 })
 if ((selected.priceCopper ?? 0) > 0) rawParts.push({ coin: 'copper', amount: selected.priceCopper ?? 0 })
 const finalParts = effectiveDiscountPercent > 0
 ? applyCraftDiscountToPriceParts(rawParts, effectiveDiscountPercent)
 : rawParts
 return {
 gold: finalParts.find((p) => p.coin === 'gold')?.amount ?? 0,
 silver: finalParts.find((p) => p.coin === 'silver')?.amount ?? 0,
 copper: finalParts.find((p) => p.coin === 'copper')?.amount ?? 0,
 }
 }, [selected, stock, effectiveDiscountPercent])

 const selectedMasteryLock = useMemo(() => {
 if (!selected) return null
 const blob = `${selected.name} ${selected.description} ${selected.serviceType ?? ''}`.toLowerCase()
 const isEvolution = blob.includes('evolu') || blob.includes('aprimor')
 const isFullRepair = blob.includes('reparo completo') || blob.includes('forja')
 if (!isEvolution && !isFullRepair && selected.shopCategory !== 'services') return null
 const primarySpec = primary?.identity?.craftSpecializations?.[0]
 const perm = evaluateCraftActionPermission({
 specialtyLevel: primarySpec?.specialtyLevel ?? 0,
 actionKind: isEvolution ? 'evolve' : isFullRepair ? 'repair_full' : 'craft_full_gear',
 targetRarity: selected.rarity ?? 'comum',
 familyLabel: primarySpec?.oficioOrigemId,
 })
 return perm.allowed ? null : perm.reason ?? null
 }, [primary, selected])

 const canAfford =
 !selected ||
 (effectiveSelectedPrice.gold <= (wallet?.gold ?? 0) &&
 effectiveSelectedPrice.silver <= (wallet?.silver ?? 0) &&
 effectiveSelectedPrice.copper <= (wallet?.copper ?? 0))
 const soldOut =
 (stock?.remaining != null && stock.remaining <= 0) ||
 (selected != null &&
 stock?.remaining == null &&
 selected.stockTotal != null &&
 selected.stockTotal <= 0)
 const requiredLevel = stock?.requiredLevel ?? 1
 const effectiveCharLevel = stock?.seatedCharacterLevel ?? primary?.level ?? 1
 const levelOk = effectiveCharLevel >= requiredLevel
 const seatKnown = stock?.openSeatCount !== undefined
 const seatOk = !seatKnown || stock.openSeatCount === 1
 const restBlocked = Boolean(stock?.restMode)

 return (
 <div className="space-y-4">
 <header className="flex flex-wrap items-start justify-between gap-3">
 <div>
 <h1 className="font-headline-lg text-2xl text-on-surface">Loja da sessão</h1>
 <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">
 Vitrine feudal publicada pelo mestre para o personagem ativo.
 </p>
 </div>
 <CurrencyVault variant="header" />
 </header>

 <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
 <div className="relative min-w-0">
 <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
 search
 </span>
 <input
 aria-label="Buscar itens na loja"
 className="input-feudal input-feudal--icon w-full"
 placeholder="Buscar item…"
 value={query}
 onChange={(e) => {
 userEditedFilters.current = true
 setQuery(e.target.value)
 setPage(1)
 }}
 />
 </div>
 <div className="flex flex-wrap gap-2">
 {CATEGORIES.map((c) => (
 <button
 key={c.id}
 type="button"
 className={`tab-feudal px-3.5 uppercase tracking-wider ${
 category === c.id ? 'tab-feudal--active' : ''
 }`}
 onClick={() => {
 setCategory(c.id)
 setPage(1)
 setSelectedId(null)
 }}
 >
 {c.label}
 </button>
 ))}
 </div>
 </div>

 {isLoading ? <p className="text-sm text-on-surface-variant">Carregando vitrine…</p> : null}

 <div className={`grid items-start gap-4 ${selected ? 'lg:grid-cols-12' : ''}`}>
 <div className={`grid auto-rows-fr gap-3.5 sm:grid-cols-2 ${selected ? 'lg:col-span-7' : 'lg:grid-cols-3'}`}>
 {pageItems.map((item) => {
 const itemDiscount = matchCharacterCraftForShopItem(primary, item)
 return (
 <ShopCard
 key={item.id}
 item={item}
 discountPercent={itemDiscount?.discountPercent ?? 0}
 discountCraftName={itemDiscount?.matchedCraftName ?? null}
 active={selected?.id === item.id}
 onOpen={() => setSelectedId(item.id)}
 />
 )
 })}
 {!isLoading && filtered.length === 0 ? (
 <div className={selected ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
 <EmptyState
 icon="storefront"
 title="Vitrine vazia"
 description="Nenhum item publicado nesta categoria."
 />
 </div>
 ) : null}
 </div>

 {selected ? (
 <aside className="self-start lg:sticky lg:top-16 lg:col-span-5">
 <PurchasePanel
 item={selected}
 category={category}
 primaryName={
 stock?.seatedCharacterName
 ? `${stock.seatedCharacterName}${stock.openSessionTitle ? ` · ${stock.openSessionTitle}` : ''}`
 : primary
 ? `${primary.name}${primary.clan ? ` [${primary.clan}]` : ''}`
 : null
 }
 walletGold={wallet?.gold ?? 0}
 walletSilver={wallet?.silver ?? 0}
 walletCopper={wallet?.copper ?? 0}
 discountPercent={effectiveDiscountPercent}
 discountCraftName={effectiveDiscountCraftName}
 masteryNotice={selectedMasteryLock}
 effectivePriceGold={effectiveSelectedPrice.gold}
 effectivePriceSilver={effectiveSelectedPrice.silver}
 effectivePriceCopper={effectiveSelectedPrice.copper}
 stockRemaining={stock?.remaining}
 requiredLevel={requiredLevel}
 levelOk={levelOk}
 openSeatCount={stock?.openSeatCount}
 restBlocked={restBlocked}
 owned={stock?.ownedByYou ?? 0}
 soldOut={soldOut}
 pending={buy.isPending}
 canBuy={!!primary && !stockLoading && stock !== undefined && canAfford && !soldOut && levelOk && seatOk && !restBlocked && !buy.isPending}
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
 discountPercent = 0,
 discountCraftName = null,
 active,
 onOpen,
}: {
 item: ChronicleEntity
 discountPercent?: number
 discountCraftName?: string | null
 active: boolean
 onOpen: () => void
}) {
 const rarity = rarityLabel[item.rarity ?? 'comum'] ?? 'Comum'
 const available = item.stockTotal == null || item.stockTotal > 0
 const discountedItem = useMemo(() => {
 if (!discountPercent) return item
 const rawParts: CoinPricePart[] = []
 if ((item.priceGold ?? 0) > 0) rawParts.push({ coin: 'gold', amount: item.priceGold ?? 0 })
 if ((item.priceSilver ?? 0) > 0) rawParts.push({ coin: 'silver', amount: item.priceSilver ?? 0 })
 if ((item.priceCopper ?? 0) > 0) rawParts.push({ coin: 'copper', amount: item.priceCopper ?? 0 })
 const next = applyCraftDiscountToPriceParts(rawParts, discountPercent)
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
 <div className="relative aspect-[16/9] max-h-40 w-full shrink-0 overflow-hidden bg-surface-container-lowest">
 {item.imageUrl ? (
 <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
 ) : (
 <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_center,#2a1014,#090909)]">
 <span className="material-symbols-outlined text-3xl text-white/25" aria-hidden="true">swords</span>
 </div>
 )}
 <span className="absolute top-2.5 left-2.5 rounded border border-white/20 bg-black/60 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white/85 uppercase">
 {rarity}
 </span>
 {discountPercent > 0 ? (
 <span
 title={discountCraftName ? `Desconto de ofício (${discountCraftName})` : 'Desconto de ofício'}
 className="absolute top-2.5 right-2.5 rounded border border-success/60 bg-black/75 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-success uppercase"
 >
 −{discountPercent}% Ofício
 </span>
 ) : null}
 </div>
 <div className="flex flex-1 flex-col px-4 pt-3.5 pb-3.5">
 <h2 className="font-serif text-base font-semibold text-white">{item.name}</h2>
 <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#d6b25e]">
 <span className="material-symbols-outlined text-sm" aria-hidden="true">payments</span>
 <span>{priceShort(discountedItem)}</span>
 {discountPercent > 0 && priceShort(discountedItem) !== priceShort(item) ? (
 <span className="text-[11px] text-white/40 line-through">{priceShort(item)}</span>
 ) : null}
 </p>
 <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-white/60">
 {item.description || 'Sem descrição pública.'}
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
 walletGold,
 walletSilver,
 walletCopper,
 discountPercent = 0,
 discountCraftName = null,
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
 walletGold: number
 walletSilver: number
 walletCopper: number
 discountPercent?: number
 discountCraftName?: string | null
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
 const rarity = rarityLabel[item.rarity ?? 'comum'] ?? 'Comum'
 const kind = categoryLabel(item.shopCategory ?? category)
 const type = item.equipmentType || item.serviceType || item.relicAmuletType || kind
 const modifiers = item.attributeMods?.map((m) => `${m.value > 0 ? '+' : ''}${m.value} ${m.attr}`).join(', ') || null
 const shownStock = stockRemaining ?? item.stockTotal
 const needGold = effectivePriceGold
 const needSilver = effectivePriceSilver
 const needCopper = effectivePriceCopper
 const effectiveItemForLabel: ChronicleEntity = {
 ...item,
 priceGold: needGold,
 priceSilver: needSilver,
 priceCopper: needCopper,
 }
 const missingCoins = [
 needGold > walletGold ? `${needGold - walletGold} ouro` : null,
 needSilver > walletSilver ? `${needSilver - walletSilver} prata` : null,
 needCopper > walletCopper ? `${needCopper - walletCopper} bronze` : null,
 ].filter(Boolean) as string[]
 const nextGold = walletGold - needGold
 const nextSilver = walletSilver - needSilver
 const nextCopper = walletCopper - needCopper

 return (
 <div className="overflow-hidden rounded-2xl border border-outline-variant/40 bg-surface-container-low text-on-surface">
 <div className="flex items-center justify-between gap-3 border-b border-outline-variant/35 px-4 py-2">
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
 <div className="relative">
 <div className="flex h-48 items-center justify-center bg-black">
 {item.imageUrl ? (
 <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
 ) : (
 <span className="material-symbols-outlined text-5xl text-white/25" aria-hidden="true">swords</span>
 )}
 </div>
 <span className="absolute top-3 right-3 rounded border border-white/20 bg-black/60 px-2 py-0.5 text-xs font-bold tracking-wide text-white uppercase">
 {rarity}
 </span>
 </div>
 <div className="space-y-4 px-4 py-4">
 <div>
 <h2 className="font-serif text-2xl">{item.name}</h2>
 <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
 {item.description || 'O narrador ainda não descreveu este item.'}
 </p>
 </div>

 <div className="grid grid-cols-3 gap-2 text-center">
 <DetailStat icon="payments" label="Preço" value={priceLong(effectiveItemForLabel)} />
 <DetailStat icon="weight" label="Peso" value={item.weightKg != null ? `${item.weightKg} kg` : '—'} />
 <DetailStat
 icon="inventory_2"
 label="Estoque"
 value={shownStock == null ? 'Ilimitado' : String(shownStock)}
 />
 </div>

 <div className="rounded-lg border border-border-subtle bg-bg-inset/80 p-3.5 text-xs">
 <p className="text-[11px] font-semibold tracking-wider text-secondary uppercase">Compra</p>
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
 <dt className="text-text-muted">Custo</dt>
 <dd className="text-right text-accent-gold">
 <span>{priceLong(effectiveItemForLabel)}</span>
 {discountPercent > 0 ? (
 <span className="ml-1.5 inline-block rounded border border-success/45 bg-success/10 px-1.5 py-0 text-[10px] font-semibold text-success">
 −{discountPercent}% {discountCraftName ?? 'Ofício'}
 </span>
 ) : null}
 </dd>
 </div>
 <div className="flex items-start justify-between gap-3 border-b border-border-subtle/60 pb-1.5">
 <dt className="text-text-muted">Após compra</dt>
 <dd className="text-right">
 {missingCoins.length === 0 ? (
 <span className="font-medium text-success">
 {nextGold} ouro · {nextSilver} prata · {nextCopper} bronze
 </span>
 ) : (
 <span className="font-medium text-danger">Faltam {missingCoins.join(' e ')}</span>
 )}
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
 Sem assento ativo em mesa aberta — entre em uma sessão ao vivo para comprar.
 </p>
 ) : openSeatCount && openSeatCount > 1 ? (
 <p className="mt-2.5 rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-danger">
 Você está sentado em múltiplas mesas abertas — deixe apenas uma ativa.
 </p>
 ) : null}
 {!levelOk ? (
 <p className="mt-2 rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-danger">
 Nível insuficiente para este item (exige Nv. {requiredLevel}).
 </p>
 ) : null}
 {restBlocked ? (
 <p className="mt-2 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-warning">
 Mesa em modo descanso — compras pausadas pelo narrador.
 </p>
 ) : null}
 {masteryNotice ? (
 <p className="mt-2 flex items-start gap-1.5 rounded-md border border-secondary/40 bg-secondary/10 px-2.5 py-1.5 text-[11px] text-secondary">
 <span className="material-symbols-outlined text-sm shrink-0" aria-hidden="true">lock</span>
 <span>Produção / Evolução própria bloqueada: {masteryNotice}</span>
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
 {pending ? 'Comprando…' : soldOut ? 'Esgotado' : 'Confirmar compra'}
 </button>
 {!canBuy && !pending ? (
 <p className="text-xs text-text-muted">Confira saldo, estoque, nível e assento ativo em mesa aberta.</p>
 ) : null}
 </div>
 </div>
 )
}

function DetailStat({ icon, label, value }: { icon: string; label: string; value: string }) {
 return (
 <div className="rounded-lg border border-white/10 bg-black/25 px-2 py-2">
 <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">{icon}</span>
 <p className="mt-1 text-xs tracking-wider text-white/45 uppercase">{label}</p>
 <p className="mt-0.5 text-[11px] text-white/90">{value}</p>
 </div>
 )
}

function priceShort(item: ChronicleEntity) {
 const parts: string[] = []
 if ((item.priceGold ?? 0) > 0) parts.push(`${item.priceGold} PO`)
 if ((item.priceSilver ?? 0) > 0) parts.push(`${item.priceSilver} prata`)
 if ((item.priceCopper ?? 0) > 0) parts.push(`${item.priceCopper} bronze`)
 return parts.length ? parts.join(' · ') : 'A combinar'
}

function priceLong(item: ChronicleEntity) {
 const parts: string[] = []
 if ((item.priceGold ?? 0) > 0) parts.push(`${item.priceGold} moedas de ouro`)
 if ((item.priceSilver ?? 0) > 0) parts.push(`${item.priceSilver} moedas de prata`)
 if ((item.priceCopper ?? 0) > 0) parts.push(`${item.priceCopper} moedas de bronze`)
 return parts.length ? parts.join(' · ') : 'Preço a combinar'
}

function categoryLabel(cat?: string) {
 if (cat === 'consumables') return 'Consumível'
 if (cat === 'services') return 'Serviço'
 return 'Equipamento'
}
