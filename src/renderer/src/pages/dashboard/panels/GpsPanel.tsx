import { useMemo } from 'react'
import { Panel, PanelWarning } from '@/components/ui/Panel'
import { hasFix } from '@/lib/track'
import { useFreshness } from '@/state/freshness'
import { formatLength } from '@/state/replay'
import type { ParsedFrame } from '@/state/telemetry'

/** The last real GPS fix, never an estimated position, and the receiver's current state. */
export function GpsPanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const { since } = useFreshness()
  const fix = useMemo(() => frames.findLast(hasFix), [frames])
  const newest = frames.at(-1)
  const latest = newest?.packet
  const rows: [string, string][] = [
    ['Lat', fix ? `${fix.position.lat.toFixed(6)}°` : '—'],
    ['Lon', fix ? `${fix.position.lng.toFixed(6)}°` : '—'],
    ['Alt', fix ? `${fix.packet.altitude.toLocaleString()} m` : '—'],
    ['Fix age', fix ? formatLength(since(fix.timestamp)) : '—'],
    ['State', latest ? String(latest.gpsState) : '—'],
    ['Satellites', latest ? String(latest.gpsSats) : '—'],
    ['HDOP', latest ? String(latest.gpsHdop) : '—'],
  ]

  return (
    <Panel
      title="GPS"
      dimWhenStale={false}
      warning={newest && !hasFix(newest) && <PanelWarning>No GPS fix</PanelWarning>}
      aside={fix && `${fix.timestamp.slice(0, 8)} UTC`}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b border-border/50 py-1 text-xs">
            <span className="text-muted-foreground">{label}</span>
            <span className="truncate font-mono">{value}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}
