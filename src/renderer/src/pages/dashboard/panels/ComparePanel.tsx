import { useContext, useMemo } from 'react'
import { TimeChart } from '@/components/charts/TimeChart'
import { Panel, PanelWarning } from '@/components/ui/Panel'
import { cn } from '@/lib/utils'
import { FreshnessByDevice, NO_PACKETS } from '@/state/freshness'
import { formatLength } from '@/state/replay'
import { formatValue, latestValue, recentTogether, valueOf, type Series } from '../series'
import type { ColoredData } from './index'

/** The same series from several devices on one chart, each with its newest value. */
export function ComparePanel({ data, series, seconds }: { data: readonly ColoredData[]; series: Series; seconds: number }) {
  const freshness = useContext(FreshnessByDevice)
  const lines = useMemo(
    () =>
      recentTogether(data.map(d => d.frames), seconds).map(({ frames, times }, i) => ({
        name: data[i].device.name,
        color: data[i].color,
        times,
        values: frames.map(f => valueOf(series, f)),
        labels: frames.map(f => f.timestamp.slice(0, 8)),
      })),
    [data, seconds, series],
  )

  return (
    <Panel title={series.label}>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        {data.map(({ device, color, frames }) => {
          const { level, ageMs } = freshness.get(device.id) ?? NO_PACKETS
          const stale = level !== 'live'
          return (
            <span key={device.id} className="flex min-w-0 items-baseline gap-1.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
              <span className="truncate text-xs text-muted-foreground">{device.name}</span>
              <span className={cn('font-mono text-lg font-semibold tabular-nums', stale && 'opacity-40')}>
                {formatValue(series, latestValue(series, frames))}
              </span>
              <span className={cn('text-xs text-muted-foreground', stale && 'opacity-40')}>{series.unit}</span>
              {stale && ageMs !== null && <PanelWarning severe={level === 'lost'}>{formatLength(ageMs)} old</PanelWarning>}
            </span>
          )
        })}
      </div>
      <div className="-mx-1 -mb-1 mt-2 min-h-0 flex-1">
        <TimeChart lines={lines} digits={series.digits} format={v => formatValue(series, v)} />
      </div>
    </Panel>
  )
}
