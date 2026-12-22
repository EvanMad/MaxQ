import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface MenuItem {
  label: string
  icon?: LucideIcon
  destructive?: boolean
  disabled?: boolean
  onSelect: () => void
}

/**
 * A right-click menu at a point on screen, kept inside the window. Closes on
 * a choice, a click elsewhere, Escape, or the window losing focus.
 */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: readonly MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({ left: Math.min(x, window.innerWidth - width - 4), top: Math.min(y, window.innerHeight - height - 4) })
    el.querySelector('button')?.focus()
  }, [x, y])

  useEffect(() => {
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onClose()
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={pos}
      onContextMenu={e => e.preventDefault()}
      className="fixed z-[2000] min-w-32 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
    >
      {items.map(({ label, icon: Icon, destructive, disabled, onSelect }) => (
        <button
          key={label}
          role="menuitem"
          disabled={disabled}
          onClick={() => {
            onClose()
            onSelect()
          }}
          className={cn(
            'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50',
            destructive && 'text-destructive',
          )}
        >
          {Icon && <Icon className="h-4 w-4" />}
          {label}
        </button>
      ))}
    </div>,
    document.body,
  )
}
