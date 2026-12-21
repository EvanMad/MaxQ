import { SerialPort } from 'serialport'
import type { ConnectResult } from '@shared/ipc'
import { FrameDecoder, type FramingEvent } from './framing'

export interface SerialHandlers {
  onFrame(hex: string, rssi: number | null, snr: number | null): void
  onStatus(token: string): void
  onError(message: string): void
  /** The port closed without disconnect() being called. */
  onUnexpectedClose(): void
}

/** Tells the ground station to begin streaming telemetry. */
const START_COMMAND = 'start101Reperix\n'
/** Give the device time to settle after opening before sending the start command. */
const START_DELAY_MS = 300
/** After this long without data, a frame still waiting for its end is taken as it is. */
const QUIET_MS = 250

/** Owns the single connection to the ground-station radio. */
export class SerialService {
  private port: SerialPort | null = null
  private startTimer: ReturnType<typeof setTimeout> | undefined
  private quietTimer: ReturnType<typeof setTimeout> | undefined
  private decoder = new FrameDecoder()

  constructor(private readonly handlers: SerialHandlers) {}

  /** True from a successful connect() until the port closes. */
  get connected(): boolean {
    return this.port !== null
  }

  static async listPorts(): Promise<string[]> {
    const ports = await SerialPort.list()
    return ports.map(p => p.path)
  }

  async connect(path: string, baudRate: number): Promise<ConnectResult> {
    await this.disconnect()

    const sp = new SerialPort({ path: cleanPath(path), baudRate, autoOpen: false })
    try {
      await new Promise<void>((resolve, reject) => sp.open(err => (err ? reject(err) : resolve())))
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }

    this.port = sp
    this.decoder = new FrameDecoder()

    sp.on('data', (chunk: Buffer) => {
      if (this.port !== sp) return // disconnecting; drop the rest
      this.emit(this.decoder.push(chunk.toString('ascii')))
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
      this.flush()
      this.port = null
      this.handlers.onUnexpectedClose()
    })

    this.startTimer = setTimeout(() => {
      if (sp.isOpen) sp.write(START_COMMAND)
    }, START_DELAY_MS)

    return { ok: true }
  }

  /** Closes the port, if one is open, and waits until it has closed. */
  async disconnect(): Promise<void> {
    clearTimeout(this.startTimer)
    this.flush() // before anything async, so the last frame is saved even while quitting
    const sp = this.port
    this.port = null
    if (sp?.isOpen) await new Promise<void>(resolve => sp.close(() => resolve()))
  }

  private emit(events: FramingEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'frame') this.handlers.onFrame(ev.hex, ev.rssi, ev.snr)
      else this.handlers.onStatus(ev.token)
    }
  }

  /** Emits a frame still waiting in the decoder. */
  private flush(): void {
    clearTimeout(this.quietTimer)
    if (this.port) this.emit(this.decoder.flush())
  }
}

/** Strips whitespace and surrounding quotes pasted along with a port path. */
function cleanPath(path: string): string {
  return path.trim().replace(/^["']|["']$/g, '')
}
