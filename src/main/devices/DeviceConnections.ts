import type { DeviceConfig, Link, PortInfo } from '@shared/device'
import { DRIVERS, driverById, type Driver, type StreamEvent } from '@shared/drivers'
import type { ConnectResult } from '@shared/ipc'
import { SerialService } from '../serial/SerialService'

/** Where a device's radio is plugged in now. Throws, in words for the user, if it can't be used. */
export function findPort(device: DeviceConfig, ports: readonly PortInfo[]): string {
  if (!device.port) throw new Error('No port set')
  if (!device.usb) return device.port
  const radios = ports.filter(p => p.usb === device.usb)
  if (radios.length > 1) return device.port
  if (radios.length === 1) return radios[0].path
  // Another radio has its port now. Using it would record one device as another.
  if (ports.some(p => p.path === device.port && p.usb)) throw new Error('A different radio is on its port')
  return device.port
}

/** The common reasons a port won't open, in fewer words than the system's. */
function describeOpenError(message: string): string {
  if (/no such file|file not found/i.test(message)) return 'Not plugged in'
  if (/resource busy|access denied|cannot lock/i.test(message)) return 'Another app is using its port'
  return message.replace(/^Error: /, '')
}

export interface ConnectionsOptions {
  /** Everything received, in order. If it throws, the device's link shows why. */
  onMessage(device: string, event: StreamEvent): void
  onChange(links: Link[]): void
}

interface Entry {
  link: Link
  driver: Driver
  service: SerialService
  path: string | null
  /** When it last said it could be armed (ms); null if its newest packet says otherwise. */
  armableAt: number | null
}

/** The radios of a flight's devices. Each connects, fails and is unplugged on its own. */
export class DeviceConnections {
  private readonly links = new Map<string, Entry>()

  constructor(private readonly opts: ConnectionsOptions) {}

  state(): Link[] {
    return [...this.links.values()].map(l => l.link)
  }

  /** Never throws: what goes wrong is in the link. */
  async connect(device: DeviceConfig): Promise<void> {
    const { id } = device
    if (this.links.get(id)?.link.status === 'connecting') return
    const before = this.links.get(id)?.service

    // Registered before anything async, so disconnecting from here on is noticed.
    const service = this.createService(device)
    this.links.set(id, {
      link: { device: id, status: 'connecting', reply: null, error: null, armSentAt: null },
      driver: driverById(device.driver)!,
      service,
      path: null,
      armableAt: null,
    })
    this.changed()
    try {
      await before?.disconnect()
      const path = findPort(device, await SerialService.listPorts())
      const user = [...this.links.entries()].find(([other, l]) => other !== id && l.path === path)
      if (user) throw new Error('Another device is using its port')
      if (this.links.get(id)?.service !== service) return // disconnected meanwhile
      this.links.get(id)!.path = path // claimed before opening, as others may be connecting too
      const result = await service.connect(path, device.baud, device.settings)
      if (!result.ok) throw new Error(describeOpenError(result.error))
      if (this.links.get(id)?.service !== service) return void (await service.disconnect())
      this.update(id, service, { status: 'connected' })
    } catch (err) {
      this.lose(id, service, (err as Error).message)
    }
  }

  /** Tells one to arm, if it has just said that it can be. Its link shows whether it has answered. */
  async arm(id: string): Promise<ConnectResult> {
    const entry = this.links.get(id)
    if (entry?.link.status !== 'connected') return { ok: false, error: 'Not connected' }
    const { driver, service, armableAt } = entry
    if (!driver.arm || armableAt === null || Date.now() - armableAt >= driver.link.lateMs) return { ok: false, error: 'Not ready to arm' }
    this.update(id, service, { armSentAt: Date.now() }) // before sending, so the answer can't come first
    const result = await service.send(driver.arm.command)
    if (!result.ok) this.update(id, service, { armSentAt: null })
    return result
  }

  /** Saves what is left of the stream before anything async, so it is safe while quitting. */
  async disconnect(id: string): Promise<void> {
    const entry = this.links.get(id)
    if (!entry) return
    const closing = entry.service.disconnect()
    this.links.delete(id)
    this.changed()
    await closing
  }

  async disconnectAll(): Promise<void> {
    await Promise.all([...this.links.keys()].map(id => this.disconnect(id)))
  }

  private createService({ id, driver }: DeviceConfig): SerialService {
    const own = driverById(driver)!
    const service: SerialService = new SerialService(own, {
      onMessage: event => {
        try {
          this.opts.onMessage(id, event)
        } catch (err) {
          this.update(id, service, { error: `Could not save: ${(err as Error).message}` })
        }
        if (event.kind === 'packet') this.noteStage(id, service, event.raw)
        if (event.kind === 'status') this.update(id, service, { reply: event.token })
        if (event.kind === 'unread') {
          const other = DRIVERS.find(d => d !== own && d.read(event.raw))
          if (other) this.update(id, service, { error: `This radio is receiving a ${other.name}` })
        }
      },
      onError: message => this.lose(id, service, message),
      onUnexpectedClose: () => this.lose(id, service, 'Unplugged'),
    })
    return service
  }

  /** Follows whether it can be armed, and whether it now has been. */
  private noteStage(id: string, service: SerialService, raw: string): void {
    const entry = this.links.get(id)
    if (entry?.service !== service || !entry.driver.arm) return
    const stage = entry.driver.read(raw)?.stage ?? null
    if (stage === null) return
    const armable = stage === entry.driver.arm.from
    entry.armableAt = armable ? Date.now() : null
    if (!armable) this.update(id, service, { armSentAt: null })
  }

  private lose(id: string, service: SerialService, error: string): void {
    const entry = this.links.get(id)
    if (entry?.service === service) entry.path = null
    this.update(id, service, { status: 'off', error })
  }

  /** Ignored if the device has since been disconnected or connected again. */
  private update(id: string, service: SerialService, change: Partial<Link>): void {
    const entry = this.links.get(id)
    if (entry?.service !== service) return
    const next = { ...entry.link, ...change }
    if ((Object.keys(change) as (keyof Link)[]).every(k => entry.link[k] === next[k])) return
    entry.link = next
    this.changed()
  }

  private changed(): void {
    this.opts.onChange(this.state())
  }
}
