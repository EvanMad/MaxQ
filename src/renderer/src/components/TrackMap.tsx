import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { ParsedFrame } from '@/state/telemetry'
import { readSetting } from '@/lib/settings'
import { hasFix, hasPosition, trackRuns, type PositionedFrame } from '@/lib/track'

const COLOR = '#60a5fa'
const ESTIMATED_COLOR = '#f59e0b'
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

function latLng(f: PositionedFrame): L.LatLngTuple {
  return [f.position.lat, f.position.lng]
}

function tooltipHtml(f: PositionedFrame): string {
  const p = f.packet
  return `<div style="font-family:monospace;font-size:11px;line-height:1.5">
    <b>${f.timestamp}</b><br/>
    ${f.position.lat.toFixed(6)}, ${f.position.lng.toFixed(6)}<br/>
    Alt ${p.altitude} m · ${hasFix(f) ? `${p.gpsSats} sats` : 'estimated, no GPS fix'}
  </div>`
}

/** What is drawn, so new positions can be added without redrawing the whole flight. */
interface Drawn {
  track: L.LayerGroup
  /** The newest position's marker and, when that is an estimate, the last real fix's. */
  head: L.LayerGroup
  /** The line still being added to. */
  line: { estimated: boolean; path: L.Polyline } | null
  last: PositionedFrame | null
}

function lineStyle(estimated: boolean): L.PolylineOptions {
  return estimated
    ? { color: ESTIMATED_COLOR, weight: 1.5, opacity: 0.7, dashArray: '4 5', interactive: false }
    : { color: COLOR, weight: 2, opacity: 0.5, interactive: false }
}

/** Real fixes are filled; estimated positions are hollow. */
function dot(f: PositionedFrame, radius: number): L.CircleMarker {
  const real = hasFix(f)
  const color = real ? COLOR : ESTIMATED_COLOR
  return L.circleMarker(latLng(f), { radius, color, weight: 1.5, opacity: 0.8, fillColor: color, fillOpacity: real ? 0.7 : 0 })
    .bindTooltip(() => tooltipHtml(f), { sticky: true, opacity: 0.9 })
}

/** Adds `added` to the end of the track. */
function extendTrack(d: Drawn, added: readonly PositionedFrame[]): void {
  for (const run of trackRuns(d.last ? [d.last, ...added] : added)) {
    if (d.line?.estimated === run.estimated) {
      d.line.path.setLatLngs([...(d.line.path.getLatLngs() as L.LatLng[]), ...run.frames.slice(1).map(f => L.latLng(latLng(f)))])
    } else {
      d.line = { estimated: run.estimated, path: L.polyline(run.frames.map(latLng), lineStyle(run.estimated)).addTo(d.track) }
    }
  }
  for (const f of added) dot(f, 2.5).addTo(d.track)
  d.last = added.at(-1) ?? d.last
}

function drawHead(d: Drawn, shown: readonly PositionedFrame[]): void {
  d.head.clearLayers()
  const latest = shown.at(-1)
  if (!latest) return
  const ring = (f: PositionedFrame, color: string) =>
    L.circleMarker(latLng(f), { radius: 14, color, fill: false, opacity: 0.4, weight: 1.5, interactive: false }).addTo(d.head)

  if (hasFix(latest)) {
    ring(latest, COLOR)
  } else {
    ring(latest, ESTIMATED_COLOR)
    const fix = shown.findLast(hasFix)
    if (fix) {
      ring(fix, COLOR)
      dot(fix, 6).addTo(d.head)
    }
  }
  dot(latest, 7).addTo(d.head)
}

export interface TrackMapHandle {
  /** Centres the map on the newest position. */
  snap(): void
}

/** A map of the rocket's track. Fills its container and follows its size. */
export function TrackMap({
  frames,
  limit,
  follow,
  zoomControl = 'bottomright',
  ref,
}: {
  frames: readonly ParsedFrame[]
  /** How many of the newest positions to draw; Infinity for all of them. */
  limit: number
  /** Pan to each new position. */
  follow: boolean
  zoomControl?: L.ControlPosition
  ref?: Ref<TrackMapHandle>
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const drawnRef = useRef<Drawn | null>(null)

  const shown = useMemo(() => {
    const track = frames.filter(hasPosition) // oldest first
    return track.length > limit ? track.slice(-limit) : track
  }, [frames, limit])
  const latest = shown.at(-1) ?? null

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const map = L.map(el, { ...INITIAL_VIEW, zoomControl: false, preferCanvas: true })
    L.tileLayer(tileUrl(readSetting('mapApiKey')), { attribution: ATTRIBUTION, maxZoom: 21, errorTileUrl: BLANK_TILE }).addTo(map)
    L.control.zoom({ position: zoomControl }).addTo(map)
    mapRef.current = map
    drawnRef.current = { track: L.layerGroup().addTo(map), head: L.layerGroup().addTo(map), line: null, last: null }
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(el)
    return () => {
      observer.disconnect()
      map.remove()
      mapRef.current = null
      drawnRef.current = null
    }
  }, [zoomControl])

  useEffect(() => {
    const d = drawnRef.current
    if (!d) return
    // Frames are the same objects from one update to the next, until the screens reset.
    const at = limit === Infinity && d.last ? shown.lastIndexOf(d.last) : -1
    if (at === -1) {
      d.track.clearLayers()
      d.line = d.last = null
    }
    extendTrack(d, shown.slice(at + 1))
    drawHead(d, shown)
  }, [shown, limit, zoomControl])

  useEffect(() => {
    if (follow && latest && mapRef.current) mapRef.current.panTo(latLng(latest), { animate: true, duration: 0.5 })
  }, [follow, latest])

  useImperativeHandle(ref, () => ({
    snap() {
      const map = mapRef.current
      if (latest && map) map.setView(latLng(latest), map.getZoom(), { animate: true })
    },
  }), [latest])

  return <div ref={containerRef} className="h-full w-full" />
}
