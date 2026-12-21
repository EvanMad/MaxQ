import type { Channel } from './channels'

/**
 * What the app needs from any flight computer. Everything particular to one
 * (its radio protocol, packet layout and quirks) lives in its driver, in its own
 * folder here; the rest of the app only sees these types.
 */
export interface Driver {
  /** Saved with flights and layouts, so it must never change. */
  id: string
  name: string
  /** What it can report, for panels to show and plot. */
  channels: readonly Channel[]
  link: LinkTiming
  /** What the user can set for its radio. */
  settings: readonly DriverSetting[]
  /** Sent to the radio after connecting, to begin receiving. Takes a value for every setting (see `driverSettings`). */
  startCommand(settings: Readonly<Record<string, string>>): string

  /** A new splitter for one connection's stream. */
  createSplitter(): StreamSplitter
  /** The shortest payload `decode` can read. */
  minPayloadBytes: number
  /** Reads a payload. Throws if it is too short. */
  decode(payload: Uint8Array): Telemetry

  /** Every field of a packet, labelled and formatted, for detail views. */
  details(packet: Telemetry): (readonly [label: string, value: string])[]
  /** The fields to export, in order. */
  csvFields: readonly string[]
}

/** One of the choices a driver offers. Values are strings so they save as plain JSON. */
export interface DriverSetting {
  key: string
  label: string
  choices: readonly { value: string; label: string }[]
  default: string
}

/** One packet, decoded. */
export interface Telemetry {
  /** By channel key. Null, or left out, when this packet doesn't say. */
  values: Readonly<Record<string, number | null>>
  /** Null when it had no position to send. */
  position: Position | null
  /** The flight stage, in the flight computer's own terms; null when it doesn't say. */
  stage: string | null
  /** The GPS receiver's state, as sent; null when it doesn't say. */
  gpsState: string | null
  /** Which unit sent it; null when it doesn't say. */
  unitId: string | null
  /** The packet's fields as sent, for details and export. Their meaning is the driver's business. */
  fields: Readonly<Record<string, number | string | null>>
}

export interface Position {
  lat: number
  lng: number
  /** `gps`: measured. `estimated`: it had no fix and worked the position out some other way. */
  source: 'gps' | 'estimated'
}

/** How long without a packet before the link counts as late, then lost. Depends on how often packets are sent. */
export interface LinkTiming {
  lateMs: number
  lostMs: number
}

/** Splits a radio's byte stream into packets and the ground station's own messages. */
export interface StreamSplitter {
  push(chunk: string): StreamEvent[]
  /** The packet still waiting for its end, if any: for when the stream has gone quiet or closed. */
  flush(): StreamEvent[]
}

export type StreamEvent =
  | { kind: 'frame'; hex: string; rssi: number | null; snr: number | null }
  | { kind: 'status'; token: string }
