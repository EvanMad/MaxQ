// Each is only taken with what follows or leads it, so a cut-off number is never read as a shorter one.
const RSSI_RE = /Grssi(-?\d+)\//
const SNR_RE = /\/Gsnr(-?\d+)/

/** The signal strength Silicdyne ground stations add after a packet: `Grssi-65/Gsnr6`. Null for a part that is missing or damaged. */
export function parseSignal(text: string): { rssi: number | null; snr: number | null } {
  const read = (re: RegExp) => {
    const m = re.exec(text)
    return m ? parseInt(m[1], 10) : null
  }
  return { rssi: read(RSSI_RE), snr: read(SNR_RE) }
}
