import { useEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

/** A modal dialog. Escape or a click outside closes it, unless `locked` (e.g. while saving). */
export function Dialog({
  open,
  onClose,
  title,
  description,
  locked = false,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  title: React.ReactNode
  description?: React.ReactNode
  locked?: boolean
  className?: string
  children: React.ReactNode
}) {
  const titleId = useId()

  useEffect(() => {
    if (!open || locked) return
    // Captured, and marked handled, so Escape closes only the dialog and not what is behind it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, locked, onClose])

  if (!open) return null
  return createPortal(
    // Above Leaflet's panes, which go up to z-index 1000.
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={e => e.target === e.currentTarget && !locked && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn('w-full max-w-md rounded-lg border border-border bg-card p-6 text-card-foreground shadow-xl', className)}
      >
        <h2 id={titleId} className="text-base font-semibold tracking-tight">
          {title}
        </h2>
        {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
        <div className="mt-5">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export const buttonStyles = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-50',
  outline:
    'inline-flex items-center justify-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50',
  destructive:
    'inline-flex items-center justify-center gap-2 rounded-md bg-destructive px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-50',
}
