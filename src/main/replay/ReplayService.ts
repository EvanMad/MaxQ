import type { FlightSource } from '@shared/device'
import { FRAME_HISTORY_LIMIT, REPLAY_SPEEDS, type FrameRow, type ReplayState, type ReplayTimeline } from '@shared/ipc'
import type { Recording } from './recording'
import { playedBy } from './timeline'

export interface ReplayOutput {
  frame(row: FrameRow): void
  /** Replace the frames on screen; null means go back to the flight log. */
  reset(contents: { source: FlightSource; frames: FrameRow[] } | null): void
  state(state: ReplayState): void
}

/** While playing, wake at least this often so progress keeps moving through long gaps. */
const MAX_TICK_MS = 250
/** Progress updates while playing are sent at most this often. */
const STATE_INTERVAL_MS = 250

/**
 * Plays a recording back through the same events live frames use. Keeps a
 * replay clock (ms into the recording) that runs at `speed` while playing;
 * each tick emits every frame whose time has come.
 */
export class ReplayService {
  private rec: Recording | null = null
  private loads = 0
  private position = 0
  private clockMs = 0
  private speed = 1
  private playing = false
  private lastWall = 0
  private lastStateAt = 0
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly out: ReplayOutput) {}

  get active(): boolean {
    return this.rec !== null
  }

  load(rec: Recording): void {
    this.stopTimer()
    this.rec = rec
    this.loads++
    this.playing = false
    this.moveTo(0)
    this.out.reset({ source: rec.source, frames: [] })
    this.emitState(true)
  }

  play(): void {
    if (!this.rec || this.playing) return
    if (this.position >= this.rec.frames.length) {
      this.moveTo(0) // finished: start again
      this.out.reset({ source: this.rec.source, frames: [] })
    }
    this.playing = true
    this.lastWall = Date.now()
    this.emitState(true)
    this.tick()
  }

  pause(): void {
    if (!this.playing) return
    this.syncClock()
    this.playing = false
    this.stopTimer()
    this.emitState(true)
  }

  seek(position: number): void {
    if (!this.rec || !Number.isInteger(position)) return
    const pos = Math.min(Math.max(position, 0), this.rec.frames.length)
    this.jump(this.rec, pos, pos > 0 ? this.rec.offsets[pos - 1] : 0)
  }

  /** Jumps to a time, which can be within a silence. */
  seekTime(ms: number): void {
    if (!this.rec || !Number.isFinite(ms)) return
    const { offsets } = this.rec
    const clock = Math.min(Math.max(ms, 0), offsets.at(-1) ?? 0)
    this.jump(this.rec, playedBy(offsets, clock), clock)
  }

  private jump(rec: Recording, pos: number, clockMs: number): void {
    this.moveTo(pos)
    this.clockMs = clockMs
    this.out.reset({ source: rec.source, frames: rec.frames.slice(Math.max(0, pos - FRAME_HISTORY_LIMIT * rec.source.devices.length), pos) })
    if (this.playing) {
      this.stopTimer()
      this.tick()
    }
    this.emitState(true)
  }

  setSpeed(speed: number): void {
    if (!(REPLAY_SPEEDS as readonly number[]).includes(speed)) return
    this.syncClock()
    this.speed = speed
    if (this.playing) {
      this.stopTimer()
      this.tick()
    }
    this.emitState(true)
  }

  /** Unloads the recording; the renderer goes back to showing the flight log. */
  close(): void {
    if (!this.rec) return
    this.stopTimer()
    this.rec = null
    this.playing = false
    this.moveTo(0)
    this.out.reset(null)
    this.emitState(true)
  }

  timeline(): ReplayTimeline | null {
    return this.rec?.timeline ?? null
  }

  state(): ReplayState {
    const rec = this.rec
    const total = rec?.frames.length ?? 0
    const durationMs = rec?.offsets.at(-1) ?? 0
    return {
      status: !rec ? 'empty' : this.playing ? 'playing' : this.position >= total ? 'finished' : 'paused',
      name: rec?.name ?? null,
      load: this.loads,
      position: this.position,
      total,
      elapsedMs: Math.min(this.clockMs, durationMs),
      durationMs,
      frameTime: rec && this.position > 0 ? rec.frames[this.position - 1].ts : null,
      silenceMs: rec && this.position > 0 ? Math.max(0, this.clockMs - rec.offsets[this.position - 1]) : 0,
      speed: this.speed,
    }
  }

  /** Sets the next frame to play and puts the clock at the frame before it. */
  private moveTo(position: number): void {
    this.position = position
    this.clockMs = position > 0 && this.rec ? this.rec.offsets[position - 1] : 0
    this.lastWall = Date.now()
  }

  private syncClock(): void {
    const now = Date.now()
    if (this.playing) this.clockMs += (now - this.lastWall) * this.speed
    this.lastWall = now
  }

  private tick = (): void => {
    const rec = this.rec
    if (!rec || !this.playing) return
    this.syncClock()

    const { frames, offsets } = rec
    while (this.position < frames.length && offsets[this.position] <= this.clockMs) {
      this.out.frame(frames[this.position++])
    }

    if (this.position >= frames.length) {
      this.playing = false
      this.emitState(true)
      return
    }

    const untilNext = (offsets[this.position] - this.clockMs) / this.speed
    this.timer = setTimeout(this.tick, Math.max(0, Math.min(untilNext, MAX_TICK_MS)))
    this.emitState(false)
  }

  private stopTimer(): void {
    clearTimeout(this.timer)
    this.timer = undefined
  }

  private emitState(force: boolean): void {
    const now = Date.now()
    if (!force && now - this.lastStateAt < STATE_INTERVAL_MS) return
    this.lastStateAt = now
    this.out.state(this.state())
  }
}
