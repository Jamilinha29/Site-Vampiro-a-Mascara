import { adminChartShellClass } from './adminChartShell'

type Slice = { id?: string; label: string; handle?: string; count: number }

const SLICE_PALETTE = [
  '#c9383b', // carmesim
  '#d4a24c', // ouro velho
  '#3ca389', // esmeralda
  '#7b61d1', // ametista
  '#e07b39', // âmbar
  '#4b93d6', // safira
  '#cc5c99', // rosa escuro
  '#65b354', // musgo vivo
  '#e05c65', // rubi claro
  '#4bb5c4', // turquesa
  '#b38e52', // bronze
  '#a65cc9', // púrpura
  '#4973c7', // azul cobalto
  '#d9b84a', // dourado
  '#5ea67a', // jade
  '#d46b50', // terracota
] as const

function colorForIndex(index: number): string {
  if (index < SLICE_PALETTE.length) return SLICE_PALETTE[index]!
  const hue = Math.round((index * 137.508) % 360)
  return `hsl(${hue}, 62%, 56%)`
}

function polar(cx: number, cy: number, r: number, angleRad: number) {
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) }
}

function slicePath(cx: number, cy: number, r: number, start: number, end: number) {
  const large = end - start > Math.PI ? 1 : 0
  const p0 = polar(cx, cy, r, start)
  const p1 = polar(cx, cy, r, end)
  return `M ${cx} ${cy} L ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 1 ${p1.x} ${p1.y} Z`
}

export function AdminCharacterPieChart({ series }: { series: Slice[] }) {
  const withCharacters = series.filter((s) => s.count > 0)
  const withoutCharacters = series.filter((s) => s.count <= 0)
  const totalCharacters = withCharacters.reduce((sum, x) => sum + x.count, 0)
  const cx = 110
  const cy = 110
  const r = 96

  const arcs: Array<{ slice: Slice; path: string; color: string; pct: number; index: number }> = []
  if (totalCharacters > 0) {
    let angle = -Math.PI / 2
    for (let i = 0; i < withCharacters.length; i++) {
      const slice = withCharacters[i]!
      const sweep = (slice.count / totalCharacters) * Math.PI * 2
      const start = angle
      angle += sweep
      arcs.push({
        slice,
        path: slicePath(cx, cy, r, start, angle),
        color: colorForIndex(i),
        pct: Math.round((slice.count / totalCharacters) * 100),
        index: i,
      })
    }
  }

  return (
    <div className={`${adminChartShellClass} min-h-[17rem] p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold tracking-tight text-on-surface">Personagens por jogador</p>
        <p className="text-[11px] text-on-surface-variant">
          <strong className="text-on-surface">{series.length}</strong>{' '}
          {series.length === 1 ? 'cadastrado' : 'cadastrados'} ·{' '}
          <strong className="text-on-surface">{withCharacters.length}</strong> com ficha ·{' '}
          <strong className="text-secondary">{withoutCharacters.length}</strong> sem ficha
        </p>
      </div>

      <div className="mt-3 flex flex-1 flex-col items-center gap-5 md:flex-row md:items-center">
        <svg
          className="h-52 w-52 shrink-0 sm:h-56 sm:w-56"
          viewBox="0 0 220 220"
          role="img"
          aria-label="Gráfico de pizza de personagens por jogador"
        >
          <title>Personagens criados por conta de jogador</title>
          {totalCharacters === 0 ? (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              className="fill-surface-container stroke-outline-variant/45"
              strokeWidth={1.5}
            />
          ) : arcs.length === 1 ? (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              style={{ fill: arcs[0]!.color }}
              stroke="#141311"
              strokeWidth={1.5}
            >
              <title>
                {arcs[0]!.slice.label}: {arcs[0]!.slice.count}{' '}
                {arcs[0]!.slice.count === 1 ? 'ficha' : 'fichas'} (100%)
              </title>
            </circle>
          ) : (
            arcs.map(({ slice, path, color, pct, index }) => (
              <path
                key={`${slice.id ?? slice.label}-${index}`}
                d={path}
                style={{ fill: color }}
                stroke="#141311"
                strokeWidth={1.5}
              >
                <title>
                  {slice.label}: {slice.count} {slice.count === 1 ? 'ficha' : 'fichas'} ({pct}%)
                </title>
              </path>
            ))
          )}
          <circle cx={cx} cy={cy} r={34} fill="#141311" opacity={0.86} />
          <text
            x={cx}
            y={cy - 3}
            textAnchor="middle"
            className="fill-on-surface text-[20px] font-bold"
          >
            {totalCharacters}
          </text>
          <text
            x={cx}
            y={cy + 14}
            textAnchor="middle"
            className="fill-on-surface-variant text-[9px] uppercase tracking-wider"
          >
            {totalCharacters === 1 ? 'ficha' : 'fichas'}
          </text>
        </svg>

        <div className="min-w-0 flex-1 space-y-2.5 self-stretch">
          {series.length === 0 ? (
            <p className="text-xs text-on-surface-variant">Nenhum jogador cadastrado ainda.</p>
          ) : (
            <ul className="grid max-h-60 grid-cols-1 gap-x-4 gap-y-1.5 overflow-y-auto pr-1 text-xs leading-snug text-on-surface-variant sm:grid-cols-2">
              {withCharacters.map((s, i) => {
                const color = colorForIndex(i)
                const pct = totalCharacters > 0 ? Math.round((s.count / totalCharacters) * 100) : 0
                return (
                  <li
                    key={`${s.id ?? s.label}-${i}`}
                    className="flex items-center justify-between gap-2 rounded border border-outline-variant/25 bg-surface-container/35 px-2.5 py-1.5"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-white/25"
                        style={{ backgroundColor: color }}
                        aria-hidden
                      />
                      <span className="truncate font-medium text-on-surface" title={`${s.label}${s.id ? ` · #${s.id}` : ''}`}>
                        {s.label}
                      </span>
                      {s.id ? (
                        <span className="shrink-0 font-mono text-[10px] text-outline">#{s.id.slice(-4)}</span>
                      ) : null}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-on-surface">
                      {s.count} <span className="font-normal text-on-surface-variant">({pct}%)</span>
                    </span>
                  </li>
                )
              })}
              {withoutCharacters.map((s, i) => (
                <li
                  key={`${s.id ?? s.label}-empty-${i}`}
                  className="flex items-center justify-between gap-2 rounded border border-dashed border-outline-variant/40 bg-surface-container/20 px-2.5 py-1.5"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full border-2 border-dashed border-secondary/70 bg-transparent"
                      aria-hidden
                    />
                    <span className="truncate text-on-surface-variant" title={`${s.label}${s.id ? ` · #${s.id}` : ''}`}>
                      {s.label}
                    </span>
                    {s.id ? (
                      <span className="shrink-0 font-mono text-[10px] text-outline">#{s.id.slice(-4)}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 rounded bg-secondary/15 px-1.5 py-0.5 text-[10px] font-medium text-secondary">
                    0 · Sem ficha
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="mt-3 border-t border-outline-variant/30 pt-2 text-[11px] text-on-surface-variant">
        Total: <span className="font-medium text-on-surface">{totalCharacters}</span>{' '}
        {totalCharacters === 1 ? 'personagem' : 'personagens'} distribuídos entre{' '}
        <span className="font-medium text-on-surface">{series.length}</span>{' '}
        {series.length === 1 ? 'jogador cadastrado' : 'jogadores cadastrados'} (mesma base exibida em Alianças).
      </p>
    </div>
  )
}
