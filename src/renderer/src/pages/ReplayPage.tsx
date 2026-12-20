import { useState } from 'react'
import { FolderOpen, Pause, Play, RotateCcw, X } from 'lucide-react'
import { REPLAY_MAX_GAP_MS, REPLAY_SPEEDS, type ReplayLoadResult, type ReplayState } from '@shared/ipc'
import { useConnection } from '@/context/ConnectionContext'
import { formatDuration, useReplay } from '@/state/replay'
import { cn } from '@/lib/utils'

const sectionHeading = 'mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground'
const card = 'rounded-lg border border-border bg-card'
const outlineButton =
  'flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

export default function ReplayPage() {
  const replay = useReplay()

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-8 py-10">
        <h1 className="mb-2 text-xl font-semibold tracking-tight">Replay</h1>
        <p className="mb-8 text-sm text-muted-foreground">
          Play a recorded flight back as if it were live. Tracking, Map and Raw show the replay; nothing is written to
          the flight log.
        </p>
        {replay.status === 'empty' ? <OpenRecording /> : <Player replay={replay} />}
      </div>
    </div>
  )
}

function OpenRecording() {
  const { connected } = useConnection()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function open(load: () => Promise<ReplayLoadResult>) {
    setBusy(true)
    setError(null)
    try {
      const res = await load()
      if (!res.ok && res.error) setError(res.error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h2 className={sectionHeading}>Open a recording</h2>
      <div className={cn(card, 'space-y-4 px-4 py-4')}>
        <div className="flex flex-wrap gap-2">
          <button className={outlineButton} disabled={busy || connected} onClick={() => open(window.api.replay.openFile)}>
            <FolderOpen className="h-4 w-4" />
            Open file…
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          A packets database (<span className="font-mono">.db</span>) or a CSV from{' '}
          <span className="font-mono">export_csv.py</span>.
        </p>
        {connected && <p className="text-xs text-amber-500">Disconnect from the radio to replay a recording.</p>}
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </section>
  )
}

function Player({ replay }: { replay: ReplayState }) {
  const playing = replay.status === 'playing'
  // While dragging, the slider shows where it will seek to; the seek happens on release.
  const [dragging, setDragging] = useState<number | null>(null)
  const shown = dragging ?? replay.position

  function commitSeek() {
    if (dragging === null) return
    void window.api.replay.seek(dragging)
    setDragging(null)
  }

  return (
    <section>
      <h2 className={sectionHeading}>Now playing</h2>
      <div className={cn(card, 'px-5 py-5')}>
        <div className="mb-5 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-sm font-medium">{replay.name}</p>
            <p className="text-xs text-muted-foreground">
              {replay.total.toLocaleString()} frames · {formatDuration(replay.durationMs)}
            </p>
          </div>
          <button
            onClick={() => window.api.replay.close()}
            className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent"
          >
            <X className="h-3.5 w-3.5" />
            Close replay
          </button>
        </div>

        {/* Transport */}
        <div className="mb-4 flex items-center gap-3">
          <button
            onClick={() => (playing ? window.api.replay.pause() : window.api.replay.play())}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
          </button>
          <button
            onClick={() => window.api.replay.seek(0)}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-border transition-colors hover:bg-accent"
            aria-label="Back to start"
            title="Back to start"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <div className="ml-2 font-mono text-sm tabular-nums">
            {formatDuration(replay.elapsedMs)}
            <span className="text-muted-foreground"> / {formatDuration(replay.durationMs)}</span>
          </div>
          <div className="ml-auto text-right text-xs text-muted-foreground">
            {replay.status === 'finished' ? 'Finished' : replay.frameTime ? (
              <>recorded at <span className="font-mono">{replay.frameTime}</span> UTC</>
            ) : 'Ready'}
          </div>
        </div>

        {/* Seek bar, in frames */}
        <input
          type="range"
          min={0}
          max={replay.total}
          value={shown}
          onChange={e => setDragging(Number(e.target.value))}
          onPointerUp={commitSeek}
          onKeyUp={commitSeek}
          className="w-full accent-blue-500"
          aria-label="Seek"
        />
        <p className="mt-1 text-xs tabular-nums text-muted-foreground">
          Frame {shown.toLocaleString()} of {replay.total.toLocaleString()}
        </p>

        {/* Speed */}
        <div className="mt-5 flex items-center gap-3">
          <span className="text-sm font-medium">Speed</span>
          <div className="flex overflow-hidden rounded-md border border-border">
            {REPLAY_SPEEDS.map(s => (
              <button
                key={s}
                onClick={() => window.api.replay.setSpeed(s)}
                className={cn(
                  'border-r border-border px-3 py-1.5 font-mono text-xs transition-colors last:border-r-0',
                  replay.speed === s ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent/50',
                )}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Pauses longer than {REPLAY_MAX_GAP_MS / 1000} s are shortened. Switch to Tracking or Map to watch; the status bar
        has controls too.
      </p>
    </section>
  )
}
