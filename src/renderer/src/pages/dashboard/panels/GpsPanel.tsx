import { useMemo } from 'react'
import { Panel } from '@/components/ui/Panel'
import { hasGps } from '@/components/TrackMap'
import type { ParsedFrame } from '@/state/telemetry'

/** The newest GPS fix and its quality. */
export function GpsPanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const fix = useMemo(() => frames.findLast(hasGps), [frames])
  const latest = frames.at(-1)?.packet
  const rows: [string, string][] = [
    ['Lat', fix ? `${fix.packet.gpsLat.toFixed(6)}°` : '—'],
    ['Lon', fix ? `${fix.packet.gpsLng.toFixed(6)}°` : '—'],
    ['Alt', fix ? `${fix.packet.altitude.toLocaleString()} m` : '—'],
    ['State', latest ? String(latest.gpsState) : '—'],
    ['Satellites', latest ? String(latest.gpsSats) : '—'],
    ['HDOP', latest ? String(latest.gpsHdop) : '—'],
  ]

  return (
    <Panel title="GPS" aside={fix && `${fix.timestamp.slice(0, 8)} UTC`}>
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
