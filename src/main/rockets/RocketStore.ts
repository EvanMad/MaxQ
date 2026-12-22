import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { DEFAULT_BAUD, DEVICE_NAME_MAX, FIRST_ROCKET, ROCKET_NAME_MAX, type DeviceConfig, type Rocket } from '@shared/device'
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
        port: typeof d.port === 'string' ? d.port : '',
        usb: typeof d.usb === 'string' ? d.usb : null,
        baud: Number.isInteger(d.baud) && d.baud > 0 ? d.baud : DEFAULT_BAUD,
      },
    ]
  })
  // Radios that give the same serial number can't be told apart by it.
  return devices.map(d => (d.usb && devices.some(o => o !== d && o.usb === d.usb) ? { ...d, usb: null } : d))
}

/** The usable rockets in `raw`. Two may have the same radio, as only one flies at a time. */
export function sanitizeRockets(raw: unknown): Rocket[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  return raw.flatMap((r): Rocket[] => {
    if (!isObject(r) || typeof r.id !== 'string' || !r.id || seen.has(r.id)) return []
    seen.add(r.id)
    const name = (typeof r.name === 'string' && r.name.trim().slice(0, ROCKET_NAME_MAX)) || 'Rocket'
    return [{ id: r.id, name, devices: sanitizeDevices(r.devices) }]
  })
}

/** The rockets the user has set up, in rockets.json. */
export class RocketStore {
  private list: Rocket[]
  /** Nothing has been saved yet, or it couldn't be read. */
  isNew = false

  /** `devicesPath`: devices.json, which held the devices before there were rockets. */
  constructor(private readonly path: string, private readonly devicesPath: string) {
    this.list = this.load()
  }

  get rockets(): readonly Rocket[] {
    return this.list
  }

  /** Replaces the list. A device keeps the driver it was made with. */
  save(raw: unknown): void {
    const next = sanitizeRockets(raw)
    for (const r of next) {
      const before = this.list.find(p => p.id === r.id)?.devices ?? []
      if (r.devices.some(d => before.some(p => p.id === d.id && p.driver !== d.driver))) throw new Error("A device can't change type")
    }
    // Written beside the file, then renamed over it, so a crash leaves the old one whole.
    const tmp = `${this.path}.tmp`
    writeFileSync(tmp, `${JSON.stringify({ version: 1, rockets: next }, null, 2)}\n`, 'utf8')
    renameSync(tmp, this.path)
    this.list = next
    this.isNew = false
  }

  private load(): Rocket[] {
    if (existsSync(this.path)) {
      try {
        const data: unknown = JSON.parse(readFileSync(this.path, 'utf8'))
        if (isObject(data) && Array.isArray(data.rockets)) return sanitizeRockets(data.rockets)
      } catch {
        // Not JSON: set aside below.
      }
      renameSync(this.path, `${this.path}.damaged-${Date.now()}`)
    }
    this.isNew = true
    return this.fromDevices()
  }

  private fromDevices(): Rocket[] {
    try {
      const data: unknown = JSON.parse(readFileSync(this.devicesPath, 'utf8'))
      const devices = isObject(data) ? sanitizeDevices(data.devices) : []
      return devices.length > 0 ? [{ ...FIRST_ROCKET, devices }] : []
    } catch {
      return []
    }
  }
}
