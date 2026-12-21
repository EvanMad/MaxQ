import { Panel } from '@/components/ui/Panel'
import { TrackMap } from '@/components/TrackMap'
import type { ParsedFrame } from '@/state/telemetry'

export function MapPanel({ frames, pings, follow }: { frames: readonly ParsedFrame[]; pings: number; follow: boolean }) {
  return (
    <Panel title="Map">
      {/* isolate: keeps Leaflet's stacked layers beneath the grid's edit controls. */}
      <div className="isolate -mx-4 -mb-4 min-h-0 flex-1 overflow-hidden border-t border-border">
        <TrackMap frames={frames} pings={pings} follow={follow} zoomControl="topright" />
      </div>
    </Panel>
  )
}
