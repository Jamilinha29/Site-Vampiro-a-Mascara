import { useState } from 'react'
import type { GroupJournalEntry } from '../../types/sessionsAndCatalog'

const TABS = [
  { id: 'pessoas' as const, label: 'Pessoas' },
  { id: 'criaturas' as const, label: 'Criaturas' },
  { id: 'locais' as const, label: 'Locais' },
  { id: 'pistas' as const, label: 'Pistas' },
]

export function GroupJournalPanel({ entries }: { entries: GroupJournalEntry[] }) {
  const [tab, setTab] = useState<'pessoas' | 'criaturas' | 'locais' | 'pistas'>('pessoas')

  const filtered = entries.filter((e) => e.category === tab)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-label-sm text-xs tracking-wider text-secondary uppercase">
          Códice · Diário Descoberto do Grupo ({entries.length})
        </p>
        <div className="flex flex-wrap gap-1">
          {TABS.map((t) => {
            const count = entries.filter((e) => e.category === t.id).length
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded border px-2 py-0.5 text-[11px] transition ${
                  tab === t.id
                    ? 'border-secondary bg-secondary/15 font-semibold text-secondary'
                    : 'border-outline-variant/40 text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {t.label} ({count})
              </button>
            )
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-on-surface-variant">
          Nenhuma descoberta registrada em <strong>{TABS.find((t) => t.id === tab)?.label}</strong> ainda.
        </p>
      ) : (
        <ul className="max-h-52 space-y-2 overflow-y-auto">
          {filtered.map((entry) => (
            <li
              key={entry.id}
              className="rounded border border-outline-variant/35 bg-surface-container-low/40 px-3 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-serif text-sm font-semibold text-on-surface">{entry.title}</span>
                <span className="text-[10px] text-on-surface-variant">
                  {new Date(entry.revealedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="mt-1 leading-relaxed text-on-surface-variant">{entry.content}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
