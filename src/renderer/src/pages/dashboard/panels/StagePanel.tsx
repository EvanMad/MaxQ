import { Panel } from '@/components/ui/Panel'
import type { ParsedFrame } from '@/state/telemetry'

/** The rocket's flight stage, as last sent. */
export function StagePanel({ frames }: { frames: readonly ParsedFrame[] }) {
  const latest = frames.findLast(f => f.stage !== null)
  return (
    <Panel title="Flight stage">
      <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        <span className="whitespace-nowrap text-[min(60cqh,16cqw)] font-semibold leading-none">
          {latest?.stage ?? '—'}
        </span>
      </div>
    </Panel>
  )
}
