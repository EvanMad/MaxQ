import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'fs'
import { mkdir, writeFile } from 'fs/promises'
import { basename, join } from 'path'
import {
  FRAME_HISTORY_LIMIT,
  IPC,
  type ConnectResult,
  type CsvExportResult,
  type FlightStartResult,
  type LayoutsImportResult,
  type LayoutsLoadResult,
  type LayoutsSaveResult,
  type MapDownloadResult,
  type MapImportResult,
  type MapMeasureResult,
  type MapRemoveResult,
  type NewFlight,
  RECORDING_EXTENSION,
  type RecordingLibraryListing,
  type ReplayLoadResult,
  type SaveFileResult,
  type TelemetryEvent,
} from '@shared/ipc'
import { FIRST_DEVICE } from '@shared/device'
import { isMapArea } from '@shared/mapArea'
import type { FlightService } from './flight/FlightService'
import { readLayoutFile, writeLayoutFile, type LayoutStore } from './layouts/layoutFile'
import type { MapDownloads } from './maps/MapDownloads'
import { MAP_EXTENSION, type MapLibrary } from './maps/MapLibrary'
import { deleteFolder, folderSize } from './maps/storage'
import type { RecordingLibrary } from './replay/library'
import { loadRecording } from './replay/recording'
import { recordingToCsv } from './rpd/csv'
import { readRpd } from './rpd/format'
import type { ReplayService } from './replay/ReplayService'
import { SerialService } from './serial/SerialService'

/** A name the renderer suggests, made safe as a file name. */
function fileStem(name: unknown): string {
  const stem = typeof name === 'string' ? name.replace(/[\x00-\x1f/\\:*?"<>|]+/g, ' ').trim().slice(0, 60) : ''
  return stem || 'Pages'
}

export interface IpcDeps {
  serial: SerialService
  flights: FlightService
  replay: ReplayService
  /** The recordings folder: flights are created there, the Flights page lists it, the file dialog opens there. */
  library: RecordingLibrary
  /** The user's pages (layouts.json). */
  layouts: LayoutStore
  /** Maps saved for offline use. */
  maps: MapLibrary
  downloads: MapDownloads
  /** Folders of map tiles kept from looking around online. */
  viewedMapDirs: readonly string[]
  /** Sends an event down the telemetry channel. */
  telemetry(event: TelemetryEvent): void
  window(): BrowserWindow | null
}

/**
 * Answers the renderer's requests. Arguments come from the renderer, so check
 * them.
 *
 * The app is in one of three modes, and these handlers keep it that way:
 * no flight (nothing recorded, radio can't connect); a flight (radio frames
 * saved into it); or a replay (screens fed from a recording, radio locked).
 */
export function registerIpcHandlers({ serial, flights, replay, library, layouts, maps, downloads, viewedMapDirs, telemetry, window }: IpcDeps): void {
  /** Only a file name the library lists, so the renderer can't name a path elsewhere. */
  const libraryPath = (file: unknown) => (typeof file === 'string' ? library.pathOf(file) : null)
  const NOT_IN_LIBRARY = 'Recording not found'

  ipcMain.handle(IPC.listPorts, () => SerialService.listPorts())

  ipcMain.handle(IPC.connect, (_e, port: unknown, baud: unknown): Promise<ConnectResult> | ConnectResult => {
    if (typeof port !== 'string' || typeof baud !== 'number' || !Number.isInteger(baud) || baud <= 0) {
      return { ok: false, error: 'Invalid port or baud rate' }
    }
    if (replay.active) return { ok: false, error: 'Close the replay first' }
    if (!flights.active) return { ok: false, error: 'Start a flight first' }
    return serial.connect(port, baud)
  })

  ipcMain.handle(IPC.disconnect, () => serial.disconnect())

  ipcMain.handle(IPC.getFrames, (_e, limit: unknown) => {
    const n = typeof limit === 'number' && Number.isInteger(limit) ? limit : 0
    return { devices: flights.active?.devices ?? [], frames: flights.recent(Math.min(Math.max(n, 0), FRAME_HISTORY_LIMIT)) }
  })

  // ── Flights ────────────────────────────────────────────────────────────────

  /** Then shows what the flight has recorded: nothing yet, unless it is resumed. */
  function startFlight(begin: () => void): FlightStartResult {
    if (replay.active) return { ok: false, error: 'Close the replay first' }
    try {
      begin()
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
    telemetry({ type: 'reset', frames: null })
    return { ok: true, flight: flights.active! }
  }

  ipcMain.handle(IPC.flightStart, (_e, input: unknown) =>
    startFlight(() => flights.start(input as NewFlight, [FIRST_DEVICE])),
  )

  ipcMain.handle(IPC.flightResume, (_e, file: unknown) => {
    const path = libraryPath(file)
    if (!path) return { ok: false, error: NOT_IN_LIBRARY }
    return startFlight(() => flights.resume(path))
  })

  // Ending keeps the frames on screen: the last position matters for recovery.
  ipcMain.handle(IPC.flightEnd, async () => {
    await serial.disconnect()
    flights.end()
  })

  ipcMain.handle(IPC.flightGetState, () => flights.state())

  // ── Library ────────────────────────────────────────────────────────────────

  ipcMain.handle(IPC.libraryList, async (): Promise<RecordingLibraryListing> => ({
    dir: library.dir,
    recordings: await library.list(),
  }))

  ipcMain.handle(IPC.libraryExportCsv, async (_e, file: unknown): Promise<CsvExportResult> => {
    const path = libraryPath(file)
    if (!path) return { ok: false, error: NOT_IN_LIBRARY }
    let csvs: { device: string; csv: string }[]
    try {
      const { flight, frames } = readRpd(path)
      csvs = flight.devices
        .filter(d => frames.some(f => f.device === d.id))
        .map(d => ({ device: fileStem(d.name), csv: recordingToCsv(flight, d, frames) }))
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
    const options: Electron.SaveDialogOptions = {
      title: 'Export as CSV',
      defaultPath: join(app.getPath('downloads'), `${(file as string).slice(0, -RECORDING_EXTENSION.length)}.csv`),
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    }
    const win = window()
    const target = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (target.canceled || !target.filePath) return { ok: false }
    try {
      if (csvs.length === 1) {
        await writeFile(target.filePath, csvs[0].csv, 'utf8')
        return { ok: true, path: target.filePath }
      }
      // The dialog only asked about the name picked, so files named after it never replace anything.
      const stem = target.filePath.replace(/\.csv$/i, '')
      const paths = csvs.map(({ device }, i) => {
        const same = csvs.slice(0, i).filter(c => c.device === device).length
        return `${stem} - ${device}${same ? ` ${same + 1}` : ''}.csv`
      })
      const taken = paths.find(p => existsSync(p))
      if (taken) return { ok: false, error: `${basename(taken)} already exists` }
      await Promise.all(paths.map((p, i) => writeFile(p, csvs[i].csv, { encoding: 'utf8', flag: 'wx' })))
      return { ok: true, path: paths[0] }
    } catch (err) {
      return { ok: false, error: `Couldn't save: ${(err as Error).message}` }
    }
  })

  ipcMain.handle(IPC.libraryShowFolder, async () => {
    await mkdir(library.dir, { recursive: true })
    await shell.openPath(library.dir)
  })

  // ── Layouts ────────────────────────────────────────────────────────────────

  // Read fresh each time, so reloading the window shows what was last saved.
  ipcMain.on(IPC.layoutsLoad, e => {
    e.returnValue = layouts.load() satisfies LayoutsLoadResult
  })

  ipcMain.handle(IPC.layoutsSave, (_e, pages: unknown): LayoutsSaveResult => {
    try {
      layouts.save(pages)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })

  ipcMain.handle(IPC.layoutsExport, async (_e, pages: unknown, name: unknown): Promise<SaveFileResult> => {
    if (!Array.isArray(pages)) return { ok: false, error: 'Invalid pages' }
    const options: Electron.SaveDialogOptions = {
      title: 'Export pages',
      defaultPath: join(app.getPath('downloads'), `${fileStem(name)}.json`),
      filters: [{ name: 'Layouts', extensions: ['json'] }],
    }
    const win = window()
    const target = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (target.canceled || !target.filePath) return { ok: false }
    try {
      writeLayoutFile(target.filePath, pages)
      return { ok: true, path: target.filePath }
    } catch (err) {
      return { ok: false, error: `Couldn't save: ${(err as Error).message}` }
    }
  })

  ipcMain.handle(IPC.layoutsImport, async (): Promise<LayoutsImportResult> => {
    const options: Electron.OpenDialogOptions = {
      title: 'Import pages',
      defaultPath: app.getPath('downloads'),
      properties: ['openFile'],
      filters: [{ name: 'Layouts', extensions: ['json'] }],
    }
    const win = window()
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const file = picked.filePaths[0]
    if (picked.canceled || !file) return { ok: false }
    try {
      return { ok: true, pages: readLayoutFile(file), file: basename(file) }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })

  // ── Maps ───────────────────────────────────────────────────────────────────

  ipcMain.handle(IPC.mapsList, () => maps.list())

  ipcMain.handle(IPC.mapsImport, async (): Promise<MapImportResult> => {
    const options: Electron.OpenDialogOptions = {
      title: 'Import a map',
      defaultPath: app.getPath('downloads'),
      properties: ['openFile'],
      filters: [{ name: 'Protomaps maps', extensions: [MAP_EXTENSION.slice(1)] }],
    }
    const win = window()
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const file = picked.filePaths[0]
    if (picked.canceled || !file) return { ok: false }
    try {
      return { ok: true, file: await maps.import(file) }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })

  ipcMain.handle(IPC.mapsRemove, async (_e, file: unknown): Promise<MapRemoveResult> => {
    try {
      await maps.remove(String(file))
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })

  ipcMain.handle(IPC.mapsMeasure, (_e, area: unknown): Promise<MapMeasureResult> | MapMeasureResult =>
    isMapArea(area) ? downloads.measure(area) : { ok: false, error: 'Invalid area' },
  )
  ipcMain.handle(IPC.mapsDownload, (_e, name: unknown, area: unknown): MapDownloadResult =>
    typeof name === 'string' && isMapArea(area) ? downloads.start(name, area) : { ok: false, error: 'Invalid area' },
  )
  ipcMain.handle(IPC.mapsCancel, () => downloads.cancel())
  ipcMain.handle(IPC.mapsGetDownload, () => downloads.state)

  ipcMain.handle(IPC.mapsViewedSize, async () => {
    const sizes = await Promise.all(viewedMapDirs.map(folderSize))
    return sizes.reduce((a, b) => a + b, 0)
  })
  ipcMain.handle(IPC.mapsClearViewed, async (): Promise<MapRemoveResult> => {
    try {
      await Promise.all(viewedMapDirs.map(deleteFolder))
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })

  // ── Replay ─────────────────────────────────────────────────────────────────

  function load(file: string): ReplayLoadResult {
    if (flights.active) return { ok: false, error: 'End the flight first' }
    try {
      replay.load(loadRecording(file))
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  ipcMain.handle(IPC.replayOpenFile, async (): Promise<ReplayLoadResult> => {
    if (flights.active) return { ok: false, error: 'End the flight first' }
    const options: Electron.OpenDialogOptions = {
      title: 'Open a recording',
      defaultPath: library.dir,
      properties: ['openFile'],
      filters: [{ name: 'Flight recordings', extensions: [RECORDING_EXTENSION.slice(1)] }],
    }
    const win = window()
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return { ok: false }
    return load(picked.filePaths[0])
  })

  ipcMain.handle(IPC.replayOpenRecording, (_e, file: unknown): ReplayLoadResult => {
    const path = libraryPath(file)
    if (!path) return { ok: false, error: NOT_IN_LIBRARY }
    return load(path)
  })
  ipcMain.handle(IPC.replayPlay, () => replay.play())
  ipcMain.handle(IPC.replayPause, () => replay.pause())
  ipcMain.handle(IPC.replaySeek, (_e, position: unknown) => {
    if (typeof position === 'number') replay.seek(Math.round(position))
  })
  ipcMain.handle(IPC.replaySpeed, (_e, speed: unknown) => {
    if (typeof speed === 'number') replay.setSpeed(speed)
  })
  ipcMain.handle(IPC.replayClose, () => replay.close())
  ipcMain.handle(IPC.replayGetState, () => replay.state())
}
