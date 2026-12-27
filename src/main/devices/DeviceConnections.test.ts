import { EventEmitter } from 'events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeviceConfig, Link } from '@shared/device'

class FakePort extends EventEmitter {
  static open = new Map<string, FakePort>()
  static broken = new Set<string>()
  static found: { path: string; vendorId?: string; productId?: string; serialNumber?: string }[] = []
  static list = async () => FakePort.found
  isOpen = false
  sent: string[] = []
  failWriting = false
  constructor(private readonly o: { path: string }) {
    super()
  }
  open(done: (err: Error | null) => void) {
    if (FakePort.broken.has(this.o.path)) return done(new Error('Error: No such file or directory, cannot open /b'))
    this.isOpen = true
    FakePort.open.set(this.o.path, this)
    done(null)
  }
  write(text: string, done?: (err?: Error) => void) {
    if (!this.failWriting) this.sent.push(text)
    done?.(this.failWriting ? new Error('write failed') : undefined)
  }
  close(done?: () => void) {
    this.isOpen = false
    FakePort.open.delete(this.o.path)
    this.emit('close')
    done?.()
  }
}
vi.mock('serialport', () => ({ SerialPort: FakePort }))
const { DeviceConnections, findPort } = await import('./DeviceConnections')

const device = (id: string, port: string, driver = 'reperix', usb: string | null = null): DeviceConfig => ({
  id, name: id, driver, settings: {}, port, usb, baud: 115200,
})
const REPERIX = `RB${'00'.repeat(40)}|Grssi-60/Gsnr7`
const FLUCTUS = 'FB3E00070100BEDD01000000000000006C00AA89109CFF00650000000000000000000E53000000|Grssi-65/Gsnr6'

describe('DeviceConnections', () => {
  let log: string[]
  let links: Link[]
  let failSaving: boolean
  let radios: InstanceType<typeof DeviceConnections>
  const link = (id: string) => links.find(l => l.device === id)

  beforeEach(() => {
    FakePort.open.clear()
    FakePort.broken.clear()
    FakePort.found = []
    log = []
    links = []
    failSaving = false
    radios = new DeviceConnections({
      onMessage: (id, e) => {
        if (failSaving) throw new Error('disk full')
        log.push(`${id} ${e.kind}`)
      },
      onChange: next => (links = next),
    })
  })

  it('keeps each device to its own port, and one failing leaves the rest', async () => {
    FakePort.broken.add('/b')
    await Promise.all([radios.connect(device('one', '/a')), radios.connect(device('two', '/b')), radios.connect(device('three', '/c', 'fluctus'))])
    expect(links.map(l => [l.device, l.status, l.error])).toEqual([
      ['one', 'connected', null],
      ['two', 'off', 'Not plugged in'],
      ['three', 'connected', null],
    ])
    FakePort.open.get('/a')!.emit('data', Buffer.from(`${REPERIX}\n`))
    FakePort.open.get('/c')!.emit('data', Buffer.from(`${FLUCTUS}\nGstartok123\n`))
    expect(log).toEqual(['one packet', 'three packet', 'three status'])
    expect(link('three')?.reply).toBe('Gstartok123')

    FakePort.open.get('/a')!.close() // unplugged
    expect([link('one')?.error, link('three')?.status]).toEqual(['Unplugged', 'connected'])
    await radios.connect(device('one', '/a'))
    expect(link('one')).toMatchObject({ status: 'connected', error: null })
  })

  describe('arming', () => {
    const ARMED = FLUCTUS.replace('BEDD010000', 'BEDD010001')
    const receive = (raw: string) => FakePort.open.get('/a')!.emit('data', Buffer.from(`${raw}\n`))
    const commands = () => FakePort.open.get('/a')!.sent.filter(c => c === 'startf\n')

    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('sends the command once, and takes only a packet as proof that it armed', async () => {
      await radios.connect(device('one', '/a', 'fluctus'))
      receive(FLUCTUS)
      expect(await radios.arm('one')).toEqual({ ok: true })
      expect(commands()).toHaveLength(1)
      receive(FLUCTUS) // still idle
      expect(link('one')?.armSentAt).toBe(Date.now())
      receive(ARMED)
      expect(link('one')?.armSentAt).toBeNull()
      expect(commands()).toHaveLength(1)
    })

    it('sends nothing unless it has just said that it is idle', async () => {
      const refused = { ok: false, error: 'Not ready to arm' }
      expect(await radios.arm('one')).toEqual({ ok: false, error: 'Not connected' })
      await radios.connect(device('one', '/a', 'fluctus'))
      expect(await radios.arm('one')).toEqual(refused) // nothing received
      receive(ARMED)
      expect(await radios.arm('one')).toEqual(refused)
      receive(FLUCTUS)
      vi.advanceTimersByTime(5_000)
      expect(await radios.arm('one')).toEqual(refused) // too long ago
      expect(commands()).toEqual([])
    })

    it('never arms by itself, when connecting or connecting again', async () => {
      await radios.connect(device('one', '/a', 'fluctus'))
      receive(FLUCTUS)
      await radios.arm('one')
      await radios.connect(device('one', '/a', 'fluctus'))
      receive(FLUCTUS)
      vi.advanceTimersByTime(60_000)
      expect(commands()).toEqual([])
      expect(link('one')?.armSentAt).toBeNull()
    })

    it("doesn't wait for an answer to a command that wasn't sent", async () => {
      await radios.connect(device('one', '/a', 'fluctus'))
      receive(FLUCTUS)
      FakePort.open.get('/a')!.failWriting = true
      expect(await radios.arm('one')).toEqual({ ok: false, error: 'write failed' })
      expect(link('one')?.armSentAt).toBeNull()
    })

    it("refuses a flight computer that can't be armed", async () => {
      await radios.connect(device('one', '/a'))
      receive(REPERIX)
      expect(await radios.arm('one')).toEqual({ ok: false, error: 'Not ready to arm' })
    })
  })

  it('never opens one port for two devices', async () => {
    await Promise.all([radios.connect(device('one', '/a')), radios.connect(device('two', '/a'))])
    expect(links.map(l => l.status).sort()).toEqual(['connected', 'off'])
    expect(links.find(l => l.status === 'off')?.error).toBe('Another device is using its port')
  })

  it("says when a radio is receiving another kind of device, but still passes on what it can't read", async () => {
    await radios.connect(device('one', '/a', 'fluctus'))
    FakePort.open.get('/a')!.emit('data', Buffer.from(`${REPERIX}\n`))
    expect(link('one')?.error).toBe('This radio is receiving a Reperix')
    expect(log).toEqual(['one unread'])
  })

  it('shows when what arrives cannot be saved', async () => {
    await radios.connect(device('one', '/a'))
    failSaving = true
    FakePort.open.get('/a')!.emit('data', Buffer.from(`${REPERIX}\n`))
    expect(link('one')).toMatchObject({ status: 'connected', error: 'Could not save: disk full' })
  })

  it('passes on the last of the stream when disconnected, and closes a port that opens too late', async () => {
    await radios.connect(device('one', '/a'))
    FakePort.open.get('/a')!.emit('data', Buffer.from(REPERIX))
    void radios.disconnectAll()
    expect(log).toEqual(['one packet'])

    const connecting = radios.connect(device('one', '/a'))
    await radios.disconnect('one')
    await connecting
    expect([links, FakePort.open.size]).toEqual([[], 0])
  })
})

describe('findPort', () => {
  const usb = '1:2:A'
  it('follows a radio to a new port, by its serial number', () => {
    expect(findPort(device('d', '/old', 'reperix', usb), [{ path: '/new', usb }])).toBe('/new')
  })
  it('refuses a different radio on the old port', () => {
    expect(() => findPort(device('d', '/old', 'reperix', usb), [{ path: '/old', usb: '1:2:B' }])).toThrow('A different radio')
  })
  it('goes by the port when radios share a serial number, or have none', () => {
    expect(findPort(device('d', '/b', 'reperix', usb), [{ path: '/a', usb }, { path: '/b', usb }])).toBe('/b')
    expect(findPort(device('d', '/b'), [{ path: '/a', usb }])).toBe('/b')
    expect(() => findPort(device('d', ''), [])).toThrow('No port set')
  })
})
