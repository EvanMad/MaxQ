import { useEffect, useState } from 'react'
import { History, Pause, Play, Plug, PlugZap, Square, X } from 'lucide-react'
import { EndFlightDialog } from '@/components/FlightDialogs'
import { useConnection } from '@/context/ConnectionContext'
import { openStartFlightDialog, useFlight } from '@/state/flight'
import { useFreshnessClock, type Freshness } from '@/state/freshness'
import { formatDuration, formatLength, useReplay } from '@/state/replay'
import { useFrames } from '@/state/telemetry'
import { cn } from '@/lib/utils'
import { flightState } from '@shared/packet'

const BLINK_MS = 350

/** Whether a frame arrived just now. */
function useBlink(): boolean {
  const [blink, setBlink] = useState(false)

  useEffect(() => {
    if (!window.api) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = window.api.onTelemetry(event => {
      if (event.type !== 'frame') return
      setBlink(true)
      clearTimeout(timer)
      timer = setTimeout(() => setBlink(false), BLINK_MS)
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [])

  return blink
}

/** Re-renders the caller every `ms` while `active`, so relative times stay current. */
function useTick(ms: number, active: boolean) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setN(n => n + 1), ms)
    return () => clearInterval(id)
  }, [ms, active])
}

const smallButton = 'flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors'

/**
 * Always shows which of the three modes the app is in: no flight, recording a
 * flight, or replaying a recording.
 */
export default function StatusBar() {
  const replay = useReplay()
  const flight = useFlight()
  const blink = useBlink()
  const link = useFreshnessClock()
  useTick(1000, flight !== null)

  return (
    <div
      className={cn(
        'flex h-11 flex-shrink-0 items-center gap-3 border-b px-4',
        !flight && replay.status === 'empty' ? 'border-border bg-background'
        : link.level === 'late' ? 'border-amber-500/60 bg-amber-500/15'
        : link.level === 'lost' ? 'border-red-500/70 bg-red-500/20'
        : flight ? 'border-red-500/30 bg-red-500/[0.04]'
        : 'border-border bg-background',
      )}
    >
      {replay.status !== 'empty' ? (
        <ReplayStatus name={replay.name} link={link} blink={blink} />
      ) : flight ? (
        <FlightStatus name={flight.name} startedAt={flight.startedAt} link={link} blink={blink} />
      ) : (
        <IdleStatus />
      )}
    </div>
  )
}

/** The rocket's flight state, as of the last packet. */
function RocketState() {
  const latest = useFrames().at(-1)
  if (!latest) return null
  return (
    <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider" title="Flight state in the last packet">
      {flightState(latest.packet.status)}
    </span>
  )
}

/** Time since the last packet, as a warning once packets are overdue. */
function LinkAge({ link: { level, ageMs } }: { link: Freshness }) {
  if (ageMs === null) return null
  if (level === 'live') {
    return (
      <>
        <span className="text-muted-foreground/30">·</span>
        <span className="text-xs text-muted-foreground/60">last packet just now</span>
      </>
    )
  }
  return (
    <span className={cn('whitespace-nowrap text-xs font-semibold tabular-nums', level === 'lost' ? 'text-red-500' : 'text-amber-500')}>
      {level === 'lost' ? 'Signal lost' : 'No packets'} · {formatLength(ageMs)}
    </span>
  )
}

function Dot({ className, ping }: { className: string; ping?: string }) {
  return (
    <span className="relative flex h-2.5 w-2.5 items-center justify-center">
      {ping && <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-75', ping)} />}
      <span className={cn('relative inline-flex h-2 w-2 rounded-full transition-colors duration-200', className)} />
    </span>
  )
}

function IdleStatus() {
  return (
    <>
      <Dot className="bg-muted-foreground/30" />
      <span className="text-xs text-muted-foreground">No active flight</span>
      <div className="flex-1" />
      <button
        onClick={openStartFlightDialog}
        className={cn(smallButton, 'border-transparent bg-primary text-primary-foreground hover:opacity-90')}
      >
        Start flight
      </button>
    </>
  )
}

function FlightStatus({
  name,
  startedAt,
  link,
  blink,
}: {
  name: string
  startedAt: string
  link: Freshness
  blink: boolean
}) {
  const { connected, status, toggle } = useConnection()
  const [ending, setEnding] = useState(false)
  const elapsed = Date.now() - new Date(startedAt).getTime()

  return (
    <>
      <span className="flex items-center gap-1.5 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-red-500">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
        REC
      </span>
      <span className="max-w-[16rem] truncate text-xs font-medium" title={name}>
        {name}
      </span>
      <span className="font-mono text-xs tabular-nums text-muted-foreground">{formatDuration(Math.max(0, elapsed))}</span>

      <span className="mx-1 h-4 w-px bg-border" />

      <Dot
        className={blink ? 'bg-green-300' : link.level === 'lost' ? 'bg-red-500' : link.level === 'late' ? 'bg-amber-500' : connected ? 'bg-green-500' : 'bg-muted-foreground/30'}
        ping={blink ? 'bg-green-400' : undefined}
      />
      <span className="truncate text-xs text-muted-foreground">{status}</span>
      <LinkAge link={link} />
      <RocketState />

      <div className="flex-1" />

      <button
        onClick={toggle}
        className={cn(
          smallButton,
          connected ? 'border-border text-muted-foreground hover:bg-accent' : 'border-border hover:bg-accent',
        )}
      >
        {connected ? <><PlugZap className="h-3.5 w-3.5" /> Disconnect</> : <><Plug className="h-3.5 w-3.5" /> Connect</>}
      </button>
      <button
        onClick={() => setEnding(true)}
        className={cn(smallButton, 'border-red-500/50 text-red-500 hover:bg-red-500/10')}
      >
        <Square className="h-3 w-3 fill-current" /> End flight
      </button>
      <EndFlightDialog open={ending} onClose={() => setEnding(false)} />
    </>
  )
}

function ReplayStatus({ name, link, blink }: { name: string | null; link: Freshness; blink: boolean }) {
  return (
    <>
      <Dot className={blink ? 'bg-blue-300' : 'bg-blue-500'} ping={blink ? 'bg-blue-400' : undefined} />
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <History className="h-3.5 w-3.5 shrink-0 text-blue-400" />
        Replay · <span className="truncate font-medium text-foreground">{name}</span>
      </span>
      <LinkAge link={link} />
      <RocketState />
      <div className="flex-1" />
      <ReplayControls />
    </>
  )
}

/** Shown while a replay is loaded, so it can be paused from any page. */
function ReplayControls() {
  const replay = useReplay()
  const playing = replay.status === 'playing'
  const iconButton = 'flex h-7 w-7 items-center justify-center rounded-md border border-border transition-colors hover:bg-accent'

  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs tabular-nums text-muted-foreground">
        {formatDuration(replay.elapsedMs)} / {formatDuration(replay.durationMs)}
        {replay.speed !== 1 && <span className="ml-1.5">{replay.speed}×</span>}
      </span>
      <button
        onClick={() => (playing ? window.api.replay.pause() : window.api.replay.play())}
        className={iconButton}
        aria-label={playing ? 'Pause replay' : 'Play replay'}
        title={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      </button>
      <button onClick={() => window.api.replay.close()} className={iconButton} aria-label="Close replay" title="Close replay">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
