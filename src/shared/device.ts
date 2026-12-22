/** A flight computer and its radio, as the user has set it up. Saved with each flight it is part of. */
export interface Device {
  /** Never changes, so layouts and recordings can refer to it. */
  id: string
  name: string
  /** The id of its driver. Never changes either, so old recordings keep their meaning. */
  driver: string
  /** Its radio settings, as the driver defines them. */
  settings: Readonly<Record<string, string>>
}

/** A device with how to reach it from this computer. */
export interface DeviceConfig extends Device {
  /** Takes part in new flights. */
  enabled: boolean
  /** Empty until one is chosen. */
  port: string
  /** Identifies the radio itself, since ports are renamed when it is plugged in again; null if it doesn't say. */
  usb: string | null
  baud: number
}

export interface PortInfo {
  path: string
  usb: string | null
}

export const DEFAULT_BAUD = 115200
export const DEVICE_NAME_MAX = 40

/** The rocket a flight was of, as a recording names it. */
export interface RocketRef {
  id: string
  name: string
}

/** The only device before there could be several. Recordings from then are taken as coming from it. */
export const FIRST_DEVICE: Device = { id: 'reperix', name: 'Reperix', driver: 'reperix', settings: {} }

/** A device's connection during a flight. */
export interface Link {
  device: string
  status: 'off' | 'connecting' | 'connected'
  /** The ground station's last reply, such as `GstartOk262`. */
  reply: string | null
  /** What went wrong, until it next connects. */
  error: string | null
}

/** What a flight keeps of a device: not how this computer reaches it. */
export function toDevice({ id, name, driver, settings }: Device): Device {
  return { id, name, driver, settings }
}
