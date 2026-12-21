import type { FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { layers, namedFlavor, type Flavor } from '@protomaps/basemaps'

/** How the map looks: the Protomaps basemap, with the rocket's track on top. */

const REAL = '#3b82f6'
const ESTIMATED = '#f59e0b'

export const BASEMAP = 'basemap'
/** GeoJSON sources drawn by the style, empty until TrackMap fills them. */
export const TRACK_SOURCES = {
  /** The bulk of a long track, redrawn rarely. */
  settled: 'track-settled',
  /** Its newest positions, redrawn with every packet. */
  recent: 'track-recent',
  /** The newest position and, when that is an estimate, the last real fix. */
  head: 'track-head',
} as const

/** OpenStreetMap's licence requires this credit wherever the map is shown, offline too. */
const ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a> <a href="https://protomaps.com" target="_blank">Protomaps</a>'

/** Real fixes are filled; estimated positions are hollow. */
const isEstimated: FilterSpecification = ['==', ['get', 'estimated'], true]
/** The device's own colour, when several are shown. */
const color = ['coalesce', ['get', 'color'], ['case', isEstimated, ESTIMATED, REAL]] as unknown as string
const fillOpacity = ['case', isEstimated, 0, 0.75] as unknown as number

function trackLayers(source: string): LayerSpecification[] {
  const line = (estimated: boolean): FilterSpecification => [
    'all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'estimated'], estimated],
  ]
  return [
    {
      id: `${source}-line`, type: 'line', source, filter: line(false),
      layout: { 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': 2.5, 'line-opacity': 0.6 },
    },
    {
      id: `${source}-line-estimated`, type: 'line', source, filter: line(true),
      paint: { 'line-color': color, 'line-width': 2, 'line-opacity': 0.8, 'line-dasharray': [2, 2] },
    },
    {
      id: `${source}-dots`, type: 'circle', source, filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 2.5, 'circle-color': color, 'circle-opacity': fillOpacity,
        'circle-stroke-color': color, 'circle-stroke-width': 1.5, 'circle-stroke-opacity': 0.8,
      },
    },
  ]
}

const HEAD_LAYERS: LayerSpecification[] = [
  {
    id: 'head-ring', type: 'circle', source: TRACK_SOURCES.head,
    paint: { 'circle-radius': 14, 'circle-opacity': 0, 'circle-stroke-color': color, 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.5 },
  },
  {
    id: 'head-dots', type: 'circle', source: TRACK_SOURCES.head,
    paint: { 'circle-radius': 7, 'circle-color': color, 'circle-opacity': fillOpacity, 'circle-stroke-color': color, 'circle-stroke-width': 2 },
  },
]

/** The layers whose dots can be pointed at. */
export const DOT_LAYERS = ['head-dots', `${TRACK_SOURCES.recent}-dots`, `${TRACK_SOURCES.settled}-dots`]

export const NO_FEATURES: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

/** The map in plain greys, so the track is the only colour on it. */
const GREYS = {
  light: { land: '#fafaf9', area: '#f4f4f3', building: '#ececeb', water: '#e0e3e5', road: '#cacac9', mainRoad: '#bcbcbb' },
  dark: { land: '#262626', area: '#2c2c2c', building: '#333333', water: '#17191b', road: '#5a5a5a', mainRoad: '#6e6e6e' },
}

const MAIN_ROAD_RE = /(^|_)(major|highway|link)$/
const ROAD_RE = /^(tunnel_|bridges_)?(other|minor|minor_a|minor_b|minor_service)$|^(railway|pier|runway|boundaries)$/

function greyFlavor(theme: 'light' | 'dark'): Flavor {
  const { land, area, building, water, road, mainRoad } = GREYS[theme]
  const base = namedFlavor(theme === 'light' ? 'white' : 'black')
  const colors = Object.keys(base).map(key => {
    if (key === 'water') return [key, water]
    if (key === 'buildings') return [key, building]
    if (key === 'background' || key === 'earth' || key.includes('casing')) return [key, land]
    if (MAIN_ROAD_RE.test(key)) return [key, mainRoad]
    if (ROAD_RE.test(key)) return [key, road]
    return [key, area] // parks, woods, beaches and other ground
  })
  return { ...base, ...Object.fromEntries(colors) }
}

export function mapStyle(theme: 'light' | 'dark'): StyleSpecification {
  const geojson = { type: 'geojson', data: NO_FEATURES } as const
  return {
    version: 8,
    sources: {
      // Tiles go to zoom 15; closer in, those are enlarged.
      [BASEMAP]: { type: 'vector', tiles: ['map://tiles/{z}/{x}/{y}.mvt'], maxzoom: 15, attribution: ATTRIBUTION },
      [TRACK_SOURCES.settled]: geojson,
      [TRACK_SOURCES.recent]: geojson,
      [TRACK_SOURCES.head]: geojson,
    },
    layers: [
      ...layers(BASEMAP, greyFlavor(theme)), // without a language, there are no names or icons
      ...trackLayers(TRACK_SOURCES.settled),
      ...trackLayers(TRACK_SOURCES.recent),
      ...HEAD_LAYERS,
    ],
  }
}
