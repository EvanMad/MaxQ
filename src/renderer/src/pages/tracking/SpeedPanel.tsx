import { Panel } from '@/components/ui/Panel'
import { Sparkline } from '@/components/charts/Sparkline'
import type { ParsedFrame } from '@/state/telemetry'

const SPEED_COLOR = '#60a5fa'
const ACCEL_COLOR = '#f59e0b'
const CHART_HEIGHT = 90

export default function SpeedPanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const speed = frames.map(f => f.packet.speed)
  const accel = frames.map(f => f.packet.accelGlob)
  const latest = frames.at(-1)?.packet

  return (
    <Panel title="Speed" className="overflow-hidden">
      <div className="mb-1 flex items-baseline gap-2">
        <span className="font-mono text-4xl font-semibold tabular-nums text-blue-400">
          {latest ? latest.speed : '—'}
        </span>
        <span className="text-sm text-muted-foreground">m/s</span>
        {latest && (
          <span className="ml-auto font-mono text-xs text-muted-foreground">
            {latest.accelGlob.toFixed(1)} m/s² accel
          </span>
        )}
      </div>
      <div className="relative -mx-5 -mb-5 mt-2 flex-1" style={{ minHeight: CHART_HEIGHT }}>
        <Sparkline
          height={CHART_HEIGHT}
          series={[
            { data: speed, color: SPEED_COLOR, fillOpacity: 0.2, showLast: true },
            { data: accel, color: ACCEL_COLOR, strokeWidth: 1, dashed: true, opacity: 0.5 },
          ]}
        />
        {accel.length > 1 && (
          <div className="absolute bottom-2 right-3 flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="inline-block w-4 border-t border-dashed border-amber-400 opacity-60" />
            accel
          </div>
        )}
      </div>
    </Panel>
  )
}
