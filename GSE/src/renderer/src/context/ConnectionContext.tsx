import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { readSetting } from '@/lib/settings'

interface ConnectionCtx {
  connected: boolean
  status: string
  toggle: () => Promise<void>
}

const Ctx = createContext<ConnectionCtx | null>(null)

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false)
  const [status, setStatus] = useState('Disconnected')
  const busy = useRef(false)

  useEffect(() => {
    if (!window.api) return
    return window.api.onSerialEvent(event => {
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

  const toggle = useCallback(async () => {
    if (busy.current) return // a click while connecting or disconnecting
    busy.current = true
    try {
      if (connected) {
        await window.api.disconnect()
        setConnected(false)
        setStatus('Disconnected')
        return
      }

      const port = readSetting('serialPort')
      const baud = readSetting('baudRate')
      if (!port) {
        setStatus('No port — check Settings')
        return
      }
      setStatus(`Connecting to ${port}…`)
      const res = await window.api.connect(port, baud)
      if (res.ok) {
        setConnected(true)
        setStatus(`${port.split('/').pop() ?? port} @ ${baud.toLocaleString()}`)
      } else {
        setStatus(`Connection failed: ${res.error}`)
      }
    } finally {
      busy.current = false
    }
  }, [connected])

  const value = useMemo(() => ({ connected, status, toggle }), [connected, status, toggle])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useConnection(): ConnectionCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useConnection must be used inside ConnectionProvider')
  return ctx
}
