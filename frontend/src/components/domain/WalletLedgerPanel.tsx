import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import { CurrencyVault } from './CurrencyVault'

export function WalletLedgerPanel() {
  const { data: ledger = [], isLoading } = useQuery({
    queryKey: ['wallet', 'ledger'],
    queryFn: () => api.getWalletLedger(),
  })

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-border-subtle bg-bg-inset/80 px-3 py-2">
        <CurrencyVault variant="panel" />
      </div>
      <ul className="max-h-48 space-y-2 overflow-y-auto rounded-md border border-border-subtle bg-bg-inset/60 p-2.5">
        {isLoading ? (
          <li className="text-xs text-text-secondary">Carregando registros…</li>
        ) : ledger.length === 0 ? (
          <li className="text-xs text-text-muted">Nenhum movimento registrado ainda.</li>
        ) : (
          ledger.map((row) => (
            <li
              key={row.id}
              className="flex items-start justify-between gap-2 border-b border-border-subtle pb-2 text-xs last:border-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="font-medium text-text-primary">{row.label}</p>
                <p className="text-[10px] text-text-muted">
                  {new Date(row.at).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              <span
                className={`shrink-0 font-numeric-stat font-semibold ${
                  row.kind === 'credit' ? 'text-[#7ee0b4]' : 'text-[#f59a9a]'
                }`}
              >
                {row.amount}
              </span>
            </li>
          ))
        )}
      </ul>
    </div>
  )
}
