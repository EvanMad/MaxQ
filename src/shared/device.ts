/** A flight computer and its radio, as the user has set it up. Saved with each flight it is part of. */
export interface Device {
  /** Never changes, so layouts and recordings can refer to it. */
  id: string
  name: string
  /** The id of its driver. */
  driver: string
  /** Its radio settings, as the driver defines them. */
  settings: Readonly<Record<string, string>>
}

/** The rocket a flight was of, as a recording names it. */
export interface RocketRef {
  id: string
  name: string
}

/** The only device before there could be several. Recordings from then are taken as coming from it. */
export const FIRST_DEVICE: Device = { id: 'reperix', name: 'Reperix', driver: 'reperix', settings: {} }
