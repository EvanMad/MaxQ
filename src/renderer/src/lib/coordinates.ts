import { MAX_LAT } from '@shared/mapArea'

export interface Coordinates {
  lat: number
  lng: number
}

const NUMBER = String.raw`([+\-−]?\d+(?:\.\d+)?)\s*°?\s*`
const PAIR_RE = new RegExp(`^${NUMBER}([NS])?[\\s,;]+${NUMBER}([EW])?$`, 'i')

function degrees(digits: string, letter: string | undefined): number {
  const n = Number(digits.replace('−', '-'))
  return letter && /[SW]/i.test(letter) ? -Math.abs(n) : n
}

/** Reads latitude then longitude in decimal degrees, as map sites copy them: `58.605, -4.935` or `58.605° N, 4.935° W`. */
export function parseCoordinates(text: string): Coordinates | null {
  const match = PAIR_RE.exec(text.trim())
  if (!match) return null
  const lat = degrees(match[1], match[2])
  const lng = degrees(match[3], match[4])
  return Math.abs(lat) <= MAX_LAT && Math.abs(lng) <= 180 ? { lat, lng } : null
}

export function formatCoordinates({ lat, lng }: Coordinates): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
}
