import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { DEFAULT_BAUD, DEVICE_NAME_MAX, FIRST_DEVICE, type DeviceConfig } from '@shared/device'
import { driverById, driverSettings } from '@shared/drivers'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The usable devices in `raw`, with anything missing or wrong filled in. */
export function sanitizeDevices(raw: unknown): DeviceConfig[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const devices = raw.flatMap((d): DeviceConfig[] => {
    const driver = isObject(d) && typeof d.driver === 'string' ? driverById(d.driver) : null
    if (!driver || typeof d.id !== 'string' || !d.id || seen.has(d.id)) return []
    seen.add(d.id)
    return [
      {
        id: d.id,
        name: (typeof d.name === 'string' && d.name.trim().slice(0, DEVICE_NAME_MAX)) || driver.name,
        driver: driver.id,
        settings: driverSettings(driver, isObject(d.settings) ? d.settings : {}),
        enabled: d.enabled !== false,
        port: typeof d.port === 'string' ? d.port : '',
        usb: typeof d.usb === 'string' ? d.usb : null,
        baud: Number.isInteger(d.baud) && d.baud > 0 ? d.baud : DEFAULT_BAUD,
      },
    ]
  })
  // Radios that give the same serial number can't be told apart by it.
  return devices.map(d => (d.usb && devices.some(o => o !== d && o.usb === d.usb) ? { ...d, usb: null } : d))
}

/** The devices the user has set up, in devices.json. */
export class DeviceStore {
  private list: DeviceConfig[]
  /** Nothing has been saved yet, so the list is only the one device the app used to assume. */
  isNew: boolean

  constructor(private readonly path: string) {
    this.isNew = !existsSync(path)
    this.list = this.isNew ? sanitizeDevices([FIRST_DEVICE]) : this.load()
  }

  get devices(): readonly DeviceConfig[] {
    return this.list
  }

  /** Replaces the list. A device keeps the driver it was made with. */
  save(raw: unknown): void {
    const next = sanitizeDevices(raw)
    for (const d of next) {
      const before = this.list.find(p => p.id === d.id)
      if (before && before.driver !== d.driver) throw new Error("A device can't change type")
    }
    // Written beside the file, then renamed over it, so a crash leaves the old one whole.
    const tmp = `${this.path}.tmp`
    writeFileSync(tmp, `${JSON.stringify({ version: 1, devices: next }, null, 2)}\n`, 'utf8')
    renameSync(tmp, this.path)
    this.list = next
    this.isNew = false
  }

  private load(): DeviceConfig[] {
    try {
      const data: unknown = JSON.parse(readFileSync(this.path, 'utf8'))
      if (isObject(data) && Array.isArray(data.devices)) return sanitizeDevices(data.devices)
    } catch {
      // Not JSON: set aside below.
    }
    renameSync(this.path, `${this.path}.damaged-${Date.now()}`)
    return sanitizeDevices([FIRST_DEVICE])
  }
}
