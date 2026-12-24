import { useMemo } from 'react'
import { Panel, PanelWarning } from '@/components/ui/Panel'
import { altitudeAt, hasFix, newestGps } from '@/lib/track'
import { useFreshness } from '@/state/freshness'
import { formatLength } from '@/state/replay'
import type { DeviceData } from '@/state/telemetry'

/** The last real GPS fix, never an estimated position, and the receiver's current state. */
export function GpsPanel({ data: { driver, frames } }: { data: DeviceData }) {
  const { since } = useFreshness()
  const fix = useMemo(() => frames.findLast(hasFix), [frames])
  const newest = newestGps(frames)
  const altitude = fix ? altitudeAt(fix) : null
  const rows: [string, string][] = [
    ['Lat', fix ? `${fix.position.lat.toFixed(6)}°` : '—'],
    ['Lon', fix ? `${fix.position.lng.toFixed(6)}°` : '—'],
    ['Alt', altitude !== null ? `${altitude.toLocaleString()} m` : '—'],
    ['Fix age', fix ? formatLength(since(fix.timestamp)) : '—'],
    ['State', newest?.gpsState ?? '—'],
  ]
  const sends = (key: string) => driver.channels.some(c => c.key === key)
  if (sends('sats')) rows.push(['Satellites', String(newest?.values.sats ?? '—')])
  if (sends('hdop')) rows.push(['HDOP', String(newest?.values.hdop ?? '—')])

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
