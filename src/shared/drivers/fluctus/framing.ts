import type { StreamEvent, StreamSplitter } from '../driver'
import { parseSignal } from '../signal'
import { PAYLOAD_MIN_BYTES } from './packet'

/**
 * Splits a Steady ground station's stream, which is one message a line:
 *
 *   Gstartok123                       the station's reply to `start`
 *   FB<hex payload>|Grssi-65/Gsnr6    a telemetry packet
 *   FCpong|Grssi-65/Gsnr6             text from the flight computer
 *
 * Only lines mark where packets begin: F and B are hex digits, so "FB" is often
 * found inside a payload too.
 */

/** The leftmost match is the whole payload, even with noise before it or "FB" inside it. */
const PACKET_RE = new RegExp(`FB((?:[0-9A-Fa-f]{2}){${PAYLOAD_MIN_BYTES},})\\|(.*)`)
const TEXT_RE = /^FC([^|]+)/
const STATION_RE = /^G\S+/
const LINE_END_RE = /[\r\n]+/

/** Past this without a line end it isn't a Steady station's; its own lines are about 100 characters. */
const MAX_LINE = 512

export class LineSplitter implements StreamSplitter {
  private buf = ''

  push(chunk: string): StreamEvent[] {
    const lines = (this.buf + chunk).split(LINE_END_RE)
    this.buf = lines.pop()!
    if (this.buf.length > MAX_LINE) {
      lines.push(this.buf)
      this.buf = ''
    }
    return lines.flatMap(readLine)
  }

  flush(): StreamEvent[] {
    if (!parsePacket(this.buf)) return [] // the rest of it may still come
    return this.close()
  }

  close(): StreamEvent[] {
    const events = readLine(this.buf)
    this.buf = ''
    return events
  }
}

function readLine(line: string): StreamEvent[] {
  const raw = line.trim()
  if (!raw) return []
  if (parsePacket(raw)) return [{ kind: 'packet', raw }]
  const token = TEXT_RE.exec(raw)?.[1] ?? STATION_RE.exec(raw)?.[0]
  return [token ? { kind: 'status', raw, token: token.trim() } : { kind: 'unread', raw }]
}

export function parsePacket(raw: string): { hex: string; rssi: number | null; snr: number | null } | null {
  const m = PACKET_RE.exec(raw)
  return m && { hex: m[1], ...parseSignal(m[2]) }
}
