import { cn } from '@/lib/utils'

/** Small uppercase heading used above panels and sidebar sections. */
export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('block text-[10px] font-semibold uppercase tracking-widest text-muted-foreground', className)}>
      {children}
    </span>
  )
}

/** A titled card that fills its cell on the Tracking grid. */
export function Panel({
  title,
  aside,
  className,
  children,
}: {
  title: string
  /** Shown at the right of the title. */
  aside?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card p-4', className)}>
      <div className="mb-2 flex min-w-0 items-center gap-2">
        <SectionLabel className="truncate">{title}</SectionLabel>
        {aside && (
          // Hidden while the Tracking grid is being edited, where the panel's edit buttons sit.
          <div className="ml-auto truncate font-mono text-xs text-muted-foreground group-data-[editing]/grid:invisible">{aside}</div>
        )}
      </div>
      {children}
    </div>
  )
}
