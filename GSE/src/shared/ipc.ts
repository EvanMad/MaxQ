/**
 * The contract between the main process and the renderer. Main implements the
 * channels, preload exposes them as `window.api`, and the renderer consumes
 * them; all three compile against these types.
 */

export const IPC = {
  listPorts:  'serial:list-ports',
  connect:    'serial:connect',
  disconnect: 'serial:disconnect',
  serialEvent: 'serial:data',
  getFrames:  'db:get-frames',
} as const

/** One received frame, as stored in the `frames` table. */
export interface FrameRow {
  id: number
  /** Receive time, UTC, `HH:MM:SS.mmm`. */
  ts: string
  raw_hex: string
  rssi: number | null
  snr: number | null
}

/** Events pushed from main to the renderer on `IPC.serialEvent`. */
export type SerialEvent =
  | { type: 'frame'; frame: FrameRow }
  /** A ground-station status token, such as `GstartOk262`. */
  | { type: 'status'; token: string }
  | { type: 'error'; message: string }
  /** The port closed without being asked to, e.g. the device was unplugged. */
  | { type: 'closed' }

export type ConnectResult = { ok: true } | { ok: false; error: string }

/** What preload exposes to the renderer as `window.api`. */
export interface GseApi {
  listSerialPorts(): Promise<string[]>
  connect(port: string, baud: number): Promise<ConnectResult>
  disconnect(): Promise<void>
  onSerialEvent(callback: (event: SerialEvent) => void): () => void
  /** The most recent `limit` frames, newest first. */
  getFrames(limit: number): Promise<FrameRow[]>
}
