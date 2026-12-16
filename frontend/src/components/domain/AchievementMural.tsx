import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import { EmptyState } from '../ui/EmptyState'

export function AchievementMural() {
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['achievement-mural'],
    queryFn: () => api.getAchievementMural(),
  })

  return (
    <section className="mesa-panel p-4">
      <h2 className="font-headline-sm text-lg text-on-surface">Mural de conquistas</h2>
      {isLoading ? <p className="mt-3 text-sm text-on-surface-variant">Abrindo o mural…</p> : null}
      {!isLoading && items.length === 0 ? (
        <EmptyState
          compact
          icon="military_tech"
          title="Nenhuma conquista publicada ainda"
          description="As conquistas da crônica concedidas pelo narrador aparecerão aqui."
          className="mt-3"
        />
      ) : (
        <ul className="mt-4 grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li
              key={item.id}
              className={`flex h-full flex-col justify-between rounded-md border p-3.5 ${
                item.unlocked ? 'border-accent-gold/50 bg-accent-gold/10' : 'border-border-subtle bg-bg-inset/50 opacity-80'
              }`}
            >
              <p className="font-serif text-on-surface">{item.title}</p>
              {item.description ? <p className="mt-1 text-xs text-on-surface-variant">{item.description}</p> : null}
              <p className="mt-2 text-xs text-secondary">Como conquistar · {item.howToEarn}</p>
              <p className="mt-2">
                <span className={item.unlocked ? 'badge-success' : 'badge-neutral'}>
                  {item.unlocked ? 'Conquistada' : 'Ainda fechada'}
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
