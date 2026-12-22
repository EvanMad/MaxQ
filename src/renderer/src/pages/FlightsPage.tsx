import { useCallback, useEffect, useState } from 'react'
import {
  FileDown,
  FolderOpen,
  LoaderCircle,
  MapPin,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react'
import {
  REPLAY_SPEEDS,
  type FlightInfo,
  type RecordingInfo,
  type RecordingLibraryListing,
  type ReplayLoadResult,
  type ReplayState,
} from '@shared/ipc'
import { rocketOf, type Device } from '@shared/device'
import { ConnectButton, DeviceSignal, useLink } from '@/components/DeviceLinks'
import { EndFlightDialog } from '@/components/FlightDialogs'
import { formatDateTime, openStartFlightDialog, useFlight } from '@/state/flight'
import { NO_PACKETS, useFreshnessClock, type Freshness } from '@/state/freshness'
import { formatDuration, formatLength, useReplay } from '@/state/replay'
import { useRockets, useSelectedRocket } from '@/state/rockets'
import { cn } from '@/lib/utils'

const sectionHeading = 'mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground'
const card = 'rounded-lg border border-border bg-card'
const outlineButton =
  'flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'
const iconButton =
  'flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'

const SHOW_FOLDER = navigator.userAgent.includes('Mac')
  ? 'Show in Finder'
  : navigator.userAgent.includes('Windows')
    ? 'Show in Explorer'
    : 'Show folder'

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
        <h1 className="text-xl font-semibold tracking-tight">Flights</h1>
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
  const rocket = useSelectedRocket()
  return (
    <section className={cn(card, 'flex items-center gap-4 border-dashed px-5 py-4')}>
      <p className="flex-1 text-sm text-muted-foreground">No active flight</p>
      <button
        onClick={openStartFlightDialog}
        disabled={!rocket}
        className="disabled:opacity-50 flex shrink-0 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
      >
        Start flight
      </button>
    </section>
  )
}

function CurrentFlight({ flight }: { flight: FlightInfo }) {
  const freshness = useFreshnessClock()
  // Those left out can still be added.
  const left = rocketOf(flight, useRockets())?.devices.filter(d => !flight.devices.some(f => f.id === d.id)) ?? []
  const [ending, setEnding] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [])
  const elapsed = Math.max(0, Date.now() - new Date(flight.startedAt).getTime())

  return (
    <section>
      <div className={cn(card, 'border-red-500/40 px-5 py-5')}>
        <div className="flex items-start gap-3">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold">{flight.name}</p>
            <p className="text-xs text-muted-foreground">
              {[flight.rocket?.name, flight.location].filter(Boolean).map(t => `${t} · `)}
              {formatDateTime(flight.startedAt)} ·{' '}
              <span className="font-mono tabular-nums">{formatDuration(elapsed)}</span>
            </p>
          </div>
        </div>
        {flight.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{flight.notes}</p>}

        <ul className="mt-4 divide-y divide-border rounded-md border border-border">
          {[...flight.devices, ...left].map(d => (
            <DeviceRow key={d.id} device={d} freshness={freshness.get(d.id) ?? NO_PACKETS} />
          ))}
        </ul>

        <div className="mt-4 flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{flight.frames.toLocaleString()} frames</span>
          <div className="flex-1" />
          <button
            className="flex items-center gap-2 rounded-md border border-red-500/50 px-3 py-2 text-sm font-medium text-red-500 transition-colors hover:bg-red-500/10"
            onClick={() => setEnding(true)}
          >
            <Square className="h-3.5 w-3.5 fill-current" /> End flight
          </button>
        </div>
      </div>
      <EndFlightDialog open={ending} onClose={() => setEnding(false)} />
    </section>
  )
}

function DeviceRow({ device, freshness }: { device: Device; freshness: Freshness }) {
  const link = useLink(device.id)
  return (
    <li className="flex items-center gap-2 py-1.5 pl-3 pr-1.5">
      <div className="min-w-0 flex-1">
        <DeviceSignal device={device} link={link} freshness={freshness} />
      </div>
      <ConnectButton device={device} link={link} />
    </li>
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
    if (res.ok) setNotice(`Saved ${res.path.split(/[\\/]/).pop()}`)
    else if (res.error) setError(res.error)
  }

  const recordings = listing ? sortRecordings(listing.recordings) : []
  const locked = flight !== null || loading !== null

  return (
    <section>
      <div className="mb-4 flex items-center gap-2">
        <h2 className={cn(sectionHeading, 'mb-0 flex-1')}>Recordings</h2>
        <button
          className={cn(outlineButton, 'px-2.5 py-1.5 text-xs')}
          onClick={() => window.api.library.showFolder()}
        >
          <FolderOpen className="h-3.5 w-3.5" /> {SHOW_FOLDER}
        </button>
        <button
          className={cn(outlineButton, 'px-2.5 py-1.5 text-xs')}
          disabled={locked}
          onClick={() => run('…', window.api.replay.openFile as () => Promise<ReplayLoadResult>)}
        >
          Open…
        </button>
      </div>

      {error && <p className="mb-3 text-xs text-destructive">{error}</p>}
      {notice && <p className="mb-3 truncate text-xs text-muted-foreground" title={notice}>{notice}</p>}

      <div className={cn(card, 'divide-y divide-border overflow-hidden')}>
        {listing === null ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : recordings.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">No recordings</p>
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

  const facts = [
    f?.rocket?.name,
    f?.location,
    ...(s ? [formatLength(s.durationMs), `${s.frames.toLocaleString()} frames`] : [r.error]),
  ].filter(Boolean).join(' · ')

  return (
    <div className="flex items-center">
      <button
        onClick={onPlay}
        disabled={disabled || !s}
        title={f?.notes || undefined}
        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 disabled:cursor-default disabled:hover:bg-transparent"
      >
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
          <p className="mt-0.5 truncate text-xs tabular-nums text-muted-foreground">{facts}</p>
          {f?.notes && <p className="mt-0.5 truncate text-xs text-muted-foreground/70">{f.notes}</p>}
        </div>
        {s && (
          <div className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-muted-foreground">
            {s.peakAltitude !== null && s.peakAltitude > 0 && (
              <span className="flex items-center gap-1" title="Peak altitude">
                <Mountain className="h-3.5 w-3.5" />
                {s.peakAltitude.toLocaleString()} m
                {s.peakDevice && <span className="max-w-[8rem] truncate">{s.peakDevice}</span>}
              </span>
            )}
            {s.gpsFrames > 0 && (
              <span className="flex items-center gap-1" title="GPS">
                <MapPin className="h-3.5 w-3.5" />
                GPS
              </span>
            )}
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
        >
          Resume
        </button>
      )}
      {s && (
        <button
          onClick={onExport}
          className={cn(iconButton, 'mr-2 shrink-0')}
          title="Export CSV"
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
      <div className={cn(card, 'px-5 py-5')}>
        <div className="mb-5 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold">{replay.name}</p>
            <p className="text-xs text-muted-foreground">
              {replay.total.toLocaleString()} frames
            </p>
          </div>
          <button
            onClick={() => window.api.replay.close()}
            className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent"
          >
            <X className="h-3.5 w-3.5" />
            Close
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
            {replay.status === 'finished' ? 'Finished' : replay.frameTime && (
              <span className="font-mono">{replay.frameTime.slice(0, 8)} UTC</span>
            )}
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
    </section>
  )
}
