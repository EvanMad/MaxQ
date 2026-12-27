import { readFileSync } from 'fs'
import { basename } from 'path'
import { DEFAULT_BAUD, DEVICE_NAME_MAX, FIRST_ROCKET, ROCKET_NAME_MAX, type DeviceConfig, type Rocket } from '@shared/device'
import { driverById, driverSettings } from '@shared/drivers'
import { FileError, OwnFile, isObject, readText } from '../ownFile'

const VERSION = 1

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

/** The rockets in a file. Throws a FileError if it isn't one this version can use. */
function readRocketsFile(path: string): Rocket[] {
  const name = basename(path)
  const text = readText(path)
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new FileError(`${name} is damaged`, 'damaged')
  }
  if (isObject(data) && typeof data.version === 'number' && data.version > VERSION) {
    throw new FileError(`${name} needs a newer version of the app`, 'newer')
  }
  if (!isObject(data) || !Array.isArray(data.rockets)) throw new FileError(`${name} is damaged`, 'damaged')
  return sanitizeRockets(data.rockets)
}

/** The rockets the user has set up, in rockets.json. */
export class RocketStore {
  private readonly file: OwnFile<Rocket[]>
  private list: Rocket[]
  /** Nothing has been saved yet, or it was damaged. */
  isNew = false
  /** Why the file couldn't be used, if it couldn't. */
  problem: string | null = null

  /** `devicesPath`: devices.json, which held the devices before there were rockets. */
  constructor(path: string, private readonly devicesPath: string) {
    this.file = new OwnFile(path, readRocketsFile)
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
    this.file.save(`${JSON.stringify({ version: VERSION, rockets: next }, null, 2)}\n`)
    this.list = next
    this.isNew = false
  }

  private load(): Rocket[] {
    const { value, error } = this.file.load()
    if (value) return value
    this.problem = error ?? null
    if (this.file.keptAsFound) return []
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
