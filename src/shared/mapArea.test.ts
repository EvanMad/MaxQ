import { describe, expect, it } from 'vitest'
import { areaBounds, contains, isMapArea } from './mapArea'

describe('areaBounds', () => {
  it('reaches at least the radius in every direction', () => {
    const [west, south, east, north] = areaBounds({ lat: 58.6, lng: -4.9, radiusKm: 20 })
    const kmPerDegreeEast = 111.32 * Math.cos((58.6 * Math.PI) / 180)
    expect((north - 58.6) * 110.57).toBeGreaterThanOrEqual(20)
    expect((58.6 - south) * 110.57).toBeGreaterThanOrEqual(20)
    expect((east + 4.9) * kmPerDegreeEast).toBeGreaterThanOrEqual(20)
    expect((-4.9 - west) * kmPerDegreeEast).toBeGreaterThanOrEqual(20)
    expect((east + 4.9) * kmPerDegreeEast).toBeLessThan(21)
  })
  it('wraps across the date line', () => {
    const [west, , east] = areaBounds({ lat: 0, lng: 179.9, radiusKm: 50 })
    expect(west).toBeGreaterThan(179)
    expect(east).toBeLessThan(-179)
  })
})

it('contains compares whole boxes', () => {
  const big = areaBounds({ lat: 58.6, lng: -4.9, radiusKm: 20 })
  expect(contains(big, areaBounds({ lat: 58.6, lng: -4.9, radiusKm: 10 }))).toBe(true)
  expect(contains(big, areaBounds({ lat: 58.7, lng: -4.9, radiusKm: 15 }))).toBe(false)
})

it('isMapArea refuses what cannot be downloaded', () => {
  expect(isMapArea({ lat: 58.6, lng: -4.9, radiusKm: 20 })).toBe(true)
  for (const bad of [null, {}, { lat: 89, lng: 0, radiusKm: 5 }, { lat: 0, lng: 0, radiusKm: 5000 }, { lat: NaN, lng: 0, radiusKm: 5 }]) {
    expect(isMapArea(bad)).toBe(false)
  }
})
