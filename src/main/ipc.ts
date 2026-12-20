import { ipcMain } from 'electron'
import { IPC, type ConnectResult } from '@shared/ipc'
import type { FrameStore } from './db'
import { SerialService } from './serial/SerialService'

const MAX_FRAMES_PER_REQUEST = 10_000

/** Answers the renderer's requests. Arguments come from the renderer, so check them. */
export function registerIpcHandlers(serial: SerialService, frames: FrameStore): void {
  ipcMain.handle(IPC.listPorts, () => SerialService.listPorts())

  ipcMain.handle(IPC.connect, (_e, port: unknown, baud: unknown): Promise<ConnectResult> | ConnectResult => {
    if (typeof port !== 'string' || typeof baud !== 'number' || !Number.isInteger(baud) || baud <= 0) {
      return { ok: false, error: 'Invalid port or baud rate' }
    }
    return serial.connect(port, baud)
  })

  ipcMain.handle(IPC.disconnect, () => serial.disconnect())

  ipcMain.handle(IPC.getFrames, (_e, limit: unknown) => {
    const n = typeof limit === 'number' && Number.isInteger(limit) ? limit : 0
    return frames.recent(Math.min(Math.max(n, 0), MAX_FRAMES_PER_REQUEST))
  })
}
