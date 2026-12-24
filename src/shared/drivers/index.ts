import type { Driver } from './driver'
import { fluctus } from './fluctus'
import { reperix } from './reperix'
import { telemetrum } from './telemetrum'

export type { Driver, DriverSetting, LinkTiming, Position, StreamEvent, StreamSplitter, Telemetry } from './driver'
export type { Channel, StandardKey } from './channels'

/** Every flight computer the app supports. To add one, see docs/flight-computers.md. */
export const DRIVERS: readonly Driver[] = [reperix, fluctus, telemetrum]

export function driverById(id: string): Driver | null {
  return DRIVERS.find(d => d.id === id) ?? null
}

/** A driver's settings filled in from `given`, with the default for anything missing or unknown. */
export function driverSettings(driver: Driver, given: Readonly<Record<string, unknown>>): Record<string, string> {
  return Object.fromEntries(
    driver.settings.map(s => [s.key, s.choices.find(c => c.value === given[s.key])?.value ?? s.default]),
  )
}
