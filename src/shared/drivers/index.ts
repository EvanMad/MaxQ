import type { Driver } from './driver'
import { reperix } from './reperix'

export type { Driver, LinkTiming, Position, StreamEvent, StreamSplitter, Telemetry } from './driver'
export type { Channel, StandardKey } from './channels'

/** Every flight computer the app supports. To add one, write its driver and list it here. */
export const DRIVERS: readonly Driver[] = [reperix]

/** The one in use, until flights record which they came from. */
export const DEFAULT_DRIVER: Driver = reperix
