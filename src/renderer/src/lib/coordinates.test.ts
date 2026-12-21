import { describe, expect, it } from 'vitest'
import { formatCoordinates, parseCoordinates } from './coordinates'

describe('parseCoordinates', () => {
  it('reads the ways map sites and people write them', () => {
    const capeWrath = { lat: 58.605, lng: -4.935 }
    for (const text of ['58.605, -4.935', ' 58.605 -4.935 ', '58.605,-4.935', '58.605° N, 4.935° W', '58.605N 4.935W', '58.605, −4.935']) {
      expect(parseCoordinates(text), text).toEqual(capeWrath)
    }
    expect(parseCoordinates('33.9 S, 151.2 E')).toEqual({ lat: -33.9, lng: 151.2 })
  })
  it('is null for anything unfinished, out of range or not coordinates', () => {
    for (const text of ['', '58.605', '58.605,', '58.605, -', 'Cape Wrath', '95, 10', '10, 200', '58 36 18, 4 56']) {
      expect(parseCoordinates(text), text).toBeNull()
    }
  })
  it('reads back what it formats', () => {
    expect(parseCoordinates(formatCoordinates({ lat: 58.6, lng: -4.9 }))).toEqual({ lat: 58.6, lng: -4.9 })
  })
})
