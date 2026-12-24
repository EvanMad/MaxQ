import { createContext, useContext, useState } from 'react'
import type { Link } from '@shared/device'
import { Dialog, buttonStyles } from '@/components/ui/Dialog'
import { cn } from '@/lib/utils'
import { useFreshness } from '@/state/freshness'
import type { DeviceData } from '@/state/telemetry'

/** The connection of the device a panel shows, from the page; none in a replay. */
export const LinkContext = createContext<Link | undefined>(undefined)

/**
 * Arms the flight computer, after confirming. Shown only while its radio is connected and
 * it says it isn't armed; that it has been is for its own packets to say, never this.
 */
export function ArmControl({ data: { device, driver }, stage }: { data: DeviceData; stage: string | null }) {
  const link = useContext(LinkContext)
  const { level } = useFreshness() // also re-renders this each second, for the time since it was sent
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!driver.arm || link?.status !== 'connected' || stage !== driver.arm.from) return null

  const waiting = link.armSentAt !== null && Date.now() - link.armSentAt < driver.link.lostMs
  const unanswered = link.armSentAt !== null && !waiting
  const close = () => setConfirming(false)

  async function arm() {
    setSending(true)
    const result = await window.api.devices.arm(device.id)
    setSending(false)
    if (result.ok) close()
    else setError(result.error)
  }

  return (
    <>
      <button
        className={cn(buttonStyles.outline, 'shrink-0 flex-wrap gap-x-1.5 gap-y-0 px-1.5 py-1.5 [@container(max-height:4.5rem)]:max-w-[68%]')}
        disabled={waiting || level !== 'live'}
        onClick={() => {
          setError(null)
          setConfirming(true)
        }}
      >
        {unanswered && <span className="whitespace-nowrap text-[11px] text-red-500">Not confirmed</span>}
        {waiting ? 'Arming…' : 'Arm'}
      </button>
      <Dialog open={confirming} onClose={close} locked={sending} title={`Arm ${device.name}?`} description={driver.arm.warning}>
        {error && <p className="mb-4 text-sm text-red-500">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={buttonStyles.outline} disabled={sending} onClick={close}>Cancel</button>
          <button className={buttonStyles.destructive} disabled={sending || level !== 'live'} onClick={() => void arm()}>Arm</button>
        </div>
      </Dialog>
    </>
  )
}
