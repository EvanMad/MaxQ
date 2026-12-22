import { useEffect, useState } from 'react'
import { History, Pause, Play, Plus, Square, X } from 'lucide-react'
import type { Device } from '@shared/device'
import { ConnectButton, DeviceSignal, useLink } from '@/components/DeviceLinks'
import { Combobox } from '@/components/ui/Combobox'
import { EndFlightDialog } from '@/components/FlightDialogs'
import type { FlightInfo } from '@shared/ipc'
import { openStartFlightDialog, useFlight } from '@/state/flight'
import { NO_PACKETS, useFreshnessClock, worstLevel, type Freshness } from '@/state/freshness'
import { formatDuration, useReplay } from '@/state/replay'
import { rocketFromRecording, useCurrentRocket } from '@/state/currentRocket'
import { saveRockets, selectRocket, useRockets, useSelectedRocket } from '@/state/rockets'
import { dashboards } from '@/pages/dashboard/store'
import { useTelemetry } from '@/state/telemetry'
import { cn } from '@/lib/utils'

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
  const freshness = useFreshnessClock()
  const level = worstLevel(freshness.values())
  useTick(1000, flight !== null)

  return (
    <div
      className={cn(
        'flex h-11 flex-shrink-0 items-center gap-3 border-b px-4',
        !flight && replay.status === 'empty' ? 'border-border bg-background'
        : level === 'late' ? 'border-amber-500/60 bg-amber-500/15'
        : level === 'lost' ? 'border-red-500/70 bg-red-500/20'
        : flight ? 'border-red-500/30 bg-red-500/[0.04]'
        : 'border-border bg-background',
      )}
    >
      {replay.status !== 'empty' ? (
        <ReplayStatus name={replay.name} freshness={freshness} />
      ) : flight ? (
        <FlightStatus flight={flight} freshness={freshness} />
      ) : (
        <IdleStatus />
      )}
    </div>
  )
}

function IdleStatus() {
  const rockets = useRockets()
  const rocket = useSelectedRocket()
  return (
    <>
      <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
      <span className="text-xs text-muted-foreground">No active flight</span>
      <div className="flex-1" />
      {rockets.length > 1 ? (
        <Combobox
          className="w-44 [&_input]:py-1 [&_input]:text-xs"
          label="Rocket"
          value={rocket!.id}
          options={rockets.map(r => ({ value: r.id, label: r.name }))}
          onChange={selectRocket}
        />
      ) : (
        <span className="max-w-[16rem] truncate text-xs text-muted-foreground">{rocket?.name}</span>
      )}
      <button
        onClick={openStartFlightDialog}
        disabled={!rocket}
        className={cn(smallButton, 'disabled:opacity-50 border-transparent bg-primary text-primary-foreground hover:opacity-90')}
      >
        Start flight
      </button>
    </>
  )
}

type FreshnessById = ReadonlyMap<string, Freshness>

function DeviceStatus({ device, freshness }: { device: Device; freshness: Freshness }) {
  const link = useLink(device.id)
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <DeviceSignal device={device} link={link} freshness={freshness} />
      <ConnectButton device={device} link={link} className="h-6 w-6" />
    </span>
  )
}

function FlightStatus({ flight: { name, rocket, startedAt, devices }, freshness }: { flight: FlightInfo; freshness: FreshnessById }) {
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
      {rocket && <span className="max-w-[10rem] truncate text-xs text-muted-foreground" title={rocket.name}>{rocket.name}</span>}
      <span className="font-mono text-xs tabular-nums text-muted-foreground">{formatDuration(Math.max(0, elapsed))}</span>

      <span className="mx-1 h-4 w-px bg-border" />

      {devices.map(d => (
        <DeviceStatus key={d.id} device={d} freshness={freshness.get(d.id) ?? NO_PACKETS} />
      ))}

      <div className="flex-1" />

      <button
        onClick={() => setEnding(true)}
        className={cn(smallButton, 'shrink-0 border-red-500/50 text-red-500 hover:bg-red-500/10')}
      >
        <Square className="h-3 w-3 fill-current" /> End flight
      </button>
      <EndFlightDialog open={ending} onClose={() => setEnding(false)} />
    </>
  )
}

function ReplayStatus({ name, freshness }: { name: string | null; freshness: FreshnessById }) {
  const data = useTelemetry()
  return (
    <>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <History className="h-3.5 w-3.5 shrink-0 text-blue-400" />
        Replay · <span className="truncate font-medium text-foreground">{name}</span>
      </span>
      <span className="mx-1 h-4 w-px shrink-0 bg-border" />
      {data.map(({ device }) => (
        <DeviceSignal key={device.id} device={device} freshness={freshness.get(device.id) ?? NO_PACKETS} replay />
      ))}
      <div className="flex-1" />
      <AddRocketButton />
      <ReplayControls />
    </>
  )
}

/** Sets up the rocket replayed, with its views, if it isn't here yet. */
function AddRocketButton() {
  const current = useCurrentRocket()
  const rockets = useRockets()
  if (!current?.fromRecording) return null

  async function add() {
    const rocket = rocketFromRecording(current!.rocket, rockets)
    if ((await saveRockets([...rockets, rocket])) === null) dashboards.addRocket(rocket)
  }

  return (
    <button onClick={() => void add()} className={cn(smallButton, 'shrink-0 border-border hover:bg-accent')} title={current.rocket.name}>
      <Plus className="h-3.5 w-3.5" /> Add rocket
    </button>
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
