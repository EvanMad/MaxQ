import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { ParsedFrame } from '@/state/telemetry'
import { readSetting } from '@/lib/settings'

const COLOR = '#60a5fa'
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

export function hasGps(f: ParsedFrame): boolean {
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

export interface TrackMapHandle {
  /** Centres the map on the newest fix. */
  snap(): void
}

/** A map of the newest GPS fixes. Fills its container and follows its size. */
export function TrackMap({
  frames,
  pings,
  follow,
  zoomControl = 'bottomright',
  ref,
}: {
  frames: readonly ParsedFrame[]
  /** How many of the newest fixes to draw. */
  pings: number
  /** Pan to each new fix. */
  follow: boolean
  zoomControl?: L.ControlPosition
  ref?: Ref<TrackMapHandle>
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  const shown = useMemo(() => {
    const out: ParsedFrame[] = []
    for (let i = frames.length - 1; i >= 0 && out.length < pings; i--) if (hasGps(frames[i])) out.push(frames[i])
    return out // newest first
  }, [frames, pings])
  const latest = shown[0] ?? null

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const map = L.map(el, { ...INITIAL_VIEW, zoomControl: false })
    L.tileLayer(tileUrl(readSetting('mapApiKey')), { attribution: ATTRIBUTION, maxZoom: 21, errorTileUrl: BLANK_TILE }).addTo(map)
    L.control.zoom({ position: zoomControl }).addTo(map)
    mapRef.current = map
    layerRef.current = L.layerGroup().addTo(map)
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(el)
    return () => {
      observer.disconnect()
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [zoomControl])

  useEffect(() => {
    if (layerRef.current) drawPings(layerRef.current, shown)
  }, [shown])

  useEffect(() => {
    if (follow && latest && mapRef.current) mapRef.current.panTo(position(latest), { animate: true, duration: 0.5 })
  }, [follow, latest])

  useImperativeHandle(ref, () => ({
    snap() {
      const map = mapRef.current
      if (latest && map) map.setView(position(latest), map.getZoom(), { animate: true })
    },
  }), [latest])

  return <div ref={containerRef} className="h-full w-full" />
}
