import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { THREAT_LEVELS } from '../../lib/glossaryCatalog'
import { useCompendium } from '../../hooks/useCompendium'
import { readDownloadFile, readProfileImageFile } from '../../lib/profileMedia'
import { invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import type { ChronicleEntity, CreateEntityPayload, EntityKind } from '../../types/sessionsAndCatalog'
import { api } from '../../services/api'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { FileDropzone } from '../ui/FileDropzone'

function parseAbilitiesList(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20)
}

function formatThreatLabel(threat?: ChronicleEntity['threatLevel']) {
  return THREAT_LEVELS.find((t) => t.id === threat)?.label ?? 'Comum'
}

type Props = {
  kind: EntityKind
  title: string
  description: string
  showArchiveCategory?: boolean
  showShopCategory?: boolean
  showDownloadCategory?: boolean
  showBestiaryTier?: boolean
  showStats?: boolean
  showPrices?: boolean
  showFileUpload?: boolean
  showImageUpload?: boolean
  showCreatureType?: boolean
  creatureTypeOptions?: string[]
  defaultArchiveCategory?: ChronicleEntity['archiveCategory']
  defaultShopCategory?: ChronicleEntity['shopCategory']
  defaultDownloadCategory?: ChronicleEntity['downloadCategory']
  defaultBestiaryTier?: ChronicleEntity['bestiaryTier']
  /** Quando definido, a vitrine vem do bloco selecionado — sem seletor duplicado no formulário. */
  fixedShopCategory?: ChronicleEntity['shopCategory']
  fixedArchiveCategory?: ChronicleEntity['archiveCategory']
  fixedDownloadCategory?: ChronicleEntity['downloadCategory']
  fixedBestiaryTier?: ChronicleEntity['bestiaryTier']
  hideRegistry?: boolean
  registryVariant?: 'list' | 'cards' | 'npc' | 'monster'
  /** Monstros/NPCs publicados alimentam o glossário; no glossário só completam o que falta. */
  syncGlossary?: boolean
  /** Abre o formulário com um cadastro já salvo. */
  editId?: string | null
}

export function AdminEntityPanel(props: Props) {
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['admin-entities', props.kind],
    queryFn: () => api.adminListEntities(props.kind),
  })
  const initialEditItem = useMemo(
    () => (props.editId ? (items.find((row) => row.id === props.editId) ?? null) : null),
    [props.editId, items],
  )
  return (
    <AdminEntityPanelForm
      key={initialEditItem?.id ?? 'new'}
      {...props}
      items={items}
      isLoading={isLoading}
      initialEditItem={initialEditItem}
    />
  )
}

function AdminEntityPanelForm({
  kind,
  title,
  description: _description,
  showArchiveCategory,
  showShopCategory,
  showDownloadCategory,
  showBestiaryTier,
  showStats,
  showPrices,
  showFileUpload,
  showImageUpload,
  showCreatureType,
  creatureTypeOptions = [],
  defaultArchiveCategory,
  defaultShopCategory,
  defaultDownloadCategory,
  defaultBestiaryTier,
  fixedShopCategory,
  fixedArchiveCategory,
  fixedDownloadCategory,
  fixedBestiaryTier,
  hideRegistry = false,
  registryVariant = 'list',
  syncGlossary = false,
  items,
  isLoading,
  initialEditItem,
}: Props & {
  items: ChronicleEntity[]
  isLoading: boolean
  initialEditItem: ChronicleEntity | null
}) {
  const qc = useQueryClient()
  const { compendium } = useCompendium({ includeProposed: true })
  const [name, setName] = useState(initialEditItem?.name ?? '')
  const [desc, setDesc] = useState(initialEditItem?.description ?? '')
  const [craftKey, setCraftKey] = useState(initialEditItem?.craftKey ?? '')
  const [craftName, setCraftName] = useState(initialEditItem?.craftName ?? '')
  const [isCraftMentor, setIsCraftMentor] = useState(Boolean(initialEditItem?.isCraftMentor))
  const [secretNote, setSecretNote] = useState(initialEditItem?.secretNote ?? '')
  const [hiddenAffiliation, setHiddenAffiliation] = useState(initialEditItem?.hiddenAffiliation ?? '')
  const [npcExtra, setNpcExtra] = useState<Record<string, string>>(initialEditItem?.extraMetadata ?? {})
  const [careEnabled, setCareEnabled] = useState(initialEditItem?.extraMetadata?.careEnabled === 'sim')
  const [careSpecialty, setCareSpecialty] = useState(initialEditItem?.extraMetadata?.careSpecialty ?? '')
  const [careChurch, setCareChurch] = useState(initialEditItem?.extraMetadata?.careChurch ?? '')
  const [careConditions, setCareConditions] = useState(initialEditItem?.extraMetadata?.careConditions ?? '')
  const [careBaixaAmount, setCareBaixaAmount] = useState(initialEditItem?.extraMetadata?.careTariffBaixaAmount ?? '')
  const [careBaixaCoin, setCareBaixaCoin] = useState(initialEditItem?.extraMetadata?.careTariffBaixaCoin ?? 'silver')
  const [careMediaAmount, setCareMediaAmount] = useState(initialEditItem?.extraMetadata?.careTariffMediaAmount ?? '')
  const [careMediaCoin, setCareMediaCoin] = useState(initialEditItem?.extraMetadata?.careTariffMediaCoin ?? 'silver')
  const [careCompletaAmount, setCareCompletaAmount] = useState(initialEditItem?.extraMetadata?.careTariffCompletaAmount ?? '')
  const [careCompletaCoin, setCareCompletaCoin] = useState(initialEditItem?.extraMetadata?.careTariffCompletaCoin ?? 'silver')
  const [careFavorDifficulty, setCareFavorDifficulty] = useState(initialEditItem?.extraMetadata?.careFavorDifficulty ?? '')
  const [careFavorObjective, setCareFavorObjective] = useState(initialEditItem?.extraMetadata?.careFavorObjective ?? '')
  const [workshopEnabled, setWorkshopEnabled] = useState(initialEditItem?.extraMetadata?.workshopEnabled === 'sim')
  const [workshopCrafts, setWorkshopCrafts] = useState(initialEditItem?.extraMetadata?.workshopCrafts ?? '')
  const [workshopFeeAmount, setWorkshopFeeAmount] = useState(initialEditItem?.extraMetadata?.workshopFeeAmount ?? '')
  const [workshopFeeCoin, setWorkshopFeeCoin] = useState(initialEditItem?.extraMetadata?.workshopFeeCoin ?? 'silver')
  const [hpMax, setHpMax] = useState<number | ''>(initialEditItem?.hpMax ?? '')
  const [manaMax, setManaMax] = useState<number | ''>(initialEditItem?.manaMax ?? '')
  const [defense, setDefense] = useState<number | ''>(initialEditItem?.defense ?? '')
  const [abilitiesText, setAbilitiesText] = useState((initialEditItem?.abilities ?? []).join('\n'))
  const [weaponsText, setWeaponsText] = useState((initialEditItem?.weapons ?? []).join('\n'))
  const [threatLevel, setThreatLevel] = useState<NonNullable<ChronicleEntity['threatLevel']>>(
    initialEditItem?.threatLevel ?? 'comum',
  )
  const [lifeStatus, setLifeStatus] = useState<'alive' | 'dead'>(initialEditItem?.lifeStatus ?? 'alive')
  const [location, setLocation] = useState(initialEditItem?.location ?? '')
  const [statsText, setStatsText] = useState(initialEditItem?.statsText ?? '')
  const [creatureType, setCreatureType] = useState(initialEditItem?.creatureType ?? creatureTypeOptions[0] ?? '')
  const [archiveCategory, setArchiveCategory] = useState(
    initialEditItem?.archiveCategory ?? fixedArchiveCategory ?? defaultArchiveCategory ?? 'chronicles',
  )
  const [shopCategory, setShopCategory] = useState(
    initialEditItem?.shopCategory ?? fixedShopCategory ?? defaultShopCategory ?? 'gear',
  )
  const [downloadCategory, setDownloadCategory] = useState(
    initialEditItem?.downloadCategory ?? fixedDownloadCategory ?? defaultDownloadCategory ?? 'rules',
  )
  const [bestiaryTier, setBestiaryTier] = useState(
    initialEditItem?.bestiaryTier ?? fixedBestiaryTier ?? defaultBestiaryTier ?? 'classified',
  )
  const [priceGold, setPriceGold] = useState(initialEditItem?.priceGold ?? 0)
  const [priceSilver, setPriceSilver] = useState(initialEditItem?.priceSilver ?? 0)
  const [fileName, setFileName] = useState(initialEditItem?.fileName ?? '')
  const [fileUrl, setFileUrl] = useState<string | undefined>(initialEditItem?.fileUrl)
  const [imageUrl, setImageUrl] = useState<string | undefined>(initialEditItem?.imageUrl)
  const canUploadImage = showImageUpload ?? (kind === 'npc' || kind === 'monster')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(initialEditItem?.id ?? null)

  function loadEntity(item: ChronicleEntity) {
    setEditingId(item.id)
    setName(item.name)
    setDesc(item.description ?? '')
    setHpMax(item.hpMax ?? '')
    setManaMax(item.manaMax ?? '')
    setDefense(item.defense ?? '')
    setAbilitiesText((item.abilities ?? []).join('\n'))
    setWeaponsText((item.weapons ?? []).join('\n'))
    setThreatLevel(item.threatLevel ?? 'comum')
    setLifeStatus(item.lifeStatus ?? 'alive')
    setLocation(item.location ?? '')
    setCraftKey(item.craftKey ?? '')
    setCraftName(item.craftName ?? '')
    setIsCraftMentor(Boolean(item.isCraftMentor))
    setSecretNote(item.secretNote ?? '')
    setHiddenAffiliation(item.hiddenAffiliation ?? '')
    setNpcExtra(item.extraMetadata ?? {})
    setCareEnabled(item.extraMetadata?.careEnabled === 'sim')
    setCareSpecialty(item.extraMetadata?.careSpecialty ?? '')
    setCareChurch(item.extraMetadata?.careChurch ?? '')
    setCareConditions(item.extraMetadata?.careConditions ?? '')
    setCareBaixaAmount(item.extraMetadata?.careTariffBaixaAmount ?? '')
    setCareBaixaCoin(item.extraMetadata?.careTariffBaixaCoin ?? 'silver')
    setCareMediaAmount(item.extraMetadata?.careTariffMediaAmount ?? '')
    setCareMediaCoin(item.extraMetadata?.careTariffMediaCoin ?? 'silver')
    setCareCompletaAmount(item.extraMetadata?.careTariffCompletaAmount ?? '')
    setCareCompletaCoin(item.extraMetadata?.careTariffCompletaCoin ?? 'silver')
    setCareFavorDifficulty(item.extraMetadata?.careFavorDifficulty ?? '')
    setCareFavorObjective(item.extraMetadata?.careFavorObjective ?? '')
    setWorkshopEnabled(item.extraMetadata?.workshopEnabled === 'sim')
    setWorkshopCrafts(item.extraMetadata?.workshopCrafts ?? '')
    setWorkshopFeeAmount(item.extraMetadata?.workshopFeeAmount ?? '')
    setWorkshopFeeCoin(item.extraMetadata?.workshopFeeCoin ?? 'silver')
    setStatsText(item.statsText ?? '')
    setCreatureType(item.creatureType ?? creatureTypeOptions[0] ?? '')
    if (item.archiveCategory) setArchiveCategory(item.archiveCategory)
    if (item.shopCategory) setShopCategory(item.shopCategory)
    if (item.downloadCategory) setDownloadCategory(item.downloadCategory)
    if (item.bestiaryTier) setBestiaryTier(item.bestiaryTier)
    setPriceGold(item.priceGold ?? 0)
    setPriceSilver(item.priceSilver ?? 0)
    setFileName(item.fileName ?? '')
    setFileUrl(item.fileUrl)
    setImageUrl(item.imageUrl)
    setError(null)
    setNotice(null)
  }

  function resetForm() {
    setEditingId(null)
    setName('')
    setDesc('')
    setHpMax('')
    setManaMax('')
    setDefense('')
    setAbilitiesText('')
    setWeaponsText('')
    setThreatLevel('comum')
    setLifeStatus('alive')
    setLocation('')
    setCraftKey('')
    setCraftName('')
    setIsCraftMentor(false)
    setSecretNote('')
    setHiddenAffiliation('')
    setNpcExtra({})
    setCareEnabled(false)
    setCareSpecialty('')
    setCareChurch('')
    setCareConditions('')
    setCareBaixaAmount('')
    setCareBaixaCoin('silver')
    setCareMediaAmount('')
    setCareMediaCoin('silver')
    setCareCompletaAmount('')
    setCareCompletaCoin('silver')
    setCareFavorDifficulty('')
    setCareFavorObjective('')
    setWorkshopEnabled(false)
    setWorkshopCrafts('')
    setWorkshopFeeAmount('')
    setWorkshopFeeCoin('silver')
    setStatsText('')
    setFileName('')
    setFileUrl(undefined)
    setImageUrl(undefined)
    setError(null)
    setNotice(null)
  }

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: CreateEntityPayload }) => api.adminUpdateEntity(id, body),
    onSuccess: (saved) => {
      setName(saved.name)
      setDesc(saved.description ?? '')
      setHpMax(saved.hpMax ?? '')
      setManaMax(saved.manaMax ?? '')
      setDefense(saved.defense ?? '')
      setAbilitiesText((saved.abilities ?? []).join('\n'))
      setWeaponsText((saved.weapons ?? []).join('\n'))
      setThreatLevel(saved.threatLevel ?? 'comum')
      setLifeStatus(saved.lifeStatus ?? 'alive')
      setLocation(saved.location ?? '')
      setCraftKey(saved.craftKey ?? '')
      setCraftName(saved.craftName ?? '')
      setIsCraftMentor(Boolean(saved.isCraftMentor))
      setSecretNote(saved.secretNote ?? '')
      setHiddenAffiliation(saved.hiddenAffiliation ?? '')
      if (saved.creatureType) setCreatureType(saved.creatureType)
      if (saved.bestiaryTier) setBestiaryTier(saved.bestiaryTier)
      setImageUrl(saved.imageUrl)
      setNotice('Alterações salvas.')
      setError(null)
      void qc.invalidateQueries({ queryKey: ['admin-entities', kind] })
      if (syncGlossary || kind === 'monster') {
        void qc.invalidateQueries({ queryKey: ['admin-entities', 'archive'] })
        void qc.invalidateQueries({ queryKey: ['admin-entities'] })
        invalidatePlayerPublishedContent(qc)
      }
    },
    onError: (e: Error) => {
      setNotice(null)
      setError(e.message)
    },
  })

  const create = useMutation({
    mutationFn: (body: CreateEntityPayload) => api.adminCreateEntity(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-entities', kind] })
      if (syncGlossary || kind === 'monster') {
        void qc.invalidateQueries({ queryKey: ['admin-entities', 'archive'] })
        void qc.invalidateQueries({ queryKey: ['admin-entities'] })
        invalidatePlayerPublishedContent(qc)
      }
      setName('')
      setDesc('')
      setHpMax('')
      setManaMax('')
      setDefense('')
      setAbilitiesText('')
      setWeaponsText('')
      setThreatLevel('comum')
      setLifeStatus('alive')
      setLocation('')
      setCraftKey('')
      setCraftName('')
      setIsCraftMentor(false)
      setSecretNote('')
      setHiddenAffiliation('')
      setStatsText('')
      setFileName('')
      setFileUrl(undefined)
      setImageUrl(undefined)
      setError(null)
    },
    onError: (e: Error) => setError(e.message),
  })

  const publish = useMutation({
    mutationFn: (id: string) => api.adminPublishEntity(id),
    onSuccess: () => {
      setError(null)
      void qc.invalidateQueries({ queryKey: ['admin-entities', kind] })
      invalidatePlayerPublishedContent(qc)
    },
    onError: (e: Error) => {
      setNotice(null)
      setError(e.message)
    },
  })

  const remove = useMutation({
    mutationFn: (id: string) => api.adminDeleteEntity(id),
    onSuccess: (_data, deletedId) => {
      setError(null)
      void qc.invalidateQueries({ queryKey: ['admin-entities', kind] })
      invalidatePlayerPublishedContent(qc)
      if (editingId === deletedId) resetForm()
    },
    onError: (e: Error) => {
      setNotice(null)
      setError(e.message)
    },
  })
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null)

  function submit() {
    if (!name.trim()) return
    const body: CreateEntityPayload = {
      kind,
      name: name.trim(),
      description: desc,
    }
    if (showCreatureType && creatureType) body.creatureType = creatureType
    if (showArchiveCategory || fixedArchiveCategory) {
      body.archiveCategory = fixedArchiveCategory ?? archiveCategory
    }
    if (showShopCategory || fixedShopCategory) {
      body.shopCategory = fixedShopCategory ?? shopCategory
    }
    if (showDownloadCategory || fixedDownloadCategory) {
      body.downloadCategory = fixedDownloadCategory ?? downloadCategory
    }
    if (showBestiaryTier || fixedBestiaryTier) {
      body.bestiaryTier = fixedBestiaryTier ?? bestiaryTier
    }
    if (showStats && statsText) body.statsText = statsText
    if (kind === 'monster') {
      body.bestiaryTier = fixedBestiaryTier ?? bestiaryTier
    }
    if (kind === 'npc' || kind === 'monster') {
      if (hpMax !== '') body.hpMax = hpMax
      if (manaMax !== '') body.manaMax = manaMax
      if (defense !== '') body.defense = defense
      body.abilities = parseAbilitiesList(abilitiesText)
      body.weapons = parseAbilitiesList(weaponsText)
      body.threatLevel = threatLevel
      body.lifeStatus = lifeStatus
      body.location = location.trim()
      if (craftKey) body.craftKey = craftKey
      if (craftName) body.craftName = craftName
      if (kind === 'npc') {
        body.isCraftMentor = isCraftMentor
        body.secretNote = secretNote.trim() || undefined
        body.hiddenAffiliation = hiddenAffiliation.trim() || undefined
        const tariff = (amount: string, coin: string, tier: 'Baixa' | 'Media' | 'Completa') => {
          const trimmed = amount.trim()
          return {
            [`careTariff${tier}Amount`]: trimmed,
            [`careTariff${tier}Coin`]: trimmed ? coin : '',
          }
        }
        body.extraMetadata = {
          ...npcExtra,
          careEnabled: careEnabled ? 'sim' : 'nao',
          careSpecialty: careSpecialty.trim(),
          careChurch: careChurch.trim(),
          careConditions: careConditions.trim(),
          careFavorDifficulty: careFavorDifficulty.trim(),
          careFavorObjective: careFavorObjective.trim(),
          workshopEnabled: workshopEnabled ? 'sim' : 'nao',
          workshopCrafts: workshopCrafts.trim(),
          workshopFeeAmount: workshopFeeAmount.trim(),
          workshopFeeCoin: workshopFeeAmount.trim() ? workshopFeeCoin : '',
          ...tariff(careBaixaAmount, careBaixaCoin, 'Baixa'),
          ...tariff(careMediaAmount, careMediaCoin, 'Media'),
          ...tariff(careCompletaAmount, careCompletaCoin, 'Completa'),
        }
      }
      const hp = hpMax === '' ? 0 : hpMax
      const mana = manaMax === '' ? 0 : manaMax
      const def = defense === '' ? 0 : defense
      body.statsText = `HP: ${hp}\nMana: ${mana}\nDefesa: ${def}`
    }
    if (showPrices) {
      body.priceGold = priceGold
      body.priceSilver = priceSilver
    }
    if (showFileUpload && fileName && fileUrl) {
      body.fileName = fileName
      body.fileUrl = fileUrl
    }
    if (canUploadImage) {
      if (imageUrl) body.imageUrl = imageUrl
      else if (editingId) body.imageUrl = null
    }
    if (editingId) update.mutate({ id: editingId, body })
    else create.mutate(body)
  }

  return (
    <section className="admin-form-panel admin-form-panel--compact flex flex-col">
      <header>
        <h2 className="font-label-sm text-xs text-secondary uppercase">
          {editingId ? `Editar ${title}` : title}
        </h2>
      </header>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-xs uppercase text-on-surface-variant">
          Nome
          <input className="input-feudal mt-1" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {showCreatureType ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Tipo de criatura
            <select
              className="input-feudal mt-1 normal-case"
              value={creatureType}
              onChange={(e) => setCreatureType(e.target.value)}
            >
              {creatureTypeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {showArchiveCategory && !fixedArchiveCategory ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Acervo
            <select
              className="input-feudal mt-1"
              value={archiveCategory}
              onChange={(e) => setArchiveCategory(e.target.value as 'chronicles' | 'relics' | 'rituals')}
            >
              <option value="chronicles">Crônicas</option>
              <option value="relics">Relíquias</option>
              <option value="rituals">Rituais</option>
            </select>
          </label>
        ) : null}
        {showShopCategory && !fixedShopCategory ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Vitrine
            <select
              className="input-feudal mt-1"
              value={shopCategory}
              onChange={(e) => setShopCategory(e.target.value as 'gear' | 'consumables' | 'services')}
            >
              <option value="gear">Equipamentos</option>
              <option value="consumables">Consumíveis</option>
              <option value="services">Serviços</option>
            </select>
          </label>
        ) : null}
        {showDownloadCategory && !fixedDownloadCategory ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Pasta
            <select
              className="input-feudal mt-1"
              value={downloadCategory}
              onChange={(e) => setDownloadCategory(e.target.value as 'rules' | 'sheets' | 'handouts')}
            >
              <option value="rules">Compêndio</option>
              <option value="sheets">Fichas oficiais imprimíveis</option>
              <option value="handouts">Acontecimentos Passados</option>
            </select>
          </label>
        ) : null}
        {showBestiaryTier && !fixedBestiaryTier ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Camada do bestiário
            <select
              className="input-feudal mt-1"
              value={bestiaryTier}
              onChange={(e) => setBestiaryTier(e.target.value as 'known' | 'classified' | 'rumors')}
            >
              <option value="known">Conhecido pelos jogadores</option>
              <option value="classified">Classificado</option>
              <option value="rumors">Rumores</option>
            </select>
          </label>
        ) : null}
        {showPrices ? (
          <>
            <label className="block text-xs uppercase text-on-surface-variant">
              Preço em ouro
              <input
                type="number"
                min={0}
                className="input-feudal mt-1"
                value={priceGold}
                onChange={(e) => setPriceGold(Number(e.target.value))}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Preço em prata
              <input
                type="number"
                min={0}
                className="input-feudal mt-1"
                value={priceSilver}
                onChange={(e) => setPriceSilver(Number(e.target.value))}
              />
            </label>
          </>
        ) : null}
      </div>

      {kind === 'npc' || kind === 'monster' ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs uppercase text-on-surface-variant">
              Classificação
              <select
                className="input-feudal mt-1 normal-case"
                value={threatLevel}
                onChange={(e) => setThreatLevel(e.target.value as NonNullable<ChronicleEntity['threatLevel']>)}
              >
                {THREAT_LEVELS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Estado na crônica
              <select
                className="input-feudal mt-1 normal-case"
                value={lifeStatus}
                onChange={(e) => setLifeStatus(e.target.value as 'alive' | 'dead')}
              >
                <option value="alive">Vivo · aguardando sessão</option>
                <option value="dead">Morto</option>
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs uppercase text-on-surface-variant">
              HP
              <input
                type="number"
                min={0}
                className="input-feudal mt-1"
                value={hpMax}
                onChange={(e) => setHpMax(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Mana
              <input
                type="number"
                min={0}
                className="input-feudal mt-1"
                value={manaMax}
                onChange={(e) => setManaMax(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Defesa
              <input
                type="number"
                min={0}
                className="input-feudal mt-1"
                value={defense}
                onChange={(e) => setDefense(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Local
              <input
                className="input-feudal mt-1"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Onde aparece"
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs uppercase text-on-surface-variant">
              Habilidades, uma por linha ou separadas por vírgula
              <textarea
                className="input-feudal textarea-compact mt-1 normal-case"
                value={abilitiesText}
                onChange={(e) => setAbilitiesText(e.target.value)}
                placeholder="Ex.: Rapidez, Mordida vampírica, Intimidação"
              />
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Armas usadas, uma por linha ou separadas por vírgula
              <textarea
                className="input-feudal textarea-compact mt-1 normal-case"
                value={weaponsText}
                onChange={(e) => setWeaponsText(e.target.value)}
                placeholder="Ex.: Adaga enferrujada 1d4, Espada curta"
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs uppercase text-on-surface-variant">
              Ofício do compêndio
              <select
                className="input-feudal mt-1 normal-case"
                value={craftKey}
                onChange={(e) => {
                  const key = e.target.value
                  setCraftKey(key)
                  const found = compendium.crafts.find((c) => (c.itemKey || c.id) === key)
                  setCraftName(found?.name ?? '')
                }}
              >
                <option value="">Sem ofício vinculado</option>
                {compendium.crafts.map((c) => (
                  <option key={c.itemKey || c.id} value={c.itemKey || c.id}>
                    {c.name} ({c.groupName || 'geral'})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs uppercase text-on-surface-variant">
              Inserir traço do compêndio
              <select
                className="input-feudal mt-1 normal-case"
                value=""
                onChange={(e) => {
                  const val = e.target.value
                  if (!val) return
                  setAbilitiesText((prev) => (prev.trim() ? `${prev.trim()}\n${val}` : val))
 }}
 >
 <option value="">Escolher perícia ou condição para anexar…</option>
 <optgroup label="Perícias do compêndio">
 {compendium.abilities
 .filter((a) => !a.parentKey)
 .map((a) => (
 <option key={`tab-${a.itemKey || a.id}`} value={a.name}>
 {a.name}
 </option>
 ))}
 </optgroup>
 <optgroup label="Condições que aplica ou resiste">
 {compendium.conditions.slice(0, 40).map((c) => (
 <option key={`co-${c.itemKey || c.id}`} value={`Condição: ${c.name}`}>
 Condição: {c.name}
 </option>
 ))}
 </optgroup>
 </select>
 </label>
 </div>
 {kind === 'npc' ? (
 <>
 <div className="space-y-3 rounded border border-secondary/30 bg-surface-container-lowest/30 p-3">
 <p className="text-[11px] font-semibold uppercase text-secondary">
 Mentor de Ofício e Névoa de Informação — oculto dos jogadores
 </p>
 <label className="flex items-center gap-2 text-xs text-on-surface">
 <input
 type="checkbox"
 checked={isCraftMentor}
 onChange={(e) => setIsCraftMentor(e.target.checked)}
 />
 <span>Este NPC atua como Mentor de Ofício — pode treinar especializações na mesa</span>
 </label>
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="block text-xs uppercase text-on-surface-variant">
 Afiliação oculta — Névoa
 <input
 className="input-feudal mt-1 normal-case"
 value={hiddenAffiliation}
 onChange={(e) => setHiddenAffiliation(e.target.value)}
 placeholder="Ex.: Conselho de Sangue · Inquisição Secreta"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Segredo do NPC — Névoa
 <input
 className="input-feudal mt-1 normal-case"
 value={secretNote}
 onChange={(e) => setSecretNote(e.target.value)}
 placeholder="Somente o narrador vê até revelar na mesa"
 />
 </label>
 </div>
 </div>
 <div className="space-y-3 rounded border border-outline-variant/40 p-3">
 <p className="text-[11px] font-semibold uppercase text-secondary">Atendimento</p>
 <label className="flex items-center gap-2 text-xs text-on-surface">
 <input type="checkbox" checked={careEnabled} onChange={(e) => setCareEnabled(e.target.checked)} />
 <span>Habilitar este NPC como curador. O título sozinho não autoriza a cura.</span>
 </label>
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="block text-xs uppercase text-on-surface-variant">
 Especialidade
 <input className="input-feudal mt-1 normal-case" value={careSpecialty} onChange={(e) => setCareSpecialty(e.target.value)} />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Igreja responsável
 <input className="input-feudal mt-1 normal-case" value={careChurch} onChange={(e) => setCareChurch(e.target.value)} />
 </label>
 </div>
 <label className="block text-xs uppercase text-on-surface-variant">
 Condições que pode remover na cura completa
 <input className="input-feudal mt-1 normal-case" value={careConditions} onChange={(e) => setCareConditions(e.target.value)} placeholder="fratura, veneno" />
 </label>
 <div className="grid gap-3 sm:grid-cols-3">
 <label className="block text-xs uppercase text-on-surface-variant">
 Tarifa baixa
 <input className="input-feudal mt-1" inputMode="numeric" value={careBaixaAmount} onChange={(e) => setCareBaixaAmount(e.target.value.replace(/[^\d]/g, ''))} />
 <select aria-label="Moeda da tarifa baixa" className="input-feudal mt-1 normal-case" value={careBaixaCoin} onChange={(e) => setCareBaixaCoin(e.target.value)}>
 <option value="copper">Bronze</option>
 <option value="silver">Prata</option>
 <option value="gold">Ouro</option>
 </select>
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Tarifa média
 <input className="input-feudal mt-1" inputMode="numeric" value={careMediaAmount} onChange={(e) => setCareMediaAmount(e.target.value.replace(/[^\d]/g, ''))} />
 <select aria-label="Moeda da tarifa média" className="input-feudal mt-1 normal-case" value={careMediaCoin} onChange={(e) => setCareMediaCoin(e.target.value)}>
 <option value="copper">Bronze</option>
 <option value="silver">Prata</option>
 <option value="gold">Ouro</option>
 </select>
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Tarifa completa
 <input className="input-feudal mt-1" inputMode="numeric" value={careCompletaAmount} onChange={(e) => setCareCompletaAmount(e.target.value.replace(/[^\d]/g, ''))} />
 <select aria-label="Moeda da tarifa completa" className="input-feudal mt-1 normal-case" value={careCompletaCoin} onChange={(e) => setCareCompletaCoin(e.target.value)}>
 <option value="copper">Bronze</option>
 <option value="silver">Prata</option>
 <option value="gold">Ouro</option>
 </select>
 </label>
 </div>
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="block text-xs uppercase text-on-surface-variant">
 Dificuldade do favor grátis
 <input className="input-feudal mt-1 normal-case" value={careFavorDifficulty} onChange={(e) => setCareFavorDifficulty(e.target.value)} />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Objetivo do favor
 <input className="input-feudal mt-1 normal-case" value={careFavorObjective} onChange={(e) => setCareFavorObjective(e.target.value)} />
 </label>
 </div>
 <p className="text-[11px] text-on-surface-variant">Tarifa em branco bloqueia a cura paga. Valor zero não substitui a opção Grátis.</p>
 </div>
 <div className="space-y-3 rounded border border-outline-variant/40 p-3">
 <p className="text-[11px] font-semibold uppercase text-secondary">Oficina e Encomendas — Ferreiro / Artesão</p>
 <label className="flex items-center gap-2 text-xs text-on-surface">
 <input type="checkbox" checked={workshopEnabled} onChange={(e) => setWorkshopEnabled(e.target.checked)} />
 <span>Habilitar este NPC para aceitar encomendas de produção na mesa</span>
 </label>
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="block text-xs uppercase text-on-surface-variant">
 Ofícios atendidos (chaves separadas por vírgula)
 <input
 className="input-feudal mt-1 normal-case"
 value={workshopCrafts}
 onChange={(e) => setWorkshopCrafts(e.target.value)}
 placeholder="Ex.: ferreiro, armeiro"
 />
 </label>
 <label className="block text-xs uppercase text-on-surface-variant">
 Taxa de serviço da encomenda (separada do preço pronto)
 <div className="mt-1 flex gap-1.5">
 <input
 className="input-feudal w-24"
 inputMode="numeric"
 value={workshopFeeAmount}
 onChange={(e) => setWorkshopFeeAmount(e.target.value.replace(/[^\d]/g, ''))}
 placeholder="0"
 />
 <select
 aria-label="Moeda da taxa de serviço da oficina"
 className="input-feudal flex-1 normal-case"
 value={workshopFeeCoin}
 onChange={(e) => setWorkshopFeeCoin(e.target.value)}
 >
 <option value="copper">Bronze</option>
 <option value="silver">Prata</option>
 <option value="gold">Ouro</option>
 </select>
 </div>
 </label>
 </div>
 <p className="text-[11px] text-on-surface-variant">
 Deixe a taxa em branco ou zero para encomenda somente com entrega de insumos.
 </p>
 </div>
 </>
 ) : null}
 </div>
 ) : null}

 <label className="block text-xs uppercase text-on-surface-variant">
 Descrição
 <textarea className="input-feudal textarea-compact mt-1" value={desc} onChange={(e) => setDesc(e.target.value)} />
 </label>

 {canUploadImage ? (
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
 setError(err instanceof Error ? err.message : 'Falha ao importar imagem')
 }
 }}
 />
 {imageUrl ? (
 <div className="flex items-center gap-3">
 <img src={imageUrl} alt="" className="h-20 w-20 rounded border border-outline-variant/40 object-cover" />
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
 ) : null}

 {showFileUpload ? (
 <div className="space-y-2">
 <p className="text-xs uppercase text-on-surface-variant">Arquivo em PDF ou imagem</p>
 <FileDropzone
 variant="compact"
 icon="upload_file"
 label="Selecionar PDF ou imagem"
 fileName={fileName || null}
 accept="application/pdf,image/*"
 onFilesSelected={async (files) => {
 const file = files[0]
 if (!file) return
 try {
 const dataUrl = await readDownloadFile(file)
 setFileName(file.name)
 setFileUrl(dataUrl)
 setError(null)
 } catch (err) {
 setError(err instanceof Error ? err.message : 'Falha no upload')
 }
 }}
 />
 </div>
 ) : null}

 <div className="mt-auto space-y-2.5 pt-2">
 {error ? <p className="text-sm text-primary">{error}</p> : null}
 {notice ? <p className="text-sm text-secondary">{notice}</p> : null}

 <p className="text-[11px] text-on-surface-variant">
 Salvar cria um <strong className="font-normal text-secondary">rascunho</strong>. Use{' '}
 <strong className="font-normal text-secondary">Publicar</strong> na lista abaixo para o jogador ver na mesa, glossário ou bestiário.
 </p>
 <div className="flex flex-wrap gap-2">
 <button
 type="button"
 className="btn-primary"
 disabled={create.isPending || update.isPending}
 onClick={submit}
 >
 {editingId ? 'Salvar alterações' : 'Salvar rascunho'}
 </button>
 {editingId ? (
 <button
 type="button"
 className="btn-secondary"
 onClick={resetForm}
 >
 Novo cadastro
 </button>
 ) : null}
 </div>
 </div>

 {hideRegistry ? null : (
 <div className="border-t border-outline-variant/40 pt-4">
 <h3 className="font-label-sm text-xs text-secondary uppercase">
 {registryVariant === 'npc'
 ? 'Elenco cadastrado'
 : registryVariant === 'monster'
 ? 'Ameaças do bestiário'
 : 'Acervo · glossário'}
 </h3>
 {isLoading ? <p className="mt-2 text-sm text-on-surface-variant">Carregando…</p> : null}
 {registryVariant === 'npc' ? (
 <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
 {items.map((item) => (
 <li
 key={item.id}
 className={`flex items-center justify-between gap-2 rounded border px-3 py-2 ${
 editingId === item.id
 ? 'border-secondary/50 bg-secondary/10'
 : 'border-outline-variant/35 bg-surface-container-lowest/40'
 }`}
 >
 <div className="min-w-0">
 <p className="truncate font-serif text-sm text-on-surface">{item.name}</p>
 <p className="truncate text-[10px] text-on-surface-variant">
 {item.creatureType ? `${item.creatureType} · ` : ''}
 {formatThreatLabel(item.threatLevel)} · HP {item.hpMax ?? '—'} · Mana {item.manaMax ?? '—'} · Def{' '}
 {item.defense ?? '—'} · {item.lifeStatus === 'dead' ? 'Morto' : 'Vivo'} ·{' '}
 {item.visibility === 'published' ? 'No glossário' : 'Rascunho'}
 </p>
 </div>
 <div className="flex shrink-0 gap-1.5">
 <button type="button" className="btn-secondary px-2 py-1" onClick={() => loadEntity(item)}>
 Editar
 </button>
 {item.visibility === 'draft' ? (
 <button type="button" className="btn-secondary px-2 py-1" disabled={publish.isPending} onClick={() => publish.mutate(item.id)}>
 Publicar
 </button>
 ) : null}
 <button type="button" className="btn-ghost-danger" disabled={remove.isPending} onClick={() => setConfirmDelete({ id: item.id, name: item.name })}>
 Excluir
 </button>
 </div>
 </li>
 ))}
 {items.length === 0 && !isLoading ? (
 <li className="text-sm text-on-surface-variant">Nenhum NPC ainda.</li>
 ) : null}
 </ul>
 ) : registryVariant === 'monster' ? (
 <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
 {items.map((item) => (
 <li
 key={item.id}
 className={`flex items-center justify-between gap-2 rounded border px-3 py-2 ${
 editingId === item.id
 ? 'border-secondary/50 bg-secondary/10'
 : 'border-primary/25 bg-surface-container-lowest/40'
 }`}
 >
 <div className="min-w-0">
 <p className="truncate font-serif text-sm text-on-surface">{item.name}</p>
 <p className="truncate text-[10px] text-on-surface-variant">
 {formatThreatLabel(item.threatLevel)} · HP {item.hpMax ?? '—'} · Mana {item.manaMax ?? '—'} · Def{' '}
 {item.defense ?? '—'} · {item.lifeStatus === 'dead' ? 'Morto' : 'Vivo'} ·{' '}
 {item.bestiaryTier === 'known'
 ? 'Conhecido'
 : item.bestiaryTier === 'rumors'
 ? 'Rumores'
 : 'Classificado'}{' '}
 · {item.visibility === 'published' ? 'No glossário' : 'Rascunho'}
 </p>
 </div>
 <div className="flex shrink-0 gap-1.5">
 <button type="button" className="btn-secondary px-2 py-1" onClick={() => loadEntity(item)}>
 Editar
 </button>
 {item.visibility === 'draft' ? (
 <button type="button" className="btn-secondary px-2 py-1" disabled={publish.isPending} onClick={() => publish.mutate(item.id)}>
 Publicar
 </button>
 ) : null}
 <button type="button" className="btn-ghost-danger" disabled={remove.isPending} onClick={() => setConfirmDelete({ id: item.id, name: item.name })}>
 Excluir
 </button>
 </div>
 </li>
 ))}
 {items.length === 0 && !isLoading ? (
 <li className="text-sm text-on-surface-variant">Nenhuma ameaça ainda.</li>
 ) : null}
 </ul>
 ) : registryVariant === 'cards' ? (
 <ul className="mt-3 grid auto-rows-fr gap-2 sm:grid-cols-2">
 {items.map((item) => (
 <li
 key={item.id}
 className={`flex h-full flex-col justify-between gap-2 rounded border p-3 ${
 editingId === item.id
 ? 'border-secondary/50 bg-secondary/10'
 : 'border-outline-variant/40 bg-surface-container-lowest/50'
 }`}
 >
 <div>
 <p className="font-serif text-sm text-on-surface">{item.name}</p>
 <p className="mt-0.5 text-[10px] text-on-surface-variant">
 {item.creatureType ?? '—'} · {item.visibility === 'published' ? 'Publicado' : 'Rascunho'}
 </p>
 </div>
 <div className="flex flex-wrap gap-2">
 <button type="button" className="btn-secondary" onClick={() => loadEntity(item)}>
 Editar
 </button>
 {item.visibility === 'draft' ? (
 <button type="button" className="btn-secondary" disabled={publish.isPending} onClick={() => publish.mutate(item.id)}>
 Publicar
 </button>
 ) : null}
 <button type="button" className="btn-ghost-danger" disabled={remove.isPending} onClick={() => setConfirmDelete({ id: item.id, name: item.name })}>
 Excluir
 </button>
 </div>
 </li>
 ))}
 {items.length === 0 && !isLoading ? (
 <li className="text-sm text-on-surface-variant sm:col-span-2">Nenhum registro ainda.</li>
 ) : null}
 </ul>
 ) : (
 <ul className="mt-3 space-y-2">
 {items.map((item) => (
 <li
 key={item.id}
 className={`flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm ${
 editingId === item.id
 ? 'border-secondary/50 bg-secondary/10'
 : 'border-outline-variant/40 bg-surface-container-lowest/40'
 }`}
 >
 <div>
 <span className="font-serif text-on-surface">{item.name}</span>
 <span className="ml-2 text-xs text-on-surface-variant">
 {item.creatureType ? `${item.creatureType} · ` : ''}
 {item.visibility === 'published' ? 'Publicado' : 'Rascunho'}
 </span>
 </div>
 <div className="flex gap-2">
 <button type="button" className="btn-secondary text-xs" onClick={() => loadEntity(item)}>
 Editar
 </button>
 {item.visibility === 'draft' ? (
 <button type="button" className="btn-secondary text-xs" disabled={publish.isPending} onClick={() => publish.mutate(item.id)}>
 Publicar
 </button>
 ) : null}
 <button type="button" className="btn-ghost-danger" disabled={remove.isPending} onClick={() => setConfirmDelete({ id: item.id, name: item.name })}>
 Excluir
 </button>
 </div>
 </li>
 ))}
 {items.length === 0 && !isLoading ? (
 <li className="text-sm text-on-surface-variant">Nenhum registro ainda.</li>
 ) : null}
 </ul>
 )}
 </div>
 )}
 <ConfirmDialog
 open={Boolean(confirmDelete)}
 title="Excluir registro?"
 description={
 confirmDelete
 ? `O registro “${confirmDelete.name}” será removido permanentemente do acervo.`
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
 </section>
 )
}
