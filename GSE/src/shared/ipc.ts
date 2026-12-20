/**
 * The contract between the main process and the renderer. Main implements the
 * channels, preload exposes them as `window.api`, and the renderer consumes
 * them; all three compile against these types.
 */

export const IPC = {
  listPorts:  'serial:list-ports',
  connect:    'serial:connect',
  disconnect: 'serial:disconnect',
  telemetry:  'telemetry:event',
  getFrames:  'db:get-frames',

  replayOpenFile: 'replay:open-file',
  replayOpenLog:  'replay:open-log',
  replayPlay:     'replay:play',
  replayPause:    'replay:pause',
  replaySeek:     'replay:seek',
  replaySpeed:    'replay:speed',
  replayClose:    'replay:close',
  replayGetState: 'replay:get-state',
  replayState:    'replay:state',
} as const

/** How many recent frames the renderer keeps on screen. */
export const FRAME_HISTORY_LIMIT = 500

/** One received frame, as stored in the `frames` table. */
export interface FrameRow {
  id: number
  /** Receive time, UTC, `HH:MM:SS.mmm`. */
  ts: string
  raw_hex: string
  rssi: number | null
  snr: number | null
}

/** Events pushed from main to the renderer on `IPC.telemetry`, in order. */
export type TelemetryEvent =
  /** A frame, received live from the radio or played from a replay. */
  | { type: 'frame'; frame: FrameRow }
  /**
   * Replace every frame on screen: with `frames` (oldest first) when a replay
   * loads or seeks, or with recent history from the flight log when `frames`
   * is null, as when a replay closes.
   */
  | { type: 'reset'; frames: FrameRow[] | null }
  /** A ground-station status token, such as `GstartOk262`. */
  | { type: 'status'; token: string }
  | { type: 'error'; message: string }
  /** The port closed without being asked to, e.g. the device was unplugged. */
  | { type: 'closed' }

export type ConnectResult = { ok: true } | { ok: false; error: string }

export const REPLAY_SPEEDS = [1, 2, 5, 10, 20] as const
/** Pauses in a recording longer than this are shortened to it, so a replay never stalls between sessions. */
export const REPLAY_MAX_GAP_MS = 2000

export interface ReplayState {
  /** `empty` when no recording is loaded. */
  status: 'empty' | 'paused' | 'playing' | 'finished'
  /** File name of the recording. */
  name: string | null
  /** Frames played so far; the next frame to play is at this index. */
  position: number
  total: number
  /** Replay time played and in total, with long pauses shortened. */
  elapsedMs: number
  durationMs: number
  /** Recording time (`HH:MM:SS.mmm` UTC) of the last frame played. */
  frameTime: string | null
  speed: number
}

/** `error` is absent when the user cancelled the file dialog. */
export type ReplayLoadResult = { ok: true } | { ok: false; error?: string }

/** What preload exposes to the renderer as `window.api`. */
export interface GseApi {
  listSerialPorts(): Promise<string[]>
  connect(port: string, baud: number): Promise<ConnectResult>
  disconnect(): Promise<void>
  onTelemetry(callback: (event: TelemetryEvent) => void): () => void
  /** The most recent `limit` frames, newest first. */
  getFrames(limit: number): Promise<FrameRow[]>

  replay: {
    /** Asks for a `.db` or exported `.csv` recording and loads it, paused. */
    openFile(): Promise<ReplayLoadResult>
    /** Loads the app's own flight log, paused. */
    openLog(): Promise<ReplayLoadResult>
    play(): Promise<void>
    pause(): Promise<void>
    /** Jumps so that `position` frames have been played. */
    seek(position: number): Promise<void>
    setSpeed(speed: number): Promise<void>
    /** Unloads the recording and goes back to the flight log. */
    close(): Promise<void>
    getState(): Promise<ReplayState>
    onState(callback: (state: ReplayState) => void): () => void
  }
}
