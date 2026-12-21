import { useCallback, useEffect, useState } from 'react'
import { Download, Eye, EyeOff, Moon, Sun, RefreshCw, Upload } from 'lucide-react'
import { useTheme } from '@/context/ThemeContext'
import { BAUD_RATES, useSetting } from '@/lib/settings'
import { cn } from '@/lib/utils'
import { dashboards, pagesLoadProblem, usePages } from '@/pages/dashboard/store'

export default function SettingsPage() {
  const { theme, toggleTheme } = useTheme()
  const [port, setPort] = useSetting('serialPort')
  const [baud, setBaud] = useSetting('baudRate')
  const [ports, setPorts] = useState<string[]>(port ? [port] : [])
  const [scanning, setScanning] = useState(false)

  // The saved port stays in the list even while it is unplugged.
  const scanPorts = useCallback(async () => {
    setScanning(true)
    try {
      const found = await window.api.listSerialPorts()
      setPorts(port && !found.includes(port) ? [port, ...found] : found)
    } finally {
      setScanning(false)
    }
  }, [port])

  // Scan once on opening; the button scans again.
  useEffect(() => void scanPorts(), []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto max-w-lg px-8 py-10">
      <h1 className="mb-8 text-xl font-semibold tracking-tight">Settings</h1>

      <div className="space-y-8">
        {/* Appearance */}
        <section>
          <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Appearance
          </h2>
          <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
            <div>
              <p className="text-sm font-medium">Theme</p>
              <p className="text-xs text-muted-foreground">
                {theme === 'dark' ? 'Dark mode' : 'Light mode'}
              </p>
            </div>
            <button
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </section>

        {/* Radio */}
        <section>
          <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Radio
          </h2>
          <div className="space-y-3 rounded-lg border border-border bg-card px-4 py-4">
            {/* Port */}
            <div>
              <label className="mb-1.5 block text-sm font-medium">Port</label>
              <div className="flex gap-2">
                <select
                  value={port}
                  onChange={e => setPort(e.target.value)}
                  className={cn(
                    'flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm',
                    'focus:outline-none focus:ring-2 focus:ring-ring',
                    !port && 'text-muted-foreground'
                  )}
                >
                  {ports.length === 0 && (
                    <option value="" disabled>
                      No ports found
                    </option>
                  )}
                  {ports.length > 0 && <option value="">Select…</option>}
                  {ports.map(p => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <button
                  onClick={scanPorts}
                  disabled={scanning}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent disabled:opacity-50"
                  aria-label="Scan ports"
                  title="Scan"
                >
                  <RefreshCw className={cn('h-4 w-4', scanning && 'animate-spin')} />
                </button>
              </div>
            </div>

            {/* Baud rate */}
            <div>
              <label className="mb-1.5 block text-sm font-medium">Baud Rate</label>
              <select
                value={baud}
                onChange={e => setBaud(Number(e.target.value))}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {BAUD_RATES.map(r => (
                  <option key={r} value={r}>
                    {r.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <MapSettings />
        <PageSettings />
      </div>
    </div>
  )
}

function MapSettings() {
  const [apiKey, setApiKey] = useSetting('mapApiKey')
  const [visible, setVisible] = useState(false)

  return (
    <section>
      <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
        Map
      </h2>
      <div className="rounded-lg border border-border bg-card px-4 py-4">
        <label htmlFor="map-api-key" className="mb-1.5 block text-sm font-medium">CARTO API Key</label>
        <div className="flex gap-2">
          <input
            id="map-api-key"
            type={visible ? 'text' : 'password'}
            value={apiKey}
            onChange={e => setApiKey(e.target.value.trim())}
            placeholder="Paste your key"
            autoComplete="off"
            spellCheck={false}
            className="flex-1 rounded-md border border-input bg-background px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            onClick={() => setVisible(v => !v)}
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent"
            aria-label={visible ? 'Hide key' : 'Show key'}
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </section>
  )
}

const outlineButton =
  'inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

/** Pages to and from layout files, e.g. to back them up or share a layout. */
function PageSettings() {
  const pages = usePages()
  const [notice, setNotice] = useState<string | null>(pagesLoadProblem())

  async function exportAll() {
    const res = await dashboards.export()
    if (res.ok) setNotice(`Saved ${res.path.split(/[\\/]/).pop()}`)
    else if (res.error) setNotice(res.error)
  }

  async function importFile() {
    const res = await window.api.layouts.import()
    if (!res.ok) {
      if (res.error) setNotice(res.error)
      return
    }
    const n = dashboards.import(res.pages)
    setNotice(n === 0 ? `No pages in ${res.file}` : `Added ${n} page${n === 1 ? '' : 's'}`)
  }

  return (
    <section>
      <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
        Pages
      </h2>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <p className="min-w-0 truncate text-sm text-muted-foreground" title={notice ?? undefined}>
          {notice ?? `${pages.length} page${pages.length === 1 ? '' : 's'}`}
        </p>
        <div className="flex shrink-0 gap-2">
          <button className={outlineButton} onClick={importFile}>
            <Upload className="h-4 w-4" /> Import…
          </button>
          <button className={outlineButton} onClick={exportAll} disabled={pages.length === 0}>
            <Download className="h-4 w-4" /> Export…
          </button>
        </div>
      </div>
    </section>
  )
}
