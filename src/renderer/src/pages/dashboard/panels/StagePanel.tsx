import { Panel } from '@/components/ui/Panel'
import { cn } from '@/lib/utils'
import type { DeviceData } from '@/state/telemetry'
import { ArmControl } from './ArmControl'

/** The rocket's flight stage, as last sent, and arming for a flight computer that can be. */
export function StagePanel({ data }: { data: DeviceData }) {
  const stage = data.frames.findLast(f => f.stage !== null)?.stage ?? null
  return (
    <Panel title="Flight stage">
      <div className="min-h-0 flex-1 [container-type:size]">
        {/* Side by side in a short panel, so the button is never cut off. */}
        <div className="flex h-full flex-col gap-2 [@container(max-height:4.5rem)]:flex-row [@container(max-height:4.5rem)]:items-center">
          <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center self-stretch [container-type:size]">
            <span
              className={cn(
                'whitespace-nowrap font-semibold leading-none',
                stage !== null && stage === data.driver.arm?.from ? 'text-[min(60cqh,max(16cqw,0.875rem))]' : 'text-[min(60cqh,16cqw)]',
              )}
            >
              {stage ?? '—'}
            </span>
          </div>
          <ArmControl data={data} stage={stage} />
        </div>
      </div>
    </Panel>
  )
}
