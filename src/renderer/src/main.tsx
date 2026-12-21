import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { startDevices } from './state/devices'
import { startTelemetry } from './state/telemetry'
import { startReplayState } from './state/replay'
import { startFlightState } from './state/flight'
import { startMapDownloadState } from './state/mapDownload'
import './assets/index.css'

startTelemetry()
startReplayState()
startFlightState()
startMapDownloadState()
startDevices()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
