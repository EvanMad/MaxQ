import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type GseApi, type SerialEvent } from '@shared/ipc'

const api: GseApi = {
  listSerialPorts: () => ipcRenderer.invoke(IPC.listPorts),
  connect: (port, baud) => ipcRenderer.invoke(IPC.connect, port, baud),
  disconnect: () => ipcRenderer.invoke(IPC.disconnect),
  getFrames: limit => ipcRenderer.invoke(IPC.getFrames, limit),

  onSerialEvent: callback => {
    const handler = (_e: IpcRendererEvent, event: SerialEvent) => callback(event)
    ipcRenderer.on(IPC.serialEvent, handler)
    return () => ipcRenderer.off(IPC.serialEvent, handler)
  },
}

contextBridge.exposeInMainWorld('api', api)
