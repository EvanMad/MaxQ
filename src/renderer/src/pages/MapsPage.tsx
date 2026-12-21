import { useCallback, useEffect, useState } from 'react'
import { Download, Locate, Trash2, Upload, X } from 'lucide-react'
import type { MapDownload, MapMeasureResult, SavedMap } from '@shared/ipc'
import { areaBounds, contains, MAX_RADIUS_KM, type MapArea } from '@shared/mapArea'
import { Combobox } from '@/components/ui/Combobox'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
import { formatCoordinates, parseCoordinates } from '@/lib/coordinates'
import { currentLocation } from '@/lib/location'
import { cn } from '@/lib/utils'
import { useMapDownload } from '@/state/mapDownload'

const RADII_KM = [5, 10, 20, 50, 100]
const DEFAULT_RADIUS_KM = 20
/** The most detailed zoom of the world map. */
const FULL_DETAIL = 15
/** Wait for typing to stop before asking how big an area is. */
const MEASURE_DELAY_MS = 500

const heading = 'mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground'
const card = 'rounded-lg border border-border bg-card'
const field = 'w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring'
const outlineButton =
  'inline-flex shrink-0 items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

const mapName = (file: string) => file.replace(/\.pmtiles$/, '')

/** Kilometres, kept within what can be downloaded. */
function parseRadius(text: string): string | null {
  const match = /^(\d+(?:\.\d+)?)\s*(?:km)?$/i.exec(text)
  return match && String(Math.min(Math.max(Number(match[1]), 1), MAX_RADIUS_KM))
}

function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e5) return `${(bytes / 1e6).toFixed(1)} MB`
  return bytes === 0 ? '0 MB' : 'under 0.1 MB'
}

/** Offline maps: download an area, and see and delete what is stored on this computer. */
export default function MapsPage() {
  const download = useMapDownload()
  const [maps, setMaps] = useState<SavedMap[]>([])
  const [viewedBytes, setViewedBytes] = useState(0)

  const refresh = useCallback(() => {
    void window.api.maps.list().then(setMaps)
    void window.api.maps.viewedSize().then(setViewedBytes)
  }, [])
  // Again whenever a download ends.
  useEffect(refresh, [refresh, download.status])

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-10 px-8 py-10">
        <h1 className="text-xl font-semibold tracking-tight">Offline maps</h1>
        <DownloadArea maps={maps} download={download} />
        <SavedMaps maps={maps} refresh={refresh} />
        <Storage maps={maps} viewedBytes={viewedBytes} busy={download.status === 'running'} refresh={refresh} />
      </div>
    </div>
  )
}

/** How big the area would be; null while finding out. */
function useMeasure(area: MapArea | null): MapMeasureResult | null {
  const [measured, setMeasured] = useState<{ key: string; result: MapMeasureResult } | null>(null)
  const key = area && JSON.stringify(area)

  useEffect(() => {
    if (!key) return
    let current = true
    const timer = setTimeout(async () => {
      const result = await window.api.maps.measure(JSON.parse(key))
      if (current) setMeasured({ key, result })
    }, MEASURE_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [key])

  return measured?.key === key ? measured.result : null
}

function DownloadArea({ maps, download }: { maps: readonly SavedMap[]; download: MapDownload }) {
  const [place, setPlace] = useState('')
  const [radiusKm, setRadiusKm] = useState(DEFAULT_RADIUS_KM)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)

  const center = parseCoordinates(place)
  const area = center && { ...center, radiusKm }
  const running = download.status === 'running'
  const size = useMeasure(running ? null : area)
  const bounds = area && areaBounds(area)
  const covering = bounds && maps.find(m => m.bounds && m.maxZoom !== null && m.maxZoom >= FULL_DETAIL && contains(m.bounds, bounds))

  async function start() {
    if (!area) return
    const res = await window.api.maps.download(name.trim() || formatCoordinates(area), area)
    setError(res.ok ? null : res.error)
  }

  async function fillMyLocation() {
    setLocating(true)
    setError(null)
    try {
      setPlace(formatCoordinates(await currentLocation()))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLocating(false)
    }
  }

  function status(): { text: string; bad?: boolean } {
    if (error) return { text: error, bad: true }
    if (place.trim() && !area) return { text: 'Enter latitude, then longitude, in degrees', bad: true }
    if (covering) return { text: `Already saved in “${mapName(covering.file)}”` }
    if (area) {
      if (!size) return { text: 'Checking size…' }
      return size.ok ? { text: `${formatSize(size.bytes)} to download` } : { text: size.error, bad: true }
    }
    if (download.status === 'done') return { text: `Saved “${mapName(download.file)}”` }
    if (download.status === 'failed') return { text: `“${download.name}” wasn’t saved. ${download.error}`, bad: true }
    return { text: '' }
  }
  const { text, bad } = status()

  // A finished download clears the form; one that failed or was cancelled leaves it to try again.
  useEffect(() => {
    if (download.status !== 'done') return
    setPlace('')
    setName('')
  }, [download])

  return (
    <section>
      <h2 className={heading}>Download an area</h2>
      <div className={cn(card, 'space-y-4 px-4 py-4')}>
        <div>
          <label htmlFor="map-place" className="mb-1.5 block text-sm font-medium">Latitude, longitude</label>
          <div className="flex gap-2">
            <input
              id="map-place"
              value={place}
              onChange={e => {
                setPlace(e.target.value)
                setError(null)
              }}
              placeholder="58.605, -4.935"
              autoComplete="off"
              spellCheck={false}
              disabled={running}
              className={cn(field, 'font-mono')}
            />
            <button
              className={outlineButton}
              onClick={fillMyLocation}
              disabled={locating || running}
            >
              <Locate className={cn('h-4 w-4', locating && 'animate-pulse')} /> My location
            </button>
          </div>
        </div>
        <div className="flex gap-4">
          <div className="w-32 shrink-0">
            <label htmlFor="map-radius" className="mb-1.5 block text-sm font-medium">Radius</label>
            <Combobox
              id="map-radius"
              value={String(radiusKm)}
              options={RADII_KM.map(km => ({ value: String(km), label: `${km} km` }))}
              onChange={value => setRadiusKm(Number(value))}
              parse={parseRadius}
              format={value => `${value} km`}
              disabled={running}
            />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor="map-name" className="mb-1.5 block text-sm font-medium">Name</label>
            <input
              id="map-name"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Launch site"
              maxLength={60}
              autoComplete="off"
              disabled={running}
              className={field}
            />
          </div>
        </div>
        {running ? (
          <Progress download={download} />
        ) : (
          <div className="flex min-h-9 items-center justify-between gap-3">
            <p role="status" className={cn('min-w-0 text-sm', bad ? 'text-destructive' : 'text-muted-foreground')}>{text}</p>
            <button className={cn(buttonStyles.primary, 'shrink-0')} onClick={start} disabled={!area}>
              <Download className="h-4 w-4" /> Download
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

function Progress({ download }: { download: Extract<MapDownload, { status: 'running' }> }) {
  const { name, bytesDone, bytesTotal } = download
  const percent = bytesTotal ? Math.floor((bytesDone / bytesTotal) * 100) : 0
  return (
    <div className="flex min-h-9 items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="mb-1.5 flex justify-between gap-3 text-sm text-muted-foreground">
          <span className="truncate">Downloading “{name}”</span>
          <span className="shrink-0 font-mono text-xs">
            {bytesTotal === null ? 'Starting…' : `${formatSize(bytesDone)} of ${formatSize(bytesTotal)}`}
          </span>
        </p>
        <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      </div>
      <button className={outlineButton} onClick={() => void window.api.maps.cancelDownload()}>
        <X className="h-4 w-4" /> Cancel
      </button>
    </div>
  )
}

/** On one line, in columns that line up from map to map. */
function MapDetails({ map: { sizeBytes, area, error } }: { map: SavedMap }) {
  if (error) return <p className="mt-0.5 text-xs text-destructive">{error}</p>
  return (
    <p className="mt-0.5 flex whitespace-nowrap text-xs tabular-nums text-muted-foreground">
      <span className="w-20">{formatSize(sizeBytes)}</span>
      {area && (
        <>
          <span className="w-28">{area.radiusKm} km radius</span>
          <span>{formatCoordinates(area)}</span>
        </>
      )}
    </p>
  )
}

function SavedMaps({ maps, refresh }: { maps: readonly SavedMap[]; refresh: () => void }) {
  const [notice, setNotice] = useState<string | null>(null)
  const [removing, setRemoving] = useState<SavedMap | null>(null)

  async function importMap() {
    const res = await window.api.maps.import()
    if (res.ok) setNotice(`Added “${mapName(res.file)}”`)
    else if (res.error) setNotice(res.error)
    refresh()
  }

  async function remove(map: SavedMap) {
    setRemoving(null)
    const res = await window.api.maps.remove(map.file)
    setNotice(res.ok ? null : res.error)
    refresh()
  }

  return (
    <section>
      <h2 className={heading}>Saved maps</h2>
      <div className={cn(card, 'divide-y divide-border')}>
        {maps.map(map => (
          <div key={map.file} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" title={map.file}>{mapName(map.file)}</p>
              <MapDetails map={map} />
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
            {notice ?? (maps.length === 0 ? 'None' : '')}
          </p>
          <button className={outlineButton} onClick={importMap}>
            <Upload className="h-4 w-4" /> Import…
          </button>
        </div>
      </div>
      <ConfirmDelete
        open={removing !== null}
        title={`Delete “${removing ? mapName(removing.file) : ''}”?`}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && void remove(removing)}
      />
    </section>
  )
}

function Storage({ maps, viewedBytes, busy, refresh }: {
  maps: readonly SavedMap[]
  viewedBytes: number
  /** A map is downloading. */
  busy: boolean
  refresh: () => void
}) {
  const [confirming, setConfirming] = useState<'viewed' | 'all' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const savedBytes = maps.reduce((total, m) => total + m.sizeBytes, 0)

  async function clear(what: 'viewed' | 'all') {
    setConfirming(null)
    const results = [await window.api.maps.clearViewed()]
    if (what === 'all') for (const map of maps) results.push(await window.api.maps.remove(map.file))
    const failed = results.find(r => !r.ok)
    setError(failed && !failed.ok ? failed.error : null)
    refresh()
  }

  const row = 'flex items-center justify-between gap-3 px-4 py-3'
  return (
    <section>
      <h2 className={heading}>Storage</h2>
      <div className={cn(card, 'divide-y divide-border')}>
        <div className={row}>
          <div>
            <p className="text-sm font-medium">Places you’ve looked at</p>
            <p className="text-xs text-muted-foreground">{formatSize(viewedBytes)}</p>
          </div>
          <button className={outlineButton} onClick={() => setConfirming('viewed')} disabled={viewedBytes === 0}>
            <Trash2 className="h-4 w-4" /> Clear
          </button>
        </div>
        <div className={row}>
          <div>
            <p className="text-sm font-medium">All maps</p>
            <p className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}>{error ?? formatSize(savedBytes + viewedBytes)}</p>
          </div>
          <button
            className={cn(outlineButton, 'text-destructive')}
            onClick={() => setConfirming('all')}
            disabled={busy || (maps.length === 0 && viewedBytes === 0)}
          >
            <Trash2 className="h-4 w-4" /> Delete all
          </button>
        </div>
      </div>
      <ConfirmDelete
        open={confirming !== null}
        title={confirming === 'all' ? 'Delete all maps?' : 'Clear places you’ve looked at?'}
        onClose={() => setConfirming(null)}
        onConfirm={() => confirming && void clear(confirming)}
      />
    </section>
  )
}

function ConfirmDelete({ open, title, onClose, onConfirm }: {
  open: boolean
  title: string
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <div className="flex justify-end gap-2">
        <button className={buttonStyles.outline} onClick={onClose}>Cancel</button>
        <button className={buttonStyles.destructive} onClick={onConfirm}>Delete</button>
      </div>
    </Dialog>
  )
}
