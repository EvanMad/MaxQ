import { useMemo } from 'react'
import { useFrames } from '@/state/telemetry'
import AltitudePanel from './AltitudePanel'
import SpeedPanel from './SpeedPanel'
import RollPanel from './RollPanel'
import AnglePanel from './AnglePanel'

/** How many recent frames the charts span. */
const CHART_WINDOW = 120

export default function TrackingPage() {
  const all = useFrames()
  const frames = useMemo(() => all.slice(-CHART_WINDOW), [all])
  const latest = frames.at(-1)?.packet

  return (
    <div className="grid h-full grid-cols-2 grid-rows-2 gap-3 p-4">
      {latest ? (
        <>
          <AltitudePanel frames={frames} />
          <SpeedPanel frames={frames} />
          <RollPanel latest={latest} />
          <AnglePanel latest={latest} />
        </>
      ) : (
        <div className="col-span-2 row-span-2 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <p className="text-sm">No packets yet</p>
          <p className="text-xs opacity-60">Connect a device to start receiving data</p>
        </div>
      )}
    </div>
  )
}
