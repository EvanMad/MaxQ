import { describe, expect, it } from 'vitest'
import { trackRuns, type PositionedFrame } from './track'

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
