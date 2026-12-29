import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { readProfileImageFile } from '../../lib/profileMedia'
import {
  ATTR_KEYS,
  CONSUMABLE_KINDS,
  EQUIPMENT_TYPES,
  MAX_ATTRIBUTE_MODS,
  RELIC_AMULET_TYPES,
  SERVICE_TYPES,
} from '../../lib/glossaryCatalog'
import { adminQueryKeys, invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import type { AttributeMod, CreateEntityPayload, EntityKind } from '../../types/sessionsAndCatalog'
import { api } from '../../services/api'
import { useCompendium } from '../../hooks/useCompendium'
import { useReferenceNames } from '../../hooks/useCompendiumNames'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/EmptyState'
import { FileDropzone } from '../ui/FileDropzone'
import { ToggleSwitch } from '../ui/ToggleSwitch'

type ShopTab = 'gear' | 'relic' | 'consumables' | 'food' | 'materials' | 'services'

export function AdminShopEditor() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<ShopTab>('gear')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState<string | undefined>()
  const { compendium } = useCompendium({ includeProposed: true })
  const equipmentNames = useReferenceNames('equipment_type', EQUIPMENT_TYPES)
  const relicNames = useReferenceNames('relic', RELIC_AMULET_TYPES)
  const [equipmentType, setEquipmentType] = useState<string>(EQUIPMENT_TYPES[0])
  const [relicType, setRelicType] = useState<string>(RELIC_AMULET_TYPES[0])
  const [serviceType, setServiceType] = useState<string>(SERVICE_TYPES[0])
  const [consumableKind, setConsumableKind] = useState<'daily' | 'food'>('food')
  const [healHp, setHealHp] = useState(0)
  const [healMana, setHealMana] = useState(0)
  const [healBlood, setHealBlood] = useState(0)
  const [mods, setMods] = useState<AttributeMod[]>([])
  const [priceAmount, setPriceAmount] = useState(2)
  const [priceCoin, setPriceCoin] = useState<'ouro' | 'prata' | 'bronze'>('prata')
  const [preservedCoins, setPreservedCoins] = useState<{ gold: number; silver: number; copper: number } | null>(null)
  const [stockTotal, setStockTotal] = useState(10)
  const [requiredLevel, setRequiredLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [publishOnSave, setPublishOnSave] = useState(true)
  const [vitrineQuery, setVitrineQuery] = useState('')
  const [missingImageOnly, setMissingImageOnly] = useState(false)
  const [chronicleScope, setChronicleScope] = useState('')
  const [narratorScope, setNarratorScope] = useState('')
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const quickImgInputRef = useRef<HTMLInputElement | null>(null)
  const quickImgTargetRef = useRef<string | null>(null)

  const kind: EntityKind =
    tab === 'services' || tab === 'consumables' || tab === 'food' ? 'consumable' : 'equipment'
  const shopCategory: 'gear' | 'consumables' | 'food' | 'materials' | 'services' =
    tab === 'relic' ? 'gear' : tab

  const { data: items = [] } = useQuery({
    queryKey: ['admin-entities', kind],
    queryFn: () => api.adminListEntities(kind),
  })
  const { data: shopLevels = {} } = useQuery({
    queryKey: ['admin-shop-levels'],
    queryFn: () => api.adminShopLevels(),
  })
  const { data: scheduledSessions = [] } = useQuery({
    queryKey: adminQueryKeys.scheduledSessions,
    queryFn: () => api.adminListScheduledSessions(),
  })
  const { data: masters = [] } = useQuery({
    queryKey: ['admin-masters'],
    queryFn: () => api.adminListMasters(),
  })

  const chronicleOptions = useMemo(() => {
    const byName = new Map<string, { value: string; active: boolean; scheduled: boolean }>()
    for (const s of scheduledSessions) {
      if (s.status === 'closed') continue
      const nameValue = s.chronicleName?.trim() || s.title.trim()
      if (!nameValue) continue
      const existing = byName.get(nameValue)
      byName.set(nameValue, {
        value: nameValue,
        active: Boolean(existing?.active || s.status === 'open'),
        scheduled: Boolean(existing?.scheduled || s.status === 'scheduled'),
      })
    }
    const saved = chronicleScope.trim()
    if (saved && !byName.has(saved)) {
      byName.set(saved, { value: saved, active: false, scheduled: false })
    }
    return [...byName.values()]
      .sort((a, b) => Number(b.active) - Number(a.active) || a.value.localeCompare(b.value, 'pt-BR', { sensitivity: 'base' }))
      .map((entry) => ({
        value: entry.value,
        label: entry.active ? `${entry.value} · mesa ativa` : entry.scheduled ? `${entry.value} · agendada` : entry.value,
      }))
  }, [scheduledSessions, chronicleScope])

  const masterOptions = useMemo(() => {
    const byEmail = new Map<string, { email: string; label: string }>()
    for (const m of masters) {
      const key = m.email.trim().toLowerCase()
      if (!key) continue
      const roleLabel = m.role === 'admin' ? 'Admin' : 'Narrador'
      byEmail.set(key, { email: key, label: `${m.displayName} · ${roleLabel}` })
    }
    const saved = narratorScope.trim().toLowerCase()
    if (saved && !byEmail.has(saved)) {
      byEmail.set(saved, { email: saved, label: saved })
    }
    return [...byEmail.values()]
  }, [masters, narratorScope])

  function resetForm() {
    setEditingId(null)
    setName('')
    setDescription('')
    setImageUrl(undefined)
    setMods([])
    setHealHp(0)
    setHealMana(0)
    setHealBlood(0)
    setPriceAmount(0)
    setPriceCoin('prata')
    setPreservedCoins(null)
    setStockTotal(10)
    setRequiredLevel(0)
    setChronicleScope('')
    setNarratorScope('')
    setError(null)
  }

  const create = useMutation({
    mutationFn: async (body: CreateEntityPayload) => {
      const row = await api.adminCreateEntity(body)
      await api.adminSetShopLevel(row.id, requiredLevel)
      if (publishOnSave && row.visibility === 'draft') {
        return api.adminPublishEntity(row.id)
      }
      return row
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      void qc.invalidateQueries({ queryKey: ['admin-shop-levels'] })
      invalidatePlayerPublishedContent(qc)
      resetForm()
    },
    onError: (e: Error) => setError(e.message),
  })

  const update = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: CreateEntityPayload }) => {
      const row = await api.adminUpdateEntity(id, body)
      await api.adminSetShopLevel(row.id, requiredLevel)
      if (publishOnSave && row.visibility === 'draft') {
        return api.adminPublishEntity(row.id)
      }
      return row
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      void qc.invalidateQueries({ queryKey: ['admin-shop-levels'] })
      invalidatePlayerPublishedContent(qc)
      resetForm()
    },
    onError: (e: Error) => setError(e.message),
  })

  const publish = useMutation({
    mutationFn: (id: string) => api.adminPublishEntity(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => setError(e.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => api.adminDeleteEntity(id),
    onSuccess: (_data, deletedId) => {
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      void qc.invalidateQueries({ queryKey: ['admin-shop-levels'] })
      invalidatePlayerPublishedContent(qc)
      if (editingId === deletedId) resetForm()
    },
    onError: (e: Error) => setError(e.message),
  })

  async function handleQuickImageUpload(file: File) {
    const targetId = quickImgTargetRef.current
    if (!targetId) return
    setUploadingId(targetId)
    setError(null)
    try {
      const encoded = await readProfileImageFile(file)
      await api.adminUpdateEntity(targetId, { imageUrl: encoded })
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      invalidatePlayerPublishedContent(qc)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar imagem.')
    } finally {
      setUploadingId(null)
      quickImgTargetRef.current = null
    }
  }

  function priceFieldsFromUi() {
    const amount = Math.max(0, Math.round(priceAmount))
    const base = preservedCoins ?? { gold: 0, silver: 0, copper: 0 }
    return {
      priceGold: priceCoin === 'ouro' ? amount : base.gold,
      priceSilver: priceCoin === 'prata' ? amount : base.silver,
      priceCopper: priceCoin === 'bronze' ? amount : base.copper,
    }
  }

  function applyPriceFromEntity(item: (typeof items)[number]) {
    const g = item.priceGold ?? 0
    const s = item.priceSilver ?? 0
    const c = item.priceCopper ?? 0
    setPreservedCoins({ gold: g, silver: s, copper: c })
    if (g > 0) {
      setPriceCoin('ouro')
      setPriceAmount(g)
    } else if (s > 0) {
      setPriceCoin('prata')
      setPriceAmount(s)
    } else if (c > 0) {
      setPriceCoin('bronze')
      setPriceAmount(c)
    } else {
      setPriceCoin('prata')
      setPriceAmount(0)
    }
  }

  function buildBody(): CreateEntityPayload | null {
    if (!name.trim()) return null
    const body: CreateEntityPayload = {
      kind,
      name: name.trim(),
      description,
      imageUrl: imageUrl ?? (editingId ? null : undefined),
      chronicleScope: chronicleScope.trim() || null,
      narratorScope: narratorScope.trim() || null,
      shopCategory,
      ...priceFieldsFromUi(),
      stockTotal,
      attributeMods: mods.slice(0, MAX_ATTRIBUTE_MODS),
      statsText: mods.map((m) => `${m.value > 0 ? '+' : ''}${m.value} ${m.attr}`).join(', '),
    }

    if (tab === 'gear') {
      body.equipmentType = equipmentType
    }
    if (tab === 'materials') {
      body.equipmentType = 'Material'
    }
    if (tab === 'relic') {
      body.classification = 'relic'
      body.relicAmuletType = relicType
    }
    if (tab === 'services') body.serviceType = serviceType
    if (tab === 'consumables' || tab === 'food') {
      body.consumableKind = tab === 'food' ? 'food' : consumableKind
      body.healHp = Math.max(0, Math.floor(healHp))
      body.healMana = Math.max(0, Math.floor(healMana))
      body.healBlood = Math.max(0, Math.floor(healBlood))
    }
    return body
  }

  function submit() {
    const body = buildBody()
    if (!body) return
    if (editingId) update.mutate({ id: editingId, body })
    else create.mutate(body)
  }

  function loadItem(item: (typeof items)[number]) {
    setEditingId(item.id)
    setName(item.name)
    setDescription(item.description ?? '')
    setImageUrl(item.imageUrl)
    setEquipmentType(item.equipmentType ?? equipmentNames[0] ?? EQUIPMENT_TYPES[0])
    setRelicType(item.relicAmuletType ?? relicNames[0] ?? RELIC_AMULET_TYPES[0])
    setServiceType(item.serviceType ?? SERVICE_TYPES[0])
    setConsumableKind(item.consumableKind ?? 'food')
    setHealHp(Math.max(0, Math.floor(item.healHp ?? 0)))
    setHealMana(Math.max(0, Math.floor(item.healMana ?? 0)))
    setHealBlood(Math.max(0, Math.floor(item.healBlood ?? 0)))
    setMods(item.attributeMods ?? [])
    applyPriceFromEntity(item)
    setStockTotal(item.stockTotal ?? 10)
    setRequiredLevel(shopLevels[item.id] ?? 0)
    setChronicleScope(item.chronicleScope ?? '')
    setNarratorScope(item.narratorScope ?? '')
    setError(null)
  }

  const q = vitrineQuery.trim().toLowerCase()
  const filtered = items.filter((i) => {
    const inTab =
      tab === 'gear'
        ? i.shopCategory === 'gear' && i.classification !== 'relic'
        : tab === 'relic'
          ? i.shopCategory === 'gear' && i.classification === 'relic'
          : i.shopCategory === tab
    if (!inTab) return false
    if (missingImageOnly && i.imageUrl) return false
    if (!q) return true
    return (
      i.name.toLowerCase().includes(q) ||
      (i.description ?? '').toLowerCase().includes(q) ||
      (i.equipmentType ?? '').toLowerCase().includes(q)
    )
  })

  const tabs: { id: ShopTab; label: string }[] = [
    { id: 'gear', label: 'Equipamentos' },
    { id: 'relic', label: 'Relíquias' },
    { id: 'consumables', label: 'Consumíveis' },
    { id: 'food', label: 'Alimentação' },
    { id: 'materials', label: 'Materiais' },
    { id: 'services', label: 'Serviços' },
  ]

  return (
    <div className="space-y-4">
      <input
        ref={quickImgInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void handleQuickImageUpload(file)
        }}
      />

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tab-feudal uppercase tracking-wider ${tab === t.id ? 'tab-feudal--active' : ''}`}
            onClick={() => {
              setTab(t.id)
              resetForm()
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <section className="admin-form-panel admin-form-panel--compact">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-label-sm text-xs text-secondary uppercase">
              {editingId ? 'Editar' : 'Cadastrar'} — {tabs.find((t) => t.id === tab)?.label}
            </h2>
          </div>
          {editingId ? (
            <button type="button" className="btn-secondary text-xs" onClick={resetForm}>
              Novo item
            </button>
          ) : null}
        </header>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-xs uppercase text-on-surface-variant">
            Nome
            <input className="input-feudal mt-1 normal-case" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {tab === 'gear' ? (
            <label className="block text-xs uppercase text-on-surface-variant">
              Tipo de equipamento
              <select
                className="input-feudal mt-1 normal-case"
                value={equipmentType}
                onChange={(e) => setEquipmentType(e.target.value)}
              >
                {equipmentNames.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {tab === 'relic' ? (
            <label className="block text-xs uppercase text-on-surface-variant">
              Tipo de relíquia
              <select
                className="input-feudal mt-1 normal-case"
                value={relicType}
                onChange={(e) => setRelicType(e.target.value)}
              >
                {relicNames.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {tab === 'services' ? (
            <label className="block text-xs uppercase text-on-surface-variant">
              Tipo de serviço ou Ofício vinculado
              <select
                className="input-feudal mt-1 normal-case"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
              >
                <optgroup label="Serviços clássicos">
                  {SERVICE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Ofícios do compêndio">
                  {compendium.crafts.map((craft) => (
                    <option key={craft.itemKey || craft.id} value={`Ofício: ${craft.name}`}>
                      Ofício: {craft.name} — {craft.groupName || 'geral'}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
          ) : null}
          {tab === 'consumables' ? (
            <label className="block text-xs uppercase text-on-surface-variant">
              Classificação
              <select
                className="input-feudal mt-1 normal-case"
                value={consumableKind}
                onChange={(e) => setConsumableKind(e.target.value as 'daily' | 'food')}
              >
                {CONSUMABLE_KINDS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        {(tab === 'consumables' || tab === 'food') && (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs uppercase text-on-surface-variant">
              Cura HP inteira
              <input
                type="number"
                min={0}
                step={1}
                className="input-feudal mt-1"
                value={healHp}
                onChange={(e) => setHealHp(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Cura Mana inteira
              <input
                type="number"
                min={0}
                step={1}
                className="input-feudal mt-1"
                value={healMana}
                onChange={(e) => setHealMana(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Cura Sangue inteira
              <input
                type="number"
                min={0}
                step={1}
                className="input-feudal mt-1"
                value={healBlood}
                onChange={(e) => setHealBlood(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              />
            </label>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs uppercase text-on-surface-variant">
              Nome da Crônica
              <select
                className="input-feudal mt-1 normal-case"
                value={chronicleScope}
                onChange={(e) => setChronicleScope(e.target.value)}
              >
                <option value="">Mercado global · sem crônica específica</option>
                {chronicleOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Mestres
              <select
                className="input-feudal mt-1 normal-case"
                value={narratorScope}
                onChange={(e) => setNarratorScope(e.target.value)}
              >
                <option value="">Mercado global · sem mestre específico</option>
                {masterOptions.map((opt) => (
                  <option key={opt.email} value={opt.email}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <label className="block text-xs uppercase text-on-surface-variant">
          Descrição
          <textarea
            className="input-feudal textarea-compact mt-1"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>

        <div className="space-y-2">
          <p className="text-xs uppercase text-on-surface-variant">Imagem</p>
          <FileDropzone
            variant="compact"
            icon="add_photo_alternate"
            label="Escolher foto do item"
            hint="PNG, JPG ou WebP"
            accept="image/*"
            onFilesSelected={async (files) => {
              const file = files[0]
              if (!file) return
              try {
                setImageUrl(await readProfileImageFile(file))
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Falha no upload')
              }
            }}
          />
          {imageUrl ? (
            <div className="mt-2 flex items-center gap-3">
              <img src={imageUrl} alt="" className="h-24 w-24 rounded border border-outline-variant/40 object-cover" />
              <button
                type="button"
                className="btn-ghost-danger"
                onClick={() => setImageUrl(undefined)}
              >
                Remover imagem
              </button>
            </div>
          ) : null}
        </div>

        {(tab === 'gear' || tab === 'relic') && (
          <div>
            <p className="text-xs uppercase text-on-surface-variant">
              Atributos {tab === 'relic' ? 'de força, velocidade, dano, maldições e mana' : 'opcionais'} — até{' '}
              {MAX_ATTRIBUTE_MODS}
            </p>
            <ul className="mt-2 space-y-2">
              {mods.map((mod, idx) => (
                <li key={idx} className="flex flex-wrap gap-2">
                  <select
                    className="input-feudal w-auto normal-case"
                    value={mod.attr}
                    onChange={(e) =>
                      setMods((prev) => prev.map((m, i) => (i === idx ? { ...m, attr: e.target.value } : m)))
                    }
                  >
                    {ATTR_KEYS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    className="input-feudal w-24"
                    value={mod.value}
                    onChange={(e) =>
                      setMods((prev) =>
                        prev.map((m, i) => (i === idx ? { ...m, value: Number(e.target.value) || 0 } : m)),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setMods((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Remover
                  </button>
                </li>
              ))}
            </ul>
            {mods.length < MAX_ATTRIBUTE_MODS ? (
              <button
                type="button"
                className="btn-secondary mt-2"
                onClick={() => setMods((prev) => [...prev, { attr: tab === 'relic' ? 'forca' : 'velocidade', value: 1 }])}
              >
                + atributo
              </button>
            ) : null}
          </div>
        )}

        <div className="space-y-3">
          <div className="block text-xs uppercase text-on-surface-variant">
            <span>Preço e moeda</span>
            <div className="mt-1 flex items-stretch overflow-hidden rounded-md border border-border-strong bg-bg-inset focus-within:border-accent-primary-hover focus-within:shadow-[0_0_0_3px_rgba(158,42,43,0.22)]">
              <input
                type="number"
                min={0}
                aria-label="Preço"
                className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-sm text-text-primary focus:outline-none"
                value={priceAmount}
                onChange={(e) => setPriceAmount(Number(e.target.value) || 0)}
              />
              <select
                className="w-28 shrink-0 border-l border-border-subtle bg-surface px-3 py-2.5 text-sm text-text-primary focus:outline-none"
                value={priceCoin}
                onChange={(e) => setPriceCoin(e.target.value as 'ouro' | 'prata' | 'bronze')}
                aria-label="Tipo de moeda"
              >
                <option value="ouro">Ouro</option>
                <option value="prata">Prata</option>
                <option value="bronze">Bronze</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs uppercase text-on-surface-variant">
              Nível mínimo para comprar
              <input
                type="number"
                min={0}
                max={20}
                className="input-feudal mt-1"
                value={requiredLevel}
                onChange={(e) => setRequiredLevel(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Estoque total
              <input
                type="number"
                min={0}
                className="input-feudal mt-1"
                value={stockTotal}
                onChange={(e) => setStockTotal(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              />
            </label>
          </div>
        </div>

        <ToggleSwitch
          checked={publishOnSave}
          onChange={setPublishOnSave}
          label="Publicar na loja do jogador ao salvar"
        />

        {error ? <p className="text-sm text-primary">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={create.isPending || update.isPending}
            onClick={submit}
          >
            {publishOnSave ? 'Salvar e publicar' : 'Salvar rascunho'}
          </button>
          {editingId ? (
            <button type="button" className="btn-secondary" onClick={resetForm}>
              Novo item
            </button>
          ) : null}
        </div>
      </section>

      <section className="mesa-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-label-sm text-xs text-secondary uppercase">Itens desta vitrine</h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`tab-feudal px-3 py-1 text-xs uppercase ${missingImageOnly ? 'tab-feudal--active' : ''}`}
              onClick={() => setMissingImageOnly((v) => !v)}
            >
              Sem Imagem
            </button>
            <div className="relative min-w-0 w-full flex-1 sm:w-64">
              <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
                search
              </span>
              <input
                aria-label="Buscar item nesta vitrine"
                className="input-feudal input-feudal--icon w-full"
                placeholder="Buscar item…"
                value={vitrineQuery}
                onChange={(e) => setVitrineQuery(e.target.value)}
              />
            </div>
          </div>
        </div>
        <ul className="mt-3 space-y-2">
          {filtered.map((item) => (
            <li
              key={item.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm ${
                editingId === item.id ? 'border-secondary/50 bg-secondary/10' : 'border-outline-variant/40'
              }`}
            >
              <div className="flex items-center gap-3">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" />
                ) : (
                  <span className="material-symbols-outlined text-outline" aria-hidden="true">inventory_2</span>
                )}
                <div>
                  <p className="font-serif text-on-surface">{item.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className={item.visibility === 'published' ? 'badge-success' : 'badge-warning'}>
                      {item.visibility === 'published' ? 'Publicado' : 'Rascunho'}
                    </span>
                    <span className={item.stockTotal === 0 ? 'badge-warning' : 'badge-neutral'}>
                      estoque {item.stockTotal ?? 'ilimitado'}
                    </span>
                    {!item.imageUrl ? <span className="badge-neutral">Sem Imagem</span> : null}
                    {(item.equipmentType || item.relicAmuletType || item.serviceType || item.consumableKind) ? (
                      <span className="text-xs text-text-secondary">
                        {item.equipmentType ||
                          item.relicAmuletType ||
                          item.serviceType ||
                          (item.consumableKind === 'daily'
                            ? 'Uso diário'
                            : item.consumableKind === 'food'
                              ? 'Alimento'
                              : item.consumableKind)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={uploadingId === item.id}
                  onClick={() => {
                    quickImgTargetRef.current = item.id
                    quickImgInputRef.current?.click()
                  }}
                >
                  {uploadingId === item.id ? 'Enviando…' : 'Enviar Imagem'}
                </button>
                <button type="button" className="btn-secondary text-xs" onClick={() => loadItem(item)}>
                  Editar
                </button>
                {item.visibility === 'draft' ? (
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    disabled={publish.isPending}
                    onClick={() => publish.mutate(item.id)}
                  >
                    Publicar
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-ghost-danger"
                  disabled={remove.isPending}
                  onClick={() => setConfirmDelete({ id: item.id, name: item.name })}
                >
                  Excluir
                </button>
              </div>
            </li>
          ))}
          {filtered.length === 0 ? (
            <li>
              <EmptyState
                compact
                icon="storefront"
                title="Nenhum item nesta vitrine"
                description="Cadastre um item acima para disponibilizar nesta categoria do mercado."
              />
            </li>
          ) : null}
        </ul>
      </section>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Excluir item da loja?"
        description={
          confirmDelete
            ? `O item “${confirmDelete.name}” será removido permanentemente do catálogo da loja.`
            : ''
        }
        confirmLabel="Excluir"
        busy={remove.isPending}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return
          const id = confirmDelete.id
          setConfirmDelete(null)
          remove.mutate(id)
        }}
      />
    </div>
  )
}
