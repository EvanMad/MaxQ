import { flightState } from '@shared/packet'
import { Panel } from '@/components/ui/Panel'
import type { ParsedFrame } from '@/state/telemetry'

/** The rocket's flight stage, as of the newest packet. */
export function StagePanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const latest = frames.at(-1)
  return (
    <Panel title="Flight stage">
      <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        <span className="whitespace-nowrap text-[min(60cqh,16cqw)] font-semibold leading-none">
          {latest ? flightState(latest.packet.status) : '—'}
        </span>
      </div>
    </Panel>
  )
}
