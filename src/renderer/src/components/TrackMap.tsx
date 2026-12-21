import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import {
  GPUInitializationError, Map as MapLibreMap, NavigationControl, Popup, ScaleControl, setWorkerUrl,
  type GeoJSONSource, type LngLatLike, type MapMouseEvent,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// Inlined, because a page opened from disk isn't allowed to fetch a file beside it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url&inline'
import { useTheme } from '@/context/ThemeContext'
import type { ParsedFrame } from '@/state/telemetry'
import { BASEMAP, DOT_LAYERS, mapStyle, NO_FEATURES, TRACK_SOURCES } from '@/lib/mapStyle'
import { hasFix, hasPosition, headFeatures, trackFeatures, type PositionedFrame } from '@/lib/track'

setWorkerUrl(workerUrl)

/** Before there is a position or a saved map to show. */
const INITIAL_VIEW = { center: [-3.5, 55] as LngLatLike, zoom: 4.5 }
/** For the first position, close enough to see the roads around it. */
const TRACK_ZOOM = 13
/**
 * Redrawing a whole flight for every packet would be slow, so up to this many
 * new positions are drawn on their own before joining the rest.
 */
const RECENT_MAX = 500
/** How near a dot the pointer has to be, in pixels. */
const HOVER_REACH = 4

interface TileId {
  z: number
  x: number
  y: number
}

const lngLat = (f: PositionedFrame): [number, number] => [f.position.lng, f.position.lat]

function tooltip(f: PositionedFrame): HTMLElement {
  const el = document.createElement('div')
  const { altitude, sats } = f.values
  const notes = [
    altitude != null && `Alt ${altitude} m`,
    !hasFix(f) ? 'estimated, no GPS fix' : sats != null ? `${sats} sats` : 'GPS fix',
  ].filter(Boolean)
  const time = document.createElement('b')
  time.textContent = f.timestamp
  el.append(
    time,
    `\n${f.position.lat.toFixed(6)}, ${f.position.lng.toFixed(6)}`,
    `\n${notes.join(' · ')}`,
  )
  return el
}

/** Draws the track. `settled` is the last position in the settled source; returns the new one. */
function drawTrack(map: MapLibreMap, shown: readonly PositionedFrame[], whole: boolean, settled: PositionedFrame | null): PositionedFrame | null {
  const source = (id: string) => map.getSource<GeoJSONSource>(id)
  source(TRACK_SOURCES.head)?.setData(headFeatures(shown))

  // Frames are the same objects from one update to the next, until the screens reset.
  const at = settled ? shown.lastIndexOf(settled) : -1
  if (at !== -1 && shown.length - 1 - at <= RECENT_MAX) {
    source(TRACK_SOURCES.recent)?.setData(trackFeatures(shown.slice(at + 1), shown[at]))
    return settled
  }
  source(TRACK_SOURCES.settled)?.setData(trackFeatures(shown))
  // When positions join the settled ones, they stay in `recent` until the next packet, so they never blink out.
  if (at === -1) source(TRACK_SOURCES.recent)?.setData(NO_FEATURES)
  return whole ? (shown.at(-1) ?? null) : null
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
  ref,
}: {
  frames: readonly ParsedFrame[]
  /** How many of the newest positions to draw; Infinity for all of them. */
  limit: number
  /** Pan to each new position. */
  follow: boolean
  ref?: Ref<TrackMapHandle>
}) {
  const { theme } = useTheme()
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const settledRef = useRef<PositionedFrame | null>(null)
  /** The map has been moved to the rocket at least once. */
  const placedRef = useRef(false)
  const styledRef = useRef(theme)
  const [failed, setFailed] = useState(false)

  const shown = useMemo(() => {
    const track = frames.filter(hasPosition) // oldest first
    return track.length > limit ? track.slice(-limit) : track
  }, [frames, limit])
  const latest = shown.at(-1) ?? null
  /** For the map's own events, which outlive a render. */
  const current = useRef({ shown, limit })
  current.current = { shown, limit }

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let map: MapLibreMap
    try {
      map = new MapLibreMap({ container: el, style: mapStyle(styledRef.current), ...INITIAL_VIEW, maxZoom: 20, attributionControl: { compact: false } })
    } catch (err) {
      console.error('map:', err)
      setFailed(true)
      return
    }
    mapRef.current = map
    placedRef.current = false
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right')
    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')

    /** Tiles that aren't saved and couldn't be fetched, as is normal offline. By `z/x/y`. */
    const missing = new Map<string, TileId>()
    map.on('error', e => {
      const { sourceId, tile } = e as { sourceId?: string; tile?: { tileID: { canonical: TileId } } }
      if (sourceId === BASEMAP && tile) {
        const { z, x, y } = tile.tileID.canonical
        missing.set(`${z}/${x}/${y}`, { z, x, y })
        return
      }
      if (e.error instanceof GPUInitializationError) setFailed(true)
      console.error('map:', e.error)
    })
    // Also after a theme change, which starts the style, and so the track, afresh.
    map.on('style.load', () => {
      const { shown, limit } = current.current
      settledRef.current = drawTrack(map, shown, limit === Infinity, null)
    })

    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'track-tooltip' })
    map.on('mousemove', ({ point }: MapMouseEvent) => {
      const layers = DOT_LAYERS.filter(id => map.getLayer(id))
      const [hit] = map.queryRenderedFeatures(
        [[point.x - HOVER_REACH, point.y - HOVER_REACH], [point.x + HOVER_REACH, point.y + HOVER_REACH]],
        { layers },
      )
      const frame = hit && current.current.shown.findLast(f => f.id === hit.properties.id)
      if (frame) popup.setLngLat(lngLat(frame)).setDOMContent(tooltip(frame)).addTo(map)
      else popup.remove()
    })
    map.on('mouseout', () => popup.remove())

    // With no position yet, show where the user has saved a map for.
    let gone = false
    window.api.maps.list().then(maps => {
      const bounds = maps.find(m => m.bounds)?.bounds
      if (bounds && !gone && !placedRef.current) map.fitBounds(bounds, { animate: false, padding: 20 })
    }, () => {})

    // Back online. The tiles are named because MapLibre 6.23 never finishes retrying failed ones otherwise.
    const reload = () => {
      if (map.getSource(BASEMAP)) map.refreshTiles(BASEMAP, [...missing.values()])
      missing.clear()
    }
    window.addEventListener('online', reload)
    return () => {
      gone = true
      window.removeEventListener('online', reload)
      map.remove()
      mapRef.current = null
      settledRef.current = null
    }
  }, [])

  useEffect(() => {
    if (styledRef.current === theme) return
    styledRef.current = theme
    mapRef.current?.setStyle(mapStyle(theme), { diff: false })
  }, [theme])

  useEffect(() => {
    const map = mapRef.current
    // Until the style has loaded there is nothing to draw on; `style.load` draws it then.
    if (map?.getSource(TRACK_SOURCES.head)) settledRef.current = drawTrack(map, shown, limit === Infinity, settledRef.current)
  }, [shown, limit])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !latest) return
    const center = lngLat(latest)
    if (!placedRef.current) {
      placedRef.current = true
      map.jumpTo({ center, zoom: TRACK_ZOOM })
    } else if (follow) {
      if (map.getBounds().contains(center)) map.easeTo({ center, duration: 500 })
      else map.jumpTo({ center }) // too far to pan without loading everything on the way
    }
  }, [follow, latest])

  useImperativeHandle(ref, () => ({
    snap() {
      if (latest) mapRef.current?.easeTo({ center: lngLat(latest), duration: 500 })
    },
  }), [latest])

  if (failed) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center text-sm">
        <p className="font-medium">The map can’t start</p>
        <p className="text-muted-foreground">This computer’s graphics aren’t available. Try updating the graphics driver.</p>
      </div>
    )
  }
  return <div ref={containerRef} className="h-full w-full" />
}
