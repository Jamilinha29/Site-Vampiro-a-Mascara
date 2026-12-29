import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { PlayerBestiaryExplorer } from '../../components/content/PlayerBestiaryExplorer'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui/useToast'
import { useCompendium } from '../../hooks/useCompendium'
import { ATTR_KEYS } from '../../lib/glossaryCatalog'
import { foldLookup } from '../../lib/rpgRulesEngine'
import { playerQueryKeys } from '../../lib/queryKeys'
import { ApiError, api } from '../../services/api'
import type { ChronicleEntity } from '../../types/sessionsAndCatalog'

const TABS = [
 { id: 'all', label: 'Todos os tomos' },
 { id: 'saved', label: 'Salvos no grimório' },
 { id: 'rituals', label: 'Grimório' },
 { id: 'charms', label: 'Amuletos e relíquias' },
 { id: 'bestiary', label: 'Bestiário' },
 { id: 'compendium', label: 'Regras & Compêndio' },
 { id: 'others', label: 'Outros' },
] as const

type TabId = (typeof TABS)[number]['id']

const PAGE_SIZE = 6

const rarityClass: Record<string, string> = {
 ancestral: 'border-primary/60 bg-primary/15 text-primary',
 raro: 'border-secondary/50 bg-secondary/10 text-secondary',
 proibido: 'border-primary bg-primary/25 text-primary',
 incomum: 'border-outline-variant/50 text-on-surface-variant',
 comum: 'border-outline-variant/40 text-on-surface-variant',
}

const attrLabel = (id: string) => ATTR_KEYS.find((a) => a.id === id)?.label ?? id

function classificationSubtitle(item: ChronicleEntity) {
 if (item.classification === 'grimoire') {
 return item.magicType ? `${item.magicType}` : 'Grimório taumatúrgico'
 }
 if (item.classification === 'amulet') return item.relicAmuletType ?? 'Amuleto'
 if (item.classification === 'relic') return item.relicAmuletType ?? 'Relíquia'
 if (item.creatureType) return item.creatureType
 return item.archiveCategory ?? 'Tomo'
}

function tomeCode(item: ChronicleEntity, index: number) {
 const n = String(index + 1).padStart(3, '0')
 const kind =
 item.classification === 'grimoire'
 ? 'TAUMATURGIA'
 : item.classification === 'amulet'
 ? 'AMULETO'
 : item.classification === 'relic'
 ? 'RELÍQUIA'
 : 'TOMO'
 return `TOMO Nº ${n} — ${kind}`
}

function resolveTabFromSection(section: string | null): TabId | null {
 if (section === 'bestiary') return 'bestiary'
 if (section === 'compendium' || section === 'rules') return 'compendium'
 if (section === 'rituals') return 'rituals'
 if (section === 'relics' || section === 'amulets' || section === 'charms') return 'charms'
 if (section === 'chronicles' || section === 'others') return 'others'
 return null
}

export default function ArchivePage() {
 const [searchParams, setSearchParams] = useSearchParams()
 const qc = useQueryClient()
 const { push } = useToast()
 const sectionParam = searchParams.get('section')
 const [localTab, setLocalTab] = useState<TabId>('rituals')
 const tab: TabId = resolveTabFromSection(sectionParam) ?? localTab
 const [query, setQuery] = useState('')
 const [rarity, setRarity] = useState('all')
 const filtersReady = useRef(false)
 const userEditedFilters = useRef(false)
 const [sort, setSort] = useState<'recent' | 'name' | 'rarity'>('recent')
 const [selectedId, setSelectedId] = useState<string | null>(null)
 const [page, setPage] = useState(1)
 const [compendiumKind, setCompendiumKind] = useState<
   'attributes' | 'aptitudes' | 'abilities' | 'readySkills' | 'crafts' | 'resources' | 'conditions'
 >('abilities')
 const [compendiumVisible, setCompendiumVisible] = useState(60)
 const [targetCharId, setTargetCharId] = useState('')
 const { compendium } = useCompendium()
 const [savedGrimoireIds, setSavedGrimoireIds] = useState<string[]>([])

 useEffect(() => {
 let active = true
 void api
 .getSavedFilters()
 .then((saved) => {
 if (!active) return
 if (!userEditedFilters.current) {
 if (typeof saved.archiveQuery === 'string') setQuery(saved.archiveQuery)
 if (saved.archiveRarity) setRarity(saved.archiveRarity)
 }
 if (Array.isArray(saved.savedGrimoireIds) && saved.savedGrimoireIds.length > 0) {
 setSavedGrimoireIds(saved.savedGrimoireIds)
 } else {
 try {
 const raw = window.localStorage.getItem('beladona-saved-grimoire')
 const parsed = raw ? (JSON.parse(raw) as unknown) : []
 const local = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
 if (local.length > 0) {
 setSavedGrimoireIds(local)
 void api.saveFilters({ savedGrimoireIds: local })
 window.localStorage.removeItem('beladona-saved-grimoire')
 }
 } catch {
 /* marca local ilegível */
 }
 }
 if (!userEditedFilters.current) {
 setPage(1)
 setSelectedId(null)
 }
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
 void api.saveFilters({ archiveQuery: query, archiveRarity: rarity }).catch(() => undefined)
 }, 400)
 return () => window.clearTimeout(timer)
 }, [query, rarity])

 function selectTab(next: TabId) {
 setLocalTab(next)
 setPage(1)
 setSelectedId(null)
 // Ao entrar em Regras & Compêndio ou Bestiário, ignora/limpa raridade incompatível (evita "Proibido" travar 0 resultados)
 if ((next === 'compendium' || next === 'bestiary') && rarity !== 'all') {
 userEditedFilters.current = true
 setRarity('all')
 }
 if (sectionParam) {
 const params = new URLSearchParams(searchParams)
 params.delete('section')
 setSearchParams(params, { replace: true })
 }
 }

 const { data: chronicles = [] } = useQuery({
 queryKey: ['content-archive', 'chronicles'],
 queryFn: () => api.getArchiveContent('chronicles'),
 enabled: tab !== 'bestiary',
 })
 const { data: relics = [] } = useQuery({
 queryKey: ['content-archive', 'relics'],
 queryFn: () => api.getArchiveContent('relics'),
 enabled: tab !== 'bestiary',
 })
 const { data: rituals = [] } = useQuery({
 queryKey: ['content-archive', 'rituals'],
 queryFn: () => api.getArchiveContent('rituals'),
 enabled: tab !== 'bestiary',
 })
 const { data: bestiaryKnown = [] } = useQuery({
 queryKey: playerQueryKeys.bestiary('known'),
 queryFn: () => api.getBestiaryContent('known'),
 })
 const { data: profile } = useQuery({
 queryKey: playerQueryKeys.profile,
 queryFn: () => api.getMeProfile(),
 })

 const livingChars = (profile?.characters ?? []).filter((c) => !c.deceased)
 // Sem fallback silencioso para o primeiro personagem quando a conta possui múltiplas fichas!
 const selectedLinkCharacter =
 livingChars.find((c) => c.id === targetCharId) ??
 (livingChars.length === 1 ? livingChars[0] : null)
 const effectiveRarity = tab === 'compendium' || tab === 'bestiary' ? 'all' : rarity

 const linkToSheet = useMutation({
 mutationFn: async (item: ChronicleEntity) => {
 if (!selectedLinkCharacter) {
 throw new Error(
 livingChars.length > 1
 ? 'Escolha explicitamente em qual personagem deseja vincular antes de confirmar.'
 : 'Crie um personagem antes de vincular à ficha.',
 )
 }
 const currentSkills = selectedLinkCharacter.createdSkills ?? []
 const currentInv = selectedLinkCharacter.inventory ?? []
 const alreadySkill =
 item.classification === 'grimoire' &&
 currentSkills.some((s) => s.name.trim().toLowerCase() === item.name.trim().toLowerCase())
 const alreadyItem =
 item.classification !== 'grimoire' &&
 currentInv.some((i) => i.id === item.id || i.name.trim().toLowerCase() === item.name.trim().toLowerCase())
 if (alreadySkill || alreadyItem) {
 return { mode: 'already' as const, name: item.name, character: selectedLinkCharacter }
 }
 const linked = await api.linkArchiveEntityToCharacter(selectedLinkCharacter.id, item.id)
 return {
 mode: linked.skill ? ('skill' as const) : ('inventory' as const),
 name: item.name,
 character: linked.character,
 }
 },
 onSuccess: (res) => {
 if (res.mode === 'already') {
 push(`“${res.name}” já está vinculado à ficha de ${res.character.name}.`, 'info')
 return
 }
 qc.setQueryData<import('../../types/profile').UserProfile>(playerQueryKeys.profile, (prev) =>
 prev
 ? {
 ...prev,
 characters: prev.characters.map((c) => (c.id === res.character.id ? res.character : c)),
 }
 : prev,
 )
 void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
 void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
 push(
 res.mode === 'skill'
 ? `“${res.name}” adicionado às habilidades de ${res.character.name}.`
 : `“${res.name}” confirmado e adicionado ao inventário de ${res.character.name}.`,
 'success',
 )
 },
 onError: (e: Error) =>
 push(e.message || 'Não foi possível vincular à ficha.', e instanceof ApiError && e.status === 409 ? 'info' : 'error'),
 })

 function toggleSavedGrimoire(item: ChronicleEntity) {
 const prev = savedGrimoireIds
 const exists = prev.includes(item.id)
 const next = exists ? prev.filter((id) => id !== item.id) : [...prev, item.id]
 setSavedGrimoireIds(next)
 void api
 .saveFilters({ savedGrimoireIds: next })
 .then(() => {
 push(exists ? `“${item.name}” removido do seu grimório.` : `“${item.name}” salvo no seu grimório.`, 'success')
 })
 .catch(() => {
 setSavedGrimoireIds(prev)
 push('Não foi possível guardar o grimório nesta conta.', 'error')
 })
 }

 const pools = useMemo(() => {
 const amulets = [...relics, ...chronicles].filter((i) => i.classification === 'amulet')
 const relicOnly = relics.filter((i) => !i.classification || i.classification === 'relic')
 const ritualOnly = rituals.filter((i) => !i.classification || i.classification === 'grimoire')
 const charms = [...amulets, ...relicOnly].filter(
 (item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx,
 )
 const others = chronicles.filter((i) => i.classification !== 'amulet')
 const all = [...ritualOnly, ...charms, ...others].filter(
 (item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx,
 )
 return { all, rituals: ritualOnly, charms, others }
 }, [chronicles, relics, rituals])

 // Contagem coerente com as 7 sub-abas do Compêndio (sem dupla contagem de especialidades filhas)
 const topLevelAbilities = compendium.abilities.filter((row) => !row.parentKey)
 const compendiumTotal =
 compendium.attributes.length +
 (compendium.aptitudes?.length ?? 0) +
 topLevelAbilities.length +
 (compendium.readySkills?.length ?? 0) +
 compendium.crafts.length +
 compendium.resources.length +
 compendium.conditions.length

 const savedItems = useMemo(
 () => pools.all.filter((item) => savedGrimoireIds.includes(item.id)),
 [pools.all, savedGrimoireIds],
 )

 const counts = {
 all: pools.all.length,
 saved: savedItems.length,
 rituals: pools.rituals.length,
 charms: pools.charms.length,
 bestiary: bestiaryKnown.length,
 compendium: compendiumTotal,
 others: pools.others.length,
 }

 const items = useMemo(() => {
 if (tab === 'bestiary' || tab === 'compendium') return [] as ChronicleEntity[]
 const pool =
 tab === 'all'
 ? pools.all
 : tab === 'saved'
 ? savedItems
 : tab === 'rituals'
 ? pools.rituals
 : tab === 'charms'
 ? pools.charms
 : pools.others

 const q = foldLookup(query.trim())
 const rarityRank = { proibido: 0, ancestral: 1, raro: 2, incomum: 3, comum: 4 } as const
 let list = pool.filter((item) => {
 if (effectiveRarity !== 'all' && (item.rarity ?? 'comum') !== effectiveRarity) return false
 if (!q) return true
 return [item.name, item.description, item.magicType ?? '', item.relicAmuletType ?? ''].some((part) =>
 foldLookup(part).includes(q),
 )
 })
 list = [...list].sort((a, b) => {
 if (sort === 'name') return a.name.localeCompare(b.name)
 if (sort === 'rarity') {
 return rarityRank[a.rarity ?? 'comum'] - rarityRank[b.rarity ?? 'comum']
 }
 return b.updatedAt.localeCompare(a.updatedAt)
 })
 return list
 }, [tab, pools, savedItems, query, effectiveRarity, sort])

 const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
 const safePage = Math.min(page, pageCount)
 const pageItems = items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
 const selected = selectedId ? (items.find((i) => i.id === selectedId) ?? null) : null
 const selectedIndex = selected ? items.findIndex((i) => i.id === selected.id) : -1

 return (
 <div className="space-y-5">
 <header>
 <h1 className="font-headline-lg text-2xl text-on-surface">Glossário</h1>
 <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">
 Tomos, relíquias, bestiário e compêndio publicados pelo narrador.
 </p>
 </header>

 <div
 className={`grid grid-cols-1 gap-2.5 sm:items-center ${
 tab === 'compendium' || tab === 'bestiary'
 ? 'sm:grid-cols-[minmax(0,1fr)_auto]'
 : 'sm:grid-cols-[minmax(0,1fr)_12rem_10.5rem]'
 }`}
 >
 <div className="relative min-w-0">
 <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
 search
 </span>
 <input
 aria-label="Buscar no glossário"
 className="input-feudal input-feudal--icon w-full"
 placeholder={
 tab === 'compendium'
 ? 'Buscar atributo, aptidão, habilidade, ofício ou condição…'
 : 'Buscar tomo, relíquia, ritual…'
 }
 value={query}
 onChange={(e) => {
 userEditedFilters.current = true
 setQuery(e.target.value)
 setPage(1)
 setSelectedId(null)
 }}
 />
 </div>
 {tab !== 'compendium' && tab !== 'bestiary' ? (
 <>
 <select
 aria-label="Filtrar por raridade"
 className="input-feudal w-full"
 value={rarity}
 onChange={(e) => {
 userEditedFilters.current = true
 setRarity(e.target.value)
 setPage(1)
 setSelectedId(null)
 }}
 >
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
 value={sort}
 onChange={(e) => {
 setSort(e.target.value as typeof sort)
 setPage(1)
 setSelectedId(null)
 }}
 >
 <option value="recent">Mais recentes</option>
 <option value="name">Nome A–Z</option>
 <option value="rarity">Por raridade</option>
 </select>
 </>
 ) : query.trim() ? (
 <button
 type="button"
 className="btn-secondary shrink-0 text-xs"
 onClick={() => {
 userEditedFilters.current = true
 setQuery('')
 }}
 >
 Limpar busca
 </button>
 ) : null}
 </div>

 <div className="flex flex-wrap items-center gap-1.5 pb-1">
 {TABS.map((t) => (
 <button
 key={t.id}
 type="button"
 className={`tab-feudal min-h-9 shrink-0 px-3.5 py-1.5 text-[11px] tracking-wider uppercase ${
 tab === t.id ? 'tab-feudal--active' : ''
 }`}
 onClick={() => selectTab(t.id)}
 >
 {t.label} · {counts[t.id]}
 </button>
 ))}
 </div>

 {tab === 'bestiary' ? (
 <PlayerBestiaryExplorer query={query} />
 ) : tab === 'compendium' ? (
 <section className="space-y-4">
 <div className="flex flex-wrap items-center gap-2 border-b border-border-subtle pb-3">
 {(
 [
 { id: 'attributes', label: `Atributos (${compendium.attributes.length})` },
 { id: 'aptitudes', label: `Aptidões (${compendium.aptitudes?.length ?? 0})` },
 { id: 'abilities', label: `Habilidades (${compendium.abilities.filter((row) => !row.parentKey).length})` },
 { id: 'readySkills', label: `Habilidades prontas (${compendium.readySkills?.length ?? 0})` },
 { id: 'crafts', label: `Ofícios (${compendium.crafts.length})` },
 { id: 'resources', label: `Recursos (${compendium.resources.length})` },
 { id: 'conditions', label: `Condições (${compendium.conditions.length})` },
 ] as const
 ).map((cat) => (
 <button
 key={cat.id}
 type="button"
 onClick={() => {
 setCompendiumKind(cat.id)
 setCompendiumVisible(60)
 }}
 className={`tab-feudal tracking-wider uppercase ${
 compendiumKind === cat.id ? 'tab-feudal--active' : ''
 }`}
 >
 {cat.label}
 </button>
 ))}
 </div>
 <div className="mesa-paineis-independentes grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
 {(() => {
 const source =
 compendiumKind === 'abilities'
 ? compendium.abilities.filter((row) => !row.parentKey)
 : compendiumKind === 'readySkills'
 ? (compendium.readySkills ?? [])
 : (compendium[compendiumKind] ?? [])
 const q = foldLookup(query.trim())
 const matched = source.filter((entry) => {
 if (!q) return true
 const parentName =
 (compendium.aptitudes ?? []).find((aptitude) => foldLookup(aptitude.itemKey) === foldLookup(entry.parentKey) || foldLookup(aptitude.name) === foldLookup(entry.parentKey))
 ?.name ?? ''
 return [entry.name, entry.description, entry.groupName ?? '', parentName, entry.parentKey ?? ''].some((part) =>
 foldLookup(part).includes(q),
 )
 })
 const shown = matched.slice(0, compendiumVisible)
 return (
 <>
 <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
 <p>
 {shown.length} de {matched.length} no filtro atual · {source.length} autorizado(s) nesta categoria
 {compendiumKind === 'abilities'
 ? ' (habilidades independentes; especialidades vinculadas ficam em Aptidões e modelos prontos em Habilidades prontas)'
 : ''}
 </p>
 </div>
 {matched.length === 0 ? (
 <div className="sm:col-span-2 lg:col-span-3">
 <EmptyState
 compact
 icon="search_off"
 title={
 source.length === 0
 ? 'Nenhum verbete independente publicado nesta subseção'
 : `Nenhum resultado para “${query.trim()}”`
 }
 description={
 source.length === 0
 ? 'Esta subseção do Compêndio reúne apenas habilidades independentes. Consulte Aptidões para especialidades vinculadas ou Habilidades prontas para modelos prontos.'
 : 'Limpe a busca ou explore outra subseção do Compêndio.'
 }
 action={
 query.trim() ? (
 <button type="button" className="btn-secondary text-xs" onClick={() => setQuery('')}>
 Limpar busca
 </button>
 ) : (
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => setCompendiumKind('readySkills')}
 >
 Ver Habilidades prontas ({compendium.readySkills?.length ?? 0})
 </button>
 )
 }
 />
 </div>
 ) : null}
 {shown.map((entry) => {
 const parentFold = foldLookup(entry.parentKey)
 const parentLabel =
 parentFold === 'livre' || parentFold === 'pessoa_livre'
 ? 'Pessoa livre'
 : (compendium.aptitudes ?? []).find(
 (aptitude) => foldLookup(aptitude.itemKey) === parentFold || foldLookup(aptitude.name) === parentFold,
 )?.name
 return (
 <article key={entry.id || `${entry.kind ?? compendiumKind}:${entry.itemKey ?? entry.name}`} className="mesa-panel space-y-1.5 p-4">
 <div className="flex items-start justify-between gap-2">
 <h3 className="font-serif text-base text-on-surface">{entry.name}</h3>
 <span className="rounded border border-secondary/35 bg-secondary/10 px-2 py-0.5 text-[10px] uppercase text-secondary">
 {entry.groupName || 'geral'}
 </span>
 </div>
 <p className="text-xs leading-relaxed text-on-surface-variant">{entry.description}</p>
 {parentLabel ? <p className="text-[11px] text-outline">Base: {parentLabel}</p> : null}
 </article>
 )
 })}
 {matched.length > shown.length ? (
 <button
 type="button"
 className="btn-secondary sm:col-span-2 lg:col-span-3 text-xs"
 onClick={() => setCompendiumVisible((count) => count + 60)}
 >
 Carregar mais
 </button>
 ) : null}
 </>
 )
 })()}
 </div>
 </section>
 ) : (
 <>
 <div className={`grid items-start gap-4 ${selected ? 'lg:grid-cols-12' : ''}`}>
 <div className={`grid auto-rows-fr gap-3.5 sm:grid-cols-2 ${selected ? 'lg:col-span-7' : 'lg:grid-cols-3'}`}>
 {pageItems.map((item) => {
 const active = selected?.id === item.id
 const rarityKey = item.rarity ?? 'comum'
 return (
 <article
 key={item.id}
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
 <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_center,#2a1810,#090909)]">
 <span className="material-symbols-outlined text-3xl text-on-surface-variant/30" aria-hidden="true">auto_stories</span>
 </div>
 )}
 <span
 className={`absolute top-2.5 left-2.5 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${rarityClass[rarityKey]}`}
 >
 {rarityKey}
 </span>
 </div>
 <div className="flex flex-1 flex-col px-4 pt-3.5 pb-3.5">
 <h2 className="font-serif text-base font-semibold text-on-surface">{item.name}</h2>
 <p className="mt-1 flex items-center gap-1 text-xs text-secondary">
 <span className="material-symbols-outlined text-sm" aria-hidden="true">auto_awesome</span>
 {classificationSubtitle(item)}
 </p>
 <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-on-surface-variant">
 {item.description || 'Sem descrição pública.'}
 </p>
 <div className="mt-auto flex items-center justify-end pt-3">
 <button
 type="button"
 className="inline-flex items-center gap-1 text-xs font-medium text-on-surface/85 hover:text-secondary"
 onClick={() => setSelectedId(item.id)}
 >
 <span className="material-symbols-outlined text-base" aria-hidden="true">visibility</span>
 Ver detalhes
 </button>
 </div>
 </div>
 </article>
 )
 })}
 {pageItems.length === 0 ? (
 <div className={selected ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
 <EmptyState
 icon="auto_stories"
 title={
 query.trim() || effectiveRarity !== 'all'
 ? 'Nenhum registro com os filtros ativos'
 : 'Nenhum registro nesta categoria'
 }
 description={
 query.trim() || effectiveRarity !== 'all'
 ? `Filtro atual: ${query.trim() ? `busca “${query.trim()}”` : ''}${query.trim() && effectiveRarity !== 'all' ? ' · ' : ''}${effectiveRarity !== 'all' ? `raridade ${effectiveRarity}` : ''}.`
 : 'Ajuste a busca, troque a aba ou aguarde novas publicações do narrador.'
 }
 action={
 query.trim() || effectiveRarity !== 'all' ? (
 <button
 type="button"
 className="btn-secondary text-xs"
 onClick={() => {
 userEditedFilters.current = true
 setQuery('')
 setRarity('all')
 setPage(1)
 }}
 >
 Limpar filtros
 </button>
 ) : undefined
 }
 />
 </div>
 ) : null}
 </div>

 {selected ? (
 <aside className="self-start overflow-hidden rounded-2xl border border-border-subtle bg-surface text-on-surface lg:sticky lg:top-16 lg:col-span-5">
 <div className="flex items-center justify-between gap-3 border-b border-outline-variant/35 px-4 py-2">
 <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
 {tomeCode(selected, selectedIndex >= 0 ? selectedIndex : 0)}
 </p>
 <button
 type="button"
 className="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
 aria-label="Fechar detalhe"
 onClick={() => setSelectedId(null)}
 >
 <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
 </button>
 </div>
 <div className="relative">
 <div className="flex h-48 items-center justify-center bg-surface-container-lowest">
 {selected.imageUrl ? (
 <img src={selected.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
 ) : (
 <span className="material-symbols-outlined text-5xl text-white/25" aria-hidden="true">auto_stories</span>
 )}
 </div>
 <span
 className={`absolute top-3 right-3 rounded border px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${rarityClass[selected.rarity ?? 'comum']}`}
 >
 {selected.rarity ?? 'comum'}
 </span>
 </div>
 <div className="space-y-4 px-4 py-4">
 <div>
 <h2 className="font-serif text-2xl">{selected.name}</h2>
 <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
 {selected.description || 'Lore ainda não catalogado pelo narrador.'}
 </p>
 </div>

 <div className="grid grid-cols-3 gap-2 text-center">
 <DetailStat
 icon="military_tech"
 label="Requisito"
 value={
 selected.attributeMods?.length
 ? selected.attributeMods
 .map((m) => `${attrLabel(m.attr)} ${m.value > 0 ? '+' : ''}${m.value}`)
 .join(', ')
 : (selected.magicType ?? selected.relicAmuletType ?? '—')
 }
 />
 <DetailStat
 icon="weight"
 label="Peso real"
 value={selected.weightKg != null ? `${selected.weightKg} kg` : '—'}
 />
 <DetailStat
 icon="hourglass_empty"
 label="Custo e recarga"
 value={
 selected.cooldownText ??
 (selected.priceGold || selected.priceSilver || selected.priceCopper
 ? [
 selected.priceGold ? `${selected.priceGold} ouro` : null,
 selected.priceSilver ? `${selected.priceSilver} prata` : null,
 selected.priceCopper ? `${selected.priceCopper} bronze` : null,
 ]
 .filter(Boolean)
 .join(' · ')
 : '—')
 }
 />
 </div>

 <div className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest/70 p-3">
 <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
 Mecânica de jogo
 </p>
 <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
 {selected.statsText?.trim() ||
 'Efeitos táticos sincronizam com a mesa quando o narrador libera este tomo.'}
 </p>
 </div>

 {livingChars.length > 1 ? (
 <label className="block text-[10px] uppercase text-on-surface-variant">
 Vincular em qual personagem (escolha obrigatória)
 <select
 aria-label="Selecionar personagem para vincular"
 className="input-feudal mt-1 w-full text-xs normal-case"
 value={targetCharId}
 onChange={(e) => setTargetCharId(e.target.value)}
 >
 <option value="">Selecione o personagem…</option>
 {livingChars.map((ch) => (
 <option key={ch.id} value={ch.id}>
 {ch.name} (Nv {ch.level})
 </option>
 ))}
 </select>
 </label>
 ) : livingChars.length === 1 ? (
 <p className="text-[11px] text-on-surface-variant">
 Destino do vínculo: <strong className="text-on-surface">{livingChars[0].name}</strong> (Nv {livingChars[0].level})
 </p>
 ) : null}

 <div className="flex flex-col gap-2 sm:flex-row">
 <button
 type="button"
 className="btn-primary flex-1"
 disabled={!selectedLinkCharacter || linkToSheet.isPending}
 onClick={() => linkToSheet.mutate(selected)}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">menu_book</span>
 {linkToSheet.isPending ? 'Vinculando…' : 'Vincular à ficha'}
 </button>
 <button
 type="button"
 className={`btn-secondary flex-1 ${
 savedGrimoireIds.includes(selected.id) ? 'border-secondary bg-secondary/15 text-secondary' : ''
 }`}
 onClick={() => toggleSavedGrimoire(selected)}
 >
 <span className="material-symbols-outlined text-sm" aria-hidden="true">
 {savedGrimoireIds.includes(selected.id) ? 'bookmark_added' : 'bookmark'}
 </span>
 {savedGrimoireIds.includes(selected.id) ? 'Salvo no grimório' : 'Salvar no grimório'}
 </button>
 </div>
 </div>
 </aside>
 ) : null}
 </div>

 {items.length > 0 ? (
 <GlossaryPager page={safePage} pageCount={pageCount} onPage={setPage} />
 ) : null}
 </>
 )}
 </div>
 )
}

function GlossaryPager({
 page,
 pageCount,
 onPage,
}: {
 page: number
 pageCount: number
 onPage: (page: number) => void
}) {
 return (
 <nav className="flex flex-wrap items-center justify-center gap-2 pt-2" aria-label="Paginação do glossário">
 <button
 type="button"
 className="btn-secondary"
 disabled={page <= 1}
 onClick={() => onPage(Math.max(1, page - 1))}
 >
 Página anterior
 </button>
 {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
 <button
 key={n}
 type="button"
 className={`min-w-8 rounded-md border px-2 py-1 text-xs font-semibold transition ${
 n === page
 ? 'border-accent-primary-hover bg-accent-primary text-white'
 : 'border-border-subtle bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary'
 }`}
 onClick={() => onPage(n)}
 >
 {n}
 </button>
 ))}
 <button
 type="button"
 className="btn-secondary"
 disabled={page >= pageCount}
 onClick={() => onPage(Math.min(pageCount, page + 1))}
 >
 Próxima página
 </button>
 </nav>
 )
}

function DetailStat({ icon, label, value }: { icon: string; label: string; value: string }) {
 return (
 <div className="rounded-lg border border-outline-variant/35 bg-surface-container-lowest/60 px-2 py-2">
 <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">{icon}</span>
 <p className="mt-1 text-[10px] tracking-wider text-on-surface-variant uppercase">{label}</p>
 <p className="mt-0.5 text-[11px] text-on-surface">{value}</p>
 </div>
 )
}
