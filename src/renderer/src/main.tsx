import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { startTelemetry } from './state/telemetry'
import { startReplayState } from './state/replay'
import { startFlightState } from './state/flight'
import './assets/index.css'

startTelemetry()
startReplayState()
startFlightState()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
