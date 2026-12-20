import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type GseApi, type ReplayState, type TelemetryEvent } from '@shared/ipc'

/** Listens on a channel main pushes to; returns the unsubscribe function. */
function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => callback(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.off(channel, handler)
}

const api: GseApi = {
  listSerialPorts: () => ipcRenderer.invoke(IPC.listPorts),
  connect: (port, baud) => ipcRenderer.invoke(IPC.connect, port, baud),
  disconnect: () => ipcRenderer.invoke(IPC.disconnect),
  getFrames: limit => ipcRenderer.invoke(IPC.getFrames, limit),

  onTelemetry: callback => subscribe<TelemetryEvent>(IPC.telemetry, callback),

  replay: {
    openFile: () => ipcRenderer.invoke(IPC.replayOpenFile),
    openLog: () => ipcRenderer.invoke(IPC.replayOpenLog),
    play: () => ipcRenderer.invoke(IPC.replayPlay),
    pause: () => ipcRenderer.invoke(IPC.replayPause),
    seek: position => ipcRenderer.invoke(IPC.replaySeek, position),
    setSpeed: speed => ipcRenderer.invoke(IPC.replaySpeed, speed),
    close: () => ipcRenderer.invoke(IPC.replayClose),
    getState: () => ipcRenderer.invoke(IPC.replayGetState),
    onState: callback => subscribe<ReplayState>(IPC.replayState, callback),
  },
}

contextBridge.exposeInMainWorld('api', api)
