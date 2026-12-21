import { PAYLOAD_MIN_BYTES } from '@shared/packet'

/**
 * Splits the ground station's ASCII stream into frames and status tokens.
 *
 * The stream looks like:
 *   GstartOk262   RB<hex payload>|Grssi-106/Gsnr-2   RB<hex payload>|Grssi...
 *
 * A frame is emitted as soon as its RSSI/SNR metadata is known to be complete:
 * when any character follows the SNR's digits. It never waits for the next
 * frame, which after a loss of signal may never come. A frame whose metadata is
 * missing or damaged ends at the next `RB` marker, or at flush().
 */

export type FramingEvent =
  | { kind: 'frame'; hex: string; rssi: number | null; snr: number | null }
  | { kind: 'status'; token: string }

const MARKER = 'RB'
const META_RE = /Grssi(-?\d+)\/Gsnr(-?\d+)/
/** A frame with complete metadata: the character after the SNR shows its digits have all arrived. */
const COMPLETE_FRAME_RE = /^RB[^|]*\|[^|]*?Grssi-?\d+\/Gsnr-?\d+(?=\D)/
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
      let end = next
      if (next === -1) {
        const complete = COMPLETE_FRAME_RE.exec(this.buf.slice(start))
        if (!complete) break
        end = start + complete[0].length
      }
      const frame = parseFrame(this.buf.slice(start, end))
      if (frame) events.push(frame)
      consumed = end
      start = next
    }

    this.drop(consumed)
    if (this.buf.length > MAX_BUFFER) this.drop(this.buf.length - KEEP_ON_OVERFLOW)
    return events
  }

  /**
   * Emits the frame still waiting for its end, if its payload has arrived. For
   * when the stream has gone quiet or closed, so nothing more of it is coming.
   */
  flush(): FramingEvent[] {
    const start = this.buf.indexOf(MARKER)
    if (start === -1) return []
    const frame = parseFrame(this.buf.slice(start))
    if (!frame) return []
    this.drop(this.buf.length)
    return [frame]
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
