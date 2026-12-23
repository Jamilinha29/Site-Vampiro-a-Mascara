import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { CharacterInventoryItem, ProfileCharacterSummary } from '../../types/profile'
import { computeArmorClass, computeItemPotentialDefenseBonus } from '../../lib/equipmentMods'
import { canCharacterRepairOrCraftItem, isBloodReserveItem, isVampireSpecies } from '../../lib/valdombraRules'
import { StatBar } from '../domain/StatBar'
import { ConfirmDialog } from '../ui/ConfirmDialog'

const CATEGORIES = [
  { id: 'all', label: 'Todos' },
  { id: 'weapon', label: 'Armas' },
  { id: 'armor', label: 'Armaduras' },
  { id: 'elixir', label: 'Elixires' },
  { id: 'food', label: 'Alimentação' },
  { id: 'ritual', label: 'Rituais' },
  { id: 'material', label: 'Materiais' },
  { id: 'trinket', label: 'Amuletos' },
  { id: 'other', label: 'Provisões e Ferramentas' },
] as const

const SLOT_LABELS: Record<NonNullable<CharacterInventoryItem['slot']>, string> = {
  head: 'Cabeça',
  torso: 'Tronco',
  hands: 'Mãos',
  feet: 'Pés',
  rings: 'Anéis',
  accessory: 'Acessório',
}

const rarityClass: Record<CharacterInventoryItem['rarity'], string> = {
  comum: 'border-outline-variant/50 text-on-surface-variant',
  incomum: 'border-secondary/40 text-secondary',
  raro: 'border-primary/50 text-primary',
  ancestral: 'border-primary bg-primary/15 text-primary',
  proibido: 'border-error-container bg-error-container/20 text-on-surface',
}

type ItemActionKind = 'equip' | 'unequip' | 'use' | 'consume' | 'discard' | 'dismantle'

type Props = {
  character: ProfileCharacterSummary
  onChangeInventory: (items: CharacterInventoryItem[]) => Promise<void>
  onItemAction?: (item: CharacterInventoryItem, action: ItemActionKind) => Promise<boolean | void>
  onOpenShop?: () => void
  busy?: boolean
}

function itemCategoryIcon(category: CharacterInventoryItem['category']): string {
  if (category === 'weapon') return 'swords'
  if (category === 'armor') return 'shield'
  if (category === 'elixir') return 'science'
  if (category === 'food') return 'restaurant'
  if (category === 'material') return 'diamond'
  if (category === 'ritual') return 'menu_book'
  if (category === 'trinket') return 'auto_awesome'
  return 'inventory_2'
}

export function CharacterInventoryPanel({ character, onChangeInventory, onItemAction, onOpenShop, busy }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('all')
  const [sort, setSort] = useState<'rarity' | 'name' | 'weight'>('rarity')
  const [inspectItem, setInspectItem] = useState<CharacterInventoryItem | null>(null)
  const [confirmDiscardItem, setConfirmDiscardItem] = useState<CharacterInventoryItem | null>(null)

  useEffect(() => {
    if (!inspectItem) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectItem(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inspectItem])

  const items = useMemo(() => character.inventory ?? [], [character.inventory])
  const ca = useMemo(() => computeArmorClass(character), [character])
  const capacity = character.carryCapacityKg ?? 28
  const load = items.reduce((s, i) => s + (i.weightKg || 0) * (i.quantity ?? 1), 0)
  const isVampire = isVampireSpecies(character.species)
  // R40: Fora de sessão ONLINE aberta (quando conectado ao fluxo do servidor via onItemAction), inventário fica em modo consulta/histórico/impressão
  const outsideOnlineSession =
    Boolean(onItemAction) &&
    !(character.activeTable?.status === 'open' && character.activeTable?.seatMode !== 'spectator')
  const actionDisabled = Boolean(busy || outsideOnlineSession)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = items.filter((i) => {
      if (category !== 'all' && i.category !== category) return false
      if (!q) return true
      return i.name.toLowerCase().includes(q) || (i.description ?? '').toLowerCase().includes(q)
    })
    const rarityRank = { proibido: 0, ancestral: 1, raro: 2, incomum: 3, comum: 4 }
    list = [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'weight') return (b.weightKg ?? 0) - (a.weightKg ?? 0)
      return rarityRank[a.rarity] - rarityRank[b.rarity]
    })
    return list
  }, [items, query, category, sort])

  const equippedBySlot = useMemo(() => {
    const map: Partial<Record<NonNullable<CharacterInventoryItem['slot']>, CharacterInventoryItem>> = {}
    for (const item of items) {
      if (item.equipped && item.slot) map[item.slot] = item
    }
    return map
  }, [items])

  async function toggleEquip(item: CharacterInventoryItem) {
    if (onItemAction) {
      await onItemAction(item, item.equipped ? 'unequip' : 'equip')
      return
    }
    const next = items.map((i) => {
      if (i.id !== item.id) {
        if (item.equipped === false && item.slot && i.slot === item.slot && i.equipped) {
          return { ...i, equipped: false }
        }
        return i
      }
      return { ...i, equipped: !i.equipped }
    })
    await onChangeInventory(next)
  }

  async function runAction(item: CharacterInventoryItem, action: 'use' | 'consume' | 'discard' | 'dismantle') {
    if (onItemAction) {
      const ok = await onItemAction(item, action)
      if (action === 'discard' && ok !== false) setInspectItem(null)
      return
    }
    if (action === 'discard' || action === 'consume') {
      await onChangeInventory(items.filter((i) => i.id !== item.id))
      setInspectItem(null)
    }
  }

  return (
    <div className="space-y-4">
      {outsideOnlineSession ? (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200"
        >
          <strong>Modo consulta fora de sessão online:</strong> equipar, desequipar, usar, consumir, descartar ou desmontar itens exige sessão online aberta (em sessões presenciais, as mudanças de papel entram pelo registro pós-sessão confirmado pelo narrador).
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
        <section className="mesa-panel flex h-full flex-col justify-between p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-label-sm text-xs text-secondary uppercase">Slots de equipamento corporal</h3>
            <span
              className="rounded border border-secondary/45 bg-secondary/10 px-2 py-0.5 text-[11px] font-semibold text-secondary"
              title={`CA Base: ${ca.base} · Bônus defensivo equipado: +${ca.bonus} · Destreza não soma automaticamente`}
            >
              CA {ca.total} — base {ca.base}{ca.bonus ? ` · +${ca.bonus}` : ''}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(SLOT_LABELS) as Array<keyof typeof SLOT_LABELS>).map((slot) => {
              const equipped = equippedBySlot[slot]
              return (
                <div
                  key={slot}
                  className={`rounded-md border p-2.5 text-center transition ${
                    equipped
                      ? 'border-accent-primary/60 bg-accent-primary/12 shadow-[inset_0_0_0_1px_rgba(158,42,43,0.2)]'
                      : 'border-dashed border-border-subtle bg-bg-inset/70'
                  }`}
                >
                  <p
                    className={`text-[10px] font-semibold tracking-wider uppercase ${
                      equipped ? 'text-accent-gold' : 'text-text-muted'
                    }`}
                  >
                    {SLOT_LABELS[slot]}
                  </p>
                  <p
                    className={`mt-1 truncate text-xs ${
                      equipped ? 'font-medium text-text-primary' : 'text-text-muted/75'
                    }`}
                    title={equipped?.name}
                  >
                    {equipped?.name ?? 'Vazio'}
                  </p>
                </div>
              )
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/30 pt-3">
            <div>
              <p className="font-serif text-sm text-on-surface">Mercado noturno e loja da sessão</p>
              <p className="text-xs text-on-surface-variant">
                Elixires, alimentos, materiais, ferramentas de ofício, armas e relíquias entram neste inventário.
              </p>
            </div>
            {onOpenShop ? (
              <button type="button" className="btn-primary text-xs" onClick={onOpenShop}>
                Abrir Mercado
              </button>
            ) : (
              <Link to="/user/shop" className="btn-primary text-xs">
                Visitar
              </Link>
            )}
          </div>
        </section>

        <section className="mesa-panel flex h-full flex-col justify-between space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Buscar item no inventário"
              className="input-feudal min-w-[10rem] flex-1"
              placeholder="Buscar por item, insumo ou ferramenta…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="Ordenar inventário"
              className="input-feudal w-auto min-w-[9rem]"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
            >
              <option value="rarity">Ordenar: raridade</option>
              <option value="name">Ordenar: nome</option>
              <option value="weight">Ordenar: peso</option>
            </select>
            {CATEGORIES.map((c) => {
              const count = c.id === 'all' ? items.length : items.filter((i) => i.category === c.id).length
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`tab-feudal px-2.5 py-1 tracking-wider uppercase ${
                    category === c.id ? 'tab-feudal--active' : ''
                  }`}
                  onClick={() => setCategory(c.id)}
                >
                  {c.label} · {count}
                </button>
              )
            })}
          </div>
          <StatBar
            label={`Carga ${load.toFixed(1)} de ${capacity.toFixed(1)} kg${load > capacity ? ' · SOBRECARREGADO' : ''}`}
            current={load}
            max={capacity}
            variant="xp"
          />
        </section>
      </div>

      <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((item) => {
          const isEquippable =
            item.category === 'weapon' ||
            item.category === 'armor' ||
            item.category === 'trinket' ||
            Boolean(item.slot)
          const isBlood = isBloodReserveItem(item)
          const blockedForNonVampire = isBlood && !isVampire
          const isConsumable = item.category === 'elixir' || item.category === 'food'
          const isUsable =
            !isConsumable &&
            (item.category === 'ritual' ||
              item.category === 'trinket' ||
              item.category === 'other' ||
              (item.charges != null && item.charges > 0))
          const defenseBonus = computeItemPotentialDefenseBonus(item)
          const repairCompat =
            item.category === 'weapon' || item.category === 'armor'
              ? canCharacterRepairOrCraftItem(character, { name: item.name, description: item.description })
              : { eligible: false }
          const healParts = [
            (item.healHp ?? 0) > 0 ? `Cura HP +${item.healHp}` : null,
            (item.healMana ?? 0) > 0 ? `Cura Mana +${item.healMana}` : null,
            (item.healBlood ?? 0) > 0 ? `Cura Sangue +${item.healBlood}` : null,
            item.bonusAttribute && (item.bonusValue ?? 0) > 0
              ? `+${item.bonusValue} ${item.bonusAttribute}`
              : null,
          ].filter((x): x is string => Boolean(x))

          return (
            <article key={item.id} className="mesa-panel flex h-full flex-col p-4">
              <div className="flex flex-wrap gap-1">
                {item.equipped ? (
                  <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-primary uppercase">
                    Equipado
                  </span>
                ) : (
                  <span className="rounded bg-surface-container-high px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-on-surface-variant uppercase">
                    Na bolsa
                  </span>
                )}
                <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${rarityClass[item.rarity]}`}>
                  {item.rarity}
                </span>
                {defenseBonus > 0 ? (
                  <span className="rounded border border-secondary/45 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                    +{defenseBonus} CA
                  </span>
                ) : null}
                {repairCompat.eligible ? (
                  <span
                    title={`Compatível com seu ofício ${repairCompat.matchedCraftName ?? repairCompat.matchedFamily} para reparo e evolução`}
                    className="rounded border border-success/40 bg-success/10 px-1.5 py-0.5 text-[10px] font-semibold text-success"
                  >
                    Reparo · Ofício
                  </span>
                ) : null}
                {item.status === 'broken' ? (
                  <span className="rounded bg-error-container/30 px-1.5 py-0.5 text-[10px] font-bold uppercase">Quebrado</span>
                ) : null}
                {item.status === 'cooldown' ? (
                  <span className="rounded bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                    Em recarga
                  </span>
                ) : null}
                {item.charges != null ? (
                  <span className="rounded border border-secondary/40 px-1.5 py-0.5 text-[10px] text-secondary uppercase">
                    Cargas: {item.charges}
                  </span>
                ) : null}
                {item.quantity != null && item.quantity > 1 ? (
                  <span className="rounded border border-outline-variant/50 px-1.5 py-0.5 text-[10px] text-on-surface uppercase">
                    Qtd: {item.quantity}
                  </span>
                ) : null}
              </div>
              <div className="mt-3 flex h-24 items-center justify-center rounded border border-outline-variant/30 bg-surface-container-high">
                <span className="material-symbols-outlined text-3xl text-outline-variant" aria-hidden="true">
                  {itemCategoryIcon(item.category)}
                </span>
              </div>
              <h3 className="mt-3 font-serif text-base text-on-surface">{item.name}</h3>
              <p className="mt-1 line-clamp-2 text-xs text-on-surface-variant">{item.description || 'Sem descrição.'}</p>
              {healParts.length > 0 ? (
                <p className="mt-1.5 text-[11px] font-medium text-emerald-300">{healParts.join(' · ')}</p>
              ) : null}
              <p className="mt-2 text-[10px] text-secondary">
                {(item.weightKg ?? 0).toFixed(1)} kg
                {item.statsLabel ? ` · ${item.statsLabel}` : ''}
              </p>
              {item.durability ? (
                <div className="mt-2">
                  <p className="text-[10px] uppercase text-on-surface-variant">
                    {item.status === 'broken' || item.durability.current <= 0
                      ? 'Quebrado'
                      : item.status === 'cooldown'
                        ? 'Em reparo'
                        : item.durability.current < item.durability.max
                          ? 'Desgastado'
                          : 'Íntegro'}
                  </p>
                  <StatBar
                    label={`Durabilidade ${item.durability.current} de ${item.durability.max}`}
                    current={item.durability.current}
                    max={item.durability.max}
                    variant="health"
                  />
                </div>
              ) : null}
              <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                {isEquippable ? (
                  <button
                    type="button"
                    className="btn-secondary flex-1"
                    disabled={actionDisabled || item.status === 'broken'}
                    title={outsideOnlineSession ? 'Disponível apenas em sessão online aberta' : undefined}
                    onClick={() => void toggleEquip(item)}
                  >
                    {item.equipped ? 'Desequipar' : 'Equipar'}
                  </button>
                ) : null}
                {isConsumable ? (
                  <button
                    type="button"
                    className="btn-primary flex-1"
                    disabled={actionDisabled || item.status === 'broken' || blockedForNonVampire}
                    title={
                      outsideOnlineSession
                        ? 'Disponível apenas em sessão online aberta'
                        : blockedForNonVampire
                          ? 'Apenas vampiros consomem reserva de sangue'
                          : item.category === 'food' && isVampire
                            ? 'Alimentos mortais não curam HP de Vampiro'
                            : undefined
                    }
                    onClick={() => void runAction(item, 'consume')}
                  >
                    {blockedForNonVampire ? 'Restrito a Vampiros' : 'Consumir'}
                  </button>
                ) : isUsable ? (
                  <button
                    type="button"
                    className="btn-secondary flex-1"
                    disabled={actionDisabled || item.status === 'broken' || item.status === 'cooldown'}
                    title={outsideOnlineSession ? 'Disponível apenas em sessão online aberta' : undefined}
                    onClick={() => void runAction(item, 'use')}
                  >
                    Usar
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setInspectItem(item)}
                >
                  Inspecionar
                </button>
              </div>
            </article>
          )
        })}
        {filtered.length === 0 ? (
          <p className="mesa-panel p-6 text-sm text-on-surface-variant sm:col-span-2">
            Inventário vazio para este personagem. Compras da loja da sessão e loot da mesa entram aqui.
          </p>
        ) : null}
      </div>

      {inspectItem ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspecionar ${inspectItem.name}`}
          onClick={() => setInspectItem(null)}
        >
          <div
            className="mesa-panel w-full max-w-lg space-y-3 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-secondary">
                  {CATEGORIES.find((c) => c.id === inspectItem.category)?.label ?? inspectItem.category} ·{' '}
                  {({ comum: 'Comum', incomum: 'Incomum', raro: 'Raro', ancestral: 'Ancestral', proibido: 'Proibido' } as Record<string, string>)[
                    inspectItem.rarity
                  ] ?? inspectItem.rarity}
                </p>
                <h3 className="font-serif text-xl text-on-surface">{inspectItem.name}</h3>
              </div>
              <button
                type="button"
                className="btn-secondary text-xs"
                autoFocus
                onClick={() => setInspectItem(null)}
              >
                Fechar
              </button>
            </div>
            <p className="text-sm leading-relaxed text-on-surface-variant">
              {inspectItem.description || 'Nenhuma descrição detalhada registrada para este item.'}
            </p>
            <div className="grid grid-cols-2 gap-2 rounded border border-outline-variant/40 bg-surface-container-low p-3 text-xs">
              <div>
                <span className="text-on-surface-variant">Peso:</span>{' '}
                <strong className="text-on-surface">{(inspectItem.weightKg ?? 0).toFixed(1)} kg</strong>
              </div>
              <div>
                <span className="text-on-surface-variant">Estado:</span>{' '}
                <strong className="text-on-surface">
                  {({ ok: 'Íntegro', broken: 'Quebrado', cooldown: 'Em recarga', drop: 'Descartável' } as Record<string, string>)[
                    inspectItem.status ?? 'ok'
                  ] ?? (inspectItem.status ?? 'ok')}
                </strong>
              </div>
              {inspectItem.durability ? (
                <div>
                  <span className="text-on-surface-variant">Desgaste:</span>{' '}
                  <strong className="text-on-surface">
                    {inspectItem.durability.current} de {inspectItem.durability.max}
                  </strong>
                </div>
              ) : null}
              {(inspectItem.healHp ?? 0) > 0 || (inspectItem.healMana ?? 0) > 0 || (inspectItem.healBlood ?? 0) > 0 ? (
                <div className="col-span-2">
                  <span className="text-on-surface-variant">Restauração:</span>{' '}
                  <strong className="text-emerald-300">
                    {[
                      (inspectItem.healHp ?? 0) > 0 ? `Cura HP +${inspectItem.healHp}` : null,
                      (inspectItem.healMana ?? 0) > 0 ? `Cura Mana +${inspectItem.healMana}` : null,
                      (inspectItem.healBlood ?? 0) > 0 ? `Cura Sangue +${inspectItem.healBlood}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </strong>
                </div>
              ) : null}
              {inspectItem.charges != null ? (
                <div>
                  <span className="text-on-surface-variant">Cargas:</span>{' '}
                  <strong className="text-on-surface">{inspectItem.charges}</strong>
                </div>
              ) : null}
              {inspectItem.statsLabel ? (
                <div className="col-span-2">
                  <span className="text-on-surface-variant">Efeito e Bônus:</span>{' '}
                  <strong className="text-secondary">{inspectItem.statsLabel}</strong>
                </div>
              ) : null}
              {inspectItem.slot ? (
                <div className="col-span-2">
                  <span className="text-on-surface-variant">Slot:</span>{' '}
                  <strong className="text-on-surface">{SLOT_LABELS[inspectItem.slot] ?? inspectItem.slot}</strong>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <button
                type="button"
                className="text-xs text-primary underline hover:opacity-80 disabled:opacity-50"
                disabled={actionDisabled}
                title={outsideOnlineSession ? 'Disponível apenas em sessão online aberta' : undefined}
                onClick={() => setConfirmDiscardItem(inspectItem)}
              >
                Descartar item permanentemente
              </button>
              {inspectItem.status === 'broken' && (inspectItem.salvageReturns?.length ?? 0) > 0 ? (
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={actionDisabled}
                  title={outsideOnlineSession ? 'Disponível apenas em sessão online aberta' : undefined}
                  onClick={() => void runAction(inspectItem, 'dismantle')}
                >
                  Quebrar e recuperar materiais
                </button>
              ) : null}
              <button type="button" className="btn-secondary text-xs" onClick={() => setInspectItem(null)}>
                Concluir inspeção
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(confirmDiscardItem)}
        title="Descartar item permanentemente?"
        description={
          confirmDiscardItem
            ? `Você perderá “${confirmDiscardItem.name}” da mochila sem reembolso.`
            : ''
        }
        confirmLabel="Descartar"
        busy={busy}
        onCancel={() => setConfirmDiscardItem(null)}
        onConfirm={() => {
          if (!confirmDiscardItem) return
          const target = confirmDiscardItem
          setConfirmDiscardItem(null)
          void runAction(target, 'discard')
        }}
      />
    </div>
  )
}
