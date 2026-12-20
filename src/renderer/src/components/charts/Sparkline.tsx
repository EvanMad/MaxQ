import { useSvgId } from './useSvgId'

export interface SparkSeries {
  data: readonly number[]
  color: string
  /** Opacity at the top of the gradient under the line; omit for no fill. */
  fillOpacity?: number
  strokeWidth?: number
  dashed?: boolean
  opacity?: number
  /** Mark the newest point with a dot. */
  showLast?: boolean
}

interface Paths {
  line: string
  fill: string
  last: [number, number]
}

/** Each series is scaled to its own min and max, so series in different units can share a chart. */
function buildPaths(data: readonly number[], w: number, h: number, pad = 3): Paths | null {
  if (data.length < 2) return null
  let min = Infinity
  let max = -Infinity
  for (const v of data) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const range = max - min || 1
  const step = w / (data.length - 1)

  let line = ''
  let last: [number, number] = [0, 0]
  data.forEach((v, i) => {
    last = [i * step, h - pad - ((v - min) / range) * (h - pad * 2)]
    line += `${i === 0 ? 'M' : ' L'}${last[0].toFixed(1)},${last[1].toFixed(1)}`
  })
  return { line, fill: `${line} L${w},${h} L0,${h} Z`, last }
}

/** A minimal line chart that stretches to fill its container. */
export function Sparkline({ series, width = 400, height = 90 }: { series: SparkSeries[]; width?: number; height?: number }) {
  const uid = useSvgId()
  const drawn = series.map((s, i) => ({ s, p: buildPaths(s.data, width, height), gradId: `${uid}-${i}` }))

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" preserveAspectRatio="none">
      <defs>
        {drawn.map(({ s, gradId }) =>
          s.fillOpacity == null ? null : (
            <linearGradient key={gradId} id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={s.fillOpacity} />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ),
        )}
      </defs>
      {/* Drawn in layers, all fills, then lines, then dots, so no dot is hidden under another series. */}
      {drawn.map(({ s, p, gradId }) =>
        p && s.fillOpacity != null ? <path key={`f${gradId}`} d={p.fill} fill={`url(#${gradId})`} /> : null,
      )}
      {drawn.map(({ s, p, gradId }) =>
        p ? (
          <path
            key={`l${gradId}`}
            d={p.line}
            fill="none"
            stroke={s.color}
            strokeWidth={s.strokeWidth ?? 1.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={s.dashed ? '3 3' : undefined}
            opacity={s.opacity}
          />
        ) : null,
      )}
      {drawn.map(({ s, p, gradId }) =>
        p && s.showLast ? <circle key={`d${gradId}`} cx={p.last[0]} cy={p.last[1]} r="3" fill={s.color} /> : null,
      )}
    </svg>
  )
}
