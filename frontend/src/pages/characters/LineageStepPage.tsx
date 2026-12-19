import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  MORTAL_CLAN_OPTIONS,
  resolvePlayableOtherRaces,
  VAMPIRE_LINEAGE_CONDITION_DETAILS,
  VAMPIRE_STAGE_OPTIONS,
} from '../../lib/characterOptions'
import { api } from '../../services/api'
import {
  isHunterOrderCompatibleWithMortalCreation,
  normalizeCraftExactKey,
} from '../../lib/valdombraRules'
import {
  useCharacterWizardStore,
  type FaithOrientation,
} from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

const SPECIES = [
  {
    id: 'vampiro',
    label: 'Vampiros',
    badge: 'Opção padrão',
    desc: 'Predadores da noite. Fraquezas do clã e sede eternas.',
    icon: 'nightlight',
  },
  {
    id: 'mortal',
    label: 'Caçadores',
    desc: 'Mortais que caçam a noite. A ordem define o juramento e a fé.',
    icon: 'person',
  },
  {
    id: 'outros',
    label: 'Outras espécies',
    desc: 'Seres ocultos jogáveis — escolha a raça e o subtipo. Requer aprovação do narrador.',
    icon: 'pets',
  },
]

const FAITH_ORIENTATIONS: { id: FaithOrientation; label: string; desc: string }[] = [
  {
    id: 'depois',
    label: 'Decidir depois',
    desc: 'Recomendado para novos jogadores. A orientação de fé fica oculta na próxima etapa.',
  },
  {
    id: 'verdadeira',
    label: 'Luz',
    desc: 'Rara. Devotos cuja fé fere a própria Noite — abre o Caminho Iluminado.',
  },
  {
    id: 'paganismo',
    label: 'Trevas',
    desc: 'Crenças antigas e cultos esquecidos — abre o Caminho Negro.',
  },
]

const WIZARD_CARD_SELECTED =
  'border-accent-primary bg-accent-primary/12 text-text-primary shadow-[inset_0_0_0_1px_rgba(158,42,43,0.35)]'
const WIZARD_CARD_IDLE =
  'border-border-subtle bg-bg-inset/70 text-text-secondary hover:border-border-strong hover:bg-surface-elevated'

const CANONICAL_HIGH_CLANS = new Set([
  'brujah',
  'cappadocian',
  'capadocio',
  'hecata',
  'lasombra',
  'toreador',
  'tzimisce',
  'ventrue',
])

function fold(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function metaString(meta: Record<string, unknown> | undefined, key: string): string {
  const val = meta?.[key]
  return typeof val === 'string' ? val.trim() : ''
}

function classifyClanTier(clan: {
  name: string
  slug: string
  groupName?: string
  metadata?: Record<string, unknown>
}): 'Alto Clã' | 'Baixo Clã' {
  const tierRaw = fold(metaString(clan.metadata, 'tier') || clan.groupName)
  if (tierRaw.includes('alto') || tierRaw.includes('high')) return 'Alto Clã'
  if (tierRaw.includes('baixo') || tierRaw.includes('low')) return 'Baixo Clã'
  const normName = fold(clan.name)
  const normSlug = fold(clan.slug)
  if (CANONICAL_HIGH_CLANS.has(normName) || CANONICAL_HIGH_CLANS.has(normSlug)) {
    return 'Alto Clã'
  }
  return 'Baixo Clã'
}

export default function LineageStepPage() {
  const species = useCharacterWizardStore((s) => s.species)
  const clanId = useCharacterWizardStore((s) => s.clanId)
  const clanName = useCharacterWizardStore((s) => s.clanName)
  const vampireStage = useCharacterWizardStore((s) => s.vampireStage)
  const lineageCondition = useCharacterWizardStore((s) => s.lineageCondition)
  const bloodlineId = useCharacterWizardStore((s) => s.bloodlineId)
  const bloodlineName = useCharacterWizardStore((s) => s.bloodlineName)
  const otherSpeciesKind = useCharacterWizardStore((s) => s.otherSpeciesKind)
  const otherSpeciesType = useCharacterWizardStore((s) => s.otherSpeciesType)
  const playableFactionName = useCharacterWizardStore((s) => s.playableFactionName)
  const faithOrientation = useCharacterWizardStore((s) => s.faithOrientation)
  const setSpecies = useCharacterWizardStore((s) => s.setSpecies)
  const setClan = useCharacterWizardStore((s) => s.setClan)
  const setHunterOrder = useCharacterWizardStore((s) => s.setHunterOrder)
  const setVampireStage = useCharacterWizardStore((s) => s.setVampireStage)
  const setLineageCondition = useCharacterWizardStore((s) => s.setLineageCondition)
  const setBloodline = useCharacterWizardStore((s) => s.setBloodline)
  const setOtherSpecies = useCharacterWizardStore((s) => s.setOtherSpecies)
  const setPlayableFaction = useCharacterWizardStore((s) => s.setPlayableFaction)
  const setFaithOrientation = useCharacterWizardStore((s) => s.setFaithOrientation)

  const [clanQuery, setClanQuery] = useState('')
  const [showBloodlines, setShowBloodlines] = useState(false)

  const { data: clans } = useQuery({
    queryKey: ['catalog-clans'],
    queryFn: () => api.getCatalogClans(),
    enabled: species === 'vampiro',
  })

  const { data: bloodlines = [] } = useQuery({
    queryKey: ['reference-catalog', 'bloodline'],
    queryFn: () => api.listReferenceCatalog('bloodline'),
    enabled: species === 'vampiro',
  })

  const { data: raceCatalog } = useQuery({
    queryKey: ['reference-catalog', 'race'],
    queryFn: () => api.listReferenceCatalog('race'),
    enabled: species === 'outros',
  })

  const { data: compendium } = useQuery({
    queryKey: ['character-creation-compendium'],
    queryFn: () => api.getCompendium(),
    enabled: species === 'outros',
  })

  const playableOtherRaces = useMemo(
    () => resolvePlayableOtherRaces(raceCatalog),
    [raceCatalog],
  )

  const filteredClans = useMemo(() => {
    const list = clans ?? []
    const q = fold(clanQuery)
    if (!q) return list
    return list.filter((c) => {
      const hay = fold(
        [
          c.name,
          c.slug,
          c.groupName,
          c.description,
          metaString(c.metadata, 'epithet'),
          metaString(c.metadata, 'disciplines'),
          metaString(c.metadata, 'weakness'),
        ]
          .filter(Boolean)
          .join(' '),
      )
      return hay.includes(q)
    })
  }, [clans, clanQuery])

  const groupedClans = useMemo(() => {
    const high: typeof filteredClans = []
    const low: typeof filteredClans = []
    for (const clan of filteredClans) {
      if (classifyClanTier(clan) === 'Alto Clã') high.push(clan)
      else low.push(clan)
    }
    return [
      { label: 'Alto Clã', items: high },
      { label: 'Baixo Clã', items: low },
    ].filter((g) => g.items.length > 0)
  }, [filteredClans])

  const selectedClan = useMemo(
    () => (clans ?? []).find((c) => c.id === clanId || c.name === clanName) ?? null,
    [clans, clanId, clanName],
  )

  const sortedBloodlines = useMemo(() => {
    if (!bloodlines.length) return []
    const selectedClanFold = fold(clanName)
    return [...bloodlines].sort((a, b) => {
      const aMatch = selectedClanFold && fold(metaString(a.metadata, 'parentClan') || a.groupName).includes(selectedClanFold) ? 0 : 1
      const bMatch = selectedClanFold && fold(metaString(b.metadata, 'parentClan') || b.groupName).includes(selectedClanFold) ? 0 : 1
      if (aMatch !== bMatch) return aMatch - bMatch
      return a.name.localeCompare(b.name, 'pt-BR')
    })
  }, [bloodlines, clanName])

  const selectedOther = playableOtherRaces.find((o) => o.id === otherSpeciesKind)
  const playableFactions = (compendium?.rules.clanWeaponLinks ?? []).filter(
    (link) => link.active && link.originType === 'playable_faction',
  )

  return (
    <CharacterWizardLayout>
      <Section number="01" title="Definir Natureza Essencial" hint="Escolha a espécie fundamental do personagem.">
        <div className="space-y-3">
          {SPECIES.map((s) => {
            const selected = species === s.id
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSpecies(s.id)}
                className={`relative flex w-full items-start gap-4 rounded-lg border px-4 py-4 text-left transition ${
                  selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                }`}
              >
                <span
                  className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    selected ? 'border-accent-primary bg-accent-primary' : 'border-border-strong'
                  }`}
                >
                  {selected ? <span className="material-symbols-outlined text-sm text-white" aria-hidden="true">check</span> : null}
                </span>
                <span className="material-symbols-outlined text-2xl text-secondary" aria-hidden="true">{s.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-serif text-lg text-on-surface">{s.label}</span>
                    {s.badge ? (
                      <span className="badge-crimson">
                        {s.badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-on-surface-variant">{s.desc}</span>
                </span>
              </button>
            )
          })}
        </div>

        {species === 'outros' ? (
          <div className="mt-5 space-y-4">
            <p className="text-[10px] font-bold tracking-wider text-secondary uppercase">Raças jogáveis</p>
            {playableOtherRaces.length === 0 ? (
              <p className="rounded-lg border border-outline-variant/40 bg-bg-inset/70 px-3.5 py-3 text-xs text-on-surface-variant">
                Nenhuma outra espécie está habilitada no catálogo atual da campanha.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {playableOtherRaces.map((opt) => {
                  const selected = otherSpeciesKind === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOtherSpecies(opt.id, null)}
                      className={`rounded-lg border px-3.5 py-2.5 text-left text-xs transition ${
                        selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                      }`}
                    >
                      <span className="font-serif text-sm text-on-surface">{opt.label}</span>
                      <span className="mt-1 block text-[11px] text-on-surface-variant">
                        {opt.types.join(' · ')}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {selectedOther ? (
              <div>
                <p className="mb-2 text-[10px] font-bold tracking-wider text-secondary uppercase">
                  Subtipos de {selectedOther.label}
                </p>
                {selectedOther.description ? (
                  <p className="mb-2.5 text-xs text-on-surface-variant">{selectedOther.description}</p>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-3">
                  {selectedOther.types.map((type) => {
                    const selected = otherSpeciesType === type
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setOtherSpecies(selectedOther.id, type)}
                        className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                          selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                        }`}
                      >
                        {type}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}
            <label className="block max-w-xl text-xs font-bold tracking-wider text-secondary uppercase">
              Facção ou clã jogável (opcional)
              <select
                aria-label="Facção ou clã jogável"
                className="input-feudal mt-1 w-full text-xs normal-case"
                value={playableFactionName ?? ''}
                onChange={(event) => setPlayableFaction(event.target.value || null)}
              >
                <option value="">Sem facção ou clã</option>
                {playableFactions.map((link) => (
                  <option key={link.clanKey} value={link.clanName}>
                    {link.clanName}
                  </option>
                ))}
              </select>
              <span className="mt-1 block font-normal normal-case text-on-surface-variant">
                Quando houver uma arma representativa aprovada, ela será adicionada ao inventário sem ser equipada.
              </span>
            </label>
          </div>
        ) : null}
      </Section>

      {species === 'vampiro' ? (
        <Section
          number="02"
          title="Clã Vampírico na Idade das Trevas"
          hint="Selecione o Clã — agrupado entre Alto Clã e Baixo Clã — e, de forma independente, o estágio e a natureza especial."
          action={
            <div className="relative w-full max-w-xs">
              <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
                search
              </span>
              <input
                aria-label="Filtrar clãs"
                className="input-feudal input-feudal--icon py-2 text-sm normal-case"
                placeholder="Filtrar clãs ou disciplinas…"
                value={clanQuery}
                onChange={(e) => setClanQuery(e.target.value)}
              />
            </div>
          }
        >
          {!clans?.length ? (
            <p className="text-sm text-on-surface-variant">Carregando clãs do catálogo…</p>
          ) : groupedClans.length === 0 ? (
            <p className="text-sm text-on-surface-variant">Nenhum clã encontrado para "{clanQuery}".</p>
          ) : (
            <div className="max-h-[28rem] space-y-5 overflow-y-auto pr-1">
              {groupedClans.map((group) => (
                <div key={group.label}>
                  <p className="mb-2 text-[10px] font-bold tracking-[0.16em] text-secondary uppercase">
                    {group.label} · {group.items.length}
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {group.items.map((clan) => {
                      const selected = clanId === clan.id || clanName === clan.name
                      const epithet = metaString(clan.metadata, 'epithet')
                      return (
                        <button
                          key={clan.id}
                          type="button"
                          onClick={() => setClan(clan.id, clan.name)}
                          className={`flex h-full flex-col rounded-lg border px-3.5 py-2.5 text-left text-xs transition ${
                            selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                          }`}
                        >
                          <span className="font-serif text-base text-on-surface">{clan.name}</span>
                          {epithet ? (
                            <span className="mt-0.5 block text-[11px] text-secondary">{epithet}</span>
                          ) : (
                            <span className="mt-0.5 block text-[10px] tracking-wide text-on-surface-variant uppercase">
                              {group.label}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {selectedClan ? (
            <div className="mt-4 rounded-lg border border-accent-primary/40 bg-accent-primary/8 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-base text-on-surface">{selectedClan.name}</h3>
                <span className="badge-gold">{classifyClanTier(selectedClan)}</span>
              </div>
              <dl className="mt-2.5 grid gap-2 sm:grid-cols-3">
                {metaString(selectedClan.metadata, 'epithet') ? (
                  <div>
                    <dt className="text-[10px] font-semibold tracking-wider text-secondary uppercase">Epíteto</dt>
                    <dd className="mt-0.5 text-on-surface">{metaString(selectedClan.metadata, 'epithet')}</dd>
                  </div>
                ) : null}
                {metaString(selectedClan.metadata, 'disciplines') ? (
                  <div>
                    <dt className="text-[10px] font-semibold tracking-wider text-secondary uppercase">Disciplinas</dt>
                    <dd className="mt-0.5 text-on-surface">{metaString(selectedClan.metadata, 'disciplines')}</dd>
                  </div>
                ) : null}
                {metaString(selectedClan.metadata, 'weakness') ? (
                  <div>
                    <dt className="text-[10px] font-semibold tracking-wider text-secondary uppercase">Fraqueza</dt>
                    <dd className="mt-0.5 text-on-surface">{metaString(selectedClan.metadata, 'weakness')}</dd>
                  </div>
                ) : null}
              </dl>
              {selectedClan.description &&
              !metaString(selectedClan.metadata, 'disciplines') &&
              !metaString(selectedClan.metadata, 'weakness') ? (
                <p className="mt-2 text-on-surface-variant">{selectedClan.description}</p>
              ) : null}
            </div>
          ) : null}

          {/* Bloodlines */}
          <div className="mt-4 rounded-lg border border-border-subtle bg-bg-inset/50">
            <button
              type="button"
              aria-expanded={showBloodlines}
              onClick={() => setShowBloodlines((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-on-surface transition hover:bg-surface-elevated/60"
            >
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">
                  water_drop
                </span>
                <span>Bloodlines — Opcional</span>
                {bloodlineName ? <span className="badge-crimson">{bloodlineName}</span> : null}
              </span>
              <span className="material-symbols-outlined text-base text-on-surface-variant" aria-hidden="true">
                {showBloodlines ? 'expand_less' : 'expand_more'}
              </span>
            </button>
            {showBloodlines ? (
              <div className="border-t border-border-subtle px-4 py-3">
                {sortedBloodlines.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    Nenhuma bloodline publicada no catálogo. Quando importada na aba Bloodlines, aparecerá aqui.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {bloodlineName ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-on-surface-variant">
                          Selecionada: <strong className="text-on-surface">{bloodlineName}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setBloodline(null, null)}
                          className="text-xs font-medium text-secondary hover:text-on-surface"
                        >
                          Limpar bloodline
                        </button>
                      </div>
                    ) : null}
                    <div className="grid max-h-60 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                      {sortedBloodlines.map((bl) => {
                        const selected = bloodlineId === bl.id || bloodlineName === bl.name
                        const parentClan = metaString(bl.metadata, 'parentClan') || bl.groupName
                        const disciplines = metaString(bl.metadata, 'disciplines')
                        return (
                          <button
                            key={bl.id}
                            type="button"
                            onClick={() => (selected ? setBloodline(null, null) : setBloodline(bl.id, bl.name))}
                            className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                              selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                            }`}
                          >
                            <span className="font-serif text-sm text-on-surface">{bl.name}</span>
                            {parentClan ? (
                              <span className="mt-0.5 block text-[10px] tracking-wide text-secondary uppercase">
                                Origem: {parentClan}
                              </span>
                            ) : null}
                            {disciplines ? (
                              <span className="mt-1 block line-clamp-2 text-[11px] text-on-surface-variant">
                                {disciplines}
                              </span>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Estágio vampírico + Condição especial */}
          <div className="mt-5 grid gap-4 rounded-lg border border-border-subtle bg-bg-inset/50 p-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-[10px] font-bold tracking-wider text-secondary uppercase">
                Estágio vampírico
              </p>
              <div className="flex flex-wrap gap-2">
                {VAMPIRE_STAGE_OPTIONS.map((stage) => {
                  const selected = vampireStage === stage
                  return (
                    <button
                      key={stage}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setVampireStage(stage)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                        selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                      }`}
                    >
                      {stage}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-bold tracking-wider text-secondary uppercase">
                Natureza especial
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {VAMPIRE_LINEAGE_CONDITION_DETAILS.map((item) => {
                  const normalizedCurrent =
                    lineageCondition === 'Caitiff ou Sem Clã' || lineageCondition === 'Caitiff / Sem Clã'
                      ? 'Caitiff'
                      : lineageCondition === 'Em Dívida de Sangue'
                        ? 'Dívida de Sangue'
                        : lineageCondition || 'Nenhuma'
                  const selected = normalizedCurrent === item.label
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setLineageCondition(item.label)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                        selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                      }`}
                    >
                      <span className="block font-medium text-on-surface">{item.label}</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-on-surface-variant">
                        {item.desc}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-[11px] text-on-surface-variant">
                Independente do Clã escolhido — marcar uma natureza especial nunca apaga sua linhagem; Caitiff pode jogar sem clã.
              </p>
            </div>
          </div>
        </Section>
      ) : null}

      {species === 'mortal' ? (
        <Section number="02" title="Ordem e Clã de Caçadores" hint="Escolha a ordem mortal compatível que vincula o personagem.">
          <MortalOrderPicker
            clanName={clanName}
            onPick={({ key, name }) => {
              setClan(name, name)
              setHunterOrder(key, name)
            }}
          />
        </Section>
      ) : null}

      <Section number="03" title="Credo" hint="Define se a fé aparece na etapa seguinte.">
        <div className="grid gap-3 md:grid-cols-3 md:items-stretch">
          {FAITH_ORIENTATIONS.map((f) => {
            const selected = faithOrientation === f.id
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFaithOrientation(f.id)}
                className={`flex h-full flex-col rounded-lg border px-4 py-4 text-left transition ${
                  selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
                }`}
              >
                <span className="font-serif text-base text-on-surface">{f.label}</span>
                <span className="mt-1 block text-xs leading-relaxed text-on-surface-variant">{f.desc}</span>
              </button>
            )
          })}
        </div>
      </Section>
    </CharacterWizardLayout>
  )
}

function MortalOrderPicker({
  clanName,
  onPick,
}: {
  clanName: string | null
  onPick: (order: { key: string; name: string }) => void
}) {
  const orders = useQuery({
    queryKey: ['reference-catalog', 'mortal_order'],
    queryFn: () => api.listReferenceCatalog('mortal_order'),
  })
  const filteredRows = (orders.data ?? []).filter((row) =>
    isHunterOrderCompatibleWithMortalCreation(metaString(row.metadata, 'race')),
  )
  const cards: Array<{
    id: string
    key: string
    name: string
    description: string
    suggestedClass?: string
    prey?: string
    race?: string
  }> = filteredRows.length
    ? filteredRows.map((row) => ({
        id: row.id,
        key: row.itemKey || normalizeCraftExactKey(row.name),
        name: row.name,
        description: row.description,
        suggestedClass: metaString(row.metadata, 'suggestedClass'),
        prey: metaString(row.metadata, 'prey'),
        race: metaString(row.metadata, 'race'),
      }))
    : orders.data?.length
      ? []
      : MORTAL_CLAN_OPTIONS.map((name) => ({
          id: name,
          key: normalizeCraftExactKey(name),
          name,
          description: '',
        }))

  if (cards.length === 0) {
    return (
      <p className="rounded border border-outline-variant/40 p-3 text-xs text-on-surface-variant">
        Nenhuma ordem compatível com criação mortal encontrada no catálogo.
      </p>
    )
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((order) => {
        const selected = clanName === order.name
        return (
          <button
            key={order.id}
            type="button"
            onClick={() => onPick({ key: order.key, name: order.name })}
            className={`flex h-full flex-col rounded-lg border px-3.5 py-3 text-left text-xs transition ${
              selected ? WIZARD_CARD_SELECTED : WIZARD_CARD_IDLE
            }`}
          >
            <span className="font-serif text-sm text-on-surface">{order.name}</span>
            {order.race ? (
              <span className="mt-0.5 block text-[10px] uppercase tracking-wider text-outline">
                Raça: {order.race}
              </span>
            ) : null}
            {order.suggestedClass ? (
              <span className="mt-1 block text-[11px] text-secondary">
                Classe sugerida: <strong className="font-medium text-on-surface">{order.suggestedClass}</strong>
              </span>
            ) : null}
            {order.prey ? (
              <span className="mt-0.5 block text-[11px] text-on-surface-variant">
                Presas: {order.prey}
              </span>
            ) : null}
            {!order.suggestedClass && !order.prey && order.description ? (
              <span className="mt-1 block text-xs text-on-surface-variant">{order.description}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

function Section({
  number,
  title,
  hint,
  action,
  children,
}: {
  number: string
  title: string
  hint?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mb-10 last:mb-0">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.2em] text-secondary uppercase">Seção {number}</p>
          <h2 className="mt-1 font-serif text-xl text-on-surface md:text-2xl">{title}</h2>
          {hint ? <p className="mt-1 text-xs text-on-surface-variant">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
