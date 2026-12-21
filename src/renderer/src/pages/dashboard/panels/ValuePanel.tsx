import { Panel } from '@/components/ui/Panel'
import type { ParsedFrame } from '@/state/telemetry'
import { formatValue, type Series } from '../series'

/** A series' newest value, as large as the panel allows. */
export function ValuePanel({ frames, series }: { frames: readonly ParsedFrame[]; series: Series }) {
  const latest = frames.at(-1)
  return (
    <Panel title={series.label}>
      <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        <div className="flex items-baseline gap-[2cqw]">
          <span className="font-mono text-[min(60cqh,24cqw)] font-semibold leading-none tabular-nums">
            {formatValue(series, latest && series.get(latest))}
          </span>
          {series.unit && <span className="text-[min(18cqh,7cqw)] text-muted-foreground">{series.unit}</span>}
        </div>
      </div>
    </Panel>
  )
}
