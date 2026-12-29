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
  /** How to arm it by radio. Left out unless its maker documents a command for it. */
  arm?: ArmCommand

  /** A new splitter for one connection's stream. */
  createSplitter(): StreamSplitter
  /**
   * Reads one message, as the splitter cut it out. Null if it isn't a packet.
   * Recordings keep the message, not this, so an improved driver improves old flights.
   */
  read(raw: string): Telemetry | null

  /** Every field of a packet, labelled and formatted, for detail views. */
  details(packet: Telemetry): (readonly [label: string, value: string])[]
  /** The fields to export, in order. */
  csvFields: readonly string[]
}

export interface ArmCommand {
  /** Sent to the radio, only when the user confirms it. */
  command: string
  /** The `stage` it reports when it can be armed. Leaving it is the only proof that it was. */
  from: string
  /** What the user must know before confirming. */
  warning: string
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
  /** By channel key, the signal strength it was received with included. Null, or left out, when this packet doesn't say. */
  values: Readonly<Record<string, number | null>>
  /** Null when it had no position to send. */
  position: Position | null
  /** The flight stage, in the flight computer's own terms; null when it doesn't say. */
  stage: string | null
  /** Whether that stage is between launch and landing; null when it doesn't say. */
  flying: boolean | null
  /** The GPS receiver's state, as sent; null when it doesn't say. A packet that does say is taken as the newest word on whether there is a fix. */
  gpsState: string | null
  /** Which unit sent it; null when it doesn't say. */
  unitId: string | null
  /** The packet's fields as sent, for details and export. Their meaning is the driver's business. */
  fields: Readonly<Record<string, number | string | null>>
  /** The part of the message that holds the data, as hex. */
  payload: string
}

export interface Position {
  lat: number
  lng: number
  /** `gps`: measured. `estimated`: it had no fix and worked the position out some other way. */
  source: 'gps' | 'estimated'
  /** m, as GPS measured it. For flight computers whose `altitude` is something else, or sent in other packets. */
  altitude?: number
}

/** How long without a packet before the link counts as late, then lost. Depends on how often packets are sent. */
export interface LinkTiming {
  lateMs: number
  lostMs: number
}

/**
 * Splits a radio's byte stream into messages. Text is one character per byte.
 * Everything but blank space comes out as some event, so all of it can be saved.
 */
export interface StreamSplitter {
  push(chunk: string): StreamEvent[]
  /** A packet still waiting for its end, if any: for when the stream has gone quiet. */
  flush(): StreamEvent[]
  /** Everything still held: for when the stream has ended. */
  close(): StreamEvent[]
}

/** `raw` is the message as received, without the space or line end after it. */
export type StreamEvent =
  | { kind: 'packet'; raw: string }
  /** From the ground station, or text from the flight computer. */
  | { kind: 'status'; raw: string; token: string }
  /** Damaged, or not understood. */
  | { kind: 'unread'; raw: string }
