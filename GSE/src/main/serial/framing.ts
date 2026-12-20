import { PAYLOAD_MIN_BYTES } from '@shared/packet'

/**
 * Splits the ground station's ASCII stream into frames and status tokens.
 *
 * The stream looks like:
 *   GstartOk262   RB<hex payload>|Grssi-106/Gsnr-2   RB<hex payload>|Grssi...
 *
 * A frame runs from one `RB` marker to the next, so it is only emitted once
 * the following marker has arrived: that guarantees its trailing RSSI/SNR
 * metadata is complete. The last frame in a stream therefore waits for the
 * next one.
 */

export type FramingEvent =
  | { kind: 'frame'; hex: string; rssi: number | null; snr: number | null }
  | { kind: 'status'; token: string }

const MARKER = 'RB'
const META_RE = /Grssi(-?\d+)\/Gsnr(-?\d+)/
/** A status token, emitted only once something ends it, so it is never cut short. */
const TOKEN_RE = /G(?:startOk|error|stop|busy)[^\s|]*(?=[\s|])/g
const NON_HEX_RE = /[^0-9a-fA-F]/g

/** Past this the stream is garbage; keep only the tail. */
const MAX_BUFFER = 65536
const KEEP_ON_OVERFLOW = 4096

export class FrameDecoder {
  private buf = ''
  /** Where the next status-token scan starts, so no token is emitted twice. */
  private tokenPos = 0

  push(chunk: string): FramingEvent[] {
    this.buf += chunk
    const events: FramingEvent[] = []

    TOKEN_RE.lastIndex = this.tokenPos
    for (let m; (m = TOKEN_RE.exec(this.buf)); ) {
      events.push({ kind: 'status', token: m[0] })
      this.tokenPos = TOKEN_RE.lastIndex
    }

    let start = this.buf.indexOf(MARKER)
    let consumed = 0
    while (start !== -1) {
      const next = this.buf.indexOf(MARKER, start + MARKER.length)
      if (next === -1) break
      const frame = parseFrame(this.buf.slice(start, next))
      if (frame) events.push(frame)
      consumed = next
      start = next
    }

    this.drop(consumed)
    if (this.buf.length > MAX_BUFFER) this.drop(this.buf.length - KEEP_ON_OVERFLOW)
    return events
  }

  private drop(n: number): void {
    if (n <= 0) return
    this.buf = this.buf.slice(n)
    this.tokenPos = Math.max(0, this.tokenPos - n)
  }
}

/** Parses `RB<hex>|<meta>`; null if there is no `|` or the payload is too short. */
function parseFrame(chunk: string): FramingEvent | null {
  const bar = chunk.indexOf('|')
  if (bar === -1) return null

  let hex = chunk.slice(MARKER.length, bar).replace(NON_HEX_RE, '')
  if (hex.length % 2 === 1) hex = hex.slice(0, -1)
  if (hex.length < PAYLOAD_MIN_BYTES * 2) return null

  const meta = META_RE.exec(chunk.slice(bar + 1))
  return {
    kind: 'frame',
    hex,
    rssi: meta ? parseInt(meta[1], 10) : null,
    snr: meta ? parseInt(meta[2], 10) : null,
  }
}
