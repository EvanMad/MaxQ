import { useCallback, useEffect, useState } from 'react'
import {
  FileDown,
  FolderOpen,
  LoaderCircle,
  MapPin,
  Mountain,
  Pause,
  Play,
  Plug,
  PlugZap,
  RefreshCw,
  Rocket,
  RotateCcw,
  Square,
  X,
} from 'lucide-react'
import {
  REPLAY_MAX_GAP_MS,
  REPLAY_SPEEDS,
  RECORDING_EXTENSION,
  type FlightInfo,
  type RecordingInfo,
  type RecordingLibraryListing,
  type ReplayLoadResult,
  type ReplayState,
} from '@shared/ipc'
import { EndFlightDialog } from '@/components/FlightDialogs'
import { useConnection } from '@/context/ConnectionContext'
import { formatDateTime, openStartFlightDialog, useFlight } from '@/state/flight'
import { formatDuration, useReplay } from '@/state/replay'
import { cn } from '@/lib/utils'

const sectionHeading = 'mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground'
const card = 'rounded-lg border border-border bg-card'
const outlineButton =
  'flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'
const iconButton =
  'flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'

/**
 * Flights: start or end the flight being recorded, and browse and replay
 * recordings. Only one of recording and replaying happens at a time.
 */
export default function FlightsPage() {
  const replay = useReplay()
  const flight = useFlight()

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-10 px-8 py-10">
        <div>
          <h1 className="mb-2 text-xl font-semibold tracking-tight">Flights</h1>
          <p className="text-sm text-muted-foreground">
            Start a flight to record what the radio receives, or replay an earlier one. Replays are never recorded.
          </p>
        </div>
        {replay.status !== 'empty' ? (
          <Player replay={replay} />
        ) : (
          <>
            {flight ? <CurrentFlight flight={flight} /> : <NoFlight />}
            <Library flight={flight} />
          </>
        )}
      </div>
    </div>
  )
}

function NoFlight() {
  return (
    <section className={cn(card, 'flex items-center gap-4 border-dashed px-5 py-5')}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent">
        <Rocket className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">No flight in progress</p>
        <p className="text-xs text-muted-foreground">Start one before launch. Nothing the radio receives is saved until you do.</p>
      </div>
      <button
        onClick={openStartFlightDialog}
        className="flex shrink-0 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
      >
        Start new flight
      </button>
    </section>
  )
}

function CurrentFlight({ flight }: { flight: FlightInfo }) {
  const { connected, status, toggle } = useConnection()
  const [ending, setEnding] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [])
  const elapsed = Math.max(0, Date.now() - new Date(flight.startedAt).getTime())

  return (
    <section>
      <h2 className={sectionHeading}>Recording now</h2>
      <div className={cn(card, 'border-red-500/40 px-5 py-5')}>
        <div className="flex items-start gap-3">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold">{flight.name}</p>
            <p className="text-xs text-muted-foreground">
              Started {formatDateTime(flight.startedAt)} ·{' '}
              <span className="font-mono tabular-nums">{formatDuration(elapsed)}</span>
            </p>
          </div>
        </div>
        {flight.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{flight.notes}</p>}

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-md bg-accent/40 px-3 py-2">
            <dt className="text-xs text-muted-foreground">Frames recorded</dt>
            <dd className="font-mono tabular-nums">{flight.frames.toLocaleString()}</dd>
          </div>
          <div className="min-w-0 rounded-md bg-accent/40 px-3 py-2">
            <dt className="text-xs text-muted-foreground">Radio</dt>
            <dd className={cn('truncate', connected ? 'text-green-500' : 'text-muted-foreground')} title={status}>
              {connected ? status : 'Not connected'}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex items-center gap-2">
          <button className={outlineButton} onClick={toggle}>
            {connected ? <><PlugZap className="h-4 w-4" /> Disconnect radio</> : <><Plug className="h-4 w-4" /> Connect radio</>}
          </button>
          <div className="flex-1" />
          <button
            className="flex items-center gap-2 rounded-md border border-red-500/50 px-3 py-2 text-sm font-medium text-red-500 transition-colors hover:bg-red-500/10"
            onClick={() => setEnding(true)}
          >
            <Square className="h-3.5 w-3.5 fill-current" /> End flight
          </button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Saving to <span className="font-mono">{flight.file}</span>. Disconnecting the radio doesn't end the flight.
        </p>
      </div>
      <EndFlightDialog open={ending} onClose={() => setEnding(false)} />
    </section>
  )
}

/** Newest flight first; files that aren't readable recordings go last. */
function sortRecordings(list: RecordingInfo[]): RecordingInfo[] {
  const started = (r: RecordingInfo) => r.flight?.startedAt ?? ''
  return [...list].sort(
    (a, b) =>
      Number(!a.flight) - Number(!b.flight) || started(b).localeCompare(started(a)) || a.file.localeCompare(b.file),
  )
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** `HH:MM` from `HH:MM:SS.mmm`. */
const hhmm = (ts: string) => ts.slice(0, 5)

function Library({ flight }: { flight: FlightInfo | null }) {
  const [listing, setListing] = useState<RecordingLibraryListing | null>(null)
  const [loading, setLoading] = useState<string | null>(null) // file being opened, or '…' for the dialog
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const refresh = useCallback(() => {
    void window.api.library.list().then(setListing)
  }, [])

  // Read the folder on arrival, when a flight starts or ends, and whenever the
  // app regains focus, so files dropped into it show up without a restart.
  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh, flight?.file])

  async function run(key: string, action: () => Promise<{ ok: boolean; error?: string }>) {
    setLoading(key)
    setError(null)
    setNotice(null)
    try {
      const res = await action()
      if (!res.ok && res.error) setError(res.error)
    } finally {
      setLoading(null)
    }
  }

  async function exportCsv(file: string) {
    setError(null)
    setNotice(null)
    const res = await window.api.library.exportCsv(file)
    if (res.ok) setNotice(`Exported to ${res.path}`)
    else if (res.error) setError(res.error)
  }

  const recordings = listing ? sortRecordings(listing.recordings) : []
  const folderName = listing?.dir.split(/[\\/]/).filter(Boolean).pop() ?? ''
  const locked = flight !== null || loading !== null

  return (
    <section>
      <div className="mb-4 flex items-center gap-2">
        <h2 className={cn(sectionHeading, 'mb-0 flex-1')}>Recordings</h2>
        <button className={iconButton} onClick={refresh} title="Refresh" aria-label="Refresh">
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
        <button
          className={cn(outlineButton, 'px-2.5 py-1.5 text-xs')}
          onClick={() => window.api.library.showFolder()}
          title={listing?.dir}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Show folder
        </button>
        <button
          className={cn(outlineButton, 'px-2.5 py-1.5 text-xs')}
          disabled={locked}
          onClick={() => run('…', window.api.replay.openFile as () => Promise<ReplayLoadResult>)}
        >
          Open {RECORDING_EXTENSION} file…
        </button>
      </div>

      {flight && <p className="mb-3 text-xs text-muted-foreground">End the flight to replay a recording.</p>}
      {error && <p className="mb-3 text-xs text-destructive">{error}</p>}
      {notice && <p className="mb-3 truncate text-xs text-muted-foreground" title={notice}>{notice}</p>}

      <div className={cn(card, 'divide-y divide-border overflow-hidden')}>
        {listing === null ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">Reading recordings…</p>
        ) : recordings.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-muted-foreground">
            <p>No recordings yet.</p>
            <p className="mt-1 text-xs">
              Flights you record appear here, as <span className="font-mono">{RECORDING_EXTENSION}</span> files in{' '}
              <span className="font-mono">{folderName}/</span>.
            </p>
          </div>
        ) : (
          recordings.map(r => (
            <RecordingRow
              key={r.file}
              recording={r}
              loading={loading === r.file}
              disabled={locked}
              onPlay={() => run(r.file, () => window.api.replay.openRecording(r.file))}
              onResume={() => run(r.file, () => window.api.flight.resume(r.file))}
              onExport={() => exportCsv(r.file)}
            />
          ))
        )}
      </div>
      {listing && recordings.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          From <span className="font-mono" title={listing.dir}>{folderName}/</span>.
          {flight && ' The flight being recorded appears here when it ends.'}
        </p>
      )}
    </section>
  )
}

function RecordingRow({
  recording: r,
  loading,
  disabled,
  onPlay,
  onResume,
  onExport,
}: {
  recording: RecordingInfo
  loading: boolean
  disabled: boolean
  onPlay: () => void
  onResume: () => void
  onExport: () => void
}) {
  const s = r.summary
  const f = r.flight
  const interrupted = f !== null && f.endedAt === null

  const facts: string[] = []
  if (s) {
    facts.push(formatDuration(s.durationMs), `${s.frames.toLocaleString()} frames`)
    if (s.sessions > 1) facts.push(`${s.sessions} sessions`)
    else if (s.firstTime && s.lastTime) facts.push(`${hhmm(s.firstTime)}–${hhmm(s.lastTime)} UTC`)
  } else {
    facts.push(r.error ?? 'Can’t be replayed')
  }
  facts.push(formatSize(r.sizeBytes))

  return (
    <div className="flex items-center">
      <button
        onClick={onPlay}
        disabled={disabled || !s}
        title={f ? `${r.file}${f.notes ? `\n\n${f.notes}` : ''}` : r.file}
        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 disabled:cursor-default disabled:hover:bg-transparent"
      >
        <Rocket className={cn('h-4 w-4 shrink-0', s ? 'text-muted-foreground' : 'text-muted-foreground/40')} />
        <div className={cn('min-w-0 flex-1', !s && 'opacity-50')}>
          <div className="flex items-baseline gap-2">
            <p className={cn('truncate text-sm font-medium', !f && 'font-mono')}>{f?.name ?? r.file}</p>
            {f && <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(f.startedAt)}</span>}
            {interrupted && (
              <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-px text-[10px] font-medium text-amber-500">
                Interrupted
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs tabular-nums text-muted-foreground">{facts.join(' · ')}</p>
          {f?.notes && <p className="mt-0.5 truncate text-xs text-muted-foreground/70">{f.notes}</p>}
        </div>
        {s && (
          <div className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-muted-foreground">
            {s.peakAltitude !== null && s.peakAltitude > 0 && (
              <span className="flex items-center gap-1" title="Peak altitude">
                <Mountain className="h-3.5 w-3.5" />
                {s.peakAltitude.toLocaleString()} m
              </span>
            )}
            <span
              className={cn('flex items-center gap-1', s.gpsFrames === 0 && 'opacity-40')}
              title={s.gpsFrames > 0 ? `GPS position in ${s.gpsFrames.toLocaleString()} frames` : 'No GPS fix'}
            >
              <MapPin className="h-3.5 w-3.5" />
              {s.gpsFrames > 0 ? 'GPS' : 'No GPS'}
            </span>
            {loading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 text-foreground/70" />
            )}
          </div>
        )}
      </button>
      {interrupted && (
        <button
          onClick={onResume}
          disabled={disabled}
          className="mr-3 shrink-0 rounded-md border border-amber-500/50 px-2.5 py-1 text-xs font-medium text-amber-500 transition-colors hover:bg-amber-500/10 disabled:pointer-events-none disabled:opacity-40"
          title="Continue recording into this flight"
        >
          Resume
        </button>
      )}
      {s && (
        <button
          onClick={onExport}
          className={cn(iconButton, 'mr-2 shrink-0')}
          title="Export as CSV"
          aria-label={`Export ${f?.name ?? r.file} as CSV`}
        >
          <FileDown className="h-4 w-4" />
        </button>
      )}
    </div>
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
