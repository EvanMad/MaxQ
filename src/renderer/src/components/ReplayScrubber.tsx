import { useMemo, useRef, useState } from 'react'
import type { ReplayTimeline } from '@shared/ipc'
import { altitudePath } from '@/lib/altitudePath'
import { deviceColor } from '@/lib/deviceColors'
import { cn } from '@/lib/utils'
import { useLiveRocket } from '@/state/currentRocket'
import { formatDuration, useReplay, useReplayTimeline } from '@/state/replay'

const STEP_MS = 1000
const PAGE_MS = 10_000

const percent = (ms: number, [from, to]: Span) => ((ms - from) / Math.max(1, to - from)) * 100
type Span = readonly [fromMs: number, toMs: number]

/** Seeks as fast as the pages can follow, skipping to the newest place asked for. */
function useSeek() {
  const next = useRef<number | null>(null)
  const running = useRef<Promise<void> | null>(null)
  return (ms: number): Promise<void> => {
    next.current = ms
    running.current ??= (async () => {
      while (next.current !== null) {
        const to = next.current
        next.current = null
        await window.api.replay.seekTime(to)
        await new Promise(requestAnimationFrame)
      }
      running.current = null
    })()
    return running.current
  }
}

/** The whole recording and, under it, the launch on its own: one place in the recording, on two scales. */
export default function ReplayScrubber() {
  const replay = useReplay()
  const timeline = useReplayTimeline()
  const seek = useSeek()
  /** Where it is being dragged to, and whether to play on from there. */
  const [drag, setDrag] = useState<{ ms: number; resume: boolean } | null>(null)
  if (!timeline) return null

  const { durationMs, launch } = timeline
  const ms = drag?.ms ?? replay.elapsedMs
  const whole: Span = [0, durationMs]
  const bar = {
    timeline,
    ms,
    onStart: (to: number) => {
      const resume = replay.status === 'playing'
      if (resume) void window.api.replay.pause()
      setDrag({ ms: to, resume })
      void seek(to)
    },
    onMove: (to: number) => {
      setDrag(d => d && { ...d, ms: to })
      void seek(to)
    },
    onEnd: async () => {
      if (!drag) return
      await seek(drag.ms)
      if (drag.resume && drag.ms < durationMs) await window.api.replay.play()
      setDrag(null)
    },
    onStep: (to: number) => void seek(to),
  }

  return (
    <div className="px-4 pb-2">
      <Bar {...bar} label="Whole recording" span={whole} launch={launch && [launch.startMs, launch.endMs]} className="h-6" />
      {launch && (
        <>
          <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="block h-2 w-full fill-blue-500/15" aria-hidden>
            <polygon points={`${percent(launch.startMs, whole)},0 ${percent(launch.endMs, whole)},0 100,10 0,10`} />
          </svg>
          <Bar {...bar} label="Launch" span={[launch.startMs, launch.endMs]} className="h-10 bg-blue-500/10" />
          <div className="mt-1 flex justify-between text-[10px] leading-none text-muted-foreground">
            <span>Launch <span className="font-mono tabular-nums">{formatDuration(launch.startMs)}</span></span>
            <span>{launch.landed ? 'Landing' : 'Last signal'} <span className="font-mono tabular-nums">{formatDuration(launch.endMs)}</span></span>
          </div>
        </>
      )}
    </div>
  )
}

function Bar({ timeline, ms, span, launch, label, className, onStart, onMove, onEnd, onStep }: {
  timeline: ReplayTimeline
  ms: number
  span: Span
  /** Marked on it. */
  launch?: Span | null
  label: string
  className: string
  onStart: (ms: number) => void
  onMove: (ms: number) => void
  onEnd: () => void
  onStep: (ms: number) => void
}) {
  const [from, to] = span
  const ref = useRef<HTMLDivElement>(null)
  /** Where the pointer is over it. */
  const [hover, setHover] = useState<number | null>(null)
  const inside = ms >= from && ms <= to
  const played = Math.min(100, Math.max(0, percent(ms, span)))

  function at(e: React.PointerEvent): number {
    const box = ref.current!.getBoundingClientRect()
    return from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step: Record<string, number> = {
      ArrowLeft: ms - STEP_MS, ArrowDown: ms - STEP_MS, ArrowRight: ms + STEP_MS, ArrowUp: ms + STEP_MS,
      PageDown: ms - PAGE_MS, PageUp: ms + PAGE_MS, Home: from, End: to,
    }
    if (!(e.key in step)) return
    e.preventDefault()
    onStep(Math.min(to, Math.max(from, step[e.key])))
  }

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={Math.round(from)}
      aria-valuemax={Math.round(to)}
      aria-valuenow={Math.round(Math.min(to, Math.max(from, ms)))}
      aria-valuetext={formatDuration(ms)}
      onKeyDown={onKeyDown}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        onStart(at(e))
      }}
      onPointerMove={e => {
        setHover(at(e))
        if (e.currentTarget.hasPointerCapture(e.pointerId)) onMove(at(e))
      }}
      onLostPointerCapture={onEnd}
      onPointerLeave={() => setHover(null)}
      className={cn('relative cursor-pointer touch-none select-none rounded border border-border bg-muted/40 outline-none focus-visible:ring-1 focus-visible:ring-ring', className)}
    >
      {launch && (
        <div className="absolute inset-y-0 bg-blue-500/15" style={{ left: `${percent(launch[0], span)}%`, right: `${100 - percent(launch[1], span)}%` }} />
      )}
      <Altitudes timeline={timeline} from={from} to={to} />
      <div className="pointer-events-none absolute inset-y-0 right-0 bg-background/55" style={{ left: `${played}%` }} />
      {inside && (
        <div className="pointer-events-none absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded bg-foreground" style={{ left: `${played}%` }} />
      )}
      {hover !== null && (
        <span
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded border border-border bg-popover px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums text-popover-foreground shadow-sm"
          style={{ left: `clamp(24px, calc(${percent(hover, span)}% + 32px), calc(100% - 24px))` }}
        >
          {formatDuration(hover)}
        </span>
      )}
    </div>
  )
}

function Altitudes({ timeline, from, to }: { timeline: ReplayTimeline; from: number; to: number }) {
  const devices = useLiveRocket()?.rocket.devices
  const paths = useMemo(() => {
    const range = [Infinity, -Infinity] as [number, number]
    for (const { points } of timeline.altitude) for (const [, alt] of points) {
      range[0] = Math.min(range[0], alt)
      range[1] = Math.max(range[1], alt)
    }
    return timeline.altitude.map(({ device, points, gapMs }) => ({ device, d: altitudePath(points, gapMs, [from, to], range) }))
  }, [timeline, from, to])

  return (
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-1 top-1 h-[calc(100%-8px)] w-full overflow-visible" aria-hidden>
      {paths.map(({ device, d }, i) => {
        const index = devices?.findIndex(o => o.id === device) ?? -1
        return <path key={device} d={d} fill="none" stroke={deviceColor(index < 0 ? i : index)} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      })}
    </svg>
  )
}
