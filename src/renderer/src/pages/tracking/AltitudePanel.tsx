import { Panel } from '@/components/ui/Panel'
import { Sparkline } from '@/components/charts/Sparkline'
import type { ParsedFrame } from '@/state/telemetry'

const COLOR = '#34d399'
const CHART_HEIGHT = 90

export default function AltitudePanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const data = frames.map(f => f.packet.altitude)
  const latest = frames.at(-1)?.packet
  const agl = latest ? latest.altitude - latest.originAlt : null

  return (
    <Panel title="Altitude" className="overflow-hidden">
      <div className="mb-1 flex items-baseline gap-2">
        <span className="font-mono text-4xl font-semibold tabular-nums text-emerald-400">
          {latest ? latest.altitude.toLocaleString() : '—'}
        </span>
        <span className="text-sm text-muted-foreground">m ASL</span>
        {agl != null && (
          <span className="ml-auto font-mono text-xs text-muted-foreground">
            AGL {agl >= 0 ? '+' : ''}{agl} m
          </span>
        )}
      </div>
      <div className="relative -mx-5 -mb-5 mt-2 flex-1" style={{ minHeight: CHART_HEIGHT }}>
        <Sparkline height={CHART_HEIGHT} series={[{ data, color: COLOR, fillOpacity: 0.25, showLast: true }]} />
        {data.length > 1 && (
          <div className="absolute bottom-2 right-3 flex gap-3 font-mono text-[10px] text-muted-foreground">
            <span>↓{Math.min(...data)} m</span>
            <span>↑{Math.max(...data)} m</span>
          </div>
        )}
      </div>
    </Panel>
  )
}
