import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { readProfileImageFile } from '../../lib/profileMedia'
import {
  ATTR_KEYS,
  GLOSSARY_CLASSES,
  MAGIC_TYPES,
  MAX_ATTRIBUTE_MODS,
  MONSTER_TYPES,
  EQUIPMENT_TYPES,
  CONSUMABLE_KINDS,
  RELIC_AMULET_TYPES,
  THREAT_LEVELS,
  defaultCreatureStats,
  type GlossaryClassId,
  type ThreatLevelId,
} from '../../lib/glossaryCatalog'
import { invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import type { AttributeMod, ChronicleEntity, CreateEntityPayload } from '../../types/sessionsAndCatalog'
import { api } from '../../services/api'
import { useReferenceGroups, useReferenceNames } from '../../hooks/useCompendiumNames'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/EmptyState'
import { FileDropzone } from '../ui/FileDropzone'
import { ToggleSwitch } from '../ui/ToggleSwitch'
import { GlossaryMonsterSheetFields } from './GlossaryMonsterSheetFields'

const emptyMods = (): AttributeMod[] => [{ attr: 'forca', value: 1 }]

export function AdminGlossaryEditor({ importSlot }: { importSlot?: ReactNode } = {}) {
  const qc = useQueryClient()
  const [editorMode, setEditorMode] = useState<'manual' | 'import'>('manual')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null)
  const [classification, setClassification] = useState<GlossaryClassId>('grimoire')
  const [pricedKind, setPricedKind] = useState<'' | 'equipment' | 'consumable' | 'material'>('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState<string | undefined>()
  const [creatureType, setCreatureType] = useState<string>(MONSTER_TYPES[0])
  const [customCreatureType, setCustomCreatureType] = useState('')
  const [threatLevel, setThreatLevel] = useState<ThreatLevelId>('comum')
  const [hpMax, setHpMax] = useState(40)
  const [manaMax, setManaMax] = useState(20)
  const monsterNames = useReferenceGroups('monster_type', MONSTER_TYPES)
  const magicNames = useReferenceNames('magic', MAGIC_TYPES)
  const equipmentNames = useReferenceGroups('equipment_type', EQUIPMENT_TYPES)
  const relicNames = useReferenceNames('relic', RELIC_AMULET_TYPES)
  const [relicAmuletType, setRelicAmuletType] = useState<string>(RELIC_AMULET_TYPES[0])
  const [magicType, setMagicType] = useState<string>(MAGIC_TYPES[0])
  const [cooldownText, setCooldownText] = useState('1 turno')
  const [mods, setMods] = useState<AttributeMod[]>(emptyMods())
  const [bestiaryTier, setBestiaryTier] = useState<'known' | 'classified' | 'rumors'>('classified')
  const [rarity, setRarity] = useState<'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'>('comum')
  const [weightKg, setWeightKg] = useState(0.5)
  const [shopPickId, setShopPickId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [creatureSize, setCreatureSize] = useState('Médio')
  const [creatureSpeed, setCreatureSpeed] = useState('9 m')
  const [creatureSenses, setCreatureSenses] = useState('Visão noturna')
  const [defenseNote, setDefenseNote] = useState('')
  const [primaryAttackName, setPrimaryAttackName] = useState('Golpe devastador')
  const [primaryAttackDesc, setPrimaryAttackDesc] = useState('')
  const [secondaryAttackName, setSecondaryAttackName] = useState('Investida e pressão')
  const [secondaryAttackDesc, setSecondaryAttackDesc] = useState('')
  const [sceneTrigger, setSceneTrigger] = useState(
    'Quando o HP cai abaixo de 50%, a criatura muda de postura e prioriza alvos isolados.',
  )
  const [narratorNotes, setNarratorNotes] = useState('')
  const [signs, setSigns] = useState('')
  const [weaknesses, setWeaknesses] = useState('')
  const [resistances, setResistances] = useState('')
  const [phasesCount, setPhasesCount] = useState<1 | 2>(1)
  const [phase2Name, setPhase2Name] = useState('')
  const [baseXp, setBaseXp] = useState(0)
  const [creatureStats, setCreatureStats] = useState(defaultCreatureStats())
  const [passiveText, setPassiveText] = useState('')
  const [missingImageOnly, setMissingImageOnly] = useState(false)
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const quickImgInputRef = useRef<HTMLInputElement | null>(null)
  const quickImgTargetRef = useRef<string | null>(null)

  const { data: archives = [] } = useQuery({
    queryKey: ['admin-entities', 'archive'],
    queryFn: () => api.adminListEntities('archive'),
  })
  const { data: monsters = [] } = useQuery({
    queryKey: ['admin-entities', 'monster'],
    queryFn: () => api.adminListEntities('monster'),
  })
  const { data: shopGear = [] } = useQuery({
    queryKey: ['admin-entities', 'equipment'],
    queryFn: () => api.adminListEntities('equipment'),
  })
  const { data: shopConsumables = [] } = useQuery({
    queryKey: ['admin-entities', 'consumable'],
    queryFn: () => api.adminListEntities('consumable'),
  })

  const shopCatalog = useMemo(
    () =>
      [...shopGear, ...shopConsumables].sort((a, b) =>
        a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
      ),
    [shopGear, shopConsumables],
  )

  const savedCustomTypes = useMemo(() => {
    const preset = new Set(monsterNames.map((t) => t.toLowerCase()))
    const extras = new Set<string>()
    for (const m of monsters) {
      const t = m.creatureType?.trim()
      if (t && !preset.has(t.toLowerCase()) && t.toLowerCase() !== 'outro') extras.add(t)
    }
    return [...extras].sort((a, b) => a.localeCompare(b))
  }, [monsters, monsterNames])

  const typeOptions = useMemo(
    () => [...monsterNames, ...savedCustomTypes.filter((name) => !monsterNames.includes(name))],
    [monsterNames, savedCustomTypes],
  )

  function resetForm() {
    setEditingId(null)
    setClassification('grimoire')
    setName('')
    setDescription('')
    setImageUrl(undefined)
    setCustomCreatureType('')
    setCreatureType(monsterNames[0] ?? MONSTER_TYPES[0])
    setThreatLevel('comum')
    setHpMax(40)
    setManaMax(20)
    setRelicAmuletType(relicNames[0] ?? RELIC_AMULET_TYPES[0])
    setMagicType(magicNames[0] ?? MAGIC_TYPES[0])
    setCooldownText('1 turno')
    setMods(emptyMods())
    setBestiaryTier('classified')
    setRarity('comum')
    setWeightKg(0.5)
    setShopPickId('')
    setCreatureSize('Médio')
    setCreatureSpeed('9 m')
    setCreatureSenses('Visão noturna')
    setDefenseNote('')
    setPrimaryAttackName('Golpe devastador')
    setPrimaryAttackDesc('')
    setSecondaryAttackName('Investida e pressão')
    setSecondaryAttackDesc('')
    setSceneTrigger(
      'Quando o HP cai abaixo de 50%, a criatura muda de postura e prioriza alvos isolados.',
    )
    setNarratorNotes('')
    setSigns('')
    setWeaknesses('')
    setResistances('')
    setPhasesCount(1)
    setPhase2Name('')
    setBaseXp(0)
    setCreatureStats(defaultCreatureStats())
    setPassiveText('')
    setError(null)
  }

  function applyShopItem(item: ChronicleEntity) {
    setName(item.name)
    setDescription(item.description ?? '')
    setImageUrl(item.imageUrl)
    if (item.relicAmuletType) {
      setRelicAmuletType(item.relicAmuletType ?? relicNames[0] ?? RELIC_AMULET_TYPES[0])
    }
    if (item.attributeMods?.length) {
      setMods(item.attributeMods)
    }
    if (item.rarity) setRarity(item.rarity)
    if (item.weightKg != null) setWeightKg(item.weightKg)
  }

  function loadItem(item: ChronicleEntity) {
    const storedClass = String(item.classification ?? '')
    const cls = (
      storedClass === 'magic' ? 'grimoire' : storedClass || (item.kind === 'monster' ? 'monster' : 'grimoire')
    ) as GlossaryClassId
    setEditingId(item.id)
    setClassification(cls)
    setName(item.name)
    setDescription(item.description ?? '')
    setImageUrl(item.imageUrl)
    setRarity(item.rarity ?? 'comum')
    setWeightKg(item.weightKg ?? 0.5)
    setThreatLevel((item.threatLevel as ThreatLevelId) ?? 'comum')
    setHpMax(item.hpMax ?? 40)
    setManaMax(item.manaMax ?? 20)
    setBestiaryTier(item.bestiaryTier ?? 'classified')
    setMagicType(item.magicType ?? magicNames[0] ?? MAGIC_TYPES[0])
    setCooldownText(item.cooldownText ?? '1 turno')
    setRelicAmuletType(item.relicAmuletType ?? relicNames[0] ?? RELIC_AMULET_TYPES[0])
    setMods(item.attributeMods?.length ? item.attributeMods : emptyMods())
    const ct = item.creatureType?.trim() ?? monsterNames[0] ?? MONSTER_TYPES[0]
    if (monsterNames.includes(ct) || savedCustomTypes.includes(ct)) {
      setCreatureType(ct)
      setCustomCreatureType('')
    } else {
      setCreatureType('Outro')
      setCustomCreatureType(ct)
    }
    const fromShop = shopCatalog.find((s) => s.name === item.name)
    setShopPickId(fromShop?.id ?? '')
    setCreatureSize(item.creatureSize ?? 'Médio')
    setCreatureSpeed(item.creatureSpeed ?? '9 m')
    setCreatureSenses(item.creatureSenses ?? 'Visão noturna')
    setDefenseNote(item.defenseNote ?? '')
    setPrimaryAttackName(item.primaryAttackName ?? 'Golpe devastador')
    setPrimaryAttackDesc(item.primaryAttackDesc ?? '')
    setSecondaryAttackName(item.secondaryAttackName ?? 'Investida e pressão')
    setSecondaryAttackDesc(item.secondaryAttackDesc ?? '')
    setSceneTrigger(
      item.sceneTrigger ??
        'Quando o HP cai abaixo de 50%, a criatura muda de postura e prioriza alvos isolados.',
    )
    setNarratorNotes(item.narratorNotes ?? '')
    setSigns(item.signs ?? '')
    setWeaknesses(item.weaknesses ?? '')
    setResistances(item.resistances ?? '')
    setPhasesCount(item.phasesCount === 2 ? 2 : 1)
    setPhase2Name(item.phase2Name ?? '')
    setBaseXp(Math.max(0, Math.floor(item.baseXp ?? 0)))
    setCreatureStats(item.creatureStats ?? defaultCreatureStats())
    setPassiveText((item.passiveTraits ?? []).join('\n'))
    setError(null)
  }

  function buildBody(): CreateEntityPayload | null {
    if (!name.trim()) return null
    const isMonster = classification === 'monster'
    const resolvedType = creatureType === 'Outro' ? customCreatureType.trim() : creatureType.trim()
    if (isMonster && creatureType === 'Outro' && !resolvedType) {
      setError('Informe o tipo personalizado do monstro.')
      return null
    }
    const body: CreateEntityPayload = {
      kind: isMonster ? 'monster' : 'archive',
      name: name.trim(),
      description,
      classification,
      imageUrl: imageUrl ?? (editingId ? null : undefined),
      rarity,
      weightKg,
      archiveCategory: isMonster
        ? 'relics'
        : classification === 'grimoire'
          ? 'rituals'
          : classification === 'relic'
            ? 'relics'
            : 'chronicles',
      bestiaryTier: isMonster ? bestiaryTier : undefined,
      ...(pricedKind
        ? { extraMetadata: { pricedItemKind: pricedKind, pricedItemType: creatureType } }
        : {}),
    }

    if (isMonster) {
      body.creatureType = resolvedType
      body.threatLevel = threatLevel
      body.hpMax = hpMax
      body.manaMax = manaMax
      body.statsText = `HP ${hpMax} · Mana ${manaMax} · Tipo ${resolvedType} · Nível ${threatLevel}`
      body.creatureSize = creatureSize
      body.creatureSpeed = creatureSpeed
      body.creatureSenses = creatureSenses
      body.defenseNote = defenseNote
      body.primaryAttackName = primaryAttackName
      body.primaryAttackDesc = primaryAttackDesc
      body.secondaryAttackName = secondaryAttackName
      body.secondaryAttackDesc = secondaryAttackDesc
      body.sceneTrigger = sceneTrigger
      body.narratorNotes = narratorNotes
      body.signs = signs.trim() || undefined
      body.weaknesses = weaknesses.trim() || undefined
      body.resistances = resistances.trim() || undefined
      body.phasesCount = phasesCount
      body.phase2Name = phase2Name.trim() || undefined
      body.baseXp = Math.max(0, Math.floor(baseXp))
      body.creatureStats = creatureStats
      body.passiveTraits = passiveText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
    } else if (classification === 'grimoire') {
      body.magicType = magicType
      body.cooldownText = cooldownText
      body.statsText = `Magia: ${magicType} · Recarga: ${cooldownText}`
    } else {
      body.relicAmuletType = relicAmuletType
      body.attributeMods = mods.slice(0, MAX_ATTRIBUTE_MODS)
      body.statsText = mods.map((m) => `${m.value > 0 ? '+' : ''}${m.value} ${m.attr}`).join(', ')
    }
    return body
  }

  const create = useMutation({
    mutationFn: async (body: CreateEntityPayload) => {
      const row = await api.adminCreateEntity(body)
      if (publishOnSave && row.visibility === 'draft') {
        return api.adminPublishEntity(row.id)
      }
      return row
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      invalidatePlayerPublishedContent(qc)
      resetForm()
    },
    onError: (e: Error) => setError(e.message),
  })

  const update = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: CreateEntityPayload }) => {
      const row = await api.adminUpdateEntity(id, body)
      if (publishOnSave && row.visibility === 'draft') {
        return api.adminPublishEntity(row.id)
      }
      return row
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      invalidatePlayerPublishedContent(qc)
      resetForm()
    },
    onError: (e: Error) => setError(e.message),
  })

  const publish = useMutation({
    mutationFn: (id: string) => api.adminPublishEntity(id),
    onSuccess: () => {
      setError(null)
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => setError(e.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => api.adminDeleteEntity(id),
    onSuccess: (_data, deletedId) => {
      setError(null)
      void qc.invalidateQueries({ queryKey: ['admin-entities'] })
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
      setError(err instanceof Error ? err.message : 'Falha ao enviar imagem do registro.')
    } finally {
      setUploadingId(null)
      quickImgTargetRef.current = null
    }
  }

  function submit() {
    const body = buildBody()
    if (!body) return
    if (editingId) update.mutate({ id: editingId, body })
    else create.mutate(body)
  }

  const [registryQuery, setRegistryQuery] = useState('')
  const [registryRarity, setRegistryRarity] = useState('all')
  const [registrySort, setRegistrySort] = useState<'recent' | 'name'>('recent')
  const [publishOnSave, setPublishOnSave] = useState(true)

  const entries = useMemo(
    () =>
      [
        ...archives.map((a) => ({ ...a, _class: a.classification ?? 'grimoire' })),
        ...monsters.map((m) => ({ ...m, _class: 'monster' as const })),
      ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [archives, monsters],
  )

  const filteredEntries = useMemo(() => {
    const q = registryQuery.trim().toLowerCase()
    let list = entries.filter((item) => {
      if (missingImageOnly && item.imageUrl) return false
      if (registryRarity !== 'all' && (item.rarity ?? 'comum') !== registryRarity) return false
      if (!q) return true
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description ?? '').toLowerCase().includes(q) ||
        (item.creatureType ?? '').toLowerCase().includes(q)
      )
    })
    if (registrySort === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    }
    return list
  }, [entries, missingImageOnly, registryQuery, registryRarity, registrySort])

  const saving = create.isPending || update.isPending

  const formPanel = (
    <section className="admin-form-panel admin-form-panel--compact flex h-full flex-col">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-label-sm text-xs text-secondary uppercase">
            {editingId ? 'Editar entrada do glossário' : 'Cadastrar no glossário'}
          </h2>
        </div>
        {editingId ? (
          <button type="button" className="btn-secondary text-xs" onClick={resetForm}>
            Novo cadastro
          </button>
        ) : null}
      </header>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-xs uppercase text-on-surface-variant">
          Classificação
          <select
            className="input-feudal mt-1 normal-case"
            value={classification}
            onChange={(e) => setClassification(e.target.value as GlossaryClassId)}
          >
            {GLOSSARY_CLASSES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Nome
          <input
            className="input-feudal mt-1 normal-case"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome do registro"
          />
        </label>
      </div>

      {classification !== 'monster' ? (
        <label className="block text-xs uppercase text-on-surface-variant">
          Tipo de item com preço
          <select
            className="input-feudal mt-1 normal-case"
            value={pricedKind}
            onChange={(e) => setPricedKind(e.target.value as '' | 'equipment' | 'consumable' | 'material')}
          >
            <option value="">Sem preço de vitrine</option>
            <option value="equipment">Equipamento</option>
            <option value="consumable">Consumível</option>
            <option value="material">Material</option>
          </select>
          {pricedKind === 'equipment' ? (
            <span className="mt-1 block text-[11px] normal-case text-on-surface-variant">
              Categorias de equipamento: {equipmentNames.slice(0, 8).join(', ')}
            </span>
          ) : null}
          {pricedKind === 'consumable' ? (
            <span className="mt-1 block text-[11px] normal-case text-on-surface-variant">
              {CONSUMABLE_KINDS.map((item) => item.label).join(' · ')}
            </span>
          ) : null}
        </label>
      ) : null}

      {classification !== 'monster' && shopCatalog.length > 0 ? (
        <label className="block text-xs uppercase text-on-surface-variant">
          Preencher a partir da loja — opcional
          <select
            className="input-feudal mt-1 normal-case"
            value={shopPickId}
            onChange={(e) => {
              const id = e.target.value
              setShopPickId(id)
              const picked = shopCatalog.find((s) => s.id === id)
              if (picked) applyShopItem(picked)
            }}
          >
            <option value="">Manter nome e campos atuais…</option>
            {shopCatalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.shopCategory
                  ? ` · ${
                      item.shopCategory === 'consumables'
                        ? 'Consumível'
                        : item.shopCategory === 'food'
                          ? 'Alimentação'
                          : item.shopCategory === 'materials'
                            ? 'Material'
                            : item.shopCategory === 'services'
                              ? 'Serviço'
                              : 'Equipamento'
                    }`
                  : ''}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <label className="block text-xs uppercase text-on-surface-variant">
        Descrição
        <textarea
          className="input-feudal textarea-compact mt-1"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-xs uppercase text-on-surface-variant">
          Raridade
          <select
            className="input-feudal mt-1 normal-case"
            value={rarity}
            onChange={(e) => setRarity(e.target.value as typeof rarity)}
          >
            <option value="comum">Comum</option>
            <option value="incomum">Incomum</option>
            <option value="raro">Raro</option>
            <option value="ancestral">Ancestral</option>
            <option value="proibido">Proibido</option>
          </select>
        </label>
        {classification === 'monster' ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Tipo de nível
            <select
              className="input-feudal mt-1 normal-case"
              value={threatLevel}
              onChange={(e) => setThreatLevel(e.target.value as ThreatLevelId)}
            >
              {THREAT_LEVELS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block text-xs uppercase text-on-surface-variant">
            Peso em kg
            <input
              type="number"
              min={0}
              step={0.1}
              className="input-feudal mt-1"
              value={weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
            />
          </label>
        )}
      </div>

      {classification === 'monster' ? (
        <label className="block text-xs uppercase text-on-surface-variant md:max-w-xs">
          Peso em kg
          <input
            type="number"
            min={0}
            step={0.1}
            className="input-feudal mt-1"
            value={weightKg}
            onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
          />
        </label>
      ) : null}

      <div className="space-y-2">
        <p className="text-xs uppercase text-on-surface-variant">Imagem ou ilustração</p>
        <FileDropzone
          variant="compact"
          icon="add_photo_alternate"
          label="Escolher imagem"
          hint="PNG, JPG ou WebP"
          accept="image/*"
          onFilesSelected={async (files) => {
            const file = files[0]
            if (!file) return
            try {
              setImageUrl(await readProfileImageFile(file))
              setError(null)
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Falha no upload')
            }
          }}
        />
        {imageUrl ? (
          <div className="mt-2 flex items-center gap-3">
            <img src={imageUrl} alt="" className="h-24 w-24 rounded border border-outline-variant/40 object-cover" loading="lazy" />
            <button
              type="button"
              className="btn-ghost-danger"
              onClick={() => setImageUrl(undefined)}
            >
              Limpar imagem
            </button>
          </div>
        ) : null}
      </div>

      {classification === 'monster' ? (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="block text-xs uppercase text-on-surface-variant">
              Tipo de monstro
              <select
                className="input-feudal mt-1 normal-case"
                value={typeOptions.includes(creatureType) ? creatureType : 'Outro'}
                onChange={(e) => {
                  const next = e.target.value
                  setCreatureType(next)
                  if (next !== 'Outro') setCustomCreatureType('')
                }}
              >
                {typeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {creatureType === 'Outro' ? (
              <label className="block text-xs uppercase text-on-surface-variant md:col-span-2">
                Escrever tipo
                <input
                  className="input-feudal mt-1 normal-case"
                  value={customCreatureType}
                  onChange={(e) => setCustomCreatureType(e.target.value)}
                  placeholder="Ex: Homúnculo de ossos"
                />
              </label>
            ) : null}
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="block text-xs uppercase text-on-surface-variant">
              HP máx.
              <input
                type="number"
                min={1}
                className="input-feudal mt-1"
                value={hpMax}
                onChange={(e) => setHpMax(Number(e.target.value) || 1)}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Mana máx.
              <input
                type="number"
                min={0}
                className="input-feudal mt-1"
                value={manaMax}
                onChange={(e) => setManaMax(Number(e.target.value) || 0)}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Camada do bestiário
              <select
                className="input-feudal mt-1 normal-case"
                value={bestiaryTier}
                onChange={(e) => setBestiaryTier(e.target.value as typeof bestiaryTier)}
              >
                <option value="known">Conhecido</option>
                <option value="classified">Classificado</option>
                <option value="rumors">Rumores</option>
              </select>
            </label>
          </div>
          <GlossaryMonsterSheetFields
            creatureSize={creatureSize}
            creatureSpeed={creatureSpeed}
            creatureSenses={creatureSenses}
            defenseNote={defenseNote}
            primaryAttackName={primaryAttackName}
            primaryAttackDesc={primaryAttackDesc}
            secondaryAttackName={secondaryAttackName}
            secondaryAttackDesc={secondaryAttackDesc}
            sceneTrigger={sceneTrigger}
            narratorNotes={narratorNotes}
            signs={signs}
            weaknesses={weaknesses}
            resistances={resistances}
            phasesCount={phasesCount}
            phase2Name={phase2Name}
            baseXp={baseXp}
            creatureStats={creatureStats}
            passiveText={passiveText}
            onChange={(patch) => {
              if (patch.creatureSize !== undefined) setCreatureSize(patch.creatureSize)
              if (patch.creatureSpeed !== undefined) setCreatureSpeed(patch.creatureSpeed)
              if (patch.creatureSenses !== undefined) setCreatureSenses(patch.creatureSenses)
              if (patch.defenseNote !== undefined) setDefenseNote(patch.defenseNote)
              if (patch.primaryAttackName !== undefined) setPrimaryAttackName(patch.primaryAttackName)
              if (patch.primaryAttackDesc !== undefined) setPrimaryAttackDesc(patch.primaryAttackDesc)
              if (patch.secondaryAttackName !== undefined) setSecondaryAttackName(patch.secondaryAttackName)
              if (patch.secondaryAttackDesc !== undefined) setSecondaryAttackDesc(patch.secondaryAttackDesc)
              if (patch.sceneTrigger !== undefined) setSceneTrigger(patch.sceneTrigger)
              if (patch.narratorNotes !== undefined) setNarratorNotes(patch.narratorNotes)
              if (patch.signs !== undefined) setSigns(patch.signs)
              if (patch.weaknesses !== undefined) setWeaknesses(patch.weaknesses)
              if (patch.resistances !== undefined) setResistances(patch.resistances)
              if (patch.phasesCount !== undefined) setPhasesCount(patch.phasesCount === 2 ? 2 : 1)
              if (patch.phase2Name !== undefined) setPhase2Name(patch.phase2Name)
              if (patch.baseXp !== undefined) setBaseXp(Math.max(0, Math.floor(patch.baseXp)))
              if (patch.creatureStats !== undefined) setCreatureStats(patch.creatureStats)
              if (patch.passiveText !== undefined) setPassiveText(patch.passiveText)
            }}
          />
        </div>
      ) : null}

      {classification === 'grimoire' ? (
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-xs uppercase text-on-surface-variant">
            Tipo de magia
            <select
              className="input-feudal mt-1 normal-case"
              value={magicType}
              onChange={(e) => setMagicType(e.target.value)}
            >
              {magicNames.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs uppercase text-on-surface-variant">
            Tempo de recarga
            <input
              className="input-feudal mt-1 normal-case"
              value={cooldownText}
              onChange={(e) => setCooldownText(e.target.value)}
              placeholder="Ex: 2 rodadas"
            />
          </label>
        </div>
      ) : null}

      {classification === 'amulet' || classification === 'relic' ? (
        <div className="space-y-3">
          <label className="block text-xs uppercase text-on-surface-variant">
            Tipo de {classification === 'amulet' ? 'amuleto' : 'relíquia'}
            <select
              className="input-feudal mt-1 normal-case"
              value={relicAmuletType}
              onChange={(e) => setRelicAmuletType(e.target.value)}
            >
              {relicNames.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <div>
            <p className="text-xs uppercase text-on-surface-variant">Atributos — até {MAX_ATTRIBUTE_MODS}</p>
            <ul className="mt-2 space-y-2">
              {mods.map((mod, idx) => (
                <li key={idx} className="flex flex-wrap gap-2">
                  <select
                    aria-label={`Atributo do modificador ${idx + 1}`}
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
                    aria-label={`Valor do modificador ${idx + 1}`}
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
                onClick={() => setMods((prev) => [...prev, { attr: 'mana', value: 1 }])}
              >
                + atributo
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="mt-auto space-y-2.5 pt-2">
        <ToggleSwitch
          checked={publishOnSave}
          onChange={setPublishOnSave}
          label="Publicar para jogadores ao salvar"
          description="Desativado mantém o registro como rascunho na lista abaixo."
        />

        {error ? <p className="text-sm text-primary">{error}</p> : null}
        <div>
          <button type="button" className="btn-primary" disabled={saving} onClick={submit}>
            {saving ? 'Salvando…' : publishOnSave ? 'Salvar e publicar' : 'Salvar rascunho'}
          </button>
        </div>
      </div>
    </section>
  )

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

      {importSlot ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Modo de cadastro do glossário">
            <button
              type="button"
              role="tab"
              aria-selected={editorMode === 'manual'}
              className={`tab-feudal uppercase tracking-wider ${editorMode === 'manual' ? 'tab-feudal--active' : ''}`}
              onClick={() => setEditorMode('manual')}
            >
              Cadastro manual
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editorMode === 'import'}
              className={`tab-feudal uppercase tracking-wider ${editorMode === 'import' ? 'tab-feudal--active' : ''}`}
              onClick={() => setEditorMode('import')}
            >
              Importar rascunhos
            </button>
          </div>
          {editorMode === 'manual' ? formPanel : importSlot}
        </div>
      ) : (
        formPanel
      )}

      <section className="mesa-panel p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-label-sm text-xs text-secondary uppercase">Registros do glossário</h3>
          <button
            type="button"
            className={`tab-feudal px-3 py-1 text-xs uppercase ${missingImageOnly ? 'tab-feudal--active' : ''}`}
            onClick={() => setMissingImageOnly((v) => !v)}
          >
            Sem Imagem
          </button>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_12rem_10.5rem] sm:items-center">
          <div className="relative min-w-0">
            <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
              search
            </span>
            <input
              aria-label="Buscar registro do glossário"
              className="input-feudal input-feudal--icon w-full"
              placeholder="Buscar registro do glossário…"
              value={registryQuery}
              onChange={(e) => setRegistryQuery(e.target.value)}
            />
          </div>
          <select aria-label="Filtrar registros por raridade" className="input-feudal w-full" value={registryRarity} onChange={(e) => setRegistryRarity(e.target.value)}>
            <option value="all">Raridade: todas</option>
            <option value="ancestral">Raridade: Ancestral</option>
            <option value="raro">Raridade: Raro</option>
            <option value="incomum">Raridade: Incomum</option>
            <option value="comum">Raridade: Comum</option>
            <option value="proibido">Raridade: Proibido</option>
          </select>
          <select
            aria-label="Ordenar registros do glossário"
            className="input-feudal w-full"
            value={registrySort}
            onChange={(e) => setRegistrySort(e.target.value as 'recent' | 'name')}
          >
            <option value="recent">Mais recentes</option>
            <option value="name">Nome A–Z</option>
          </select>
        </div>
        <ul className="mt-3 space-y-2">
          {filteredEntries.map((item) => (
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
                  <span className="material-symbols-outlined text-outline" aria-hidden="true">menu_book</span>
                )}
                <div>
                  <p className="font-serif text-on-surface">{item.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className={item.classification === 'monster' || item._class === 'monster' ? 'badge-crimson' : 'badge-gold'}>
                      {({ grimoire: 'Grimório', amulet: 'Amuleto', relic: 'Relíquia', monster: 'Monstro' } as Record<string, string>)[
                        item.classification ?? item._class
                      ] ?? (item.classification ?? item._class)}
                    </span>
                    <span className={item.visibility === 'published' ? 'badge-success' : 'badge-warning'}>
                      {item.visibility === 'published' ? 'Publicado' : 'Rascunho'}
                    </span>
                    {!item.imageUrl ? <span className="badge-neutral">Sem Imagem</span> : null}
                    {item.creatureType ? <span className="badge-neutral">{item.creatureType}</span> : null}
                    {item.threatLevel ? (
                      <span className="badge-neutral">
                        {THREAT_LEVELS.find((t) => t.id === item.threatLevel)?.label ?? item.threatLevel}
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
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  onClick={() => {
                    setEditorMode('manual')
                    loadItem(item)
                  }}
                >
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
          {filteredEntries.length === 0 ? (
            <li>
              <EmptyState
                compact
                icon="auto_stories"
                title="Nenhum registro encontrado"
                description="Cadastre um tomo, relíquia ou criatura acima, ou ajuste os filtros de busca."
              />
            </li>
          ) : null}
        </ul>
      </section>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Excluir entrada do glossário?"
        description={
          confirmDelete
            ? `A entrada “${confirmDelete.name}” será excluída permanentemente.`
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
