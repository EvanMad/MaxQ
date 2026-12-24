import type { FlightSource } from '@shared/device'
import type { FrameRow, ReplayTimeline } from '@shared/ipc'
import { RpdError, readRpd } from '../rpd/format'
import { describeTimeline, playbackOffsets } from './timeline'

/** A recording ready to play. */
export interface Recording {
  /** The flight's name. */
  name: string
  source: FlightSource
  frames: FrameRow[]
  /** When each frame plays, in ms from the first. */
  offsets: number[]
  timeline: ReplayTimeline
}

/** Reads an `.rpd` file to play it. Throws a readable error if it isn't one, or has no frames. */
export function loadRecording(file: string): Recording {
  const { flight, frames } = readRpd(file)
  if (frames.length === 0) throw new RpdError(`“${flight.name}” has no frames to play`)
  const offsets = playbackOffsets(frames)
  return {
    name: flight.name,
    source: { rocket: flight.rocket, devices: flight.devices },
    frames: frames.map(({ packet: _, ...row }) => row),
    offsets,
    timeline: describeTimeline(frames, offsets, flight.devices),
  }
}
