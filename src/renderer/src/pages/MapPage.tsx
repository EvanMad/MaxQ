import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Crosshair, Locate } from 'lucide-react'
import { SectionLabel } from '@/components/ui/Panel'
import { useFrames, type ParsedFrame } from '@/state/telemetry'
import { readSetting } from '@/lib/settings'
import { cn } from '@/lib/utils'

const COLOR = '#60a5fa'
const MIN_PINGS = 1
const MAX_PINGS = 100
const DEFAULT_PINGS = 5
const INITIAL_VIEW = { center: [51.5, -0.09] as L.LatLngTuple, zoom: 16 }
/** Served by the main process from its offline tile cache (src/main/tiles.ts). */
const TILE_URL = 'tiles://tiles/{z}/{x}/{y}.png'
/** Wording required by CARTO's basemap terms. */
const ATTRIBUTION = '© OpenStreetMap contributors, © CARTO'
/** Shown for tiles that are neither cached nor reachable. */
const BLANK_TILE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

/** The main process passes the CARTO key on to the tile server. */
function tileUrl(apiKey: string): string {
  return apiKey ? `${TILE_URL}?key=${encodeURIComponent(apiKey)}` : TILE_URL
}

function hasGps(f: ParsedFrame): boolean {
  return f.packet.gpsLat !== 0 || f.packet.gpsLng !== 0
}

function position(f: ParsedFrame): L.LatLngTuple {
  return [f.packet.gpsLat, f.packet.gpsLng]
}

function tooltipHtml(f: ParsedFrame): string {
  const p = f.packet
  return `<div style="font-family:monospace;font-size:11px;line-height:1.5">
    <b>${f.timestamp}</b><br/>
    ${p.gpsLat.toFixed(6)}, ${p.gpsLng.toFixed(6)}<br/>
    Alt ${p.altitude} m · ${p.gpsSats} sats
  </div>`
}

/** Draws the trail, newest first: the newest ping largest, older ones fading out. */
function drawPings(layer: L.LayerGroup, shown: readonly ParsedFrame[]): void {
  layer.clearLayers()
  if (shown.length === 0) return

  L.polyline(shown.map(position), { color: COLOR, weight: 1.5, opacity: 0.35 }).addTo(layer)

  shown.forEach((f, i) => {
    const t = shown.length === 1 ? 1 : 1 - (i / (shown.length - 1)) * 0.8
    L.circleMarker(position(f), {
      radius: i === 0 ? 7 : 4,
      color: COLOR,
      fillColor: COLOR,
      fillOpacity: t * 0.85,
      opacity: t,
      weight: i === 0 ? 2 : 1,
    })
      .bindTooltip(tooltipHtml(f), { sticky: true, opacity: 0.9 })
      .addTo(layer)
  })

  // Ring around the newest ping
  L.circleMarker(position(shown[0]), {
    radius: 14, color: COLOR, fillColor: 'transparent', fillOpacity: 0, opacity: 0.25, weight: 1.5,
  }).addTo(layer)
}

export default function MapPage() {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const pingLayerRef = useRef<L.LayerGroup | null>(null)

  const frames = useFrames()
  const [pingCount, setPingCount] = useState(DEFAULT_PINGS)
  const [autoSnap, setAutoSnap] = useState(true)

  const gpsFrames = useMemo(() => frames.filter(hasGps).reverse(), [frames]) // newest first
  const shown = useMemo(() => gpsFrames.slice(0, pingCount), [gpsFrames, pingCount])
  const latest = gpsFrames[0] ?? null

  // Create the map
  useEffect(() => {
    if (!containerRef.current) return
    const map = L.map(containerRef.current, { ...INITIAL_VIEW, zoomControl: false })
    L.tileLayer(tileUrl(readSetting('mapApiKey')), { attribution: ATTRIBUTION, maxZoom: 21, errorTileUrl: BLANK_TILE }).addTo(map)
    L.control.zoom({ position: 'bottomright' }).addTo(map) // clear of the controls on the left
    mapRef.current = map
    pingLayerRef.current = L.layerGroup().addTo(map)
    return () => {
      map.remove()
      mapRef.current = null
      pingLayerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (pingLayerRef.current) drawPings(pingLayerRef.current, shown)
  }, [shown])

  // Follow each new fix while auto-snap is on
  useEffect(() => {
    if (autoSnap && latest && mapRef.current) {
      mapRef.current.panTo(position(latest), { animate: true, duration: 0.5 })
    }
  }, [autoSnap, latest?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  function snapToLatest() {
    const map = mapRef.current
    if (latest && map) map.setView(position(latest), map.getZoom(), { animate: true })
  }

  return (
    <div className="flex h-full">
      {/* Controls */}
      <div className="flex w-52 flex-shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-card p-4">
        <div>
          <SectionLabel className="mb-2"># of locations</SectionLabel>
          <input
            type="number" min={MIN_PINGS} max={MAX_PINGS} value={pingCount}
            onChange={e => setPingCount(Math.max(MIN_PINGS, Math.min(MAX_PINGS, parseInt(e.target.value) || MIN_PINGS)))}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div>
          <SectionLabel className="mb-2">View</SectionLabel>
          <div className="flex flex-col gap-2">
            <button
              onClick={() => setAutoSnap(a => !a)}
              className={cn(
                'flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition-colors',
                autoSnap
                  ? 'border-blue-500/50 bg-blue-500/10 text-blue-400'
                  : 'border-border text-muted-foreground hover:bg-accent'
              )}
            >
              <Locate className="h-3.5 w-3.5" />
              Auto-snap {autoSnap ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={snapToLatest}
              disabled={!latest}
              className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent disabled:opacity-40"
            >
              <Crosshair className="h-3.5 w-3.5" />
              Snap to latest
            </button>
          </div>
        </div>

        {latest ? <LatestFix frame={latest} /> : <p className="text-[10px] text-muted-foreground">No GPS fix yet</p>}

        <div className="mt-auto">
          <p className="text-[9px] text-muted-foreground/40">{gpsFrames.length} GPS frames</p>
        </div>
      </div>

      <div ref={containerRef} className="flex-1" />
    </div>
  )
}

function LatestFix({ frame }: { frame: ParsedFrame }) {
  const p = frame.packet
  const rows: [string, string][] = [
    ['Lat',       `${p.gpsLat.toFixed(6)}°`],
    ['Lon',       `${p.gpsLng.toFixed(6)}°`],
    ['Alt',       `${p.altitude} m`],
    ['GPS State', String(p.gpsState)],
    ['GPS Sats',  String(p.gpsSats)],
    ['GPS HDOP',  String(p.gpsHdop)],
  ]
  return (
    <div>
      <SectionLabel className="mb-2">Latest fix</SectionLabel>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, val]) => (
          <div key={label} className="contents">
            <span className="text-[10px] text-muted-foreground">{label}</span>
            <span className="font-mono text-[10px]">{val}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 font-mono text-[9px] text-muted-foreground/60">{frame.timestamp}</p>
    </div>
  )
}
