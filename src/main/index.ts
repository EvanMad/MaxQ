import { app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { mkdirSync } from 'fs'
import { is } from '@electron-toolkit/utils'
import { IPC, type ReplayState, type TelemetryEvent } from '@shared/ipc'
import { FrameStore } from './db'
import { registerIpcHandlers } from './ipc'
import { ReplayService } from './replay/ReplayService'
import { SerialService } from './serial/SerialService'
import { handleTileRequests, registerTileScheme } from './tiles'

registerTileScheme() // must happen before the app is ready

let mainWindow: BrowserWindow | null = null

function send(event: TelemetryEvent): void {
  mainWindow?.webContents.send(IPC.telemetry, event)
}

function sendReplayState(state: ReplayState): void {
  mainWindow?.webContents.send(IPC.replayState, state)
}

/** data/ in the project: recordings, and the frame log in development. */
const projectDataDir = (): string => join(process.cwd(), 'data')

/**
 * In development the database is data/packets.db in the project, where the
 * Python scripts expect it. A packaged app has no meaningful working
 * directory, so it uses its user-data folder instead.
 */
function databasePath(): string {
  const dir = is.dev ? projectDataDir() : app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  return join(dir, 'packets.db')
}

/** Receive time as stored in the database: UTC `HH:MM:SS.mmm`. */
function receiveTimestamp(): string {
  return new Date().toISOString().slice(11, 23)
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

app.whenReady().then(() => {
  const logPath = databasePath()
  const frames = new FrameStore(logPath)

  const serial = new SerialService({
    onFrame(hex, rssi, snr) {
      try {
        send({ type: 'frame', frame: frames.insert(receiveTimestamp(), hex, rssi, snr) })
      } catch (err) {
        send({ type: 'error', message: `Could not save frame: ${(err as Error).message}` })
      }
    },
    onStatus: token => send({ type: 'status', token }),
    onError: message => send({ type: 'error', message }),
    onUnexpectedClose: () => send({ type: 'closed' }),
  })

  // Replayed frames go to the screen only, never into the flight log.
  const replay = new ReplayService({
    frame: frame => send({ type: 'frame', frame }),
    reset: rows => send({ type: 'reset', frames: rows }),
    state: sendReplayState,
  })

  registerIpcHandlers({
    serial,
    frames,
    replay,
    logPath,
    recordingsDir: is.dev ? projectDataDir() : app.getPath('documents'),
    window: () => mainWindow,
  })
  handleTileRequests(join(app.getPath('userData'), 'tile-cache'))
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on('window-all-closed', () => {
    replay.close()
    void serial.disconnect()
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => {
    replay.close()
    void serial.disconnect()
    frames.close()
  })
})
