import { BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC, type ConnectResult, type ReplayLoadResult } from '@shared/ipc'
import type { FrameStore } from './db'
import { loadRecording } from './replay/recording'
import type { ReplayService } from './replay/ReplayService'
import { SerialService } from './serial/SerialService'

const MAX_FRAMES_PER_REQUEST = 10_000

export interface IpcDeps {
  serial: SerialService
  frames: FrameStore
  replay: ReplayService
  /** The flight log's path, for replaying it. */
  logPath: string
  /** Where the file dialog opens. */
  recordingsDir: string
  window(): BrowserWindow | null
}

/**
 * Answers the renderer's requests. Arguments come from the renderer, so check
 * them. Live radio and replay feed the same screens, so only one runs at a time.
 */
export function registerIpcHandlers({ serial, frames, replay, logPath, recordingsDir, window }: IpcDeps): void {
  ipcMain.handle(IPC.listPorts, () => SerialService.listPorts())

  ipcMain.handle(IPC.connect, (_e, port: unknown, baud: unknown): Promise<ConnectResult> | ConnectResult => {
    if (typeof port !== 'string' || typeof baud !== 'number' || !Number.isInteger(baud) || baud <= 0) {
      return { ok: false, error: 'Invalid port or baud rate' }
    }
    if (replay.active) return { ok: false, error: 'Close the replay first' }
    return serial.connect(port, baud)
  })

  ipcMain.handle(IPC.disconnect, () => serial.disconnect())

  ipcMain.handle(IPC.getFrames, (_e, limit: unknown) => {
    const n = typeof limit === 'number' && Number.isInteger(limit) ? limit : 0
    return frames.recent(Math.min(Math.max(n, 0), MAX_FRAMES_PER_REQUEST))
  })

  // ── Replay ─────────────────────────────────────────────────────────────────

  function load(file: string): ReplayLoadResult {
    if (serial.connected) return { ok: false, error: 'Disconnect from the radio first' }
    try {
      replay.load(loadRecording(file))
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  ipcMain.handle(IPC.replayOpenFile, async (): Promise<ReplayLoadResult> => {
    if (serial.connected) return { ok: false, error: 'Disconnect from the radio first' }
    const options: Electron.OpenDialogOptions = {
      title: 'Open a recording',
      defaultPath: recordingsDir,
      properties: ['openFile'],
      filters: [
        { name: 'Recordings', extensions: ['db', 'sqlite', 'csv'] },
        { name: 'All files', extensions: ['*'] },
      ],
    }
    const win = window()
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return { ok: false }
    return load(picked.filePaths[0])
  })

  ipcMain.handle(IPC.replayOpenLog, () => load(logPath))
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
