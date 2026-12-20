import { useEffect, useState } from 'react'
import { History, Pause, Play, Plug, PlugZap, X } from 'lucide-react'
import { useConnection } from '@/context/ConnectionContext'
import { formatDuration, useReplay } from '@/state/replay'
import { cn } from '@/lib/utils'

const BLINK_MS = 350

function timeSince(date: Date): string {
  const s = Math.floor((Date.now() - date.getTime()) / 1000)
  if (s < 5)  return 'just now'
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  return `${Math.floor(s / 3600)}h ago`
}

/** When the last live frame arrived, and whether one arrived just now. */
function useLinkActivity() {
  const [lastPacketAt, setLastPacketAt] = useState<Date | null>(null)
  const [blink, setBlink] = useState(false)

  useEffect(() => {
    if (!window.api) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = window.api.onTelemetry(event => {
      if (event.type !== 'frame') return
      setLastPacketAt(new Date())
      setBlink(true)
      clearTimeout(timer)
      timer = setTimeout(() => setBlink(false), BLINK_MS)
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [])

  return { lastPacketAt, blink }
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

export default function StatusBar() {
  const { connected, status, toggle } = useConnection()
  const { lastPacketAt, blink } = useLinkActivity()
  const replay = useReplay()
  const replaying = replay.status !== 'empty'
  useTick(1000, lastPacketAt !== null)

  return (
    <div className="flex flex-shrink-0 items-center gap-3 border-b border-border bg-background px-4 py-2">
      {/* Indicator dot */}
      <span className="relative flex h-2.5 w-2.5 items-center justify-center">
        {blink && (
          <span className={cn(
            'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
            replaying ? 'bg-blue-400' : 'bg-green-400'
          )} />
        )}
        <span className={cn(
          'relative inline-flex h-2 w-2 rounded-full transition-colors duration-200',
          blink && replaying ? 'bg-blue-300' :
          blink              ? 'bg-green-300' :
          replaying          ? 'bg-blue-500' :
          connected          ? 'bg-green-500' :
                               'bg-muted-foreground/30'
        )} />
      </span>

      {/* Status text */}
      {replaying ? (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <History className="h-3.5 w-3.5 text-blue-400" />
          Replay · <span className="font-mono">{replay.name}</span>
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">{status}</span>
      )}

      {/* Last packet */}
      {lastPacketAt && (
        <>
          <span className="text-muted-foreground/30">·</span>
          <span className="text-xs text-muted-foreground/60">
            last packet <span className="tabular-nums">{timeSince(lastPacketAt)}</span>
          </span>
        </>
      )}

      {/* Spacer */}
      <div className="flex-1" />

      {replaying ? <ReplayControls /> : (
      /* Connect / disconnect */
      <button
        onClick={toggle}
        className={cn(
          'flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
          connected
            ? 'border-destructive/50 text-destructive hover:bg-destructive/10'
            : 'border-border hover:bg-accent'
        )}
      >
        {connected
          ? <><PlugZap className="h-3.5 w-3.5" /> Disconnect</>
          : <><Plug    className="h-3.5 w-3.5" /> Connect</>
        }
      </button>
      )}
    </div>
  )
}

/** Shown in place of Connect while a replay is loaded, so it can be paused from any page. */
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
