import { describe, expect, it } from 'vitest'
import { firstFit, fitRect, overlaps, rowsUsed, settle, type Item } from './layout'

const item = (id: string, x: number, y: number, w: number, h: number): Item => ({ id, x, y, w, h })
const noOverlaps = (items: Item[]) =>
  items.every((a, i) => items.every((b, j) => i === j || !overlaps(a, b)))

describe('fitRect', () => {
  it('rounds to cells and keeps the rect inside the columns', () => {
    expect(fitRect({ x: 10.4, y: -2, w: 4.6, h: 1 }, { w: 2, h: 3 })).toEqual({ x: 7, y: 0, w: 5, h: 3 })
  })
  it('never goes below the minimum or above the column count', () => {
    expect(fitRect({ x: 0, y: 0, w: 1, h: 1 }, { w: 3, h: 2 })).toEqual({ x: 0, y: 0, w: 3, h: 2 })
    expect(fitRect({ x: 0, y: 0, w: 40, h: 4 }, { w: 3, h: 2 })).toEqual({ x: 0, y: 0, w: 12, h: 4 })
  })
})

describe('settle', () => {
  it('floats items up into gaps', () => {
    const out = settle([item('a', 0, 5, 6, 3), item('b', 6, 9, 6, 3)])
    expect(out.map(i => i.y)).toEqual([0, 0])
  })

  it('pushes overlapping items down and keeps the input order', () => {
    const out = settle([item('b', 0, 2, 6, 4), item('a', 0, 0, 12, 4)])
    expect(out.map(i => i.id)).toEqual(['b', 'a'])
    expect(out).toEqual([item('b', 0, 4, 6, 4), item('a', 0, 0, 12, 4)])
    expect(noOverlaps(out)).toBe(true)
  })

  it('swaps a panel dragged down past the middle of the one below', () => {
    const layout = [item('a', 0, 0, 6, 6), item('b', 0, 6, 6, 6)]
    // Not past the middle: nothing changes.
    expect(settle([{ ...layout[0], y: 8 }, layout[1]], 'a').map(i => i.y)).toEqual([0, 6])
    // Past it: they swap.
    expect(settle([{ ...layout[0], y: 9 }, layout[1]], 'a').map(i => i.y)).toEqual([6, 0])
  })

  it('swaps a panel dragged up past the middle of the one above', () => {
    const layout = [item('a', 0, 0, 6, 6), item('b', 0, 6, 6, 6)]
    expect(settle([layout[0], { ...layout[1], y: 4 }], 'b').map(i => i.y)).toEqual([0, 6])
    expect(settle([layout[0], { ...layout[1], y: 2 }], 'b').map(i => i.y)).toEqual([6, 0])
  })

  it('makes room for a panel that grows', () => {
    const out = settle([item('a', 0, 0, 6, 9), item('b', 0, 6, 12, 3), item('c', 6, 0, 6, 3)], 'a')
    expect(out).toEqual([item('a', 0, 0, 6, 9), item('b', 0, 9, 12, 3), item('c', 6, 0, 6, 3)])
  })

  it('never leaves overlaps, whatever the input', () => {
    let seed = 7
    const rand = (n: number) => ((seed = (seed * 16807) % 2147483647) % n)
    for (let run = 0; run < 200; run++) {
      const items = Array.from({ length: 8 }, (_, i) => {
        const w = 1 + rand(12)
        return item(String(i), rand(13 - w), rand(20), w, 1 + rand(6))
      })
      const out = settle(items, String(rand(8)))
      expect(noOverlaps(out)).toBe(true)
    }
  })
})

describe('firstFit', () => {
  it('finds the first gap that fits, else goes below everything', () => {
    const items = [item('a', 0, 0, 6, 4), item('b', 8, 0, 4, 2)]
    expect(firstFit(items, { w: 2, h: 2 })).toEqual({ x: 6, y: 0 })
    expect(firstFit(items, { w: 4, h: 2 })).toEqual({ x: 6, y: 2 })
    expect(firstFit(items, { w: 12, h: 3 })).toEqual({ x: 0, y: 4 })
    expect(firstFit([], { w: 3, h: 3 })).toEqual({ x: 0, y: 0 })
  })
})

describe('rowsUsed', () => {
  it('is the lowest bottom edge', () => {
    expect(rowsUsed([item('a', 0, 0, 6, 4), item('b', 6, 3, 6, 5)])).toBe(8)
    expect(rowsUsed([])).toBe(0)
  })
})
