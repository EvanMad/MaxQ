import type { Position } from '@shared/device'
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
