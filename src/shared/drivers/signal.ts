const SIGNAL_RE = /Grssi(-?\d+)\/Gsnr(-?\d+)/

/** The signal strength Silicdyne ground stations add after a packet: `Grssi-65/Gsnr6`. Nulls if it is missing or damaged. */
export function parseSignal(text: string): { rssi: number | null; snr: number | null } {
  const m = SIGNAL_RE.exec(text)
  return m ? { rssi: parseInt(m[1], 10), snr: parseInt(m[2], 10) } : { rssi: null, snr: null }
}
