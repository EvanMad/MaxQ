import { expect, it } from 'vitest'
import { altitudePath } from './altitudePath'

it('draws only what was received, and only the stretch asked for', () => {
  const points = [[0, 0], [1000, 0], [2000, 50], [9000, 100], [10_000, 100]] as const
  expect(altitudePath(points, 5000, [0, 10_000], [0, 100])).toBe('M0.0 100.0h0L100.0 100.0L200.0 50.0M900.0 0.0h0L1000.0 0.0')
  expect(altitudePath(points, 5000, [1000, 2000], [0, 100])).toBe('M0.0 100.0h0L1000.0 50.0')
})
