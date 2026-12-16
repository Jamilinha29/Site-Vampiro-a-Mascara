import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'

type Props = {
  variant?: 'default' | 'header' | 'panel'
}

type CoinTone = 'gold' | 'silver' | 'copper'

const COIN_PALETTE: Record<CoinTone, { rim: string; face: string; core: string; text: string }> = {
  gold: {
    rim: '#E0BE78',
    face: '#C8A45D',
    core: '#8C6C2F',
    text: 'text-[#C8A45D]',
  },
  silver: {
    rim: '#DFE4EE',
    face: '#BFC5D2',
    core: '#7E8594',
    text: 'text-[#D4D8E2]',
  },
  copper: {
    rim: '#D99B72',
    face: '#B97349',
    core: '#7D4627',
    text: 'text-[#CF865C]',
  },
}

/** Ícone geométrico idêntico para Ouro, Prata e Bronze, diferenciado apenas pelo metal. */
export function CoinEmblem({ tone, size = 15 }: { tone: CoinTone; size?: number }) {
  const colors = COIN_PALETTE[tone]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="8" cy="8" r="7" fill={colors.face} stroke={colors.rim} strokeWidth="1.25" />
      <circle cx="8" cy="8" r="4.85" stroke={colors.core} strokeWidth="0.9" opacity="0.85" />
      <path d="M8 4.4L10.4 8L8 11.6L5.6 8L8 4.4Z" fill={colors.rim} opacity="0.92" />
    </svg>
  )
}

export function CurrencyVault({ variant = 'default' }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ['wallet', 'active'],
    queryFn: () => api.getActiveWallet(),
  })

  const gold = data?.gold ?? 0
  const silver = data?.silver ?? 0
  const copper = data?.copper ?? 0
  const display = (n: number) => (isLoading ? '—' : n)

  if (variant === 'header') {
    return (
      <Link
        to="/user"
        title="Ver extrato da carteira no início"
        className="inline-flex items-center gap-2 rounded-md border border-border-strong bg-bg-inset px-2.5 py-1.5 text-[11px] transition hover:border-accent-gold/55 hover:bg-surface-elevated"
        aria-label={`Carteira: ${display(gold)} ouro, ${display(silver)} prata, ${display(copper)} bronze — abrir extrato`}
      >
        <span className={`flex items-center gap-1 ${COIN_PALETTE.gold.text}`}>
          <CoinEmblem tone="gold" size={14} />
          <span className="font-numeric-stat text-xs font-bold leading-none">{display(gold)}</span>
        </span>
        <span className="h-2.5 w-px bg-border-strong" aria-hidden="true" />
        <span className={`flex items-center gap-1 ${COIN_PALETTE.silver.text}`}>
          <CoinEmblem tone="silver" size={14} />
          <span className="font-numeric-stat text-xs font-bold leading-none">{display(silver)}</span>
        </span>
        <span className="h-2.5 w-px bg-border-strong" aria-hidden="true" />
        <span className={`flex items-center gap-1 ${COIN_PALETTE.copper.text}`}>
          <CoinEmblem tone="copper" size={14} />
          <span className="font-numeric-stat text-xs font-bold leading-none">{display(copper)}</span>
        </span>
      </Link>
    )
  }

  if (variant === 'panel') {
    return (
      <div className="flex flex-wrap gap-4" aria-label="Carteira do personagem ativo">
        <Coin label="Ouro imperial" value={display(gold)} tone="gold" />
        <Coin label="Prata" value={display(silver)} tone="silver" />
        <Coin label="Bronze" value={display(copper)} tone="copper" />
      </div>
    )
  }

  return (
    <div
      className="hidden items-center gap-3 rounded-md border border-border-subtle bg-surface px-3 py-1.5 md:flex"
      aria-label="Carteira do personagem ativo"
    >
      <Coin label="Ouro" value={display(gold)} tone="gold" />
      <Coin label="Prata" value={display(silver)} tone="silver" />
      <Coin label="Bronze" value={display(copper)} tone="copper" />
    </div>
  )
}

function Coin({
  label,
  value,
  tone,
}: {
  label: string
  value: number | string
  tone: CoinTone
}) {
  return (
    <div className="flex items-center gap-1.5">
      <CoinEmblem tone={tone} size={15} />
      <span className="font-numeric-stat text-sm font-bold text-text-primary">{value}</span>
      <span className="sr-only">{label}</span>
    </div>
  )
}
