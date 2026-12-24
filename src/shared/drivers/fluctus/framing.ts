import type { StreamEvent } from '../driver'
import { LineSplitter as BaseLineSplitter } from '../lines'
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

export class LineSplitter extends BaseLineSplitter {
  constructor() {
    super(readLine)
  }
}

function readLine(raw: string): StreamEvent {
  if (parsePacket(raw)) return { kind: 'packet', raw }
  const token = TEXT_RE.exec(raw)?.[1] ?? STATION_RE.exec(raw)?.[0]
  return token ? { kind: 'status', raw, token: token.trim() } : { kind: 'unread', raw }
}

export function parsePacket(raw: string): { hex: string; rssi: number | null; snr: number | null } | null {
  const m = PACKET_RE.exec(raw)
  return m && { hex: m[1], ...parseSignal(m[2]) }
}
