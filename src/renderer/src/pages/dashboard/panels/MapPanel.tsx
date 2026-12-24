import { useContext, useMemo, useRef } from 'react'
import { Crosshair } from 'lucide-react'
import { Panel, PanelWarning } from '@/components/ui/Panel'
import { TrackMap, type TrackMapHandle } from '@/components/TrackMap'
import { hasFix, hasPosition, newestGps } from '@/lib/track'
import { FreshnessByDevice, NO_PACKETS } from '@/state/freshness'
import { formatLength } from '@/state/replay'
import type { ColoredData } from './index'

/** Each device's track, and below it the last place GPS put each one. */
export function MapPanel({ data, limit, follow }: { data: readonly ColoredData[]; limit: number; follow: boolean }) {
  const map = useRef<TrackMapHandle>(null)
  const freshness = useContext(FreshnessByDevice)
  const several = data.length > 1
  const tracks = useMemo(
    () => data.map(d => (data.length > 1 ? { name: d.device.name, color: d.color, frames: d.frames } : { frames: d.frames })),
    [data],
  )
  // Centres on the first device still being received, or else the first with a position.
  const placed = data.map((d, i) => ({ i, level: freshness.get(d.device.id)?.level, has: d.frames.some(hasPosition) })).filter(d => d.has)
  const lead = (placed.find(d => d.level === 'live') ?? placed[0])?.i ?? 0
  const latest = data.length === 1 ? newestGps(data[0].frames) : undefined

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
      {/* isolate: keeps the map's own controls beneath the grid's edit controls. */}
      <div className="isolate -mx-4 min-h-0 flex-1 overflow-hidden border-y border-border">
        <TrackMap ref={map} tracks={tracks} lead={lead} limit={limit} follow={follow} />
      </div>
      {/* The place to walk to: always a real fix, never an estimate. */}
      <div className="-mb-2 pt-2 text-xs">
        {data.map(({ device, color, frames }) => {
          const fix = frames.findLast(hasFix)
          const newest = newestGps(frames)
          return (
            <div key={device.id} className="flex flex-wrap items-baseline gap-x-3">
              {several ? (
                <span className="flex min-w-0 items-baseline gap-1.5 text-muted-foreground">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
                  <span className="truncate">{device.name}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">Last GPS fix</span>
              )}
              {fix ? (
                <>
                  <span className="select-text font-mono">
                    {fix.position.lat.toFixed(6)}, {fix.position.lng.toFixed(6)}
                  </span>
                  {several && newest && !hasFix(newest) && <PanelWarning>No GPS fix</PanelWarning>}
                  <span className="ml-auto font-mono text-muted-foreground">
                    {formatLength((freshness.get(device.id) ?? NO_PACKETS).since(fix.timestamp))} ago
                  </span>
                </>
              ) : (
                <span className="font-mono">—</span>
              )}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
