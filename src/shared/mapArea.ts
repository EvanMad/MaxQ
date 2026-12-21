/** A square of map around a point, reaching at least `radiusKm` in every direction. */
export interface MapArea {
  lat: number
  lng: number
  radiusKm: number
}

/** West, south, east, north, in degrees. West is greater than east when the box crosses the date line. */
export type Bounds = [number, number, number, number]

/** Web maps stop here. */
export const MAX_LAT = 85
export const MAX_RADIUS_KM = 100

/** Slightly under the true length anywhere on Earth, so an area is never smaller than asked for. */
const KM_PER_DEGREE = 110.5

export function isMapArea(v: unknown): v is MapArea {
  if (typeof v !== 'object' || v === null) return false
  const { lat, lng, radiusKm } = v as Record<string, unknown>
  const within = (n: unknown, min: number, max: number) => typeof n === 'number' && n >= min && n <= max
  return within(lat, -MAX_LAT, MAX_LAT) && within(lng, -180, 180) && within(radiusKm, 1, MAX_RADIUS_KM)
}

const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180

export function areaBounds({ lat, lng, radiusKm }: MapArea): Bounds {
  const dLat = radiusKm / KM_PER_DEGREE
  const south = Math.max(lat - dLat, -MAX_LAT)
  const north = Math.min(lat + dLat, MAX_LAT)
  // Degrees of longitude are shortest at the edge nearest a pole.
  const dLng = dLat / Math.cos((Math.max(Math.abs(south), Math.abs(north)) * Math.PI) / 180)
  return [wrap(lng - dLng), south, wrap(lng + dLng), north]
}

/** Whether `outer` holds all of `inner`. Boxes across the date line are never matched. */
export function contains(outer: Bounds, inner: Bounds): boolean {
  if (outer[0] > outer[2] || inner[0] > inner[2]) return false
  return outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3]
}
