import { cn } from '@/lib/utils'

/** Small uppercase heading used above panels and sidebar sections. */
export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('block text-[10px] font-semibold uppercase tracking-widest text-muted-foreground', className)}>
      {children}
    </span>
  )
}

/** A titled card on the Tracking dashboard. */
export function Panel({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('flex flex-col rounded-xl border border-border bg-card p-5', className)}>
      <SectionLabel className="mb-2">{title}</SectionLabel>
      {children}
    </div>
  )
}
