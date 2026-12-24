import type { Position } from '@shared/drivers'
import type { ParsedFrame } from '@/state/telemetry'

/** The rocket's track over the ground: which positions are real, and how to draw them. Pure, so it can be tested. */

/** A frame that carries a position, whether measured or estimated. */
export type PositionedFrame = ParsedFrame & { position: Position }

export function hasPosition(f: ParsedFrame): f is PositionedFrame {
  return f.position !== null
}

/** The frame's position was measured by GPS. */
export function hasFix(f: ParsedFrame): f is PositionedFrame {
  return f.position?.source === 'gps'
}

/** The newest frame that says how GPS is doing. Some flight computers send that apart from the rest. */
export function newestGps(frames: readonly ParsedFrame[]): ParsedFrame | undefined {
  return frames.findLast(f => f.gpsState !== null || f.position !== null)
}

/** The altitude at a position, in m. */
export function altitudeAt(f: PositionedFrame): number | null {
  return f.position.altitude ?? f.values.altitude ?? null
}

export interface TrackRun {
  /** The run starts or ends at an estimated position, or passes through them. */
  estimated: boolean
  frames: PositionedFrame[]
}

/** Splits a track into lines to draw. Each run starts where the last ended, so they join up. */
export function trackRuns(track: readonly PositionedFrame[]): TrackRun[] {
  const runs: TrackRun[] = []
  for (let i = 1; i < track.length; i++) {
    const estimated = !hasFix(track[i - 1]) || !hasFix(track[i])
    const run = runs.at(-1)
    if (run?.estimated === estimated) run.frames.push(track[i])
    else runs.push({ estimated, frames: [track[i - 1], track[i]] })
  }
  return runs
}

const at = (f: PositionedFrame): [number, number] => [f.position.lng, f.position.lat]

/** `color` takes the place of the colours for real and estimated, to tell several devices' tracks apart. */
function dot(f: PositionedFrame, color?: string): GeoJSON.Feature {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: at(f) },
    properties: { id: f.id, estimated: !hasFix(f), color },
  }
}

/** What to draw for a track: its lines, and a dot at every position. `from` is the position it carries on from. */
export function trackFeatures(track: readonly PositionedFrame[], from?: PositionedFrame, color?: string): GeoJSON.FeatureCollection {
  const lines = trackRuns(from ? [from, ...track] : track).map(
    (run): GeoJSON.Feature => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: run.frames.map(at) },
      properties: { estimated: run.estimated, color },
    }),
  )
  return { type: 'FeatureCollection', features: [...lines, ...track.map(f => dot(f, color))] }
}

/** The newest position and, when that is an estimate, the last real fix before it. */
export function headFeatures(track: readonly PositionedFrame[], color?: string): GeoJSON.FeatureCollection {
  const latest = track.at(-1)
  const fix = track.findLast(hasFix)
  const heads = [fix, latest].filter((f, i, all) => f !== undefined && all.indexOf(f) === i) as PositionedFrame[]
  return { type: 'FeatureCollection', features: heads.map(f => dot(f, color)) }
}
