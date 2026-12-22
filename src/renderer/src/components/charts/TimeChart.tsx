import { useMemo, useRef, useState } from 'react'
import { useSize } from './useSize'
import { useSvgId } from './useSvgId'

const PAD = { top: 6, right: 8, bottom: 18 }
const LABEL_CHAR_PX = 6.2
/** Below this the chart drops its axes and draws the line alone. */
const AXES_MIN_HEIGHT = 70
/** Points from different lines this close across are read out together. */
const HOVER_TOGETHER_PX = 12
const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

/** About `count` round numbers spanning [min, max], at least `minStep` apart. */
function niceTicks(min: number, max: number, count: number, minStep: number): number[] {
  const raw = Math.max(minStep, (max - min) / Math.max(1, count))
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw
  const ticks: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(+v.toFixed(10))
  return ticks
}

function timeLabel(secondsAgo: number): string {
  if (secondsAgo === 0) return '0'
  return secondsAgo % 60 === 0 ? `−${secondsAgo / 60}m` : `−${secondsAgo}s`
}

export interface ChartLine {
  /** Shown when hovered, to tell several apart. */
  name?: string
  color: string
  /** Seconds, ascending, on the same clock as the other lines'. */
  times: readonly number[]
  values: readonly (number | null)[]
  /** Text shown for each point when hovered, e.g. its receive time. */
  labels?: readonly string[]
}

interface Point {
  t: number
  v: number
  i: number
}

/**
 * One value over time: a line for each source on a single y axis, times shown as seconds
 * before the newest point. Hovering shows the nearest point's value.
 */
export function TimeChart({ lines, digits, format }: {
  lines: readonly ChartLine[]
  /** Decimal places the values carry; ticks are never closer together than that. */
  digits: number
  format: (v: number) => string
}) {
  const box = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(box)
  const gradId = useSvgId()
  /** The pointer's x within the plot, while it is over the chart. */
  const [hoverX, setHoverX] = useState<number | null>(null)

  const axes = height >= AXES_MIN_HEIGHT
  const plotH = Math.max(0, height - (axes ? PAD.top + PAD.bottom : 8))

  const chart = useMemo(() => {
    const points = lines.map(({ times, values }) => times.flatMap((t, i): Point[] => (values[i] == null ? [] : [{ t, v: values[i]!, i }])))
    const h = plotH
    if (h <= 0 || !points.some(pts => pts.length >= 2)) return null
    const filled = points.filter(pts => pts.length > 0)
    const t0 = Math.min(...filled.map(pts => pts[0].t))
    const t1 = Math.max(...filled.map(pts => pts.at(-1)!.t))
    let lo = Infinity
    let hi = -Infinity
    for (const pts of points) {
      for (const p of pts) {
        lo = Math.min(lo, p.v)
        hi = Math.max(hi, p.v)
      }
    }
    if (hi - lo < 1e-9) {
      lo -= 1
      hi += 1
    }
    const yTicks = niceTicks(lo, hi, Math.max(2, Math.floor(h / 36)), 10 ** -digits)
    lo = Math.min(lo, yTicks[0])
    hi = Math.max(hi, yTicks.at(-1)!)
    // Room on the left for the widest tick label.
    const left = axes ? Math.ceil(Math.max(...yTicks.map(v => format(v).length)) * LABEL_CHAR_PX) + 10 : 4
    const w = Math.max(1, width - left - (axes ? PAD.right : 4))
    const span = t1 - t0 || 1
    const x = (t: number) => ((t - t0) / span) * w
    const y = (v: number) => h - ((v - lo) / (hi - lo)) * h

    const path = (pts: Point[]) => pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
    const step = TIME_STEPS.find(s => (span / s) * 60 <= w) ?? TIME_STEPS.at(-1)!
    const xTicks: number[] = []
    for (let ago = step; ago < span; ago += step) xTicks.push(ago)
    const pad = axes ? { ...PAD, left } : { top: 4, right: 4, bottom: 4, left }
    const paths = points.map(path)
    // The area under a line, only when there is one: several would cover each other.
    const fill = points.length === 1 ? `${paths[0]}L${x(t1).toFixed(1)},${h}L0,${h}Z` : null
    return { points, paths, x, y, t1, w, h, pad, fill, yTicks, xTicks }
    // `format` is left out: a new function each render, but the same output for a given series.
  }, [lines, width, plotH, axes, digits])

  // Worked out each render, so the readout follows the data as frames arrive.
  /** On each line, the point nearest in time to the pointer; none where the line has no point near it. */
  let hovered: { line: ChartLine; p: Point }[] = []
  if (chart && hoverX != null) {
    const px = (p: Point) => Math.abs(chart.x(p.t) - hoverX)
    const nearest = chart.points.map(pts => pts.reduce<Point | null>((best, p) => (!best || px(p) < px(best) ? p : best), null))
    const closest = nearest.reduce((a, b) => (b && (!a || px(b) < px(a)) ? b : a), null)
    hovered = nearest.flatMap((p, i) =>
      p && closest && Math.abs(chart.x(p.t) - chart.x(closest.t)) <= HOVER_TOGETHER_PX ? [{ line: lines[i], p }] : [],
    )
  }
  /** Where the crosshair is drawn. */
  const at = chart && hovered.length > 0 && hoverX != null
    ? hovered.map(h => chart.x(h.p.t)).reduce((a, b) => (Math.abs(b - hoverX) < Math.abs(a - hoverX) ? b : a))
    : null

  return (
    <div
      ref={box}
      className="relative h-full w-full"
      onPointerMove={e => chart && setHoverX(e.clientX - e.currentTarget.getBoundingClientRect().left - chart.pad.left)}
      onPointerLeave={() => setHoverX(null)}
    >
      {chart && (
        <svg width={width} height={height} className="absolute inset-0">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={lines[0].color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={lines[0].color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <g transform={`translate(${chart.pad.left},${chart.pad.top})`}>
            {axes &&
              chart.yTicks.map(v => (
                <g key={v}>
                  <line x1={0} x2={chart.w} y1={chart.y(v)} y2={chart.y(v)} className="stroke-border" strokeWidth="1" />
                  <text x={-6} y={chart.y(v)} textAnchor="end" dominantBaseline="central" className="fill-muted-foreground font-mono text-[10px]">
                    {format(v)}
                  </text>
                </g>
              ))}
            {axes &&
              chart.xTicks.map(ago => (
                <text key={ago} x={chart.x(chart.t1 - ago)} y={chart.h + 13} textAnchor="middle" className="fill-muted-foreground font-mono text-[10px]">
                  {timeLabel(ago)}
                </text>
              ))}
            {chart.fill && <path d={chart.fill} fill={`url(#${gradId})`} />}
            {chart.paths.map((d, i) => (
              <path key={i} d={d} fill="none" stroke={lines[i].color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {at !== null ? (
              <>
                <line x1={at} x2={at} y1={0} y2={chart.h} className="stroke-muted-foreground" strokeWidth="1" strokeDasharray="2 3" />
                {hovered.map(({ line, p }, i) => (
                  <circle key={i} cx={chart.x(p.t)} cy={chart.y(p.v)} r="4" fill={line.color} className="stroke-card" strokeWidth="2" />
                ))}
              </>
            ) : (
              chart.points.map((pts, i) => {
                const end = pts.at(-1)
                return end && <circle key={i} cx={chart.x(end.t)} cy={chart.y(end.v)} r="3" fill={lines[i].color} />
              })
            )}
          </g>
        </svg>
      )}
      {chart && at !== null && (
        <div
          className="pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 font-mono text-[11px] shadow-sm"
          style={at > chart.w / 2 ? { right: width - chart.pad.left - at + 8 } : { left: chart.pad.left + at + 8 }}
        >
          {hovered.map(({ line, p }, i) => (
            <div key={i} className="flex items-baseline gap-2">
              {line.name && <span className="h-0.5 w-2.5 self-center rounded" style={{ background: line.color }} />}
              <span className="font-semibold text-foreground">{format(p.v)}</span>
              {line.name && <span className="text-muted-foreground">{line.name}</span>}
              {line.labels?.[p.i] && <span className="ml-auto text-muted-foreground">{line.labels[p.i]}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
