import type { Driver } from './driver'
import { fluctus } from './fluctus'
import { reperix } from './reperix'

export type { Driver, DriverSetting, LinkTiming, Position, StreamEvent, StreamSplitter, Telemetry } from './driver'
export type { Channel, StandardKey } from './channels'

/** Every flight computer the app supports. To add one, write its driver and list it here. */
export const DRIVERS: readonly Driver[] = [reperix, fluctus]

/** The one in use, until flights record which they came from. */
export const DEFAULT_DRIVER: Driver = reperix

/** A driver's settings filled in from `given`, with the default for anything missing or unknown. */
export function driverSettings(driver: Driver, given: Readonly<Record<string, unknown>>): Record<string, string> {
  return Object.fromEntries(
    driver.settings.map(s => [s.key, s.choices.find(c => c.value === given[s.key])?.value ?? s.default]),
  )
}
