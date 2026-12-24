import { hexToBytes } from '../../hex'
import type { StreamEvent } from '../driver'
import { PACKET_BYTES } from './packet'

/**
 * Reads a TeleDongle's stream, which is one message a line:
 *
 *   TELEM 22<32-byte packet><rssi><status><checksum>    all in hex
 *
 * It passes on everything its radio hears, noise included. The checksum only
 * covers the USB link; whether the packet itself arrived whole is in `status`.
 * In a recording of a 2024 flight 668 of 7324 lines had good checksums and a bad
 * radio CRC, some with impossible values. The rest all came from one TeleMetrum.
 */

const LINE_RE = /TELEM ((?:[0-9A-Fa-f]{2})+)$/

/** The length byte counts the packet, rssi and status. */
const LENGTH = PACKET_BYTES + 2
const CHECKSUM_START = 0x5a
const CRC_OK = 0x80

/** Null unless the packet arrived undamaged. */
export function parsePacket(raw: string): { hex: string; rssi: number } | null {
  const line = LINE_RE.exec(raw)?.[1]
  if (!line) return null
  const bytes = hexToBytes(line)
  if (bytes[0] !== LENGTH || bytes.length !== LENGTH + 2) return null
  const sum = bytes.subarray(1, -1).reduce((a, b) => a + b, CHECKSUM_START) & 0xff
  if (sum !== bytes.at(-1) || !(bytes.at(-2)! & CRC_OK)) return null
  const rssi = (bytes.at(-3)! << 24) >> 24 // signed
  return { hex: line.slice(2, 2 + PACKET_BYTES * 2), rssi: Math.trunc(rssi / 2) - 74 }
}

export function readLine(raw: string): StreamEvent {
  if (parsePacket(raw)) return { kind: 'packet', raw }
  // Its answer to a command it doesn't know.
  if (raw.endsWith('Syntax error')) return { kind: 'status', raw, token: 'Syntax error' }
  return { kind: 'unread', raw }
}
