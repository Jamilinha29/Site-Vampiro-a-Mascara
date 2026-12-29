import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, type CoinCode } from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import { canAffordCoinPrice, hasExactBlacksmithCraft } from '../../lib/rpgRulesEngine'
import type { ProfileCharacterSummary } from '../../types/profile'
import { useToast } from '../ui/useToast'
import {
  WorkshopOrdersList,
  WorkshopRecipesView,
  WorkshopRepairView,
} from './WorkshopProductionPanel'

export type FerreiroTab = 'comercio' | 'encomendar' | 'pedidos' | 'reparar' | 'leilao' | 'ferraria'

type Props = {
  sessionId: string
  characterId?: string
  character?: ProfileCharacterSummary
  characterLevel: number
  isLive?: boolean
  restMode?: boolean
  initialTab?: FerreiroTab
  onCharacterUpdated?: (updated: ProfileCharacterSummary) => void
}

const coinLabel: Record<CoinCode, string> = { gold: 'ouro', silver: 'prata', copper: 'bronze' }

function priceOf(item: { priceGold: number; priceSilver: number; priceCopper: number }) {
  const parts = [
    item.priceGold > 0 ? { coin: 'gold' as const, amount: item.priceGold, label: `${item.priceGold} ouro` } : null,
    item.priceSilver > 0 ? { coin: 'silver' as const, amount: item.priceSilver, label: `${item.priceSilver} prata` } : null,
    item.priceCopper > 0 ? { coin: 'copper' as const, amount: item.priceCopper, label: `${item.priceCopper} bronze` } : null,
  ].filter((part) => part !== null)
  if (parts.length === 0) return { coin: 'silver' as const, amount: 0, label: 'grátis' }
  return { coin: parts[0].coin, amount: parts[0].amount, label: parts.map((part) => part.label).join(' + ') }
}

export function FerreiroPanel({
  sessionId,
  characterId,
  character,
  characterLevel,
  isLive = true,
  restMode = false,
  initialTab = 'comercio',
  onCharacterUpdated,
}: Props) {
  const [tab, setTab] = useState<FerreiroTab>(initialTab)
  const [bidAmountByAuction, setBidAmountByAuction] = useState<Record<string, number>>({})
  const [bidCoinByAuction, setBidCoinByAuction] = useState<Record<string, CoinCode>>({})
  const qc = useQueryClient()
  const { push } = useToast()

  const effectiveCharId = characterId ?? character?.id
  const { data, isLoading } = useQuery({
    queryKey: ['ferreiro', sessionId, effectiveCharId],
    queryFn: () => api.getFerreiro(sessionId, effectiveCharId),
    refetchInterval: !isLive ? false : tab === 'leilao' || tab === 'pedidos' ? 10_000 : 60_000,
    refetchIntervalInBackground: false,
  })
  const { data: wallet } = useQuery({
    queryKey: ['wallet', 'active', effectiveCharId ?? null],
    queryFn: () => api.getActiveWallet(effectiveCharId),
  })

  const buyOpRef = useRef<{ entityId: string; operationId: string } | null>(null)

  const buy = useMutation({
    mutationFn: (entityId: string) => {
      if (!buyOpRef.current || buyOpRef.current.entityId !== entityId) {
        buyOpRef.current = { entityId, operationId: crypto.randomUUID() }
      }
      return api.buyShopItem({
        entityId,
        characterId: effectiveCharId,
        sessionId,
        quantity: 1,
        operationId: buyOpRef.current.operationId,
      })
    },
    onSuccess: (res) => {
      buyOpRef.current = null
      push(`${res.itemName} comprado no ferreiro.`, 'success')
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: ['shop-stock'] })
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
    },
    onError: (e: Error) => {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        buyOpRef.current = null
      }
      push(e.message, 'error')
    },
  })

  const bid = useMutation({
    mutationFn: (auctionId: string) =>
      api.bidAuction(auctionId, {
        amount: bidAmountByAuction[auctionId] ?? 1,
        coin: bidCoinByAuction[auctionId] ?? 'silver',
        characterId: effectiveCharId,
      }),
    onSuccess: () => {
      push('Lance registrado.', 'success')
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const withdraw = useMutation({
    mutationFn: (auctionId: string) => api.withdrawAuction(auctionId),
    onSuccess: () => {
      push('Você desistiu do lance.', 'success')
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const level = data?.level ?? characterLevel
  const canAccessOwnForge =
    data?.canAccessOwnForge !== undefined
      ? Boolean(data.canAccessOwnForge)
      : hasExactBlacksmithCraft(character?.identity)
  const orders = data?.orders ?? []
  const readyOrdersCount = orders.filter((o) => o.status === 'ready').length
  const activeTab: FerreiroTab = tab === 'ferraria' && !canAccessOwnForge ? 'comercio' : tab

  return (
    <section className="mesa-panel flex w-full flex-col p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-label-sm text-xs text-secondary uppercase">Ferreiro e Leilão</h2>
          <p className="text-[11px] text-on-surface-variant">
            Nível {level} · {wallet?.gold ?? 0} ouro · {wallet?.silver ?? 0} prata · {wallet?.copper ?? 0} bronze
          </p>
        </div>
        {canAccessOwnForge ? (
          <button
            type="button"
            className={activeTab === 'ferraria' ? 'btn-primary text-xs' : 'btn-secondary border-secondary/60 text-xs text-secondary'}
            onClick={() => setTab('ferraria')}
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">hardware</span>
            Acessar sua ferraria
          </button>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={activeTab === 'comercio' ? 'btn-primary text-xs' : 'btn-secondary text-xs'} onClick={() => setTab('comercio')}>
          Comércio
        </button>
        <button type="button" className={activeTab === 'encomendar' ? 'btn-primary text-xs' : 'btn-secondary text-xs'} onClick={() => setTab('encomendar')}>
          Encomendar
        </button>
        <button type="button" className={activeTab === 'pedidos' ? 'btn-primary text-xs' : 'btn-secondary text-xs'} onClick={() => setTab('pedidos')}>
          Pedidos{readyOrdersCount > 0 ? ` (${readyOrdersCount} pronto)` : orders.length > 0 ? ` (${orders.length})` : ''}
        </button>
        <button type="button" className={activeTab === 'reparar' ? 'btn-primary text-xs' : 'btn-secondary text-xs'} onClick={() => setTab('reparar')}>
          Reparar
        </button>
        <button type="button" className={activeTab === 'leilao' ? 'btn-primary text-xs' : 'btn-secondary text-xs'} onClick={() => setTab('leilao')}>
          Leilão
        </button>
      </div>

      {isLoading ? <p className="mt-3 text-sm text-on-surface-variant">O ferreiro abre a banca…</p> : null}

      <div className="mt-3 min-h-0">
        {activeTab === 'comercio' ? (
          <ul className="space-y-2">
            {(data?.commerce ?? []).length === 0 ? (
              <li className="text-sm text-on-surface-variant">Nenhum equipamento publicado.</li>
            ) : null}
            {(data?.commerce ?? []).map((item) => {
              const hasDiscount = (item.discountPercent ?? 0) > 0
              const effGold = hasDiscount ? (item.discountedPriceGold ?? item.priceGold) : item.priceGold
              const effSilver = hasDiscount ? (item.discountedPriceSilver ?? item.priceSilver) : item.priceSilver
              const effCopper = hasDiscount ? (item.discountedPriceCopper ?? item.priceCopper) : item.priceCopper
              const price = priceOf({ priceGold: effGold, priceSilver: effSilver, priceCopper: effCopper })
              const locked = level < item.requiredLevel
              const afford = canAffordCoinPrice(
                { gold: wallet?.gold ?? 0, silver: wallet?.silver ?? 0, bronze: wallet?.copper ?? 0 },
                { gold: effGold ?? 0, silver: effSilver ?? 0, bronze: effCopper ?? 0 },
              )
              return (
                <li key={item.id} className="flex items-center justify-between gap-2 rounded border border-outline-variant/30 px-2.5 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate font-serif text-on-surface">{item.name}</p>
                      <span className="rounded border border-outline-variant/40 px-1.5 py-0 text-[10px] text-secondary">
                        {item.originalRarityLabel ?? item.rarity}
                      </span>
                      {hasDiscount ? (
                        <span
                          title={
                            item.discountSourceNpcName
                              ? `Desconto de ${item.discountCraftName ?? 'ofício'} (${item.discountSourceNpcName}: base ${item.discountBasePercent ?? 5}% + afinidade +${item.discountAffinityBonus ?? 0}% + maestria +${item.discountMasteryBonus ?? 0}%)`
                              : item.discountCraftName
                                ? `Desconto do ofício ${item.discountCraftName}`
                                : 'Desconto de ofício'
                          }
                          className="rounded border border-success/45 bg-success/10 px-1.5 py-0 text-[10px] font-semibold text-success"
                        >
                          −{item.discountPercent}% Ofício
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-on-surface-variant">
                      {price.label} · nível {item.requiredLevel}
                      {locked ? ' · acima do seu nível' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary shrink-0"
                    disabled={!isLive || restMode || locked || buy.isPending || !afford}
                    onClick={() => buy.mutate(item.id)}
                  >
                    Comprar
                  </button>
                </li>
              )
            })}
          </ul>
        ) : null}

        {activeTab === 'encomendar' ? (
          <WorkshopRecipesView
            sessionId={sessionId}
            character={character}
            mode="commission"
            craftKey="ferreiro"
            recipes={data?.recipes ?? []}
            npcs={data?.blacksmithNpcs ?? []}
            isLive={isLive}
            restMode={restMode}
            onOpenOrders={() => setTab('pedidos')}
          />
        ) : null}

        {activeTab === 'ferraria' && canAccessOwnForge ? (
          <WorkshopRecipesView
            sessionId={sessionId}
            character={character}
            mode="self"
            craftKey="ferreiro"
            activeSpec={data?.blacksmithSpec ?? undefined}
            recipes={data?.recipes ?? []}
            isLive={isLive}
            restMode={restMode}
            onOpenOrders={() => setTab('pedidos')}
          />
        ) : null}

        {activeTab === 'pedidos' ? (
          <WorkshopOrdersList
            sessionId={sessionId}
            characterId={effectiveCharId}
            orders={orders}
            isLive={isLive}
          />
        ) : null}

        {activeTab === 'reparar' ? (
          <WorkshopRepairView
            sessionId={sessionId}
            character={character}
            onCharacterUpdated={onCharacterUpdated}
          />
        ) : null}

        {activeTab === 'leilao' ? (
          <ul className="space-y-3">
            {(data?.auctions ?? []).length === 0 ? (
              <li className="text-sm text-on-surface-variant">O mestre ainda não abriu um leilão.</li>
            ) : null}
            {(data?.auctions ?? []).map((auction) => {
              const locked = level < auction.requiredLevel
              return (
                <li key={auction.id} className="rounded border border-outline-variant/30 p-2.5 text-sm">
                  <p className="font-serif text-on-surface">{auction.itemName}</p>
                  <p className="text-[11px] text-on-surface-variant">
                    Nível {auction.requiredLevel}
                    {auction.status === 'open'
                      ? ` · encerra ${new Date(auction.endsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                      : auction.winnerLabel
                        ? ` · ${auction.winnerLabel}`
                        : ' · encerrado'}
                    {auction.leading ? ` · maior: ${auction.leading.amount} ${coinLabel[auction.leading.coin]} — ${auction.leading.displayName}` : ''}
                  </p>
                  {auction.status === 'open' ? (
                    <div className="mt-2 inline-form-row">
                      <input
                        aria-label={`Valor do lance para ${auction.itemName}`}
                        type="number"
                        min={1}
                        className="input-feudal w-full py-1 pl-2 text-xs normal-case sm:w-20"
                        value={bidAmountByAuction[auction.id] ?? 1}
                        onChange={(e) =>
                          setBidAmountByAuction((prev) => ({ ...prev, [auction.id]: Math.max(1, Number(e.target.value) || 1) }))
                        }
                        disabled={locked || !isLive}
                      />
                      <select
                        aria-label={`Moeda do lance para ${auction.itemName}`}
                        className="input-feudal w-full py-1 pl-2 text-xs normal-case sm:w-auto sm:min-w-[6rem]"
                        value={bidCoinByAuction[auction.id] ?? 'silver'}
                        onChange={(e) =>
                          setBidCoinByAuction((prev) => ({ ...prev, [auction.id]: e.target.value as CoinCode }))
                        }
                        disabled={locked || !isLive}
                      >
                        <option value="gold">Ouro</option>
                        <option value="silver">Prata</option>
                        <option value="copper">Bronze</option>
                      </select>
                      <button
                        type="button"
                        className="btn-primary shrink-0 whitespace-nowrap"
                        disabled={!isLive || locked || bid.isPending || withdraw.isPending}
                        onClick={() => bid.mutate(auction.id)}
                      >
                        Lance
                      </button>
                      <button
                        type="button"
                        className="btn-secondary shrink-0 whitespace-nowrap"
                        disabled={!isLive || locked || withdraw.isPending || bid.isPending}
                        onClick={() => withdraw.mutate(auction.id)}
                      >
                        Desistir
                      </button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </section>
  )
}
