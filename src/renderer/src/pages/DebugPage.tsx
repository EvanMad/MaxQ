import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLinks } from '@/state/devices'
import { useTelemetry, type ParsedFrame } from '@/state/telemetry'
import { cn } from '@/lib/utils'

/** The list shows only the newest; a whole flight's rows would be slow to draw. */
const LIST_LIMIT = 500

export default function DebugPage() {
  const waiting = useLinks().some(l => l.status === 'connected')
  const data = useTelemetry()
  const total = data.reduce((n, d) => n + d.frames.length, 0)
  /** Every device's, newest first. */
  const frames = useMemo(
    () => data.flatMap(d => d.frames.slice(-LIST_LIMIT)).sort((a, b) => b.id - a.id).slice(0, LIST_LIMIT),
    [data],
  )
  /** Only needed to tell several apart. */
  const names = useMemo(() => new Map(data.length > 1 ? data.map(d => [d.device.id, d.device.name]) : []), [data])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [auto, setAuto] = useState(true)
  const listRef = useRef<HTMLDivElement>(null)

  const newestId = frames[0]?.id ?? null
  // Keyed on the newest id rather than the count, which stops changing once the buffer is full.
  useEffect(() => {
    if (auto) listRef.current?.scrollTo({ top: 0 })
  }, [auto, newestId])

  const effectiveId = auto ? newestId : selectedId
  const selected = useMemo(() => frames.find(f => f.id === effectiveId) ?? null, [frames, effectiveId])

  const select = useCallback((id: number) => {
    setAuto(false)
    setSelectedId(id)
  }, [])

  return (
    <div className="flex h-full flex-col">
      {/* Subheader */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-2">
        <span className="flex-1 text-xs text-muted-foreground">{total.toLocaleString()} packets{total > LIST_LIMIT && `, newest ${LIST_LIMIT} listed`}</span>
        <button
          onClick={() => setAuto(a => !a)}
          className={cn(
            'flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
            auto
              ? 'border-green-500/50 bg-green-500/10 text-green-500'
              : 'border-border text-muted-foreground hover:bg-accent'
          )}
        >
          AUTO
        </button>
      </div>

      {/* Split pane */}
      <div className="flex flex-1 overflow-hidden">
        <div ref={listRef} className="w-64 flex-shrink-0 overflow-y-auto border-r border-border">
          {frames.length === 0 && (
            <p className="px-4 py-6 text-center text-xs text-muted-foreground">
              {waiting ? 'Waiting…' : 'No packets'}
            </p>
          )}
          {frames.map(f => (
            <PacketRow key={f.id} frame={f} device={names.get(f.device)} selected={effectiveId === f.id} onSelect={select} />
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {selected ? (
            <PacketDetail frame={selected} />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              Select a packet
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** Memoised: a new frame re-renders only the rows whose selection changed. */
const PacketRow = memo(function PacketRow({
  frame: f, device, selected, onSelect,
}: { frame: ParsedFrame; device?: string; selected: boolean; onSelect: (id: number) => void }) {
  return (
    <button
      onClick={() => onSelect(f.id)}
      className={cn(
        'w-full border-b border-border px-3 py-2 text-left transition-colors',
        selected ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
      )}
    >
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-xs text-muted-foreground">{f.timestamp}</span>
        {f.values.rssi != null && <span className="text-[10px] text-muted-foreground">{f.values.rssi} dBm</span>}
      </div>
      <div className="mt-0.5 flex items-baseline justify-between">
        <span className="truncate text-xs font-medium">{device ?? `UID ${f.unitId ?? '—'}`}</span>
        {f.values.sats != null && <span className="text-[10px] text-muted-foreground">{f.values.sats} sats</span>}
      </div>
    </button>
  )
})

function PacketDetail({ frame }: { frame: ParsedFrame }) {
  return (
    <div className="p-5">
      <div className="mb-4 flex gap-4 text-sm">
        <span className="text-muted-foreground">RSSI</span>
        <span className="font-mono font-medium">{frame.values.rssi != null ? `${frame.values.rssi} dBm` : '—'}</span>
        <span className="text-muted-foreground">SNR</span>
        <span className="font-mono font-medium">{frame.values.snr != null ? `${frame.values.snr} dB` : '—'}</span>
        <span className="ml-auto font-mono text-xs text-muted-foreground">{frame.timestamp}</span>
      </div>

      <div className="mb-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
        {frame.driver.details(frame).map(([label, value]) => (
          <div key={label} className="contents">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="font-mono text-xs">{value}</span>
          </div>
        ))}
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium uppercase tracking-widest text-muted-foreground">Raw Hex</p>
        <p className="break-all rounded-md bg-muted/50 p-3 font-mono text-[11px] leading-relaxed">
          {frame.payload.match(/.{1,2}/g)?.join(' ')}
        </p>
      </div>
    </div>
  )
}
