import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FRAME_HISTORY_LIMIT, type FrameRow, type ReplayState } from '@shared/ipc'
import { REPERIX, ROCKET } from '@shared/fixtures'
import type { Recording } from './recording'
import { ReplayService } from './ReplayService'

/** A recording with one frame every `gap` ms. */
function recording(count: number, gap = 500): Recording {
  const frames: FrameRow[] = Array.from({ length: count }, (_, i) => ({
    id: i + 1, ts: '00:00:00.000', device: 'reperix', raw: '',
  }))
  return { name: 'test.db', source: { rocket: ROCKET, devices: [REPERIX] }, frames, offsets: frames.map((_, i) => i * gap), timeline: { durationMs: 0, launch: null, altitude: [] } }
}

function harness() {
  const played: number[] = []
  const resets: (number[] | null)[] = []
  const states: ReplayState[] = []
  const replay = new ReplayService({
    frame: f => played.push(f.id),
    reset: rows => resets.push(rows && rows.frames.map(r => r.id)),
    state: s => states.push(s),
  })
  return { replay, played, resets, states, last: () => states.at(-1)! }
}

describe('ReplayService', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('loads paused and clears the screen', () => {
    const h = harness()
    h.replay.load(recording(10))
    expect(h.replay.active).toBe(true)
    expect(h.resets).toEqual([[]])
    expect(h.last()).toMatchObject({ status: 'paused', name: 'test.db', position: 0, total: 10, durationMs: 4500 })
    vi.advanceTimersByTime(10_000)
    expect(h.played).toEqual([])
  })

  it('plays frames at their recorded times', () => {
    const h = harness()
    h.replay.load(recording(10))
    h.replay.play()
    expect(h.played).toEqual([1]) // the first frame is due at once
    vi.advanceTimersByTime(1000)
    expect(h.played).toEqual([1, 2, 3])
    vi.advanceTimersByTime(10_000)
    expect(h.played).toHaveLength(10)
    expect(h.last()).toMatchObject({ status: 'finished', position: 10, elapsedMs: 4500 })
  })

  it('plays faster at a higher speed', () => {
    const h = harness()
    h.replay.load(recording(10))
    h.replay.setSpeed(5)
    h.replay.play()
    vi.advanceTimersByTime(500) // 2.5 s of recording
    expect(h.played).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('changes speed mid-play without losing its place', () => {
    const h = harness()
    h.replay.load(recording(20))
    h.replay.play()
    vi.advanceTimersByTime(1000) // 1 s at 1×: frames at 0, 500, 1000
    h.replay.setSpeed(10)
    vi.advanceTimersByTime(200) // 2 s more at 10×: up to 3000
    expect(h.played).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('ignores speeds it does not offer', () => {
    const h = harness()
    h.replay.load(recording(3))
    h.replay.setSpeed(3)
    expect(h.replay.state().speed).toBe(1)
  })

  it('pauses and resumes where it left off', () => {
    const h = harness()
    h.replay.load(recording(10))
    h.replay.play()
    vi.advanceTimersByTime(600)
    h.replay.pause()
    expect(h.last().status).toBe('paused')
    vi.advanceTimersByTime(5000)
    expect(h.played).toEqual([1, 2])
    h.replay.play()
    vi.advanceTimersByTime(400) // 600 + 400 = 1000
    expect(h.played).toEqual([1, 2, 3])
  })

  it('seeks, putting the frames before that point on screen', () => {
    const h = harness()
    h.replay.load(recording(FRAME_HISTORY_LIMIT + 100))
    h.replay.seek(FRAME_HISTORY_LIMIT + 50)
    const backlog = h.resets.at(-1)!
    expect(backlog).toHaveLength(FRAME_HISTORY_LIMIT)
    expect(backlog.at(-1)).toBe(FRAME_HISTORY_LIMIT + 50)
    expect(h.last()).toMatchObject({ position: FRAME_HISTORY_LIMIT + 50, status: 'paused' })
    h.replay.play()
    vi.advanceTimersByTime(500)
    expect(h.played).toEqual([FRAME_HISTORY_LIMIT + 51])
  })

  it('starts again from the top when played after finishing', () => {
    const h = harness()
    h.replay.load(recording(3))
    h.replay.play()
    vi.advanceTimersByTime(5000)
    h.replay.play()
    expect(h.resets.at(-1)).toEqual([])
    expect(h.played).toEqual([1, 2, 3, 1])
  })

  it('closes back to the flight log and stops playing', () => {
    const h = harness()
    h.replay.load(recording(10))
    h.replay.play()
    h.replay.close()
    expect(h.resets.at(-1)).toBeNull()
    expect(h.last().status).toBe('empty')
    expect(h.replay.active).toBe(false)
    vi.advanceTimersByTime(10_000)
    expect(h.played).toEqual([1])
  })

  it('reports how long the signal has been silent, in recording time', () => {
    const h = harness()
    h.replay.load(recording(2, 60_000))
    h.replay.setSpeed(5)
    h.replay.play()
    vi.advanceTimersByTime(4000)
    h.replay.pause()
    expect(h.last()).toMatchObject({ position: 1, silenceMs: 20_000 })
    h.replay.seek(2)
    expect(h.last().silenceMs).toBe(0)
  })

  it('seeks to a time within a silence, and plays on from there', () => {
    const h = harness()
    h.replay.load(recording(3, 60_000))
    h.replay.seekTime(90_000)
    expect(h.resets.at(-1)).toEqual([1, 2])
    expect(h.last()).toMatchObject({ position: 2, elapsedMs: 90_000, silenceMs: 30_000, status: 'paused' })
    h.replay.play()
    vi.advanceTimersByTime(29_000)
    expect(h.played).toEqual([])
    vi.advanceTimersByTime(1000)
    expect(h.played).toEqual([3])
  })

  it('keeps a time sought within the recording', () => {
    const h = harness()
    h.replay.load(recording(3))
    h.replay.seekTime(-5)
    expect(h.last()).toMatchObject({ position: 1, elapsedMs: 0 })
    h.replay.seekTime(1e9)
    expect(h.last()).toMatchObject({ position: 3, elapsedMs: 1000, status: 'finished' })
  })

  it('tells two recordings of the same name apart', () => {
    const h = harness()
    h.replay.load(recording(3))
    const first = h.last().load
    h.replay.load(recording(3))
    expect(h.last().load).not.toBe(first)
  })

  it('keeps progress moving through a long gap', () => {
    const h = harness()
    h.replay.load(recording(2, 2000))
    h.replay.play()
    const before = h.states.length
    vi.advanceTimersByTime(1000)
    expect(h.states.length).toBeGreaterThan(before)
    expect(h.last().elapsedMs).toBeGreaterThan(0)
  })
})
