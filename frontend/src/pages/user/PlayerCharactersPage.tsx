import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import { CharacterResourceBars } from '../../components/characters/CharacterResourceBars'
import { mergeCharacterIntoProfileCache } from '../../components/characters/useCharacterPortraitEditor'
import { formatSpeciesDisplay, resolveSheetKind } from '../../lib/characterSheetKind'
import type { ProfileCharacterSummary } from '../../types/profile'
import { EmptyState } from '../../components/ui/EmptyState'
import { useToast } from '../../components/ui/useToast'

type FilterId = 'all' | 'vampire' | 'mortal' | 'other' | 'dead'

function CharacterCard({
  item,
  needPickHome,
  homeCount,
  onToggleHome,
  onSetPrimary,
  busy,
}: {
  item: ProfileCharacterSummary
  needPickHome: boolean
  homeCount: number
  onToggleHome: () => void
  onSetPrimary: () => void
  busy?: boolean
}) {
  const blurb = [item.identity?.craftName, item.identity?.nature, item.identity?.demeanor]
    .filter(Boolean)
    .join(' · ')
  const liveTable = item.isActiveInTable === true && item.activeTable?.status === 'open'
  const scheduledTable = !liveTable && item.activeTable?.status === 'scheduled'

  return (
    <article
      className={`mesa-panel flex h-full flex-col p-4 transition ${
        liveTable
          ? 'border-accent-primary/70 ring-1 ring-accent-primary/35'
          : item.isPrimary
            ? 'border-secondary/55'
            : ''
      }`}
    >
      <div className="flex gap-3">
        <div className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded border border-border-subtle bg-bg-inset">
          {item.portraitUrl ? (
            <img src={item.portraitUrl} alt="" className={`h-full w-full object-cover ${item.deceased ? 'grayscale' : ''}`} />
          ) : (
            <span className="material-symbols-outlined text-2xl text-outline" aria-hidden="true">
              face
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg uppercase tracking-wide text-on-surface" title={item.name}>
            {item.name}
          </p>
          <p className="text-xs text-on-surface-variant">
            {formatSpeciesDisplay(item.species, item.identity?.otherSpeciesType)}
            {item.clan ? ` · ${item.clan}` : ''}
          </p>
          {blurb ? <p className="mt-1 line-clamp-2 text-[11px] text-on-surface-variant">{blurb}</p> : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold tracking-wider text-secondary uppercase">Nv {item.level}</span>
            {item.deceased ? (
              <span className="badge-crimson">Morto · Somente leitura</span>
            ) : liveTable ? (
              <span className="badge-crimson" title={item.activeTable?.title || undefined}>
                Ativo na mesa{item.activeTable?.title ? ` — ${item.activeTable.title}` : ''}
              </span>
            ) : scheduledTable ? (
              <span className="badge-warning" title={item.activeTable?.title || undefined}>
                Inscrito na mesa{item.activeTable?.title ? ` — ${item.activeTable.title}` : ''}
              </span>
            ) : null}
            {!item.deceased && item.isPrimary ? <span className="badge-gold">Principal</span> : null}
          </div>
          {item.deceased ? (
            <div className="mt-1.5 space-y-0.5 text-[11px] text-on-surface-variant">
              {item.deathDate ? (
                <p>Falecimento: {new Date(item.deathDate).toLocaleDateString('pt-BR')}</p>
              ) : null}
              {item.successorCharacterName ? (
                <p>Sucessor: <span className="text-secondary">{item.successorCharacterName}</span></p>
              ) : null}
              {item.inheritanceSummary ? <p className="line-clamp-2">{item.inheritanceSummary}</p> : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3">
        <CharacterResourceBars character={item} compact />
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        {!item.deceased && !item.isPrimary ? (
          <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={onSetPrimary}>
            Definir como principal
          </button>
        ) : null}
        {!item.deceased && needPickHome ? (
          <button
            type="button"
            className={`text-xs ${item.showOnHome ? 'btn-primary' : 'btn-secondary'}`}
            disabled={busy || (!item.showOnHome && homeCount >= 3)}
            onClick={onToggleHome}
          >
            {item.showOnHome ? 'No início' : 'Mostrar no início'}
          </button>
        ) : null}
        <Link to={`/user/characters/${item.id}?view=ficha`} className="btn-primary ml-auto">
          {item.deceased ? 'Consultar memorial' : 'Ficha'}
        </Link>
      </div>
    </article>
  )
}

export default function PlayerCharactersPage() {
  const [filter, setFilter] = useState<FilterId>('all')
  const qc = useQueryClient()
  const { push } = useToast()
  const { data: profile, isLoading, isError, error, refetch } = useQuery({
    queryKey: playerQueryKeys.profile,
    queryFn: () => api.getMeProfile(),
  })

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { isPrimary?: boolean; showOnHome?: boolean } }) =>
      api.patchMeCharacter(id, body),
    onSuccess: (updated) => {
      mergeCharacterIntoProfileCache(qc, updated)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
    },
    onError: (e: Error) => push(e.message || 'Não foi possível atualizar.', 'error'),
  })

  const characters = useMemo(() => profile?.characters ?? [], [profile?.characters])
  const activeCharacters = useMemo(() => characters.filter((c) => !c.deceased), [characters])
  const deadCharacters = useMemo(() => characters.filter((c) => Boolean(c.deceased)), [characters])
  const needPickHome = activeCharacters.length > 10
  const homeCount = activeCharacters.filter((c) => c.showOnHome).length

  const counts = useMemo(() => {
    const vampire = activeCharacters.filter((c) => resolveSheetKind(c.species) === 'vampire').length
    const mortal = activeCharacters.filter((c) => resolveSheetKind(c.species) === 'mortal').length
    const other = activeCharacters.filter((c) => resolveSheetKind(c.species) === 'other').length
    return { all: activeCharacters.length, vampire, mortal, other, dead: deadCharacters.length }
  }, [activeCharacters, deadCharacters.length])

  const filtered =
    filter === 'dead'
      ? deadCharacters
      : activeCharacters.filter((c) => {
          if (filter === 'all') return true
          return resolveSheetKind(c.species) === filter
        })

  const filters: { id: FilterId; label: string; count: number }[] = [
    { id: 'all', label: 'Todos', count: counts.all },
    { id: 'vampire', label: 'Vampiros', count: counts.vampire },
    { id: 'mortal', label: 'Caçadores', count: counts.mortal },
    { id: 'other', label: 'Outras espécies', count: counts.other },
    { id: 'dead', label: 'Mortos', count: counts.dead },
  ]

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-headline-lg text-2xl tracking-wide text-on-surface uppercase">
            Meus personagens · {counts.all}
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            Defina seu personagem principal e acompanhe quem está sentado em mesa aberta.
            {needPickHome
              ? ` Com mais de 10 fichas, selecione até 3 para aparecerem no Início — ${homeCount} de 3.`
              : ''}
          </p>
        </div>
        <Link to="/user/characters/new/lineage" className="btn-primary text-xs">
          Criar personagem
        </Link>
      </header>

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`tab-feudal tracking-wider uppercase ${filter === f.id ? 'tab-feudal--active' : ''}`}
            onClick={() => setFilter(f.id)}
          >
            {f.label} · {f.count}
          </button>
        ))}
      </div>

      {isLoading ? <p className="text-sm text-on-surface-variant">Carregando linhagens…</p> : null}

      {isError ? (
        <div className="mesa-panel flex flex-wrap items-center justify-between gap-3 border-danger/45 bg-danger/10 p-4 text-sm text-danger" role="alert">
          <span>
            {error instanceof Error ? error.message : 'Não foi possível carregar seus personagens no momento.'}
          </span>
          <button type="button" className="btn-secondary text-xs" onClick={() => void refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : null}

      <div className="grid auto-rows-fr gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <CharacterCard
            key={item.id}
            item={item}
            needPickHome={needPickHome}
            homeCount={homeCount}
            busy={patch.isPending}
            onSetPrimary={() => patch.mutate({ id: item.id, body: { isPrimary: true } })}
            onToggleHome={() =>
              patch.mutate({ id: item.id, body: { showOnHome: !item.showOnHome } })
            }
          />
        ))}
        {filtered.length === 0 && !isLoading && !isError ? (
          <div className="sm:col-span-2 lg:col-span-3">
            <EmptyState
              icon="person_add"
              title="Nenhum personagem encontrado"
              description={
                characters.length === 0
                  ? 'Forje seu primeiro personagem para entrar nas mesas da crônica.'
                  : 'Nenhum personagem corresponde ao filtro de espécie selecionado.'
              }
              action={
                <Link to="/user/characters/new/lineage" className="btn-primary text-xs">
                  Criar personagem
                </Link>
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
