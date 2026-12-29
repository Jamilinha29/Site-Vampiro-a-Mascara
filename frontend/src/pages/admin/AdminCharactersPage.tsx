import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CreatureCombatSheetModal } from '../../components/admin/CreatureCombatSheetModal'
import { StatBar } from '../../components/domain/StatBar'
import { EmptyState } from '../../components/ui/EmptyState'
import { formatSpeciesDisplay } from '../../lib/characterSheetKind'
import { THREAT_LEVELS } from '../../lib/glossaryCatalog'
import { invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import { api } from '../../services/api'
import type { ChronicleEntity } from '../../types/sessionsAndCatalog'
import { useToast } from '../../components/ui/useToast'

const PAGE_SIZE = 6

type FilterId = 'all' | 'alive' | 'dead' | 'npc' | 'monster'

function resolveClassification(item: ChronicleEntity) {
 if (item.threatLevel) {
 return THREAT_LEVELS.find((t) => t.id === item.threatLevel)?.label ?? item.threatLevel
 }
 if (item.rarity) {
 return item.rarity.charAt(0).toUpperCase() + item.rarity.slice(1)
 }
 return 'Comum'
}

function resolveAbilities(item: ChronicleEntity): string[] {
 if (item.abilities?.length) return item.abilities
 const derived: string[] = []
 if (item.primaryAttackName?.trim()) derived.push(item.primaryAttackName.trim())
 if (item.secondaryAttackName?.trim()) derived.push(item.secondaryAttackName.trim())
 if (item.passiveTraits?.length) derived.push(...item.passiveTraits)
 return derived
}

function resolveDefense(item: ChronicleEntity): number {
 if (typeof item.defense === 'number') return item.defense
 const defMod = item.attributeMods?.find((m) => m.attr === 'defesa')
 if (defMod) return Math.max(0, defMod.value)
 const noteNum = item.defenseNote?.match(/\d+/)
 if (noteNum) return Number(noteNum[0])
 return 0
}

function CharacterCard({
 item,
 inActiveSession,
 busy,
 onToggleLife,
 onPublish,
 onOpenSheet,
}: {
 item: ChronicleEntity
 inActiveSession: boolean
 busy: boolean
 onToggleLife: () => void
 onPublish: () => void
 onOpenSheet: () => void
}) {
 const isDead = item.lifeStatus === 'dead'
 const draft = item.visibility !== 'published'
 const hp = item.hpMax ?? 0
 const mana = item.manaMax ?? 0
 const defense = resolveDefense(item)
 const classification = resolveClassification(item)

 return (
 <article
 className={`mesa-panel flex h-full min-w-0 flex-col p-4 transition ${
 isDead ? 'border-primary/40 opacity-85' : inActiveSession ? 'border-secondary/55 ring-1 ring-secondary/20' : ''
 }`}
 >
 <div className="flex gap-3">
 <div className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded border border-border-subtle bg-bg-inset">
 {item.imageUrl ? (
 <img src={item.imageUrl} alt={item.name} className={`h-full w-full object-cover ${isDead ? 'grayscale' : ''}`} />
 ) : (
 <span className="material-symbols-outlined text-2xl text-outline" aria-hidden="true">
 {item.kind === 'npc' ? 'person' : 'pest_control'}
 </span>
 )}
 </div>

 <div className="flex min-w-0 flex-1 flex-col">
 <p className="truncate font-serif text-lg uppercase tracking-wide text-on-surface" title={item.name}>
 {item.name}
 </p>
 <div className="mt-1 flex">
 <span
 className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
 isDead
 ? 'border-semantic-danger/50 bg-semantic-danger/15 text-[#f59a9a]'
 : inActiveSession
 ? 'border-accent-gold/50 bg-accent-gold/15 text-accent-gold'
 : 'border-semantic-success/45 bg-semantic-success/15 text-[#7ee0b4]'
 }`}
 >
 {isDead ? 'Morto' : inActiveSession ? 'Vivo · em sessão' : 'Vivo · aguardando sessão'}
 </span>
 </div>

 <p className="mt-1.5 truncate text-xs text-on-surface-variant">
 {item.kind === 'npc' ? 'NPC' : 'Monstro'}
 {item.creatureType ? ` · ${item.creatureType}` : ''}
 {item.craftName ? ` · ${item.craftName}` : ''}
 </p>

 <p className="mt-1 truncate text-[10px] font-semibold tracking-wider text-secondary uppercase">
 Classificação: {classification} · {draft ? 'Rascunho' : 'Publicado'}
 </p>

 <p className="mt-0.5 min-h-[1rem] truncate text-[11px] text-on-surface-variant">
 {item.location ? `Local: ${item.location}` : ''}
 </p>
 </div>
 </div>

 <div className="mt-3 space-y-2">
 <StatBar label="HP" current={isDead ? 0 : hp} max={Math.max(hp, 1)} variant="health" />
 <StatBar label="Mana" current={mana} max={Math.max(mana, 1)} variant="mana" />
 <StatBar label="Defesa" current={defense} max={Math.max(defense, 20)} variant="defense" />
 </div>

 <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
 <button type="button" className="btn-secondary" disabled={busy} onClick={onToggleLife}>
 {isDead ? 'Marcar vivo' : 'Marcar morto'}
 </button>
 {draft ? (
 <button type="button" className="btn-secondary" disabled={busy} onClick={onPublish}>
 Publicar
 </button>
 ) : null}
 <button type="button" className="btn-secondary" onClick={onOpenSheet}>
 Ficha de dados
 </button>
 <Link to={`/admin/characters/new?kind=${item.kind}&id=${item.id}`} className="btn-primary ml-auto">
 Editar
 </Link>
 </div>
 </article>
 )
}

export default function AdminCharactersPage() {
 const [query, setQuery] = useState('')
 const [filter, setFilter] = useState<FilterId>('all')
 const [page, setPage] = useState(1)
 const [inspectEntity, setInspectEntity] = useState<ChronicleEntity | null>(null)
 const qc = useQueryClient()
 const { push } = useToast()

 const { data: npcs = [], isLoading: loadingNpc } = useQuery({
 queryKey: ['admin-entities', 'npc'],
 queryFn: () => api.adminListEntities('npc'),
 })
 const { data: monsters = [], isLoading: loadingMon } = useQuery({
 queryKey: ['admin-entities', 'monster'],
 queryFn: () => api.adminListEntities('monster'),
 })
 const { data: handouts = [] } = useQuery({
 queryKey: ['admin-handouts'],
 queryFn: () => api.adminListHandouts(),
 })
 const { data: playerReviews = [] } = useQuery({
 queryKey: ['admin-character-reviews'],
 queryFn: () => api.adminListCharacterReviews(),
 })
 const deceasedPlayerCharacters = useMemo(
 () => playerReviews.filter((r) => Boolean(r.deceased)),
 [playerReviews],
 )

 const activeSessionEntityIds = useMemo(() => {
 const ids = new Set<string>()
 for (const h of handouts) {
 if (h.status === 'closed') continue
 for (const n of h.sceneNpcs ?? []) ids.add(n.entityId)
 for (const t of h.sceneThreats ?? []) ids.add(t.entityId)
 }
 return ids
 }, [handouts])

 const toggleLife = useMutation({
 mutationFn: ({ id, lifeStatus }: { id: string; lifeStatus: 'alive' | 'dead' }) =>
 api.adminUpdateEntity(id, { lifeStatus }),
 onSuccess: (saved) => {
 void qc.invalidateQueries({ queryKey: ['admin-entities', saved.kind] })
 invalidatePlayerPublishedContent(qc)
 push(saved.lifeStatus === 'dead' ? `${saved.name} marcado como morto.` : `${saved.name} marcado como vivo.`, 'info')
 },
 onError: (err: Error) => push(err.message || 'Falha ao atualizar estado.', 'error'),
 })

 const publish = useMutation({
 mutationFn: (id: string) => api.adminPublishEntity(id),
 onSuccess: (saved) => {
 void qc.invalidateQueries({ queryKey: ['admin-entities', saved.kind] })
 invalidatePlayerPublishedContent(qc)
 push(`${saved.name} publicado.`, 'success')
 },
 onError: (err: Error) => push(err.message || 'Falha ao publicar.', 'error'),
 })

 const loading = loadingNpc || loadingMon
 const combined = useMemo(
 () => [...npcs, ...monsters].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
 [monsters, npcs],
 )

 const counts = useMemo(
 () => ({
 all: combined.length,
 alive: combined.filter((i) => i.lifeStatus !== 'dead').length,
 dead: combined.filter((i) => i.lifeStatus === 'dead').length,
 npc: npcs.length,
 monster: monsters.length,
 }),
 [combined, npcs.length, monsters.length],
 )

 const all = useMemo(() => {
 const q = query.trim().toLowerCase()
 return combined.filter((item) => {
 if (filter === 'alive' && item.lifeStatus === 'dead') return false
 if (filter === 'dead' && item.lifeStatus !== 'dead') return false
 if (filter === 'npc' && item.kind !== 'npc') return false
 if (filter === 'monster' && item.kind !== 'monster') return false
 if (!q) return true
 return (
 item.name.toLowerCase().includes(q) ||
 (item.description ?? '').toLowerCase().includes(q) ||
 (item.creatureType ?? '').toLowerCase().includes(q) ||
 (item.craftName ?? '').toLowerCase().includes(q) ||
 resolveAbilities(item).some((a) => a.toLowerCase().includes(q))
 )
 })
 }, [combined, filter, query])

 const filters: { id: FilterId; label: string; count: number }[] = [
 { id: 'all', label: 'Todos', count: counts.all },
 { id: 'alive', label: 'Vivos', count: counts.alive },
 { id: 'dead', label: 'Mortos', count: counts.dead },
 { id: 'npc', label: 'NPCs', count: counts.npc },
 { id: 'monster', label: 'Monstros', count: counts.monster },
 ]

 const pageCount = Math.max(1, Math.ceil(all.length / PAGE_SIZE))
 const safePage = Math.min(page, pageCount)
 const pageItems = all.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

 return (
 <div className="min-w-0 space-y-4">
 <header className="flex flex-wrap items-start justify-between gap-3">
 <div>
 <h1 className="font-headline-lg text-2xl tracking-wide text-on-surface uppercase">
 Monstros &amp; NPCs · {counts.all}
 </h1>
 <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">
 Cadastros do mestre com vida, mana, defesa, classificação, estado na crônica e ficha flutuante de dados.
 </p>
 </div>
 <Link to="/admin/characters/new" className="btn-primary text-xs">
 Criar monstros &amp; NPCs
 </Link>
 </header>

 <div className="flex flex-wrap items-center justify-between gap-3">
 <div className="flex flex-wrap gap-2">
 {filters.map((f) => (
 <button
 key={f.id}
 type="button"
 className={`tab-feudal uppercase tracking-wider ${
 filter === f.id ? 'tab-feudal--active' : ''
 }`}
 onClick={() => {
 setFilter(f.id)
 setPage(1)
 }}
 >
 {f.label} · {f.count}
 </button>
 ))}
 </div>

 <div className="relative w-full max-w-xs">
 <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-on-surface-variant" aria-hidden="true">
 search
 </span>
 <input
 aria-label="Buscar cadastro de personagem"
 className="input-feudal input-feudal--icon w-full"
 placeholder="Buscar cadastro…"
 value={query}
 onChange={(event) => {
 setQuery(event.target.value)
 setPage(1)
 }}
 />
 </div>
 </div>

 {loading ? <p className="text-sm text-on-surface-variant">Carregando…</p> : null}
 {filter === 'dead' && deceasedPlayerCharacters.length > 0 ? (
 <section className="mesa-panel space-y-3 border-primary/40 p-4">
 <div>
 <h2 className="font-label-sm text-xs tracking-wider text-primary uppercase">
 Personagens de jogadores · Mortos ({deceasedPlayerCharacters.length})
 </h2>
 <p className="mt-0.5 text-xs text-on-surface-variant">
 Memorial em modo de leitura preservando ficha, sessão, sucessor e histórico do espólio.
 </p>
 </div>
 <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
 {deceasedPlayerCharacters.map((pc) => (
 <li key={pc.characterId} className="rounded border border-outline-variant/40 bg-surface-container-lowest/40 p-3 text-xs">
 <div className="flex gap-2.5">
 <div className="flex h-14 w-12 shrink-0 items-center justify-center overflow-hidden rounded border border-border-subtle bg-bg-inset">
 {pc.portraitUrl ? (
 <img src={pc.portraitUrl} alt={pc.name} className="h-full w-full object-cover grayscale" />
 ) : (
 <span className="material-symbols-outlined text-xl text-outline" aria-hidden="true">person_off</span>
 )}
 </div>
 <div className="min-w-0 flex-1">
 <p className="truncate font-serif text-sm font-semibold text-on-surface">{pc.name}</p>
 <p className="text-[11px] text-on-surface-variant">
 {pc.displayName} · {formatSpeciesDisplay(pc.species) || 'Personagem'}{pc.clan ? ` · ${pc.clan}` : ''} · Nv {pc.level}
 </p>
 {pc.deathDate ? (
 <p className="mt-0.5 text-[11px] text-primary">
 Falecimento: {new Date(pc.deathDate).toLocaleDateString('pt-BR')}
 </p>
 ) : null}
 {pc.successorCharacterName ? (
 <p className="text-[11px] text-secondary">Sucessor: {pc.successorCharacterName}</p>
 ) : null}
 {pc.inheritanceSummary ? (
 <p className="mt-0.5 line-clamp-2 text-[11px] text-on-surface-variant">{pc.inheritanceSummary}</p>
 ) : null}
 </div>
 </div>
 </li>
 ))}
 </ul>
 </section>
 ) : null}
 <div className="grid auto-rows-fr grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
 {pageItems.map((item) => (
 <CharacterCard
 key={item.id}
 item={item}
 inActiveSession={activeSessionEntityIds.has(item.id)}
 busy={toggleLife.isPending || publish.isPending}
 onToggleLife={() =>
 toggleLife.mutate({ id: item.id, lifeStatus: item.lifeStatus === 'dead' ? 'alive' : 'dead' })
 }
 onPublish={() => publish.mutate(item.id)}
 onOpenSheet={() => setInspectEntity(item)}
 />
 ))}
 </div>
 <CreatureCombatSheetModal entity={inspectEntity} onClose={() => setInspectEntity(null)} />
 {!loading && all.length === 0 ? (
 <EmptyState
 icon="groups"
 title="Nenhum personagem encontrado"
 description="Crie um NPC ou monstro, ou ajuste a busca e os filtros selecionados."
 action={
 <Link to="/admin/characters/new" className="btn-primary text-xs">
 Criar monstros &amp; NPCs
 </Link>
 }
 />
 ) : null}
 {!loading && all.length > 0 ? (
 <nav className="flex flex-wrap items-center justify-center gap-2 pt-2" aria-label="Paginação dos personagens">
 <button
 type="button"
 className="btn-secondary"
 disabled={safePage <= 1}
 onClick={() => setPage(Math.max(1, safePage - 1))}
 >
 Página anterior
 </button>
 {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
 <button
 key={n}
 type="button"
 className={`tab-feudal min-w-8 px-2 py-1 ${n === safePage ? 'tab-feudal--active' : ''}`}
 onClick={() => setPage(n)}
 >
 {n}
 </button>
 ))}
 <button
 type="button"
 className="btn-secondary"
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
