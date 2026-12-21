import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { readSetting } from '@/lib/settings'
import { useFlight } from '@/state/flight'

interface ConnectionCtx {
  connected: boolean
  status: string
  /** Connects to the radio in Settings; resolves to whether it worked. */
  connect: () => Promise<boolean>
  disconnect: () => Promise<void>
  toggle: () => Promise<void>
}

const Ctx = createContext<ConnectionCtx | null>(null)

/** The radio link. It can only be up during a flight; main enforces that. */
export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false)
  const [status, setStatus] = useState('Disconnected')
  const busy = useRef(false)
  const flight = useFlight()

  useEffect(() => {
    if (!window.api) return
    return window.api.onTelemetry(event => {
      switch (event.type) {
        case 'status':
          setStatus(event.token)
          break
        case 'error':
          setStatus(`Error: ${event.message}`)
          setConnected(false)
          break
        case 'closed':
          setStatus('Disconnected')
          setConnected(false)
          break
      }
    })
  }, [])

  // Ending a flight disconnects the radio in main.
  useEffect(() => {
    if (flight) return
    setConnected(false)
    setStatus('Disconnected')
  }, [flight])

  const disconnect = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      await window.api.disconnect()
      setConnected(false)
      setStatus('Disconnected')
    } finally {
      busy.current = false
    }
  }, [])

  const connect = useCallback(async () => {
    if (busy.current) return false // a click while connecting or disconnecting
    busy.current = true
    try {
      const port = readSetting('serialPort')
      const baud = readSetting('baudRate')
      if (!port) {
        setStatus('No radio port — choose one in Settings')
        return false
      }
      setStatus(`Connecting to ${port}…`)
      const res = await window.api.connect(port, baud)
      if (res.ok) {
        setConnected(true)
        setStatus(`${port.split('/').pop() ?? port} @ ${baud.toLocaleString()}`)
      } else {
        setStatus(`Connection failed: ${res.error}`)
      }
      return res.ok
    } finally {
      busy.current = false
    }
  }, [])

  const toggle = useCallback(async () => {
    if (connected) await disconnect()
    else await connect()
  }, [connected, connect, disconnect])

  const value = useMemo(
    () => ({ connected, status, connect, disconnect, toggle }),
    [connected, status, connect, disconnect, toggle],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useConnection(): ConnectionCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useConnection must be used inside ConnectionProvider')
  return ctx
}
