/**
 * The contract between the main process and the renderer. Main implements the
 * channels, preload exposes them as `window.api`, and the renderer consumes
 * them; all three compile against these types.
 */

import type { Device, FlightSource, Link, PortInfo, Rocket, RocketRef } from './device'
import type { Bounds, MapArea } from './mapArea'

export const IPC = {
  listPorts:  'serial:list-ports',

  rocketsGet:  'rockets:get',
  rocketsSave: 'rockets:save',
  connect:     'devices:connect',
  disconnect:  'devices:disconnect',
  arm:         'devices:arm',
  linksGet:    'devices:get-links',
  links:       'devices:links',

  telemetry:  'telemetry:event',
  getFrames:  'db:get-frames',

  flightStart:    'flight:start',
  flightEnd:      'flight:end',
  flightResume:   'flight:resume',
  flightGetState: 'flight:get-state',
  flightState:    'flight:state',

  replayOpenFile: 'replay:open-file',
  replayOpenRecording: 'replay:open-recording',

  libraryList:       'library:list',
  libraryExportCsv:  'library:export-csv',
  libraryShowFolder: 'library:show-folder',
  replayPlay:     'replay:play',
  replayPause:    'replay:pause',
  replaySeek:     'replay:seek',
  replaySeekTime: 'replay:seek-time',
  replayTimeline: 'replay:timeline',
  replaySpeed:    'replay:speed',
  replayClose:    'replay:close',
  replayGetState: 'replay:get-state',
  replayState:    'replay:state',

  /** Answered synchronously: the renderer needs the pages before its first render. */
  layoutsLoad:   'layouts:load',
  layoutsSave:   'layouts:save',
  layoutsExport: 'layouts:export',
  layoutsImport: 'layouts:import',

  mapsList:   'maps:list',
  mapsImport: 'maps:import',
  mapsRemove: 'maps:remove',
  mapsMeasure:       'maps:measure',
  mapsDownload:      'maps:download',
  mapsCancel:        'maps:cancel',
  mapsGetDownload:   'maps:get-download',
  mapsDownloadState: 'maps:download-state',
  mapsViewedSize:    'maps:viewed-size',
  mapsClearViewed:   'maps:clear-viewed',
} as const

/**
 * How many recent frames the renderer keeps from each device. Meant to hold a whole flight,
 * hours on the pad included: at the usual packet rate this is over 8 hours.
 */
export const FRAME_HISTORY_LIMIT = 50_000

/** One packet, as received and recorded. Its device's driver reads it. */
export interface FrameRow {
  id: number
  /** The id of the device that sent it. */
  device: string
  /** Receive time, UTC, `HH:MM:SS.mmm`. */
  ts: string
  /** The message, one character per byte. */
  raw: string
}

/**
 * A flight: one recording session, kept in its own database file in the
 * recordings folder. Radio frames are only ever saved into the active flight.
 */
export interface FlightMeta {
  name: string
  notes: string
  /** ISO 8601, UTC. */
  startedAt: string
  /** ISO 8601, UTC; null while recording, or if the app stopped without ending it. */
  endedAt: string | null
  /** Where it was launched; empty if not given. */
  location: string
  rocket: RocketRef
  /** The flight computers it records. */
  devices: readonly Device[]
}

export interface FlightInfo extends FlightMeta {
  /** File name within the recordings folder. */
  file: string
  /** Frames recorded so far. */
  frames: number
}

/** Pushed on `IPC.flightState` whenever a flight starts, ends, or (at most once a second) records frames. */
export interface FlightState {
  active: FlightInfo | null
}

export interface NewFlight {
  /** The id of the rocket flown. */
  rocket: string
  /** The ids of those of its devices to record. */
  devices: readonly string[]
  name: string
  location: string
  notes: string
}

export const FLIGHT_NAME_MAX = 100
export const FLIGHT_LOCATION_MAX = 100
export const FLIGHT_NOTES_MAX = 5000

export type FlightStartResult = { ok: true; flight: FlightInfo } | { ok: false; error: string }

/** Events pushed from main to the renderer on `IPC.telemetry`, in order. */
export type TelemetryEvent =
  /** A frame, received live from the radio or played from a replay. */
  | { type: 'frame'; frame: FrameRow }
  /**
   * Replace every frame on screen: with `frames` (oldest first), as when a
   * flight starts or a replay loads or seeks; or, when `frames` is null, with
   * the active flight's recent frames (none if no flight), as when a replay closes.
   */
  | { type: 'reset'; source: FlightSource; frames: FrameRow[] }
  | { type: 'reset'; frames: null }
  /** The flight's devices changed: one joined it, or was renamed. */
  | { type: 'devices'; devices: readonly Device[] }

export type RocketsSaveResult = { ok: true; rockets: readonly Rocket[] } | { ok: false; error: string }
export type ConnectResult = { ok: true } | { ok: false; error: string }

export const REPLAY_SPEEDS = [1, 2, 5, 10, 20] as const
export interface ReplayState {
  /** `empty` when no recording is loaded. */
  status: 'empty' | 'paused' | 'playing' | 'finished'
  /** The flight's name. */
  name: string | null
  /** Goes up with each recording loaded, to tell apart two of the same name. */
  load: number
  /** Frames played so far; the next frame to play is at this index. */
  position: number
  total: number
  /** Replay time played and in total. Silences are kept; only the breaks between sessions are skipped. */
  elapsedMs: number
  durationMs: number
  /** Recording time (`HH:MM:SS.mmm` UTC) of the last frame played. */
  frameTime: string | null
  /** Recording time since that frame: how long the signal has been silent. */
  silenceMs: number
  speed: number
}

/** What a recording holds, for its scrub bars. Times are replay time, in ms. */
export interface ReplayTimeline {
  durationMs: number
  launch: LaunchSpan | null
  /** Each device's altitude, as received. */
  altitude: readonly {
    device: string
    points: readonly (readonly [ms: number, altitude: number])[]
    /** Points further apart than this have lost packets between them. */
    gapMs: number
  }[]
}

export interface LaunchSpan {
  /** The last packet before a flight computer said it was flying: it launched just after. */
  startMs: number
  endMs: number
  /** It said it had landed. If not, the span ends with the last packet received in flight. */
  landed: boolean
}

/** `error` is absent when the user cancelled the file dialog. */
export type ReplayLoadResult = { ok: true } | { ok: false; error?: string }

/** What the recordings library knows about a recording without playing it. */
export interface RecordingSummary {
  frames: number
  /** Replay length, with the breaks between sessions skipped as in playback. */
  durationMs: number
  /** Recording times (`HH:MM:SS.mmm` UTC) of the first and last frames. */
  firstTime: string | null
  lastTime: string | null
  /** Stretches of recording separated by long silences; one file can hold several days. */
  sessions: number
  /** Highest altitude reported, in metres. */
  peakAltitude: number | null
  /** The name of the device that reported it, if the flight had several. */
  peakDevice: string | null
  /** Frames carrying a GPS position. */
  gpsFrames: number
}

/** Recordings are `.rpd` files: see docs/rpd-format.md. */
export const RECORDING_EXTENSION = '.rpd'

/** One `.rpd` file in the recordings folder. */
export interface RecordingInfo {
  /** File name within the folder. */
  file: string
  sizeBytes: number
  /** The flight it records; null when the file isn't a readable recording (`error` says why). */
  flight: FlightMeta | null
  /** Null when there is nothing to replay; `error` says why. */
  summary: RecordingSummary | null
  error: string | null
}

/** Saving a file the user picks. `error` is absent when they cancelled the dialog. */
export type SaveFileResult = { ok: true; path: string } | { ok: false; error?: string }
export type CsvExportResult = SaveFileResult

/**
 * The user's pages as stored in layouts.json. Each page is left as JSON here;
 * the renderer checks it. Null when there is no file yet or it couldn't be
 * used, and `error` says why.
 */
export interface LayoutsLoadResult {
  pages: unknown[] | null
  error?: string
}

export type LayoutsSaveResult = { ok: true } | { ok: false; error: string }

/** Pages read from a file the user picked. `error` is absent when they cancelled. */
export type LayoutsImportResult = { ok: true; pages: unknown[]; file: string } | { ok: false; error?: string }

/** A map saved for offline use: one `.pmtiles` file. */
export interface SavedMap {
  file: string
  sizeBytes: number
  /** West, south, east, north, in degrees; null when the file can't be used (`error` says why). */
  bounds: Bounds | null
  /** The most detailed zoom it has; the world map's is 15. */
  maxZoom: number | null
  /** What was asked for, when the app downloaded it. */
  area: MapArea | null
  error: string | null
}

/** `error` is absent when the user cancelled the file dialog. */
export type MapImportResult = { ok: true; file: string } | { ok: false; error?: string }
export type MapRemoveResult = { ok: true } | { ok: false; error: string }

export type MapMeasureResult = { ok: true; bytes: number } | { ok: false; error: string }
export type MapDownloadResult = { ok: true } | { ok: false; error: string }

/** The map being downloaded, or how the last one ended. */
export type MapDownload =
  | { status: 'idle' }
  /** `bytesTotal` is null until the size is known. */
  | { status: 'running'; name: string; bytesDone: number; bytesTotal: number | null }
  | { status: 'done'; file: string }
  | { status: 'failed'; name: string; error: string }

export interface RecordingLibraryListing {
  /** The folder listed. */
  dir: string
  recordings: RecordingInfo[]
}

/** What preload exposes to the renderer as `window.api`. */
export interface GseApi {
  listSerialPorts(): Promise<PortInfo[]>

  /** The rockets the user has set up, kept in rockets.json in the user data folder. */
  rockets: {
    /** `problem`: why rockets.json couldn't be used, if it couldn't. */
    get(): Promise<{ rockets: readonly Rocket[]; problem: string | null }>
    /** Replaces the list. Renaming or retuning a device in the active flight updates the flight too. */
    save(rockets: readonly Rocket[]): Promise<RocketsSaveResult>
  }

  /** The radios of the active flight's rocket. */
  devices: {
    /** Connects one, adding it to the active flight if it isn't part of it. How it goes is in its link. */
    connect(id: string): Promise<ConnectResult>
    disconnect(id: string): Promise<void>
    /** Tells one to arm. `ok` means it was sent: only its packets say whether it armed. */
    arm(id: string): Promise<ConnectResult>
    getLinks(): Promise<Link[]>
    onLinks(callback: (links: Link[]) => void): () => void
  }

  onTelemetry(callback: (event: TelemetryEvent) => void): () => void
  /** The active flight's most recent frames, up to `limit` from each device, newest first; none without a flight. */
  getFrames(limit: number): Promise<{ source: FlightSource | null; frames: FrameRow[] }>

  flight: {
    /** Creates a flight's recording, and connects its devices. */
    start(flight: NewFlight): Promise<FlightStartResult>
    /** Disconnects the radios and closes the flight. Its frames stay on screen. */
    end(): Promise<void>
    /** Continues recording into a flight the app stopped without ending, and connects its devices. */
    resume(file: string): Promise<FlightStartResult>
    getState(): Promise<FlightState>
    onState(callback: (state: FlightState) => void): () => void
  }

  /** The recordings folder: data/ in development, recordings/ in the user data folder when packaged. */
  library: {
    /** Every `.rpd` file in the folder, with a summary of each. */
    list(): Promise<RecordingLibraryListing>
    /** Asks where to save, then writes the recording's decoded frames as CSV: a file for each device. */
    exportCsv(file: string): Promise<CsvExportResult>
    /** Opens the folder in Finder / Explorer. */
    showFolder(): Promise<void>
  }

  /** The user's pages, kept in layouts.json in the user data folder. See docs/layout-format.md. */
  layouts: {
    /** Synchronous, for startup. */
    load(): LayoutsLoadResult
    /** Replaces the file with these pages. */
    save(pages: unknown[]): Promise<LayoutsSaveResult>
    /** Asks where to save, then writes these pages as a layout file. `name` suggests the file name. */
    export(pages: unknown[], name: string): Promise<SaveFileResult>
    /** Asks for a layout file and returns its pages. */
    import(): Promise<LayoutsImportResult>
  }

  /** Maps saved for offline use, in the user data folder. */
  maps: {
    list(): Promise<SavedMap[]>
    /** Asks for a `.pmtiles` file and copies it in. */
    import(): Promise<MapImportResult>
    remove(file: string): Promise<MapRemoveResult>

    /** How big an area would be to download. */
    measure(area: MapArea): Promise<MapMeasureResult>
    /** Starts downloading an area; `onDownload` follows it. */
    download(name: string, area: MapArea): Promise<MapDownloadResult>
    cancelDownload(): Promise<void>
    getDownload(): Promise<MapDownload>
    onDownload(callback: (state: MapDownload) => void): () => void

    /** Bytes used by map tiles kept from looking around online. */
    viewedSize(): Promise<number>
    clearViewed(): Promise<MapRemoveResult>
  }

  replay: {
    /** Asks for an `.rpd` file anywhere and loads it, paused. */
    openFile(): Promise<ReplayLoadResult>
    /** Loads a recording from the library by file name, paused. */
    openRecording(file: string): Promise<ReplayLoadResult>
    play(): Promise<void>
    pause(): Promise<void>
    /** Jumps so that `position` frames have been played. */
    seek(position: number): Promise<void>
    /** Jumps to a replay time, which can be within a silence. */
    seekTime(ms: number): Promise<void>
    /** The loaded recording's; null if there is none. */
    getTimeline(): Promise<ReplayTimeline | null>
    setSpeed(speed: number): Promise<void>
    /** Unloads the recording and clears the screens. */
    close(): Promise<void>
    getState(): Promise<ReplayState>
    onState(callback: (state: ReplayState) => void): () => void
  }
}
