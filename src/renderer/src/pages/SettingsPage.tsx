import { useCallback, useEffect, useState } from 'react'
import { Download, Moon, Sun, RefreshCw, Trash2, Upload } from 'lucide-react'
import type { SavedMap } from '@shared/ipc'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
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

const outlineButton =
  'inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

const mapName = (file: string) => file.replace(/\.pmtiles$/, '')
const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`

function mapDetails({ sizeBytes, dataDate, error }: SavedMap): string {
  if (error) return error
  const month = dataDate && new Date(dataDate).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  return month ? `${megabytes(sizeBytes)} · map data from ${month}` : megabytes(sizeBytes)
}

/** Maps saved for use without internet. */
function MapSettings() {
  const [maps, setMaps] = useState<SavedMap[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [removing, setRemoving] = useState<SavedMap | null>(null)

  const refresh = useCallback(() => void window.api.maps.list().then(setMaps), [])
  useEffect(refresh, [refresh])

  async function importMap() {
    const res = await window.api.maps.import()
    if (res.ok) setNotice(`Added ${mapName(res.file)}`)
    else if (res.error) setNotice(res.error)
    refresh()
  }

  async function removeMap(map: SavedMap) {
    setRemoving(null)
    const res = await window.api.maps.remove(map.file)
    setNotice(res.ok ? null : res.error)
    refresh()
  }

  return (
    <section>
      <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
        Offline maps
      </h2>
      <div className="divide-y divide-border rounded-lg border border-border bg-card">
        {maps.map(map => (
          <div key={map.file} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" title={map.file}>{mapName(map.file)}</p>
              <p className={cn('text-xs', map.error ? 'text-destructive' : 'text-muted-foreground')}>{mapDetails(map)}</p>
            </div>
            <button
              onClick={() => setRemoving(map)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent"
              aria-label={`Delete ${mapName(map.file)}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <p className="min-w-0 text-sm text-muted-foreground">
            {notice ?? (maps.length === 0 ? 'None yet. Import a .pmtiles file to use it without internet.' : '')}
          </p>
          <button className={cn(outlineButton, 'shrink-0')} onClick={importMap}>
            <Upload className="h-4 w-4" /> Import…
          </button>
        </div>
      </div>
      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Delete “${removing ? mapName(removing.file) : ''}”?`}
        description="The map won't be available offline."
      >
        <div className="flex justify-end gap-2">
          <button className={buttonStyles.outline} onClick={() => setRemoving(null)}>Cancel</button>
          <button className={buttonStyles.destructive} onClick={() => removing && removeMap(removing)}>Delete</button>
        </div>
      </Dialog>
    </section>
  )
}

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
