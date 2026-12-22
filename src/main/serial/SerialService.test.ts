import { EventEmitter } from 'events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class FakePort extends EventEmitter {
  static last: FakePort
  isOpen = false
  constructor() {
    super()
    FakePort.last = this
  }
  open(done: (err: Error | null) => void) {
    this.isOpen = true
    done(null)
  }
  write() {}
  close(done?: () => void) {
    this.isOpen = false
    this.emit('close')
    done?.()
  }
}
vi.mock('serialport', () => ({ SerialPort: FakePort }))
const { SerialService } = await import('./SerialService')
const { reperix } = await import('@shared/drivers/reperix')

const HEX = '00'.repeat(40)
/** A whole frame with nothing after it to show that its SNR is complete. */
const UNENDED = Buffer.from(`RB${HEX}|Grssi-102/Gsnr-12`)

describe('SerialService', () => {
  const log: string[] = []
  const service = new SerialService(reperix, {
    onFrame: (_hex, rssi, snr) => log.push(`frame ${rssi}/${snr}`),
    onStatus: token => log.push(token),
    onError: message => log.push(message),
    onUnexpectedClose: () => log.push('closed'),
  })

  beforeEach(async () => {
    vi.useFakeTimers()
    log.length = 0
    await service.connect('/dev/fake', 115200)
  })
  afterEach(async () => {
    await service.disconnect()
    vi.useRealTimers()
  })

  it('passes a terminated frame on at once', () => {
    FakePort.last.emit('data', Buffer.concat([UNENDED, Buffer.from('\n')]))
    expect(log).toEqual(['frame -102/-12'])
  })

  it('passes an unterminated frame on once the stream goes quiet, only once', () => {
    FakePort.last.emit('data', UNENDED)
    expect(log).toEqual([])
    vi.advanceTimersByTime(1000)
    expect(log).toEqual(['frame -102/-12'])
  })

  it('saves the last frame when disconnecting, before anything async', () => {
    FakePort.last.emit('data', UNENDED)
    void service.disconnect()
    expect(log).toEqual(['frame -102/-12'])
  })

  it('saves the last frame when the device is unplugged', () => {
    FakePort.last.emit('data', UNENDED)
    FakePort.last.close()
    expect(log).toEqual(['frame -102/-12', 'closed'])
  })
})
