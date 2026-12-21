import { useMemo, useRef, useState } from 'react'
import { useSize } from './useSize'
import { useSvgId } from './useSvgId'

const PAD = { top: 6, right: 8, bottom: 18 }
const LABEL_CHAR_PX = 6.2
/** Below this the chart drops its axes and draws the line alone. */
const AXES_MIN_HEIGHT = 70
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

/**
 * One value over time: a line on a single y axis, times shown as seconds
 * before the newest point. Hovering shows the nearest point's value.
 */
export function TimeChart({
  times,
  values,
  color,
  digits,
  format,
  labels,
}: {
  /** Seconds, ascending. */
  times: readonly number[]
  values: readonly (number | null)[]
  color: string
  /** Decimal places the values carry; ticks are never closer together than that. */
  digits: number
  format: (v: number) => string
  /** Text shown for each point when hovered, e.g. its receive time. */
  labels?: readonly string[]
}) {
  const box = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(box)
  const gradId = useSvgId()
  /** The pointer's x within the plot, while it is over the chart. */
  const [hoverX, setHoverX] = useState<number | null>(null)

  const axes = height >= AXES_MIN_HEIGHT
  const plotH = Math.max(0, height - (axes ? PAD.top + PAD.bottom : 8))

  const chart = useMemo(() => {
    const pts = times.flatMap((t, i) => (values[i] == null ? [] : [{ t, v: values[i]!, i }]))
    const h = plotH
    if (pts.length < 2 || h <= 0) return null
    const t0 = pts[0].t
    const t1 = pts.at(-1)!.t
    let lo = Infinity
    let hi = -Infinity
    for (const p of pts) {
      lo = Math.min(lo, p.v)
      hi = Math.max(hi, p.v)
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

    const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
    const step = TIME_STEPS.find(s => (span / s) * 60 <= w) ?? TIME_STEPS.at(-1)!
    const xTicks: number[] = []
    for (let ago = step; ago < span; ago += step) xTicks.push(ago)
    const pad = axes ? { ...PAD, left } : { top: 4, right: 4, bottom: 4, left }
    return { pts, x, y, t1, w, h, pad, line, fill: `${line}L${x(t1).toFixed(1)},${h}L0,${h}Z`, yTicks, xTicks }
    // `format` is left out: a new function each render, but the same output for a given series.
  }, [times, values, width, plotH, axes, digits])

  // Worked out each render, so the readout follows the data as frames arrive.
  let hovered: { t: number; v: number; i: number } | null = null
  if (chart && hoverX != null) {
    for (const p of chart.pts) {
      if (!hovered || Math.abs(chart.x(p.t) - hoverX) < Math.abs(chart.x(hovered.t) - hoverX)) hovered = p
    }
  }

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
              <stop offset="0%" stopColor={color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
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
            <path d={chart.fill} fill={`url(#${gradId})`} />
            <path d={chart.line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {hovered ? (
              <>
                <line x1={chart.x(hovered.t)} x2={chart.x(hovered.t)} y1={0} y2={chart.h} className="stroke-muted-foreground" strokeWidth="1" strokeDasharray="2 3" />
                <circle cx={chart.x(hovered.t)} cy={chart.y(hovered.v)} r="4" fill={color} className="stroke-card" strokeWidth="2" />
              </>
            ) : (
              <circle cx={chart.x(chart.t1)} cy={chart.y(chart.pts.at(-1)!.v)} r="3" fill={color} />
            )}
          </g>
        </svg>
      )}
      {chart && hovered && (
        <div
          className="pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 font-mono text-[11px] shadow-sm"
          style={
            chart.x(hovered.t) > chart.w / 2
              ? { right: width - chart.pad.left - chart.x(hovered.t) + 8 }
              : { left: chart.pad.left + chart.x(hovered.t) + 8 }
          }
        >
          <span className="font-semibold text-foreground">{format(hovered.v)}</span>
          {labels?.[hovered.i] && <span className="ml-2 text-muted-foreground">{labels[hovered.i]}</span>}
        </div>
      )}
    </div>
  )
}
