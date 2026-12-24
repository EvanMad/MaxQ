import { readdir, stat } from 'fs/promises'
import { extname, join, resolve } from 'path'
import type { Device } from '@shared/device'
import { RECORDING_EXTENSION, type RecordingInfo, type RecordingSummary } from '@shared/ipc'
import { timeOfDayMs } from '@shared/time'
import { readRpd, type RecordedFrame } from '../rpd/format'
import { SESSION_GAP_MS, playbackOffsets } from './timeline'

/** True for a plain file name (no folders) ending in `.rpd`. */
export function isRecordingName(name: string): boolean {
  return !name.startsWith('.') && !/[\\/]/.test(name) && extname(name).toLowerCase() === RECORDING_EXTENSION
}

/** Facts about a recording for the library list. Pure, so it can be tested. */
export function summarize(
  frames: readonly Pick<RecordedFrame, 'ts' | 'device' | 'packet'>[],
  offsets: readonly number[],
  devices: readonly Device[],
): RecordingSummary {
  let sessions = frames.length > 0 ? 1 : 0
  let prev: number | null = null
  let peakAltitude: number | null = null
  let peakDevice: string | null = null
  let gpsFrames = 0

  for (const f of frames) {
    const t = timeOfDayMs(f.ts)
    if (t !== null) {
      if (prev !== null && (t < prev || t - prev > SESSION_GAP_MS)) sessions++
      prev = t
    }
    const { values, position } = f.packet
    const altitude = values.altitude ?? null
    if (altitude !== null && (peakAltitude === null || altitude > peakAltitude)) {
      peakAltitude = altitude
      peakDevice = f.device
    }
    if (position) gpsFrames++
  }

  return {
    frames: frames.length,
    durationMs: offsets.length > 0 ? offsets[offsets.length - 1] : 0,
    firstTime: frames[0]?.ts ?? null,
    lastTime: frames[frames.length - 1]?.ts ?? null,
    sessions,
    peakAltitude,
    peakDevice: devices.length > 1 ? (devices.find(d => d.id === peakDevice)?.name ?? null) : null,
    gpsFrames,
  }
}

/**
 * Lists the `.rpd` recordings in one folder, with a summary of each. Summaries are
 * remembered until the file's size or modification time changes, so listing
 * again is cheap.
 */
export class RecordingLibrary {
  private cache = new Map<string, { size: number; mtimeMs: number; info: RecordingInfo }>()

  /** `exclude`: files to leave out right now, such as the flight being recorded. */
  constructor(
    readonly dir: string,
    private readonly exclude: () => readonly (string | null)[] = () => [],
  ) {}

  /** The full path of a listed file name, or null if the name isn't one the library would list. */
  pathOf(name: string): string | null {
    if (!isRecordingName(name)) return null
    const path = join(this.dir, name)
    return this.isExcluded(path) ? null : path
  }

  async list(): Promise<RecordingInfo[]> {
    let names: string[]
    try {
      names = (await readdir(this.dir, { withFileTypes: true })).filter(d => d.isFile()).map(d => d.name)
    } catch {
      return [] // folder missing or unreadable: nothing to show
    }

    const out: RecordingInfo[] = []
    const seen = new Set<string>()
    for (const name of names.sort()) {
      const path = this.pathOf(name)
      if (!path) continue
      seen.add(path)
      const st = await stat(path).catch(() => null)
      if (!st) continue

      const hit = this.cache.get(path)
      if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) {
        out.push(hit.info)
        continue
      }
      const info = describe(name, path, st.size)
      this.cache.set(path, { size: st.size, mtimeMs: st.mtimeMs, info })
      out.push(info)
      // Reading a file blocks; let other work (serial, IPC) run between files.
      await new Promise(r => setImmediate(r))
    }
    for (const path of this.cache.keys()) if (!seen.has(path)) this.cache.delete(path)
    return out
  }

  private isExcluded(path: string): boolean {
    return this.exclude().some(e => e !== null && resolve(e) === resolve(path))
  }
}

function describe(file: string, path: string, sizeBytes: number): RecordingInfo {
  try {
    const { frames, flight } = readRpd(path)
    if (frames.length === 0) {
      return { file, sizeBytes, flight, summary: null, error: 'No frames' }
    }
    return { file, sizeBytes, flight, summary: summarize(frames, playbackOffsets(frames), flight.devices), error: null }
  } catch (err) {
    return { file, sizeBytes, flight: null, summary: null, error: (err as Error).message }
  }
}
