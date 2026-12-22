import { useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * Items that can be dragged into a new order. Each list only takes drops of
 * its own items, so items never move between lists.
 */
export function SortableList<T extends { id: string }>({
  items,
  onMove,
  locked = false,
  children,
}: {
  items: readonly T[]
  /** Called with the item's new index once dropped. */
  onMove: (id: string, index: number) => void
  locked?: boolean
  children: (item: T) => React.ReactNode
}) {
  const [dragging, setDragging] = useState<string | null>(null)
  /** Where the item would land: before the item at this index (items.length for the end). */
  const [dropAt, setDropAt] = useState<number | null>(null)

  function end() {
    setDragging(null)
    setDropAt(null)
  }

  function drop() {
    if (dragging && dropAt != null) {
      const from = items.findIndex(i => i.id === dragging)
      const to = from < dropAt ? dropAt - 1 : dropAt
      if (to !== from) onMove(dragging, to)
    }
    end()
  }

  const marker = 'pointer-events-none absolute left-1 right-1 h-0.5 rounded bg-foreground/60'

  return items.map((item, i) => (
    <div
      key={item.id}
      draggable={!locked}
      className={cn('relative', dragging === item.id && 'opacity-40')}
      onDragStart={e => {
        e.dataTransfer.effectAllowed = 'move'
        setDragging(item.id)
      }}
      onDragEnd={end}
      onDragOver={e => {
        if (!dragging) return // another list's item
        e.preventDefault()
        const box = e.currentTarget.getBoundingClientRect()
        setDropAt(e.clientY > box.top + box.height / 2 ? i + 1 : i)
      }}
      onDrop={drop}
    >
      {dragging && dropAt === i && <div className={cn(marker, '-top-[3px]')} />}
      {children(item)}
      {dragging && dropAt === items.length && i === items.length - 1 && <div className={cn(marker, '-bottom-[3px]')} />}
    </div>
  ))
}
