import { Panel } from '@/components/ui/Panel'
import type { ParsedFrame } from '@/state/telemetry'

/** Every field of the newest packet. */
export function PacketPanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const latest = frames.at(-1)
  const rows: (readonly [string, string])[] = latest
    ? [
        ['Received', `${latest.timestamp} UTC`],
        ['RSSI', latest.values.rssi == null ? '—' : `${latest.values.rssi} dBm`],
        ['SNR', latest.values.snr == null ? '—' : `${latest.values.snr} dB`],
        ...latest.driver.details(latest),
      ]
    : []

  return (
    <Panel title="Packet" aside={latest && `#${latest.id}`}>
      {latest ? (
        <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2 [column-width:14rem] [column-gap:1.5rem]">
          {rows.map(([label, value]) => (
            <div key={label} className="flex break-inside-avoid justify-between gap-3 border-b border-border/50 py-1 text-xs">
              <span className="text-muted-foreground">{label}</span>
              <span className="truncate font-mono">{value}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">—</p>
      )}
    </Panel>
  )
}
