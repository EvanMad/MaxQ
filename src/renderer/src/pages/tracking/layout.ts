/**
 * The Tracking grid's layout rules, kept free of React so they can be tested.
 *
 * Panels sit on a grid of COLS columns and as many rows as they need. A layout
 * is always settled: no two panels overlap, and each floats up until it meets
 * another panel or the top.
 */

export const COLS = 12

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Item extends Rect {
  id: string
}

export interface Size {
  w: number
  h: number
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Rounds a rect to whole cells and fits it inside the columns, no smaller than `min`. */
export function fitRect(r: Rect, min: Size, cols = COLS): Rect {
  const w = clamp(Math.round(r.w), Math.min(min.w, cols), cols)
  const h = Math.max(min.h, Math.round(r.h))
  return { x: clamp(Math.round(r.x), 0, cols - w), y: Math.max(0, Math.round(r.y)), w, h }
}

/**
 * Settles a layout, keeping the items' order. Items are placed top to bottom,
 * each pushed below anything already placed in its way, then floated up.
 *
 * `moving` is the item being dragged or resized. It is placed ahead of every
 * item whose middle is below its top edge, so dragging a panel past the middle
 * of another swaps them.
 */
export function settle<T extends Item>(items: readonly T[], moving?: string): T[] {
  const others = items.filter(i => i.id !== moving).sort((a, b) => a.y - b.y || a.x - b.x)
  const moved = items.find(i => i.id === moving)
  if (moved) {
    const at = others.findIndex(o => o.y + o.h / 2 > moved.y)
    others.splice(at === -1 ? others.length : at, 0, moved)
  }

  const placed = new Map<string, T>()
  const blocked = (r: Rect) => {
    for (const p of placed.values()) if (overlaps(p, r)) return p
    return undefined
  }
  for (const item of others) {
    let y = item.y
    for (let hit = blocked({ ...item, y }); hit; hit = blocked({ ...item, y })) y = hit.y + hit.h
    while (y > 0 && !blocked({ ...item, y: y - 1 })) y--
    placed.set(item.id, { ...item, y })
  }
  return items.map(i => placed.get(i.id)!)
}

/** The first free spot for a w×h item, scanning rows from the top. */
export function firstFit(items: readonly Rect[], size: Size, cols = COLS): { x: number; y: number } {
  const w = Math.min(size.w, cols)
  const bottom = items.reduce((m, i) => Math.max(m, i.y + i.h), 0)
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + w <= cols; x++) {
      if (!items.some(i => overlaps(i, { x, y, w, h: size.h }))) return { x, y }
    }
  }
  return { x: 0, y: bottom }
}

/** The number of rows a layout uses. */
export function rowsUsed(items: readonly Rect[]): number {
  return items.reduce((m, i) => Math.max(m, i.y + i.h), 0)
}
