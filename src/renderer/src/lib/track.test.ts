import { describe, expect, it } from 'vitest'
import { headFeatures, trackFeatures, trackRuns, type PositionedFrame } from './track'

const frame = (id: number, source: 'gps' | 'estimated') => ({ id, position: { lat: 58.6, lng: -4.9, source } }) as PositionedFrame
const real = (id: number) => frame(id, 'gps')
const estimated = (id: number) => frame(id, 'estimated')

describe('trackRuns', () => {
  it('splits where the fix is lost and found, leaving no gaps', () => {
    const runs = trackRuns([real(1), real(2), estimated(3), estimated(4), real(5), real(6)])
    expect(runs.map(r => [r.estimated, r.frames.map(f => f.id)])).toEqual([
      [false, [1, 2]],
      [true, [2, 3, 4, 5]],
      [false, [5, 6]],
    ])
  })
  it('has nothing to draw for fewer than two positions', () => {
    expect(trackRuns([])).toEqual([])
    expect(trackRuns([real(1)])).toEqual([])
  })
})

describe('trackFeatures', () => {
  const kinds = (c: GeoJSON.FeatureCollection) => c.features.map(f => [f.geometry.type, f.properties?.id ?? null, f.properties?.estimated])

  it('has a line for each run and a dot for each position', () => {
    expect(kinds(trackFeatures([real(1), real(2), estimated(3)]))).toEqual([
      ['LineString', null, false],
      ['LineString', null, true],
      ['Point', 1, false],
      ['Point', 2, false],
      ['Point', 3, true],
    ])
  })
  it("carries a device's colour, for telling tracks apart", () => {
    const { features } = trackFeatures([real(1), estimated(2)], undefined, '#db2777')
    expect(features.map(f => [f.properties?.color, f.properties?.estimated])).toEqual([['#db2777', true], ['#db2777', false], ['#db2777', true]])
  })
  it('joins on to the position before without drawing its dot again', () => {
    expect(kinds(trackFeatures([real(3)], real(2)))).toEqual([['LineString', null, false], ['Point', 3, false]])
  })
})

describe('headFeatures', () => {
  const ids = (track: PositionedFrame[]) => headFeatures(track).features.map(f => f.properties?.id)

  it('marks the newest position, and the last real fix when the newest is an estimate', () => {
    expect(ids([real(1), real(2)])).toEqual([2])
    expect(ids([real(1), estimated(2), estimated(3)])).toEqual([1, 3])
    expect(ids([estimated(1)])).toEqual([1])
    expect(ids([])).toEqual([])
  })
})
