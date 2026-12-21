/** A value beside its dial when the panel is wide, above it when narrow. */
export function DialLayout({ value, dial }: { value: string; dial: React.ReactNode }) {
  return (
    <div className="@container min-h-0 flex-1">
      <div className="flex h-full flex-col gap-2 @[16rem]:flex-row @[16rem]:items-center @[16rem]:gap-4">
        <span className="shrink-0 font-mono text-3xl font-semibold tabular-nums">{value}</span>
        <div className="flex min-h-0 flex-1 items-center justify-center">{dial}</div>
      </div>
    </div>
  )
}
