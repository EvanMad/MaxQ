import { useMemo, useRef, useState } from 'react'
import { Crosshair, Locate } from 'lucide-react'
import { SectionLabel } from '@/components/ui/Panel'
import { TrackMap, hasGps, type TrackMapHandle } from '@/components/TrackMap'
import { useFrames, type ParsedFrame } from '@/state/telemetry'
import { cn } from '@/lib/utils'

const MIN_PINGS = 1
const MAX_PINGS = 100
const DEFAULT_PINGS = 5

export default function MapPage() {
  const map = useRef<TrackMapHandle>(null)
  const frames = useFrames()
  const [pingCount, setPingCount] = useState(DEFAULT_PINGS)
  const [autoSnap, setAutoSnap] = useState(true)

  const gpsFrames = useMemo(() => frames.filter(hasGps), [frames])
  const latest = gpsFrames.at(-1) ?? null

  return (
    <div className="flex h-full">
      {/* Controls */}
      <div className="flex w-52 flex-shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-card p-4">
        <div>
          <SectionLabel className="mb-2"># of locations</SectionLabel>
          <input
            type="number" min={MIN_PINGS} max={MAX_PINGS} value={pingCount}
            onChange={e => setPingCount(Math.max(MIN_PINGS, Math.min(MAX_PINGS, parseInt(e.target.value) || MIN_PINGS)))}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div>
          <SectionLabel className="mb-2">View</SectionLabel>
          <div className="flex flex-col gap-2">
            <button
              onClick={() => setAutoSnap(a => !a)}
              className={cn(
                'flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition-colors',
                autoSnap
                  ? 'border-blue-500/50 bg-blue-500/10 text-blue-400'
                  : 'border-border text-muted-foreground hover:bg-accent'
              )}
            >
              <Locate className="h-3.5 w-3.5" />
              Auto-snap {autoSnap ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={() => map.current?.snap()}
              disabled={!latest}
              className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent disabled:opacity-40"
            >
              <Crosshair className="h-3.5 w-3.5" />
              Snap to latest
            </button>
          </div>
        </div>

        {latest ? <LatestFix frame={latest} /> : <p className="text-[10px] text-muted-foreground">No GPS fix yet</p>}

        <div className="mt-auto">
          <p className="text-[9px] text-muted-foreground/40">{gpsFrames.length} GPS frames</p>
        </div>
      </div>

      <div className="flex-1">
        <TrackMap ref={map} frames={frames} pings={pingCount} follow={autoSnap} />
      </div>
    </div>
  )
}

function LatestFix({ frame }: { frame: ParsedFrame }) {
  const p = frame.packet
  const rows: [string, string][] = [
    ['Lat',       `${p.gpsLat.toFixed(6)}°`],
    ['Lon',       `${p.gpsLng.toFixed(6)}°`],
    ['Alt',       `${p.altitude} m`],
    ['GPS State', String(p.gpsState)],
    ['GPS Sats',  String(p.gpsSats)],
    ['GPS HDOP',  String(p.gpsHdop)],
  ]
  return (
    <div>
      <SectionLabel className="mb-2">Latest fix</SectionLabel>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, val]) => (
          <div key={label} className="contents">
            <span className="text-[10px] text-muted-foreground">{label}</span>
            <span className="font-mono text-[10px]">{val}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 font-mono text-[9px] text-muted-foreground/60">{frame.timestamp}</p>
    </div>
  )
}
