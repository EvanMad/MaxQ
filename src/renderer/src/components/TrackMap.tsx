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
import { altitudeAt, hasFix, hasPosition, headFeatures, trackFeatures, type PositionedFrame } from '@/lib/track'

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

function tooltip(f: PositionedFrame, name?: string): HTMLElement {
  const el = document.createElement('div')
  const altitude = altitudeAt(f)
  const { sats } = f.values
  const notes = [
    altitude !== null && `Alt ${altitude} m`,
    !hasFix(f) ? 'estimated, no GPS fix' : sats != null ? `${sats} sats` : 'GPS fix',
  ].filter(Boolean)
  const time = document.createElement('b')
  time.textContent = name ? `${name} · ${f.timestamp}` : f.timestamp
  el.append(
    time,
    `\n${f.position.lat.toFixed(6)}, ${f.position.lng.toFixed(6)}`,
    `\n${notes.join(' · ')}`,
  )
  return el
}

/** One device's track. */
export interface Track {
  /** Shown when pointed at; only needed to tell several apart. */
  name?: string
  /** Left out for one track, whose colours show real and estimated positions. */
  color?: string
  frames: readonly ParsedFrame[]
}

type Shown = Omit<Track, 'frames'> & { positions: readonly PositionedFrame[] }
/** For each track, its last position in the settled source; null if it had none. */
type Settled = readonly (PositionedFrame | null)[]

const collect = (parts: GeoJSON.FeatureCollection[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: parts.flatMap(p => p.features),
})

/** Draws the tracks. `settled` is what is in the settled source, if it can be added to; returns the same for next time. */
function drawTracks(map: MapLibreMap, tracks: readonly Shown[], whole: boolean, settled: Settled | null): Settled | null {
  const source = (id: string) => map.getSource<GeoJSONSource>(id)
  source(TRACK_SOURCES.head)?.setData(collect(tracks.map(t => headFeatures(t.positions, t.color))))

  // Frames are the same objects from one update to the next, until the screens reset.
  const at = tracks.map(({ positions }, i) => {
    const last = settled?.[i]
    return last ? positions.lastIndexOf(last) : last === null && positions.length === 0 ? 0 : -1
  })
  const added = tracks.reduce((n, t, i) => n + Math.max(0, t.positions.length - 1 - at[i]), 0)
  const canAdd = settled?.length === tracks.length && !at.includes(-1)
  if (canAdd && added <= RECENT_MAX) {
    source(TRACK_SOURCES.recent)?.setData(
      collect(tracks.map((t, i) => trackFeatures(t.positions.slice(at[i] + 1), t.positions[at[i]], t.color))),
    )
    return settled
  }
  source(TRACK_SOURCES.settled)?.setData(collect(tracks.map(t => trackFeatures(t.positions, undefined, t.color))))
  // When positions join the settled ones, they stay in `recent` until the next packet, so they never blink out.
  if (!canAdd) source(TRACK_SOURCES.recent)?.setData(NO_FEATURES)
  return whole ? tracks.map(t => t.positions.at(-1) ?? null) : null
}

export interface TrackMapHandle {
  /** Centres the map on the newest position. */
  snap(): void
}

/** A map of the rocket's track, as each device reports it. Fills its container and follows its size. */
export function TrackMap({
  tracks,
  lead = 0,
  limit,
  follow,
  ref,
}: {
  tracks: readonly Track[]
  /** Which track to centre on. */
  lead?: number
  /** How many of the newest positions to draw of each; Infinity for all of them. */
  limit: number
  /** Pan to each new position of the lead track. */
  follow: boolean
  ref?: Ref<TrackMapHandle>
}) {
  const { theme } = useTheme()
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const settledRef = useRef<Settled | null>(null)
  /** The map has been moved to the rocket at least once. */
  const placedRef = useRef(false)
  const styledRef = useRef(theme)
  const [failed, setFailed] = useState(false)

  const shown = useMemo(
    () =>
      tracks.map(({ frames, ...track }): Shown => {
        const positions = frames.filter(hasPosition) // oldest first
        return { ...track, positions: positions.length > limit ? positions.slice(-limit) : positions }
      }),
    [tracks, limit],
  )
  const latest = shown[lead]?.positions.at(-1) ?? null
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
      settledRef.current = drawTracks(map, shown, limit === Infinity, null)
    })

    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'track-tooltip' })
    map.on('mousemove', ({ point }: MapMouseEvent) => {
      const layers = DOT_LAYERS.filter(id => map.getLayer(id))
      const [hit] = map.queryRenderedFeatures(
        [[point.x - HOVER_REACH, point.y - HOVER_REACH], [point.x + HOVER_REACH, point.y + HOVER_REACH]],
        { layers },
      )
      const pointed = hit && current.current.shown.flatMap(({ name, positions }) => {
        const frame = positions.findLast(f => f.id === hit.properties.id)
        return frame ? [{ name, frame }] : []
      })[0]
      if (pointed) popup.setLngLat(lngLat(pointed.frame)).setDOMContent(tooltip(pointed.frame, pointed.name)).addTo(map)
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
    if (map?.getSource(TRACK_SOURCES.head)) settledRef.current = drawTracks(map, shown, limit === Infinity, settledRef.current)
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
