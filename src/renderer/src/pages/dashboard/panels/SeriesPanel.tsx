import { useMemo } from 'react'
import { Panel } from '@/components/ui/Panel'
import { TimeChart } from '@/components/charts/TimeChart'
import type { ParsedFrame } from '@/state/telemetry'
import { formatValue, latestValue, recent, valueOf, type Series } from '../series'

/** A series' newest value, over a chart of its recent history. */
export function SeriesPanel({
  frames,
  series,
  seconds,
  aside,
}: {
  frames: readonly ParsedFrame[]
  series: Series
  /** How far back the chart reaches; 0 for every frame in memory. */
  seconds: number
  aside?: React.ReactNode
}) {
  const chart = useMemo(() => {
    const { frames: shown, times } = recent(frames, seconds)
    return { times, values: shown.map(f => valueOf(series, f)), labels: shown.map(f => f.timestamp.slice(0, 8)) }
  }, [frames, seconds, series])
  const format = (v: number) => formatValue(series, v)

  return (
    <Panel title={series.label} aside={aside}>
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-3xl font-semibold tabular-nums">{formatValue(series, latestValue(series, frames))}</span>
        <span className="text-sm text-muted-foreground">{series.unit}</span>
      </div>
      <div className="-mx-1 -mb-1 mt-2 min-h-0 flex-1">
        <TimeChart times={chart.times} values={chart.values} labels={chart.labels} color={series.color} digits={series.digits} format={format} />
      </div>
    </Panel>
  )
}
