import { useEffect, useState } from 'react'
import { Plug, PlugZap, RotateCw } from 'lucide-react'
import type { Device, Link } from '@shared/device'
import { cn } from '@/lib/utils'
import { useLinks } from '@/state/rockets'
import type { Freshness } from '@/state/freshness'
import { formatLength } from '@/state/replay'

const BLINK_MS = 350

/** Whether a frame arrived from the device just now. */
function useBlink(device: string): boolean {
  const [blink, setBlink] = useState(false)

  useEffect(() => {
    if (!window.api) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = window.api.onTelemetry(event => {
      if (event.type !== 'frame' || event.frame.device !== device) return
      setBlink(true)
      clearTimeout(timer)
      timer = setTimeout(() => setBlink(false), BLINK_MS)
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [device])

  return blink
}

/** A device's signal: its name, and how long it has been silent once packets are overdue. */
export function DeviceSignal({ device, link, freshness, replay = false }: {
  device: Device
  /** Its radio's connection; none in a replay, or before it has been told to connect. */
  link?: Link
  freshness: Freshness
  replay?: boolean
}) {
  const blink = useBlink(device.id)
  const { level, ageMs } = freshness
  const problem = link?.error ?? null
  const up = replay || link?.status === 'connected'

  const dot =
    blink ? (replay ? 'bg-blue-300' : 'bg-green-300')
    : level === 'lost' ? 'bg-red-500'
    : level === 'late' ? 'bg-amber-500'
    : problem ? 'bg-red-500'
    : up ? (replay ? 'bg-blue-500' : 'bg-green-500')
    : 'bg-muted-foreground/30'

  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs">
      <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
        {blink && <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-75', replay ? 'bg-blue-400' : 'bg-green-400')} />}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full transition-colors duration-200', dot)} />
      </span>
      <span className="max-w-40 shrink-0 truncate text-muted-foreground" title={link?.reply ?? undefined}>{device.name}</span>
      {level !== 'live' && ageMs !== null && (
        <span className={cn('whitespace-nowrap font-semibold tabular-nums', level === 'lost' ? 'text-red-500' : 'text-amber-500')}>
          {level === 'lost' ? 'Signal lost' : 'No packets'} · {formatLength(ageMs)}
        </span>
      )}
      {problem ? (
        <span className="truncate text-red-500" title={problem}>{problem}</span>
      ) : link?.status === 'connecting' ? (
        <span className="whitespace-nowrap text-muted-foreground">Connecting…</span>
      ) : up && ageMs === null && !replay ? (
        <span className="whitespace-nowrap text-muted-foreground">Waiting…</span>
      ) : null}
    </span>
  )
}

/** Connects or disconnects one device's radio. */
export function ConnectButton({ device, link, className }: { device: Device; link?: Link; className?: string }) {
  const up = link !== undefined && link.status !== 'off'
  const label = up ? 'Disconnect' : link?.error ? 'Retry' : 'Connect'
  const Icon = up ? PlugZap : link?.error ? RotateCw : Plug
  return (
    <button
      onClick={() => void (up ? window.api.devices.disconnect(device.id) : window.api.devices.connect(device.id))}
      disabled={link?.status === 'connecting'}
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border transition-colors hover:bg-accent disabled:opacity-50',
        up && 'text-muted-foreground',
        className,
      )}
      title={`${label} ${device.name}`}
      aria-label={`${label} ${device.name}`}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  )
}

export function useLink(device: string): Link | undefined {
  return useLinks().find(l => l.device === device)
}
