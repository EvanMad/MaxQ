import { useRef, useState } from 'react'
import { useSize } from '@/components/charts/useSize'
import { cn } from '@/lib/utils'
import { COLS, fitRect, rowsUsed, settle, type Item, type Rect, type Size } from './layout'

const GAP = 12
const PAD = 12
/** Rows that fill the page, so panels keep their share of it as the window resizes. */
const ROWS_IN_VIEW = 12
const MIN_ROW_PX = 28
/** Empty rows below the panels while editing, to drag into. */
const SPARE_ROWS = 4

interface Drag<T> {
  id: string
  mode: 'move' | 'resize'
  startX: number
  startY: number
  origin: T
  dx: number
  dy: number
  /** The layout as it would settle if dropped now. */
  preview: T[]
}

/**
 * Items on a 12-column grid. While `editing`, each can be dragged by its body
 * and resized by its bottom-right corner; the rest move out of the way, and
 * `onChange` gets the settled layout on drop.
 */
export function Grid<T extends Item>({
  items,
  editing,
  minSize,
  onChange,
  renderItem,
  renderControls,
}: {
  items: readonly T[]
  editing: boolean
  minSize: (item: T) => Size
  onChange: (items: T[]) => void
  renderItem: (item: T) => React.ReactNode
  /** Buttons shown at an item's top right while editing. */
  renderControls: (item: T) => React.ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(box)
  const [drag, setDrag] = useState<Drag<T> | null>(null)

  const colW = Math.max(1, (width - PAD * 2 - GAP * (COLS - 1)) / COLS)
  const rowH = Math.max(MIN_ROW_PX, (height - PAD * 2 - GAP * (ROWS_IN_VIEW - 1)) / ROWS_IN_VIEW)
  const px = (r: Rect) => ({
    left: PAD + r.x * (colW + GAP),
    top: PAD + r.y * (rowH + GAP),
    width: r.w * colW + (r.w - 1) * GAP,
    height: r.h * rowH + (r.h - 1) * GAP,
  })

  const shown = drag?.preview ?? items
  const rows = rowsUsed(shown) + (editing ? SPARE_ROWS : 0)

  function start(e: React.PointerEvent, item: T, mode: Drag<T>['mode']) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id: item.id, mode, startX: e.clientX, startY: e.clientY, origin: item, dx: 0, dy: 0, preview: [...items] })
  }

  function move(e: React.PointerEvent) {
    if (!drag) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    const o = drag.origin
    const cell = { w: colW + GAP, h: rowH + GAP }
    const rect =
      drag.mode === 'move'
        ? fitRect({ ...o, x: o.x + dx / cell.w, y: o.y + dy / cell.h }, minSize(o))
        : { ...fitRect({ ...o, w: o.w + dx / cell.w, h: o.h + dy / cell.h }, minSize(o), COLS - o.x), x: o.x }
    const preview = settle(items.map(i => (i.id === o.id ? { ...i, ...rect } : i)), o.id)
    setDrag({ ...drag, dx, dy, preview })
  }

  function drop() {
    if (drag && (drag.dx || drag.dy)) onChange(drag.preview)
    setDrag(null)
  }

  const handlers = { onPointerMove: move, onPointerUp: drop, onPointerCancel: () => setDrag(null) }

  return (
    <div ref={box} data-editing={editing || undefined} className="group/grid h-full overflow-y-auto overflow-x-hidden">
      {width > 0 && (
        <div className="relative" style={{ height: PAD * 2 + rows * (rowH + GAP) - GAP }}>
          {editing &&
            Array.from({ length: rows * COLS }, (_, k) => (
              <div key={k} className="absolute rounded-md bg-foreground/[0.03]" style={px({ x: k % COLS, y: Math.floor(k / COLS), w: 1, h: 1 })} />
            ))}

          {drag && (
            <div
              className="absolute rounded-xl border-2 border-dashed border-foreground/30 bg-foreground/5"
              style={px(drag.preview.find(i => i.id === drag.id)!)}
            />
          )}

          {shown.map(item => {
            const dragging = drag?.id === item.id
            let style = px(item)
            if (drag && dragging) {
              const o = px(drag.origin)
              style =
                drag.mode === 'move'
                  ? { ...o, left: o.left + drag.dx, top: o.top + drag.dy }
                  : { ...o, width: Math.max(colW, o.width + drag.dx), height: Math.max(rowH, o.height + drag.dy) }
            }
            return (
              <div
                key={item.id}
                data-panel={item.id}
                className={cn('absolute', dragging ? 'z-30 opacity-90 shadow-2xl' : 'transition-[left,top,width,height] duration-150 ease-out')}
                style={style}
              >
                <div className={cn('h-full', editing && 'pointer-events-none select-none')}>{renderItem(item)}</div>
                {editing && (
                  <>
                    <div
                      className="absolute inset-0 z-10 cursor-grab rounded-xl ring-1 ring-foreground/20 active:cursor-grabbing"
                      onPointerDown={e => start(e, item, 'move')}
                      {...handlers}
                    />
                    <div className="absolute right-2 top-2 z-20 flex gap-1" onPointerDown={e => e.stopPropagation()}>
                      {renderControls(item)}
                    </div>
                    <div
                      className="absolute bottom-0 right-0 z-20 flex h-6 w-6 cursor-nwse-resize items-end justify-end p-1.5 text-muted-foreground"
                      onPointerDown={e => start(e, item, 'resize')}
                      {...handlers}
                    >
                      <svg viewBox="0 0 8 8" className="h-2.5 w-2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                        <line x1="7" y1="1" x2="1" y2="7" />
                        <line x1="7" y1="4.5" x2="4.5" y2="7" />
                      </svg>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
