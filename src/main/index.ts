import { app, dialog, powerSaveBlocker, session, BrowserWindow } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { IPC, type FlightState, type MapDownload, type ReplayState, type TelemetryEvent } from '@shared/ipc'
import { receiveTimestamp } from '@shared/time'
import { DeviceConnections } from './devices/DeviceConnections'
import { FlightService, UnsavedError } from './flight/FlightService'
import { KeepAwake } from './flight/keepAwake'
import { registerIpcHandlers } from './ipc'
import { LayoutStore } from './layouts/layoutFile'
import { limitPermissions, stayInApp } from './lockdown'
import { MapDownloads } from './maps/MapDownloads'
import { MapLibrary } from './maps/MapLibrary'
import { OnlineMap } from './maps/onlineMap'
import { handleMapRequests, registerMapScheme } from './maps/protocol'
import { RocketStore } from './rockets/RocketStore'
import { RecordingLibrary } from './replay/library'
import { ReplayService } from './replay/ReplayService'
import { moveUserData } from './userData'

// The user data folder is named after the package, maxq-groundstation, and holds the user's rockets,
// views and maps. Pinned first, so the app's name can't move it. It was called reperix-gs; one chosen
// with --user-data-dir is left alone.
const userData = app.getPath('userData')
const appData = app.getPath('appData')
app.setPath('userData', userData === join(appData, app.getName()) ? moveUserData(join(appData, 'reperix-gs'), userData) : userData)
app.setName('MaxQ Ground Station')

// Two copies would save over each other's setup, and only one can have a radio. Not in
// development, where a restart can begin before the last copy has gone.
if (!is.dev && !app.requestSingleInstanceLock()) app.exit()
app.on('second-instance', () => {
  if (mainWindow?.isMinimized()) mainWindow.restore()
  mainWindow?.focus()
})

registerMapScheme() // must happen before the app is ready
// Draws the map with the processor when graphics acceleration isn't available, as on
// some old laptops. Chromium calls it unsafe for untrusted pages; this app loads only its own.
app.commandLine.appendSwitch('enable-unsafe-swiftshader')

let mainWindow: BrowserWindow | null = null
let flights: FlightService | null = null
let connections: DeviceConnections | null = null
/** Set while the app is quitting, so closing the window after ending a flight finishes the quit. */
let quitting = false

function send(event: TelemetryEvent): void {
  mainWindow?.webContents.send(IPC.telemetry, event)
}

function sendReplayState(state: ReplayState): void {
  mainWindow?.webContents.send(IPC.replayState, state)
}

const awake = new KeepAwake(powerSaveBlocker)

function flightChanged(state: FlightState): void {
  awake.set(state.active !== null)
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
  await connections?.disconnectAll()
  flights?.end()
  if (quitting) app.quit()
  else win.close()
}

/** If the page crashes again within this long, reloading isn't helping. */
const CRASH_LOOP_MS = 5_000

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
  // The flight is recorded here, not in the page, so it carries on; reloading shows it again.
  let lastCrash = -Infinity
  win.webContents.on('render-process-gone', (_e, { reason }) => {
    if (reason === 'clean-exit' || Date.now() - lastCrash < CRASH_LOOP_MS) return
    lastCrash = Date.now()
    win.webContents.reload()
  })
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })
  stayInApp(win.webContents)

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
  const flightService = new FlightService({ dir, onChange: flightChanged })
  flights = flightService

  const radios = new DeviceConnections({
    onMessage(device, event) {
      try {
        const frame = flightService.record(device, receiveTimestamp(), event)
        if (frame) send({ type: 'frame', frame })
      } catch (err) {
        if (err instanceof UnsavedError && err.frame) send({ type: 'frame', frame: err.frame })
        throw err // so its link says that it isn't being saved
      }
    },
    onChange: links => mainWindow?.webContents.send(IPC.links, links),
  })
  connections = radios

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
    rockets: new RocketStore(join(app.getPath('userData'), 'rockets.json'), join(app.getPath('userData'), 'devices.json')),
    connections: radios,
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
  limitPermissions(session.defaultSession)
  handleMapRequests(maps, new OnlineMap(viewedTiles))
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on('window-all-closed', () => {
    replay.close()
    void radios.disconnectAll()
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => {
    replay.close()
    void radios.disconnectAll()
    // Normally ended already; if not, the flight stays resumable.
    flightService.close()
  })
})
