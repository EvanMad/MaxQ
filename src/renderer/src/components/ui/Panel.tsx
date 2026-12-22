import { createContext, useContext } from 'react'
import { useFreshness } from '@/state/freshness'
import { formatLength } from '@/state/replay'
import { cn } from '@/lib/utils'

/** Small uppercase heading used above panels and sidebar sections. */
export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('block text-[10px] font-semibold uppercase tracking-widest text-muted-foreground', className)}>
      {children}
    </span>
  )
}

/** A short warning beside a panel's title. */
export function PanelWarning({ children, severe = false }: { children: React.ReactNode; severe?: boolean }) {
  return (
    <span
      className={cn(
        'shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none',
        severe ? 'bg-red-500/15 text-red-500' : 'bg-amber-500/15 text-amber-500',
      )}
    >
      {children}
    </span>
  )
}

/** The device a panel shows, when the flight has several and so it needs saying. */
export const PanelDevice = createContext<string | null>(null)

/** A titled card that fills its cell on a page grid. When packets stop arriving it shows its age and dims. */
export function Panel({
  title,
  aside,
  warning,
  dimWhenStale = true,
  className,
  children,
}: {
  title: string
  /** Shown at the right of the title. */
  aside?: React.ReactNode
  /** A PanelWarning shown after the title. */
  warning?: React.ReactNode
  /** False for panels still needed at full brightness after losing signal, such as the last position. */
  dimWhenStale?: boolean
  className?: string
  children: React.ReactNode
}) {
  const { level, ageMs } = useFreshness()
  const device = useContext(PanelDevice)
  const stale = level !== 'live'
  return (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card p-4',
        stale && dimWhenStale && '[&>*:not(:first-child)]:opacity-40',
        className,
      )}
    >
      <div className="mb-2 flex min-w-0 items-center gap-2">
        <SectionLabel className="shrink-0">{title}</SectionLabel>
        {device && <span className="truncate text-[10px] text-muted-foreground">{device}</span>}
        {stale && ageMs !== null && <PanelWarning severe={level === 'lost'}>{formatLength(ageMs)} old</PanelWarning>}
        {warning}
        {aside && (
          // Hidden while the page is being edited, where the panel's edit buttons sit.
          <div className="ml-auto truncate font-mono text-xs text-muted-foreground group-data-[editing]/grid:invisible">{aside}</div>
        )}
      </div>
      {children}
    </div>
  )
}
