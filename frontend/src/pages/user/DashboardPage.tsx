import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AchievementMural } from '../../components/domain/AchievementMural'
import { StatBar } from '../../components/domain/StatBar'
import { WalletLedgerPanel } from '../../components/domain/WalletLedgerPanel'
import { CharacterResourceBars } from '../../components/characters/CharacterResourceBars'
import { EmptyState } from '../../components/ui/EmptyState'
import { api } from '../../services/api'
import { formatNotificationDateTime, formatScheduledDateTime } from '../../lib/sessionScheduleGate'
import { formatSpeciesDisplay } from '../../lib/characterSheetKind'
import { playerQueryKeys } from '../../lib/queryKeys'
import { useAuthStore } from '../../stores/authStore'

export default function DashboardPage() {
  const navigate = useNavigate()
  const session = useAuthStore((s) => s.session)
  const { data, isLoading, isError } = useQuery({
    queryKey: playerQueryKeys.dashboard,
    queryFn: () => api.getMeDashboard(),
  })
  const { data: profile } = useQuery({
    queryKey: playerQueryKeys.profile,
    queryFn: () => api.getMeProfile(),
  })

  if (isLoading) {
    return <p className="text-on-surface-variant">Consultando a corte…</p>
  }

  if (isError || !data) {
    return (
      <div className="card-surface p-8 text-center">
        <p className="text-on-surface-variant">Nenhum dado de campanha vinculado ainda.</p>
        <Link to="/user/characters/new/lineage" className="btn-primary mt-4 inline-flex">
          Criar personagem
        </Link>
      </div>
    )
  }

  const active =
    data.characters.find((c) => c.isActiveInTable) ??
    data.characters.find((c) => c.selected) ??
    data.characters[0]
  const activeFull = profile?.characters.find((c) => c.id === active?.id) ?? null
  const chronicleTitle = data.activeChronicle?.name ?? 'As Crônicas de Beladona'
  const isLiveSeated = Boolean(activeFull?.isActiveInTable && activeFull?.activeTable?.status === 'open')
  const isNextSessionOpen = Boolean(data.nextSession?.canEnterLive)

  function characterBlurb(id: string) {
    const ch = profile?.characters.find((c) => c.id === id)
    if (!ch) return ''
    const parts = [ch.identity?.nature, ch.identity?.demeanor, ch.clan].filter(Boolean)
    return parts.join(' · ')
  }

  return (
    <div className="min-w-0 space-y-4 pb-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-label-sm text-[11px] font-semibold tracking-[0.18em] text-secondary uppercase">
            Sua história continua
          </p>
          <h1 className="font-headline-lg mt-0.5 text-xl text-on-surface sm:text-2xl">
            Bem-vindo, {session?.displayName ?? 'jogador'}.
          </h1>
          <p className="mt-0.5 text-xs text-on-surface-variant sm:text-sm">
            Seus personagens, sua carteira e o próximo capítulo da crônica.
          </p>
        </div>
      </div>

      <header className="mesa-panel overflow-hidden">
        <div className="border-b border-outline-variant/30 bg-surface-container-low/60 px-3.5 py-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-label-sm text-[0.65rem] text-secondary uppercase tracking-[0.2em]">{chronicleTitle}</p>
            {data.nextSession ? (
              <span
                className={
                  isNextSessionOpen
                    ? 'badge-crimson text-[10px]'
                    : data.nextSession.hasConfirmedPresence
                      ? 'badge-success text-[10px]'
                      : 'badge-gold text-[10px]'
                }
              >
                {isNextSessionOpen
                  ? 'Sessão aberta ao vivo'
                  : data.nextSession.hasConfirmedPresence
                    ? 'Presença confirmada'
                    : 'Próxima agendada'}
              </span>
            ) : null}
          </div>
          {data.nextSession ? (
            <>
              <h2 className="font-headline-lg mt-1 text-lg text-on-surface sm:text-xl">
                {data.nextSession.title}
              </h2>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant">
                <span>
                  Data e hora ·{' '}
                  <strong className="text-on-surface">
                    {formatScheduledDateTime(data.nextSession.scheduledAt)}
                  </strong>
                </span>
                <span>
                  Lembrete · {formatNotificationDateTime(data.nextSession.scheduledAt)}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-secondary">
                {isNextSessionOpen
                  ? 'Participação confirmada · Mesa aberta ao vivo'
                  : data.nextSession.hasConfirmedPresence
                    ? data.nextSession.scheduledTimeReached
                      ? 'Participação confirmada · Aguardando o mestre abrir'
                      : 'Participação confirmada · Abre ao vivo no horário marcado'
                    : 'Confirme sua participação em Sessões para liberar ao vivo'}
              </p>
            </>
          ) : (
            <EmptyState
              compact
              icon="event_upcoming"
              title={data.activeChronicle?.act ?? 'Nenhuma sessão agendada'}
              description="Aguardando nova data na agenda do narrador."
              className="mt-2"
            />
          )}
          {active ? (
            <p className="mt-1.5 text-xs text-on-surface-variant sm:text-sm">
              {isLiveSeated
                ? `Ativo na mesa — ${activeFull?.activeTable?.title || chronicleTitle} · `
                : 'Personagem principal · '}
              <strong className="text-secondary">{active.name}</strong>
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4">
          <span
            className="badge-gold normal-case tracking-normal font-medium"
            title="Modo descanso pode restringir combates e feira conforme mesa ao vivo"
          >
            <span className="material-symbols-outlined text-xs" aria-hidden="true">bedtime</span>
            Modo descanso conforme mesa ao vivo
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {data.nextSession?.canEnterLive && data.nextSession.mySeat ? (
              <Link
                to={`/user/sessions/${data.nextSession.id}/table`}
                className="btn-primary text-xs"
              >
                Voltar à mesa ao vivo
              </Link>
            ) : null}
            <Link to="/user/sessions" className="btn-secondary text-xs">
              Ver sessões
            </Link>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-stretch">
        <section className="mesa-panel flex h-full flex-col justify-center p-4">
          {active ? (
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="mx-auto flex h-40 w-32 shrink-0 items-center justify-center overflow-hidden rounded border border-secondary/35 bg-surface-container-high sm:mx-0">
                {activeFull?.portraitUrl ? (
                  <img src={activeFull.portraitUrl} alt={active.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="material-symbols-outlined text-4xl text-outline" aria-hidden="true">person</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs text-secondary uppercase">
                    Nível {active.level ?? activeFull?.level ?? 0}
                    {active.subclass ? ` · ${active.subclass}` : ''}
                    {active.secondarySubclass ? ` · ${active.secondarySubclass}` : ''}
                  </p>
                  {isLiveSeated ? (
                    <span className="badge-crimson text-[10px]">Ativo na mesa</span>
                  ) : activeFull?.activeTable?.status === 'scheduled' ? (
                    <span className="badge-warning text-[10px]">Inscrito na mesa</span>
                  ) : activeFull?.isPrimary ? (
                    <span className="badge-gold text-[10px]">Principal</span>
                  ) : null}
                </div>
                <h2 className="font-serif text-2xl text-on-surface">{active.name}</h2>
                <p className="text-sm text-on-surface-variant">
                  {formatSpeciesDisplay(active.species, activeFull?.identity?.otherSpeciesType)}
                  {active.clan ? ` · ${active.clan}` : ''}
                </p>
                {activeFull ? (
                  <CharacterResourceBars character={activeFull} />
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <StatBar label="HP" current={active.hp.current} max={active.hp.max} variant="health" />
                    {active.blood ? (
                      <StatBar label="Sangue" current={active.blood.current} max={active.blood.max} variant="blood" />
                    ) : null}
                    <StatBar label="Vontade" current={active.will.current} max={active.will.max} variant="will" />
                    <StatBar label="XP" current={active.xp.current} max={active.xp.max} variant="xp" />
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to={`/user/characters/${active.id}?view=ficha`} className="btn-primary text-xs">
                    Ficha
                  </Link>
                  <Link to={`/user/characters/${active.id}?view=inventario`} className="btn-secondary text-xs">
                    Inventário
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[12rem] flex-col items-center justify-center gap-2 px-4 py-6 text-center">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-secondary/35 bg-surface-container-high text-secondary">
                <span className="material-symbols-outlined text-2xl" aria-hidden="true">person_add</span>
              </span>
              <h2 className="font-serif text-lg text-on-surface">Nenhum personagem principal</h2>
              <p className="max-w-sm text-xs leading-relaxed text-on-surface-variant">
                Crie um personagem abaixo em Meus personagens para acompanhar vitalidade, atributos, equipamentos e vínculo com a mesa.
              </p>
            </div>
          )}
        </section>

        <aside className="mesa-panel flex h-full flex-col justify-between p-4">
          <div>
            <h2 className="font-label-sm text-xs text-secondary uppercase">Carteira imperial</h2>
            <p className="mt-1 text-[11px] text-on-surface-variant">Recebimentos e gastos recentes</p>
          </div>
          <div className="mt-2.5 flex-1">
            <WalletLedgerPanel />
          </div>
        </aside>
      </div>

      <AchievementMural />

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline-sm text-lg">Meus personagens</h2>
          <button
            type="button"
            onClick={() => navigate('/user/characters/new/lineage')}
            className="btn-primary text-xs"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">person_add</span>
            Criar novo personagem
          </button>
        </div>
        {data.characters.length === 0 ? (
          <div className="mesa-panel p-5 text-center text-xs text-on-surface-variant">
            Nenhum personagem ativo nesta conta. Use o botão <strong className="text-on-surface">Criar novo personagem</strong> acima para iniciar sua ficha.
          </div>
        ) : (
          <div className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.characters.map((ch) => {
              const full = profile?.characters.find((p) => p.id === ch.id)
              return (
                <Link
                  key={ch.id}
                  to={`/user/characters/${ch.id}?view=ficha`}
                  className={`mesa-panel flex h-full min-h-[7.5rem] items-center p-4 transition hover:border-secondary/40 ${
                    full?.isActiveInTable ? 'border-primary/50' : ch.selected ? 'border-secondary/50' : ''
                  }`}
                >
                  <div className="flex w-full gap-3">
                    <div className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded border border-outline-variant/50 bg-surface-container-high">
                      {full?.portraitUrl ? (
                        <img src={full.portraitUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="material-symbols-outlined text-2xl text-outline" aria-hidden="true">
                          face
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <p className="truncate font-serif text-on-surface">{ch.name}</p>
                        {full?.isActiveInTable ? (
                          <span className="badge-crimson text-[9px]">Ativo na mesa</span>
                        ) : full?.activeTable?.status === 'scheduled' ? (
                          <span className="badge-warning text-[9px]">Inscrito</span>
                        ) : null}
                      </div>
                      <p className="text-xs text-primary">
                        {formatSpeciesDisplay(ch.species, full?.identity?.otherSpeciesType)}
                        {ch.clan ? ` · ${ch.clan}` : ''}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-on-surface-variant">
                        {characterBlurb(ch.id) || 'Sem notas de natureza ou comportamento.'}
                      </p>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
