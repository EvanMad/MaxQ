import { SerialPort } from 'serialport'
import { driverSettings, type Driver, type StreamEvent, type StreamSplitter } from '@shared/drivers'
import type { PortInfo } from '@shared/device'
import type { ConnectResult } from '@shared/ipc'

export interface SerialHandlers {
  /** Everything received, in order. */
  onMessage(event: StreamEvent): void
  onError(message: string): void
  /** The port closed without disconnect() being called. */
  onUnexpectedClose(): void
}

/** Give the device time to settle after opening before sending the start command. */
const START_DELAY_MS = 300
/** After this long without data, a frame still waiting for its end is taken as it is. */
const QUIET_MS = 250

/** Owns the connection to one ground-station radio. */
export class SerialService {
  private port: SerialPort | null = null
  private startTimer: ReturnType<typeof setTimeout> | undefined
  private quietTimer: ReturnType<typeof setTimeout> | undefined
  private splitter: StreamSplitter

  constructor(
    private readonly driver: Driver,
    private readonly handlers: SerialHandlers,
  ) {
    this.splitter = driver.createSplitter()
  }

  /** True from a successful connect() until the port closes. */
  get connected(): boolean {
    return this.port !== null
  }

  static async listPorts(): Promise<PortInfo[]> {
    const ports = await SerialPort.list()
    return ports.map(({ path, vendorId, productId, serialNumber }) => ({
      path,
      usb: serialNumber ? [vendorId, productId, serialNumber].join(':') : null,
    }))
  }

  /** `settings` are for the driver's start command. */
  async connect(path: string, baudRate: number, settings: Readonly<Record<string, string>>): Promise<ConnectResult> {
    await this.disconnect()

    const sp = new SerialPort({ path: cleanPath(path), baudRate, autoOpen: false })
    try {
      await new Promise<void>((resolve, reject) => sp.open(err => (err ? reject(err) : resolve())))
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }

    this.port = sp
    this.splitter = this.driver.createSplitter()

    sp.on('data', (chunk: Buffer) => {
      if (this.port !== sp) return // disconnecting; drop the rest
      this.emit(this.splitter.push(chunk.toString('latin1')))
      clearTimeout(this.quietTimer)
      this.quietTimer = setTimeout(() => this.flush(), QUIET_MS)
    })

    sp.on('error', err => {
      if (this.port !== sp) return
      this.handlers.onError(err.message)
      void this.disconnect()
    })

    // Ignore the close a disconnect() causes, including one from a later connect().
    sp.on('close', () => {
      if (this.port !== sp) return
      this.finish()
      this.port = null
      this.handlers.onUnexpectedClose()
    })

    this.startTimer = setTimeout(() => {
      if (sp.isOpen) sp.write(this.driver.startCommand(driverSettings(this.driver, settings)))
    }, START_DELAY_MS)

    return { ok: true }
  }

  /** Sends the radio a command. That it was sent doesn't mean the flight computer heard it. */
  async send(command: string): Promise<ConnectResult> {
    const sp = this.port
    if (!sp?.isOpen) return { ok: false, error: 'Not connected' }
    const err = await new Promise<Error | null | undefined>(resolve => sp.write(command, resolve))
    return err ? { ok: false, error: err.message } : { ok: true }
  }

  /** Closes the port, if one is open, and waits until it has closed. */
  async disconnect(): Promise<void> {
    clearTimeout(this.startTimer)
    this.finish() // before anything async, so the last of it is saved even while quitting
    const sp = this.port
    this.port = null
    if (sp?.isOpen) await new Promise<void>(resolve => sp.close(() => resolve()))
  }

  private emit(events: StreamEvent[]): void {
    for (const event of events) this.handlers.onMessage(event)
  }

  /** Emits a frame still waiting in the splitter. */
  private flush(): void {
    clearTimeout(this.quietTimer)
    if (this.port) this.emit(this.splitter.flush())
  }

  /** Emits everything left, as the stream has ended. */
  private finish(): void {
    clearTimeout(this.quietTimer)
    if (this.port) this.emit(this.splitter.close())
  }
}

/** Strips whitespace and surrounding quotes pasted along with a port path. */
function cleanPath(path: string): string {
  return path.trim().replace(/^["']|["']$/g, '')
}
