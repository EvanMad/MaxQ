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

/** Past this without a line end the stream is garbage. */
const MAX_LINE = 4096

export class LineSplitter implements StreamSplitter {
  private buf = ''

  push(chunk: string): StreamEvent[] {
    const lines = (this.buf + chunk).split(LINE_END_RE)
    this.buf = lines.pop()!.slice(-MAX_LINE)
    return lines.flatMap(line => parseLine(line) ?? [])
  }

  flush(): StreamEvent[] {
    const event = parseLine(this.buf)
    if (event?.kind !== 'frame') return [] // the rest of it may still come
    this.buf = ''
    return [event]
  }
}

function parseLine(raw: string): StreamEvent | null {
  const line = raw.trim()
  const packet = PACKET_RE.exec(line)
  if (packet) return { kind: 'frame', hex: packet[1], ...parseSignal(packet[2]) }
  const token = TEXT_RE.exec(line)?.[1] ?? STATION_RE.exec(line)?.[0]
  return token ? { kind: 'status', token: token.trim() } : null
}
