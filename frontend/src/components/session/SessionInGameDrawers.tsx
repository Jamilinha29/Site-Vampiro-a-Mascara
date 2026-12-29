import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import { foldLookup } from '../../lib/rpgRulesEngine'
import {
  canAffordCoinPrice,
  computeQuotedTotalPriceParts,
  matchCharacterCraftForShopItem,
  normalizeCoinsFromTotalBronze,
  subtractCoinsWithChange,
  totalBronzeFromCoins,
  type CoinPricePart,
} from '../../lib/rpgRulesEngine'
import type { ChronicleEntity } from '../../types/sessionsAndCatalog'
import type { CharacterInventoryItem, ProfileCharacterSummary } from '../../types/profile'
import { useToast } from '../ui/useToast'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { CharacterInventoryPanel } from '../characters/CharacterInventoryPanel'
import { CraftWorkbenchPanel } from '../characters/CraftWorkbenchPanel'
import { CharacterSheetPanel } from '../characters/CharacterSheetPanel'
import { SpeciesTraitsPanel } from '../characters/SpeciesTraitsPanel'
import { FerreiroPanel, type FerreiroTab } from './BlacksmithAndAuctionPanel'
import { WorkshopShortcutPanel } from './WorkshopProductionPanel'
import { HunterStudiesPanel } from './HunterStudiesPanel'

export type SessionDrawerTab = 'shop' | 'ferreiro' | 'workshop' | 'inventory' | 'sheet' | 'glossary'

type Props = {
  openTab: SessionDrawerTab | null
  sessionId: string
  character: ProfileCharacterSummary | undefined
  playerName?: string
  restMode?: boolean
  isLive?: boolean
  ferreiroInitialTab?: FerreiroTab
  activeWorkshopCraftKey?: string | null
  initialGlossaryPanel?: 'glossary' | 'studies' | 'compendium'
  onSelectTab: (tab: SessionDrawerTab) => void
  onClose: () => void
  onCharacterUpdated: (updated: ProfileCharacterSummary) => void
}

const SHOP_CATEGORIES = [
  { id: 'gear' as const, label: 'Equipamentos' },
  { id: 'consumables' as const, label: 'Consumíveis' },
  { id: 'food' as const, label: 'Alimentação' },
  { id: 'materials' as const, label: 'Materiais' },
  { id: 'services' as const, label: 'Serviços' },
]

export function SessionInGameDrawers({
  openTab,
  sessionId,
  character,
  playerName,
  restMode,
  isLive = true,
  ferreiroInitialTab = 'comercio',
  activeWorkshopCraftKey = null,
  initialGlossaryPanel = 'glossary',
  onSelectTab,
  onClose,
  onCharacterUpdated,
}: Props) {
  const drawerRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(Boolean(openTab), onClose, drawerRef)

  if (!openTab) return null

  const tabs: Array<{ id: SessionDrawerTab; label: string; icon: string }> = [
    { id: 'shop', label: 'Mercado', icon: 'storefront' },
    { id: 'ferreiro', label: 'Ferreiro e Leilão', icon: 'hardware' },
    ...(activeWorkshopCraftKey
      ? [{ id: 'workshop' as const, label: 'Oficina', icon: 'handyman' }]
      : []),
    { id: 'inventory', label: 'Inventário e Bancada', icon: 'backpack' },
    { id: 'sheet', label: 'Ficha e Traços', icon: 'assignment' },
    { id: 'glossary', label: 'Bestiário e Estudos', icon: 'menu_book' },
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Painel rápido dentro da sessão"
      onClick={onClose}
    >
      <div
        ref={drawerRef}
        className="flex h-[100dvh] w-full max-w-full flex-col border-l border-outline-variant/50 bg-surface shadow-2xl sm:max-w-5xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/40 bg-surface-container-low px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tab-feudal inline-flex items-center gap-1.5 text-xs uppercase tracking-wider ${
                  openTab === t.id ? 'tab-feudal--active' : ''
                }`}
                onClick={() => onSelectTab(t.id)}
              >
                <span className="material-symbols-outlined text-sm" aria-hidden="true">{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-secondary px-3 py-1.5 text-xs"
            onClick={onClose}
          >
            Fechar e voltar à mesa
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {openTab === 'shop' ? (
            <EmbeddedSessionShop
              sessionId={sessionId}
              character={character}
              restMode={restMode}
            />
          ) : null}

          {openTab === 'ferreiro' ? (
            <FerreiroPanel
              key={ferreiroInitialTab}
              sessionId={sessionId}
              characterId={character?.id}
              character={character}
              characterLevel={character?.level ?? 0}
              isLive={isLive}
              restMode={restMode}
              initialTab={ferreiroInitialTab}
              onCharacterUpdated={onCharacterUpdated}
            />
          ) : null}

          {openTab === 'workshop' && activeWorkshopCraftKey ? (
            <WorkshopShortcutPanel
              sessionId={sessionId}
              craftKey={activeWorkshopCraftKey}
              character={character}
              isLive={isLive}
              restMode={restMode}
              onCharacterUpdated={onCharacterUpdated}
            />
          ) : null}

          {openTab === 'inventory' && character ? (
            <EmbeddedInventoryAndWorkbench
              sessionId={sessionId}
              character={character}
              onOpenShop={() => onSelectTab('shop')}
              onCharacterUpdated={onCharacterUpdated}
            />
          ) : null}

          {openTab === 'sheet' && character ? (
            <div className="space-y-6">
              <CharacterSheetPanel
                character={character}
                playerName={playerName}
                allowLiveRolls={isLive}
                onPatchIdentity={async (identityPatch) => {
                  const updated = await api.patchMeCharacter(character.id, {
                    identityPatch,
                    expectedRevision: character.sheetRevision,
                  })
                  onCharacterUpdated(updated)
                }}
              />
              <SpeciesTraitsPanel character={character} />
            </div>
          ) : null}

          {openTab === 'glossary' ? (
            <EmbeddedSessionGlossary
              sessionId={sessionId}
              character={character}
              initialPanel={initialGlossaryPanel}
              onCharacterUpdated={onCharacterUpdated}
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}

function EmbeddedSessionShop({
  sessionId,
  character,
  restMode,
}: {
  sessionId: string
  character: ProfileCharacterSummary | undefined
  restMode?: boolean
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [category, setCategory] = useState<(typeof SHOP_CATEGORIES)[number]['id']>('gear')
  const [query, setQuery] = useState('')
  const [qtyByItem, setQtyByItem] = useState<Record<string, number>>({})
  const opRef = useRef<{ entityId: string; quantity: number; operationId: string } | null>(null)

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['content-shop', category, sessionId],
    queryFn: () => api.getShopContent(category, sessionId),
  })
  const { data: wallet } = useQuery({
    queryKey: ['wallet', 'active', character?.id ?? null],
    queryFn: () => api.getActiveWallet(character?.id),
  })

  const buy = useMutation({
    mutationFn: ({ entityId, quantity }: { entityId: string; quantity: number }) => {
      if (
        !opRef.current ||
        opRef.current.entityId !== entityId ||
        opRef.current.quantity !== quantity
      ) {
        opRef.current = { entityId, quantity, operationId: crypto.randomUUID() }
      }
      return api.buyShopItem({
        entityId,
        characterId: character?.id,
        sessionId,
        quantity,
        operationId: opRef.current.operationId,
      })
    },
    onSuccess: (res) => {
      opRef.current = null
      push(`${res.itemName} adicionado ao inventário da sessão.`, 'success')
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
      void qc.invalidateQueries({ queryKey: ['content-shop'] })
      void qc.invalidateQueries({ queryKey: ['shop-stock'] })
    },
    onError: (e: Error) => {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        opRef.current = null
      }
      push(e.message || 'Não foi possível comprar este item.', 'error')
    },
  })

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (i) => i.name.toLowerCase().includes(q) || (i.description ?? '').toLowerCase().includes(q),
    )
  }, [items, query])

  const walletCoins = {
    gold: wallet?.gold ?? 0,
    silver: wallet?.silver ?? 0,
    bronze: wallet?.copper ?? 0,
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-outline-variant/40 bg-surface-container-low p-3.5">
        <div>
          <h3 className="font-serif text-base text-on-surface">Mercado na Sessão</h3>
          <p className="text-xs text-on-surface-variant">
            Compras entram direto na bolsa sem sair da mesa · 100 bronze equivalem a 1 prata e 500 prata equivalem a 1 ouro.
          </p>
        </div>
        <div className="rounded border border-secondary/45 bg-secondary/10 px-3 py-1.5 text-xs font-semibold text-secondary">
          Saldo: {walletCoins.gold} ouro · {walletCoins.silver} prata · {walletCoins.bronze} bronze
        </div>
      </div>

      {restMode ? (
        <p className="rounded border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
          Mesa em modo descanso — compras pausadas pelo narrador.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Buscar no mercado da sessão"
          className="input-feudal min-w-[12rem] flex-1"
          placeholder="Buscar equipamento, elixir, alimento ou material…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {SHOP_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`tab-feudal text-xs uppercase ${category === c.id ? 'tab-feudal--active' : ''}`}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="text-xs text-on-surface-variant">Carregando itens disponíveis…</p>
      ) : filtered.length === 0 ? (
        <p className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-4 text-xs text-on-surface-variant">
          Nenhum item encontrado nesta categoria.
        </p>
      ) : (
        <ul className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const maxItemQty = Math.max(1, Math.min(20, item.stockTotal ?? 20))
            const qty = Math.max(1, Math.min(maxItemQty, qtyByItem[item.id] ?? 1))
            const discount = character ? matchCharacterCraftForShopItem(character, item) : null
            const rawParts: CoinPricePart[] = []
            if ((item.priceGold ?? 0) > 0) rawParts.push({ coin: 'gold', amount: item.priceGold ?? 0 })
            if ((item.priceSilver ?? 0) > 0) rawParts.push({ coin: 'silver', amount: item.priceSilver ?? 0 })
            if ((item.priceCopper ?? 0) > 0) rawParts.push({ coin: 'copper', amount: item.priceCopper ?? 0 })
            const consultationOnly = Boolean(item.consultationOnly || (rawParts.length === 0 && item.priceText?.trim()))
            const quote = computeQuotedTotalPriceParts(rawParts, qty, discount?.discountPercent ?? 0)
            const totalNeed = normalizeCoinsFromTotalBronze(
              totalBronzeFromCoins({
                gold: quote.finalParts.find((p) => p.coin === 'gold')?.amount ?? 0,
                silver: quote.finalParts.find((p) => p.coin === 'silver')?.amount ?? 0,
                bronze: quote.finalParts.find((p) => p.coin === 'copper')?.amount ?? 0,
              }),
            )
            const afford = !consultationOnly && canAffordCoinPrice(walletCoins, totalNeed)
            const change = subtractCoinsWithChange(walletCoins, totalNeed)
            const outOfStock = item.stockTotal != null && (item.stockTotal <= 0 || qty > item.stockTotal)
            const priceLabel = consultationOnly
              ? item.priceText
                ? `Sob consulta · ${item.priceText}`
                : 'Sob consulta'
              : [
                  totalNeed.gold > 0 ? `${totalNeed.gold} ouro` : null,
                  totalNeed.silver > 0 ? `${totalNeed.silver} prata` : null,
                  totalNeed.bronze > 0 ? `${totalNeed.bronze} bronze` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Sem custo'

            return (
              <li
                key={item.id}
                className="flex h-full flex-col justify-between gap-2.5 rounded-lg border border-outline-variant/40 bg-surface-container-low/55 p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-start justify-between gap-1.5">
                    <p className="font-serif text-sm font-semibold text-on-surface">{item.name}</p>
                    <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] uppercase text-secondary">
                      {item.rarity ?? 'comum'}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#d6b25e]">{priceLabel}</p>
                  {discount && discount.discountPercent > 0 ? (
                    <span className="inline-block rounded border border-success/45 bg-success/10 px-1.5 py-0 text-[10px] text-success">
                      −{discount.discountPercent}% Ofício
                    </span>
                  ) : null}
                  <p className="line-clamp-3 text-xs text-on-surface-variant">
                    {item.description || 'Sem descrição detalhada.'}
                  </p>
                  <p className="text-[11px] text-on-surface-variant">
                    Estoque: {item.stockTotal == null ? 'Ilimitado' : item.stockTotal}
                    {change.ok ? ` · Sobra ${change.gold}o ${change.silver}p ${change.bronze}b` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    min={1}
                    max={maxItemQty}
                    disabled={consultationOnly}
                    aria-label={`Quantidade de ${item.name}`}
                    className="input-feudal min-h-[2.2rem] w-16 py-1 text-center text-xs"
                    value={qty}
                    onChange={(e) =>
                      setQtyByItem((prev) => ({
                        ...prev,
                        [item.id]: Math.max(1, Math.min(maxItemQty, Math.floor(Number(e.target.value) || 1))),
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="btn-primary flex-1 text-xs"
                    disabled={!character || restMode || consultationOnly || outOfStock || !afford || buy.isPending}
                    onClick={() => buy.mutate({ entityId: item.id, quantity: qty })}
                  >
                    {consultationOnly
                      ? 'Sob consulta'
                      : outOfStock
                        ? 'Esgotado'
                        : !afford
                          ? 'Saldo insuficiente'
                          : buy.isPending
                            ? 'Comprando…'
                            : 'Comprar'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function EmbeddedInventoryAndWorkbench({
  sessionId,
  character,
  onOpenShop,
  onCharacterUpdated,
}: {
  sessionId: string
  character: ProfileCharacterSummary
  onOpenShop: () => void
  onCharacterUpdated: (updated: ProfileCharacterSummary) => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [busy, setBusy] = useState(false)

  async function handleAction(
    item: CharacterInventoryItem,
    action: 'equip' | 'unequip' | 'use' | 'consume' | 'discard' | 'dismantle',
  ) {
    if (busy) return false
    setBusy(true)
    try {
      const updated = await api.performInventoryItemAction(character.id, item.id, {
        action,
        sessionId,
      })
      onCharacterUpdated(updated)
      void qc.invalidateQueries({ queryKey: ['shop-stock'] })
      return true
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível executar ação no item.', 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <CharacterInventoryPanel
        character={character}
        busy={busy}
        onOpenShop={onOpenShop}
        onChangeInventory={async () => undefined}
        onItemAction={handleAction}
      />
      <CraftWorkbenchPanel
        character={character}
        sessionId={sessionId}
        onCharacterUpdated={onCharacterUpdated}
      />
    </div>
  )
}

function EmbeddedSessionGlossary({
  sessionId,
  character,
  initialPanel = 'glossary',
  onCharacterUpdated,
}: {
  sessionId: string
  character?: ProfileCharacterSummary
  initialPanel?: 'glossary' | 'studies' | 'compendium'
  onCharacterUpdated: (updated: ProfileCharacterSummary) => void
}) {
  const [query, setQuery] = useState('')
  const [panel, setPanel] = useState<'glossary' | 'studies' | 'compendium'>(initialPanel)
  const { data: chronicles = [] } = useQuery({
    queryKey: ['content-archive', 'chronicles', sessionId],
    queryFn: () => api.getArchiveContent('chronicles', sessionId),
    enabled: panel === 'glossary',
  })
  const { data: relics = [] } = useQuery({
    queryKey: ['content-archive', 'relics', sessionId],
    queryFn: () => api.getArchiveContent('relics', sessionId),
    enabled: panel === 'glossary',
  })
  const { data: rituals = [] } = useQuery({
    queryKey: ['content-archive', 'rituals', sessionId],
    queryFn: () => api.getArchiveContent('rituals', sessionId),
    enabled: panel === 'glossary',
  })
  const { data: bestiaryKnown = [] } = useQuery({
    queryKey: ['content-bestiary', 'known', sessionId],
    queryFn: () => api.getBestiaryContent('known', sessionId),
    enabled: panel === 'glossary',
  })
  const compendiumQuery = useQuery({
    queryKey: ['compendium', false, sessionId],
    queryFn: () => api.getCompendium(),
    enabled: panel === 'compendium',
  })

  const entries = useMemo(() => {
    const map = new Map<string, ChronicleEntity>()
    for (const row of [...chronicles, ...relics, ...rituals, ...bestiaryKnown]) {
      map.set(row.id, row)
    }
    const q = foldLookup(query.trim())
    const all = [...map.values()]
    if (!q) return all
    return all.filter((item) =>
      [item.name, item.description ?? '', item.creatureType ?? ''].some((part) => foldLookup(part).includes(q)),
    )
  }, [chronicles, relics, rituals, bestiaryKnown, query])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`tab-feudal text-xs uppercase ${panel === 'glossary' ? 'tab-feudal--active' : ''}`} onClick={() => setPanel('glossary')}>
            Glossário e Bestiário
          </button>
          <button type="button" className={`tab-feudal text-xs uppercase ${panel === 'studies' ? 'tab-feudal--active' : ''}`} onClick={() => setPanel('studies')}>
            Estudos
          </button>
          <button type="button" className={`tab-feudal text-xs uppercase ${panel === 'compendium' ? 'tab-feudal--active' : ''}`} onClick={() => setPanel('compendium')}>
            Compêndio
          </button>
        </div>
        <input
          aria-label="Buscar no glossário da sessão"
          className="input-feudal w-full sm:w-72"
          placeholder="Buscar tomo, relíquia ou criatura…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {panel === 'studies' ? (
        character ? (
          <HunterStudiesPanel
            character={character}
            sessionId={sessionId}
            onCharacterUpdated={onCharacterUpdated}
          />
        ) : (
          <p className="text-xs text-on-surface-variant">Selecione um personagem para acessar o caderno de estudos.</p>
        )
      ) : panel === 'compendium' ? (
        compendiumQuery.isError ? (
          <p className="text-xs text-on-surface-variant">Compêndio indisponível. O combate da mesa permanece aberto.</p>
        ) : compendiumQuery.isPending ? (
          <p className="text-xs text-on-surface-variant">Carregando compêndio…</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {(compendiumQuery.data?.aptitudes ?? []).concat(compendiumQuery.data?.readySkills ?? []).length === 0 ? (
              <li className="text-xs text-on-surface-variant">Catálogo sem aptidões ou habilidades prontas publicadas.</li>
            ) : (
              (compendiumQuery.data?.aptitudes ?? []).concat(compendiumQuery.data?.readySkills ?? []).slice(0, 40).map((entry) => (
                <li key={entry.id} className="rounded-lg border border-outline-variant/40 p-3">
                  <p className="font-serif text-sm text-on-surface">{entry.name}</p>
                  <p className="text-[11px] text-on-surface-variant">{entry.groupName || entry.kind}</p>
                </li>
              ))
            )}
          </ul>
        )
      ) : entries.length === 0 ? (
        <p className="text-xs text-on-surface-variant">Nenhum registro público encontrado.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="rounded-lg border border-outline-variant/40 bg-surface-container-low/50 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-serif text-sm font-semibold text-on-surface">{entry.name}</p>
                <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] uppercase text-secondary">
                  {entry.classification || entry.kind}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-on-surface-variant">
                {entry.description || 'Sem descrição pública.'}
              </p>
              {entry.weaknesses ? (
                <p className="mt-1 text-[11px] text-secondary">Fraquezas: {entry.weaknesses}</p>
              ) : null}
              {entry.resistances ? (
                <p className="mt-0.5 text-[11px] text-on-surface-variant">Resistências: {entry.resistances}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
