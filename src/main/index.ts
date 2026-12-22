import { app, dialog, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { FIRST_DEVICE } from '@shared/device'
import { driverById } from '@shared/drivers'
import { IPC, type FlightState, type MapDownload, type ReplayState, type TelemetryEvent } from '@shared/ipc'
import { FlightService } from './flight/FlightService'
import { registerIpcHandlers } from './ipc'
import { LayoutStore } from './layouts/layoutFile'
import { MapDownloads } from './maps/MapDownloads'
import { MapLibrary } from './maps/MapLibrary'
import { OnlineMap } from './maps/onlineMap'
import { handleMapRequests, registerMapScheme } from './maps/protocol'
import { RecordingLibrary } from './replay/library'
import { ReplayService } from './replay/ReplayService'
import { SerialService } from './serial/SerialService'

registerMapScheme() // must happen before the app is ready
// Draws the map with the processor when graphics acceleration isn't available, as on
// some old laptops. Chromium calls it unsafe for untrusted pages; this app loads only its own.
app.commandLine.appendSwitch('enable-unsafe-swiftshader')

let mainWindow: BrowserWindow | null = null
let flights: FlightService | null = null
let serial: SerialService | null = null
/** Set while the app is quitting, so closing the window after ending a flight finishes the quit. */
let quitting = false

function send(event: TelemetryEvent): void {
  mainWindow?.webContents.send(IPC.telemetry, event)
}

function sendReplayState(state: ReplayState): void {
  mainWindow?.webContents.send(IPC.replayState, state)
}

function sendFlightState(state: FlightState): void {
  mainWindow?.webContents.send(IPC.flightState, state)
}

function sendMapDownload(state: MapDownload): void {
  mainWindow?.webContents.send(IPC.mapsDownloadState, state)
}

/**
 * Where flights are recorded and recordings are listed: data/ in the project
 * during development, where the Python scripts look; the app's own data folder
 * when packaged. Not Documents: macOS asks before an app may use it, and iCloud
 * or OneDrive may sync it while a flight is being written.
 */
function recordingsDir(): string {
  return is.dev ? join(process.cwd(), 'data') : join(app.getPath('userData'), 'recordings')
}

/** Receive time as stored in the database: UTC `HH:MM:SS.mmm`. */
function receiveTimestamp(): string {
  return new Date().toISOString().slice(11, 23)
}

/** Closing the window mid-flight asks first, and ends the flight properly if confirmed. */
async function confirmCloseDuringFlight(win: BrowserWindow): Promise<void> {
  const flight = flights?.active
  if (!flight) return
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message: `End “${flight.name}” and quit?`,
    buttons: ['End Flight and Quit', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  })
  if (response !== 0) {
    quitting = false
    return
  }
  await serial?.disconnect()
  flights?.end()
  if (quitting) app.quit()
  else win.close()
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false, // an ES-module preload cannot run sandboxed
    },
  })
  mainWindow = win

  win.on('ready-to-show', () => win.show())
  win.on('close', e => {
    if (!flights?.active) return
    e.preventDefault()
    void confirmCloseDuringFlight(win)
  })
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })
  win.webContents.setWindowOpenHandler(details => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.webContents.openDevTools()
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.on('before-quit', () => {
  quitting = true
})

app.whenReady().then(() => {
  const dir = recordingsDir()
  const flightService = new FlightService({ dir, onChange: sendFlightState })
  flights = flightService

  const serialService = new SerialService(driverById(FIRST_DEVICE.driver)!, {
    onMessage(event) {
      try {
        const frame = flightService.record(FIRST_DEVICE.id, receiveTimestamp(), event)
        if (frame) send({ type: 'frame', frame })
      } catch (err) {
        send({ type: 'error', message: `Could not save frame: ${(err as Error).message}` })
      }
      if (event.kind === 'status') send({ type: 'status', token: event.token })
    },
    onError: message => send({ type: 'error', message }),
    onUnexpectedClose: () => send({ type: 'closed' }),
  })
  serial = serialService

  // Replayed frames go to the screen only, never into a flight.
  const replay = new ReplayService({
    frame: frame => send({ type: 'frame', frame }),
    reset: contents => send({ type: 'reset', ...(contents ?? { frames: null }) }),
    state: sendReplayState,
  })

  const maps = new MapLibrary(join(app.getPath('userData'), 'maps'))
  void maps.cleanUp()
  const viewedTiles = join(app.getPath('userData'), 'map-cache')
  registerIpcHandlers({
    serial: serialService,
    flights: flightService,
    replay,
    // The flight being recorded is left out of the library until it ends.
    library: new RecordingLibrary(dir, () => [flightService.activePath]),
    layouts: new LayoutStore(join(app.getPath('userData'), 'layouts.json')),
    maps,
    downloads: new MapDownloads(maps, sendMapDownload),
    // Versions before Protomaps kept theirs in tile-cache, which nothing reads now.
    viewedMapDirs: [viewedTiles, join(app.getPath('userData'), 'tile-cache')],
    telemetry: send,
    window: () => mainWindow,
  })
  handleMapRequests(maps, new OnlineMap(viewedTiles))
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on('window-all-closed', () => {
    replay.close()
    void serialService.disconnect()
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => {
    replay.close()
    void serialService.disconnect()
    // Normally ended already; if not, the flight stays resumable.
    flightService.close()
  })
})
