import type { StreamEvent, StreamSplitter } from '../driver'
import { parseSignal } from '../signal'
import { PAYLOAD_MIN_BYTES } from './packet'

/**
 * Splits a Steady ground station's stream, when receiving a Reperix, into packets and status tokens.
 *
 * The stream looks like:
 *   GstartOk262   RB<hex payload>|Grssi-106/Gsnr-2   RB<hex payload>|Grssi...
 *
 * A packet is emitted as soon as its RSSI/SNR metadata is known to be complete:
 * when any character follows the SNR's digits. It never waits for the next
 * packet, which after a loss of signal may never come. A packet whose metadata is
 * missing or damaged ends at the next `RB` marker, or at flush().
 */

const MARKER = 'RB'
/** A packet with complete metadata: the character after the SNR shows its digits have all arrived. */
const COMPLETE_PACKET_RE = /^RB[^|]*\|[^|]*?Grssi-?\d+\/Gsnr-?\d+(?=\D)/
/** A status token, emitted only once something ends it, so it is never cut short. */
const TOKEN_RE = /G(?:startOk|error|stop|busy)[^\s|]*(?=[\s|])/g
const NON_HEX_RE = /[^0-9a-fA-F]/g

/** Past this the stream is garbage; keep only the tail. */
const MAX_BUFFER = 65536
const KEEP_ON_OVERFLOW = 4096

export class PacketSplitter implements StreamSplitter {
  private buf = ''
  /** Where the next status-token scan starts, so no token is emitted twice. */
  private tokenPos = 0

  push(chunk: string): StreamEvent[] {
    this.buf += chunk
    const events: StreamEvent[] = []

    TOKEN_RE.lastIndex = this.tokenPos
    for (let m; (m = TOKEN_RE.exec(this.buf)); ) {
      events.push({ kind: 'status', raw: m[0], token: m[0] })
      this.tokenPos = TOKEN_RE.lastIndex
    }

    let start = this.buf.indexOf(MARKER)
    let consumed = 0
    while (start !== -1) {
      const next = this.buf.indexOf(MARKER, start + MARKER.length)
      const text = this.buf.slice(start, next === -1 ? undefined : next)
      const complete = COMPLETE_PACKET_RE.exec(text)
      if (next === -1 && !complete) break
      const raw = complete ? complete[0] : text.trimEnd()
      events.push(...this.unread(consumed, start), { kind: parsePacket(raw) ? 'packet' : 'unread', raw })
      consumed = start + raw.length
      start = next
    }
    this.drop(consumed)

    if (this.buf.length > MAX_BUFFER) {
      const excess = this.buf.length - KEEP_ON_OVERFLOW
      events.push(...this.unread(0, excess))
      this.drop(excess)
    }
    return events
  }

  flush(): StreamEvent[] {
    const start = this.buf.indexOf(MARKER)
    if (start === -1) {
      // Not a Reperix's, up to the last space: after that could be the start of something that is.
      const end = this.buf.search(/\S*$/)
      const events = this.unread(0, end)
      this.drop(end)
      return events
    }
    const raw = this.buf.slice(start).trimEnd()
    if (!parsePacket(raw)) return []
    const events: StreamEvent[] = [...this.unread(0, start), { kind: 'packet', raw }]
    this.drop(this.buf.length)
    return events
  }

  close(): StreamEvent[] {
    const events = [...this.flush(), ...this.unread(0, this.buf.length)]
    this.drop(this.buf.length)
    return events
  }

  /** What is in part of the buffer besides status tokens, which have been emitted already. */
  private unread(from: number, to: number): StreamEvent[] {
    const raw = this.buf.slice(from, to).replace(TOKEN_RE, '').trim()
    return raw ? [{ kind: 'unread', raw }] : []
  }

  private drop(n: number): void {
    if (n <= 0) return
    this.buf = this.buf.slice(n)
    this.tokenPos = Math.max(0, this.tokenPos - n)
  }
}

/** Parses `RB<hex>|<meta>`; null if there is no `|` or the payload is too short. */
export function parsePacket(raw: string): { hex: string; rssi: number | null; snr: number | null } | null {
  const bar = raw.indexOf('|')
  if (bar === -1 || !raw.startsWith(MARKER)) return null

  let hex = raw.slice(MARKER.length, bar).replace(NON_HEX_RE, '')
  if (hex.length % 2 === 1) hex = hex.slice(0, -1)
  if (hex.length < PAYLOAD_MIN_BYTES * 2) return null
  return { hex, ...parseSignal(raw.slice(bar + 1)) }
}
