import { Panel } from '@/components/ui/Panel'
import type { DeviceData } from '@/state/telemetry'
import { formatValue, latestValue } from '../series'

/** The state of each pyro output, as of the newest packet. */
export function PyroPanel({ data: { driver, frames } }: { data: DeviceData }) {
  return (
    <Panel title="Pyros">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {driver.channels.filter(c => c.group === 'pyro').map(c => (
          <div key={c.key} className="flex items-baseline justify-between gap-3 border-b border-border/50 py-1.5 text-sm last:border-b-0">
            <span className="text-muted-foreground">{c.label}</span>
            <span className="truncate font-medium">{formatValue(c, latestValue(c, frames))}</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}
