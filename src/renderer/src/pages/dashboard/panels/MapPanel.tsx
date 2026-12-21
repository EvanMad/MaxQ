import { useRef } from 'react'
import { Crosshair } from 'lucide-react'
import { Panel, PanelWarning } from '@/components/ui/Panel'
import { TrackMap, type TrackMapHandle } from '@/components/TrackMap'
import { hasFix } from '@/lib/track'
import { useFreshness } from '@/state/freshness'
import { formatLength } from '@/state/replay'
import type { ParsedFrame } from '@/state/telemetry'

export function MapPanel({ frames, limit, follow }: { frames: readonly ParsedFrame[]; limit: number; follow: boolean }) {
  const map = useRef<TrackMapHandle>(null)
  const { since } = useFreshness()
  const latest = frames.at(-1)
  const fix = frames.findLast(hasFix)

  return (
    <Panel
      title="Map"
      dimWhenStale={false}
      warning={latest && !hasFix(latest) && <PanelWarning>No GPS fix</PanelWarning>}
      aside={
        <button
          onClick={() => map.current?.snap()}
          title="Centre on latest"
          aria-label="Centre on latest"
          className="flex h-5 w-5 items-center justify-center rounded hover:bg-accent hover:text-foreground"
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
      }
    >
      {/* isolate: keeps Leaflet's stacked layers beneath the grid's edit controls. */}
      <div className="isolate -mx-4 min-h-0 flex-1 overflow-hidden border-y border-border">
        <TrackMap ref={map} frames={frames} limit={limit} follow={follow} zoomControl="topright" />
      </div>
      {/* The place to walk to: always a real fix, never an estimate. */}
      <div className="-mb-2 flex flex-wrap items-baseline gap-x-3 pt-2 text-xs">
        <span className="text-muted-foreground">Last GPS fix</span>
        {fix ? (
          <>
            <span className="select-text font-mono">
              {fix.position.lat.toFixed(6)}, {fix.position.lng.toFixed(6)}
            </span>
            <span className="ml-auto font-mono text-muted-foreground">{formatLength(since(fix.timestamp))} ago</span>
          </>
        ) : (
          <span className="font-mono">—</span>
        )}
      </div>
    </Panel>
  )
}
