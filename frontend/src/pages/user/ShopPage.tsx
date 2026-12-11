import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CurrencyVault } from '../../components/domain/CurrencyVault'
import { api } from '../../services/api'
import type { ChronicleEntity } from '../../types/chronicle'
import { playerQueryKeys } from '../../lib/queryKeys'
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

 const canAfford =
 !selected ||
 ((selected.priceGold ?? 0) <= (wallet?.gold ?? 0) &&
 (selected.priceSilver ?? 0) <= (wallet?.silver ?? 0) &&
 (selected.priceCopper ?? 0) <= (wallet?.copper ?? 0))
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
 Vitrine feudal publicada pelo mestre. A compra entra no inventário do personagem ativo.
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
 className="input-feudal w-full pl-10"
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
 className={`rounded px-3.5 py-1.5 text-xs font-semibold tracking-wider uppercase ${
 category === c.id ? 'bg-primary-container text-white' : 'border border-outline-variant/40 text-on-surface-variant hover:border-secondary/50'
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
 {pageItems.map((item) => (
 <ShopCard
 key={item.id}
 item={item}
 active={selected?.id === item.id}
 onOpen={() => setSelectedId(item.id)}
 />
 ))}
 {!isLoading && filtered.length === 0 ? (
 <p className="text-sm text-on-surface-variant sm:col-span-2">Nenhum item publicado nesta vitrine.</p>
 ) : null}
 </div>

 {selected ? (
 <aside className="self-start lg:col-span-5">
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
 className={`min-w-8 rounded border px-2 py-1 text-xs font-semibold ${
 n === safePage
 ? 'border-secondary bg-secondary/25 text-secondary'
 : 'border-secondary/40 text-secondary/80 hover:border-secondary'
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
 active,
 onOpen,
}: {
 item: ChronicleEntity
 active: boolean
 onOpen: () => void
}) {
 const rarity = rarityLabel[item.rarity ?? 'comum'] ?? 'Comum'
 const available = item.stockTotal == null || item.stockTotal > 0
 return (
 <article
 className={`flex h-full flex-col overflow-hidden rounded-xl border bg-surface-container-low transition ${
 active ? 'border-secondary/70' : 'border-outline-variant/40 hover:border-outline-variant/80'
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
 </div>
 <div className="flex flex-1 flex-col px-4 pt-3.5 pb-3.5">
 <h2 className="font-serif text-base font-semibold text-white">{item.name}</h2>
 <p className="mt-1 flex items-center gap-1 text-xs text-[#d6b25e]">
 <span className="material-symbols-outlined text-sm" aria-hidden="true">payments</span>
 {priceShort(item)}
 </p>
 <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-white/60">
 {item.description || 'Sem descrição pública.'}
 </p>
 <div className="mt-auto flex items-center justify-between gap-2 pt-3">
 <span className={`text-xs uppercase ${available ? 'text-emerald-400' : 'text-primary'}`}>
 {available ? 'Disponível' : 'Esgotado'}
 </span>
 <button
 type="button"
 className="inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-secondary"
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
 const needGold = item.priceGold ?? 0
 const needSilver = item.priceSilver ?? 0
 const needCopper = item.priceCopper ?? 0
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
 <p className="mt-1 text-sm text-white/60 italic">
 {item.description || 'O narrador ainda não descreveu este item.'}
 </p>
 </div>

 <div className="grid grid-cols-3 gap-2 text-center">
 <DetailStat icon="payments" label="Preço" value={priceLong(item)} />
 <DetailStat icon="weight" label="Peso" value={item.weightKg != null ? `${item.weightKg} kg` : '—'} />
 <DetailStat
 icon="inventory_2"
 label="Estoque"
 value={shownStock == null ? 'Ilimitado' : String(shownStock)}
 />
 </div>

 <div className="rounded-lg border border-white/10 bg-black/30 p-3 text-xs text-white/70">
 <p className="text-xs font-semibold tracking-wider text-secondary uppercase">Compra</p>
 <p className="mt-2">
 Entra no personagem sentado na mesa aberta
 {primaryName ? ` — ${primaryName} é o ativo nesta conta` : ''}.
 </p>
 <p className="mt-1">
 Saldo: {walletGold} ouro · {walletSilver} prata · {walletCopper} bronze
 </p>
 <p className="mt-1">
 Custo: {priceLong(item)} ·{' '}
 {missingCoins.length === 0 ? (
 <span className="text-emerald-300">
 Após compra: {nextGold} ouro · {nextSilver} prata · {nextCopper} bronze
 </span>
 ) : (
 <span className="text-primary">Faltam {missingCoins.join(' e ')}</span>
 )}
 </p>
 <p className="mt-1">Já possui: {owned} · Nível exigido: Nv. {requiredLevel}</p>
 {openSeatCount === 0 ? (
 <p className="mt-1 text-primary">Sem assento ativo em mesa aberta — entre em uma sessão ao vivo para comprar.</p>
 ) : openSeatCount && openSeatCount > 1 ? (
 <p className="mt-1 text-primary">Você está sentado em múltiplas mesas abertas — deixe apenas uma ativa.</p>
 ) : null}
 {!levelOk ? (
 <p className="mt-1 text-primary">Nível insuficiente para este item (exige Nv. {requiredLevel}).</p>
 ) : null}
 {restBlocked ? (
 <p className="mt-1 text-primary">Mesa em modo descanso — compras pausadas pelo narrador.</p>
 ) : null}
 {modifiers ? <p className="mt-1">Atributos: {modifiers}</p> : null}
 </div>

 <button type="button" className="btn-primary w-full text-xs" disabled={!canBuy} onClick={onBuy}>
 <span className="material-symbols-outlined text-sm" aria-hidden="true">shopping_cart</span>
 {pending ? 'Comprando…' : soldOut ? 'Esgotado' : 'Confirmar compra'}
 </button>
 {!canBuy && !pending ? (
 <p className="text-xs text-primary">Compra bloqueada. Confira o saldo, o estoque e se há uma mesa aberta com você sentado.</p>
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
