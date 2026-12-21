import { useRef } from 'react'
import { Crosshair } from 'lucide-react'
import { Panel } from '@/components/ui/Panel'
import { TrackMap, type TrackMapHandle } from '@/components/TrackMap'
import type { ParsedFrame } from '@/state/telemetry'

export function MapPanel({ frames, pings, follow }: { frames: readonly ParsedFrame[]; pings: number; follow: boolean }) {
  const map = useRef<TrackMapHandle>(null)
  return (
    <Panel
      title="Map"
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
      <div className="isolate -mx-4 -mb-4 min-h-0 flex-1 overflow-hidden border-t border-border">
        <TrackMap ref={map} frames={frames} pings={pings} follow={follow} zoomControl="topright" />
      </div>
    </Panel>
  )
}
