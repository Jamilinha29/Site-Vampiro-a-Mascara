import { adminChartShellClass } from './adminChartShell'

type Slice = { label: string; count: number }

const SLICE_CLASSES = [
  'fill-primary',
  'fill-secondary',
  'fill-tertiary',
  'fill-success',
  'fill-primary-container',
  'fill-secondary-container',
  'fill-outline',
  'fill-on-surface-variant',
]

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
  const total = series.reduce((s, x) => s + x.count, 0)
  const cx = 90
  const cy = 88
  const r = 72

  const arcs: Array<{ slice: Slice; path: string; className: string; index: number }> = []
  if (total > 0) {
    let angle = -Math.PI / 2
    for (let i = 0; i < series.length; i++) {
      const slice = series[i]
      const sweep = (slice.count / total) * Math.PI * 2
      const start = angle
      angle += sweep
      arcs.push({
        slice,
        path: slicePath(cx, cy, r, start, angle),
        className: SLICE_CLASSES[i % SLICE_CLASSES.length],
        index: i,
      })
    }
  }

  return (
    <div className={adminChartShellClass}>
      <p className="text-sm font-semibold tracking-tight text-on-surface">Personagens por jogador</p>
      <div className="mt-2 flex flex-1 flex-col items-center justify-center gap-2 xl:flex-row xl:items-start">
        <svg className="h-[10rem] w-[10rem] shrink-0" viewBox="0 0 180 176" role="img" aria-label="Gráfico de pizza de personagens por jogador">
          <title>Personagens criados por conta de jogador</title>
          {total === 0 ? (
            <circle cx={cx} cy={cy} r={r} className="fill-surface-container stroke-outline-variant/40" strokeWidth={1} />
          ) : arcs.length === 1 ? (
            <circle cx={cx} cy={cy} r={r} className={arcs[0].className} stroke="currentColor" strokeWidth={0.5} />
          ) : (
            arcs.map(({ slice, path, className, index }) => (
              <path key={`${slice.label}-${index}`} d={path} className={className} stroke="currentColor" strokeWidth={0.5} />
            ))
          )}
        </svg>
        <ul className="max-h-[9.5rem] w-full min-w-0 flex-1 space-y-1 overflow-y-auto text-[10px] leading-tight text-on-surface-variant">
          {series.map((s, i) => (
            <li key={`${s.label}-${i}`} className="flex items-center gap-1.5 truncate">
              <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${SLICE_CLASSES[i % SLICE_CLASSES.length].replace('fill-', 'bg-')}`} aria-hidden />
              <span className="truncate">
                {s.label}: <span className="font-medium text-on-surface">{s.count}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {series.length === 0 ? (
        <p className="mt-2 border-t border-outline-variant/30 pt-2 text-[10px] text-on-surface-variant">Nenhum personagem criado por jogadores ainda.</p>
      ) : (
        <p className="mt-auto border-t border-outline-variant/30 pt-2 text-[10px] text-on-surface-variant">
          Total: <span className="font-medium text-on-surface">{total}</span> {total === 1 ? 'personagem' : 'personagens'} · contas com perfil de jogador
        </p>
      )}
    </div>
  )
}
