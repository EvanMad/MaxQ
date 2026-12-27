import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Link } from '@shared/device'
import { IPC, type FlightState, type GseApi, type MapDownload, type ReplayState, type TelemetryEvent } from '@shared/ipc'

/** Listens on a channel main pushes to; returns the unsubscribe function. */
function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => callback(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.off(channel, handler)
}

const api: GseApi = {
  listSerialPorts: () => ipcRenderer.invoke(IPC.listPorts),
  rockets: {
    get: () => ipcRenderer.invoke(IPC.rocketsGet),
    save: rockets => ipcRenderer.invoke(IPC.rocketsSave, rockets),
  },
  devices: {
    connect: id => ipcRenderer.invoke(IPC.connect, id),
    disconnect: id => ipcRenderer.invoke(IPC.disconnect, id),
    arm: id => ipcRenderer.invoke(IPC.arm, id),
    getLinks: () => ipcRenderer.invoke(IPC.linksGet),
    onLinks: callback => subscribe<Link[]>(IPC.links, callback),
  },
  getFrames: limit => ipcRenderer.invoke(IPC.getFrames, limit),

  onTelemetry: callback => subscribe<TelemetryEvent>(IPC.telemetry, callback),

  flight: {
    start: flight => ipcRenderer.invoke(IPC.flightStart, flight),
    end: () => ipcRenderer.invoke(IPC.flightEnd),
    resume: file => ipcRenderer.invoke(IPC.flightResume, file),
    getState: () => ipcRenderer.invoke(IPC.flightGetState),
    onState: callback => subscribe<FlightState>(IPC.flightState, callback),
  },

  layouts: {
    load: () => ipcRenderer.sendSync(IPC.layoutsLoad),
    save: pages => ipcRenderer.invoke(IPC.layoutsSave, pages),
    export: (pages, name) => ipcRenderer.invoke(IPC.layoutsExport, pages, name),
    import: () => ipcRenderer.invoke(IPC.layoutsImport),
  },

  library: {
    list: () => ipcRenderer.invoke(IPC.libraryList),
    exportCsv: file => ipcRenderer.invoke(IPC.libraryExportCsv, file),
    showFolder: () => ipcRenderer.invoke(IPC.libraryShowFolder),
  },

  maps: {
    list: () => ipcRenderer.invoke(IPC.mapsList),
    import: () => ipcRenderer.invoke(IPC.mapsImport),
    remove: file => ipcRenderer.invoke(IPC.mapsRemove, file),
    measure: area => ipcRenderer.invoke(IPC.mapsMeasure, area),
    download: (name, area) => ipcRenderer.invoke(IPC.mapsDownload, name, area),
    cancelDownload: () => ipcRenderer.invoke(IPC.mapsCancel),
    getDownload: () => ipcRenderer.invoke(IPC.mapsGetDownload),
    onDownload: callback => subscribe<MapDownload>(IPC.mapsDownloadState, callback),
    viewedSize: () => ipcRenderer.invoke(IPC.mapsViewedSize),
    clearViewed: () => ipcRenderer.invoke(IPC.mapsClearViewed),
  },

  replay: {
    openFile: () => ipcRenderer.invoke(IPC.replayOpenFile),
    openRecording: file => ipcRenderer.invoke(IPC.replayOpenRecording, file),
    play: () => ipcRenderer.invoke(IPC.replayPlay),
    pause: () => ipcRenderer.invoke(IPC.replayPause),
    seek: position => ipcRenderer.invoke(IPC.replaySeek, position),
    seekTime: ms => ipcRenderer.invoke(IPC.replaySeekTime, ms),
    getTimeline: () => ipcRenderer.invoke(IPC.replayTimeline),
    setSpeed: speed => ipcRenderer.invoke(IPC.replaySpeed, speed),
    close: () => ipcRenderer.invoke(IPC.replayClose),
    getState: () => ipcRenderer.invoke(IPC.replayGetState),
    onState: callback => subscribe<ReplayState>(IPC.replayState, callback),
  },
}

contextBridge.exposeInMainWorld('api', api)
