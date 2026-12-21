import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, RefreshCw, Trash2 } from 'lucide-react'
import { DEFAULT_BAUD, DEVICE_NAME_MAX, type DeviceConfig, type PortInfo } from '@shared/device'
import { DRIVERS, driverById, driverSettings, type Driver } from '@shared/drivers'
import { Combobox } from '@/components/ui/Combobox'
import { buttonStyles, Dialog } from '@/components/ui/Dialog'
import { BAUD_RATES } from '@/lib/settings'
import { cn } from '@/lib/utils'
import { saveDevices, useDevices, useLinks } from '@/state/devices'
import { useFlight } from '@/state/flight'

const iconButton =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'

function parseBaudRate(text: string): string | null {
  const digits = text.replace(/[\s,.]/g, '')
  return /^\d{1,8}$/.test(digits) && Number(digits) > 0 ? String(Number(digits)) : null
}

/** The driver's name, numbered if another device has it. */
function newName(driver: Driver, devices: readonly DeviceConfig[]): string {
  const taken = new Set(devices.map(d => d.name))
  for (let n = 1; ; n++) {
    const name = n === 1 ? driver.name : `${driver.name} ${n}`
    if (!taken.has(name)) return name
  }
}

/** The flight computers and the radio each is received through. */
export default function DevicesPage() {
  const devices = useDevices()
  const links = useLinks()
  const flight = useFlight()
  const [ports, setPorts] = useState<PortInfo[]>([])
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<DeviceConfig | null>(null)

  const scan = useCallback(async () => {
    setScanning(true)
    try {
      setPorts(await window.api.listSerialPorts())
    } finally {
      setScanning(false)
    }
  }, [])
  useEffect(() => void scan(), [scan])

  const save = async (next: readonly DeviceConfig[]) => setError(await saveDevices(next))

  function add(driver: Driver) {
    void save([
      ...devices,
      {
        id: crypto.randomUUID(),
        name: newName(driver, devices),
        driver: driver.id,
        settings: driverSettings(driver, {}),
        enabled: true,
        port: '',
        usb: null,
        baud: DEFAULT_BAUD,
      },
    ])
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-8 py-10">
        <div className="mb-8 flex items-center gap-2">
          <h1 className="flex-1 text-xl font-semibold tracking-tight">Devices</h1>
          <button onClick={scan} disabled={scanning} className={iconButton} aria-label="Scan ports" title="Scan ports">
            <RefreshCw className={cn('h-4 w-4', scanning && 'animate-spin')} />
          </button>
          <AddDevice onAdd={add} />
        </div>

        {error && <p className="mb-3 text-xs text-destructive">{error}</p>}

        <div className="space-y-4">
          {devices.map(d => (
            <DeviceCard
              key={d.id}
              device={d}
              ports={ports}
              inUse={flight !== null && links.some(l => l.device === d.id && l.status !== 'off')}
              onChange={change => save(devices.map(o => (o.id === d.id ? { ...o, ...change } : o)))}
              onRemove={() => setRemoving(d)}
            />
          ))}
          {devices.length === 0 && (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
              No devices
            </p>
          )}
        </div>
      </div>

      <Dialog open={!!removing} onClose={() => setRemoving(null)} title={`Remove “${removing?.name}”?`}>
        <div className="flex justify-end gap-2">
          <button className={buttonStyles.outline} onClick={() => setRemoving(null)}>Cancel</button>
          <button
            className={buttonStyles.destructive}
            onClick={() => {
              void save(devices.filter(d => d.id !== removing?.id))
              setRemoving(null)
            }}
          >
            Remove
          </button>
        </div>
      </Dialog>
    </div>
  )
}

function AddDevice({ onAdd }: { onAdd: (driver: Driver) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button className={buttonStyles.outline} onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <Plus className="h-4 w-4" /> Add device
      </button>
      {open && (
        <div className="absolute right-0 top-full z-10 mt-1.5 w-44 rounded-lg border border-border bg-popover p-1 shadow-lg">
          {DRIVERS.map(d => (
            <button
              key={d.id}
              className="block w-full rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-accent"
              onClick={() => {
                onAdd(d)
                setOpen(false)
              }}
            >
              {d.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function DeviceCard({ device, ports, inUse, onChange, onRemove }: {
  device: DeviceConfig
  ports: readonly PortInfo[]
  /** Its radio is connected, so how it is reached can't change. */
  inUse: boolean
  onChange: (change: Partial<DeviceConfig>) => void
  onRemove: () => void
}) {
  const driver = driverById(device.driver)!
  const [name, setName] = useState(device.name)
  useEffect(() => setName(device.name), [device.name])

  // Where its radio is now, which may not be where it was chosen.
  const port = (device.usb && ports.find(p => p.usb === device.usb)?.path) || device.port
  const paths = ports.map(p => p.path)
  // The saved port stays in the list even while it is unplugged.
  const choices = port && !paths.includes(port) ? [port, ...paths] : paths

  function saveName() {
    const next = name.trim()
    if (next && next !== device.name) onChange({ name: next })
    else setName(device.name)
  }

  function pickPort(path: string) {
    const usb = ports.find(p => p.path === path)?.usb ?? null
    // Some radios all give the same serial number, which then identifies none of them.
    onChange({ port: path, usb: ports.filter(p => p.usb === usb).length === 1 ? usb : null })
  }

  return (
    <section className="rounded-lg border border-border bg-card px-4 py-4" aria-label={device.name}>
      <p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">{driver.name}</p>
      <div className="mb-4 flex items-center gap-3">
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
          maxLength={DEVICE_NAME_MAX}
          aria-label="Name"
          className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          role="switch"
          aria-checked={device.enabled}
          aria-label="Use in flights"
          title="Use in flights"
          onClick={() => onChange({ enabled: !device.enabled })}
          className={cn('flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors', device.enabled ? 'bg-green-500' : 'bg-muted-foreground/30')}
        >
          <span className={cn('h-4 w-4 rounded-full bg-white shadow transition-transform', device.enabled && 'translate-x-4')} />
        </button>
        <button onClick={onRemove} disabled={inUse} className={iconButton} aria-label={`Remove ${device.name}`} title="Remove">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Port">
          <Combobox
            value={port}
            options={choices.map(p => ({ value: p, label: p }))}
            onChange={pickPort}
            parse={text => text}
            placeholder={ports.length === 0 ? 'No ports found' : 'Select…'}
            disabled={inUse}
          />
        </Field>
        <Field label="Baud rate">
          <Combobox
            value={String(device.baud)}
            options={BAUD_RATES.map(r => ({ value: String(r), label: r.toLocaleString() }))}
            onChange={value => onChange({ baud: Number(value) })}
            parse={parseBaudRate}
            format={value => Number(value).toLocaleString()}
            disabled={inUse}
          />
        </Field>
        {driver.settings.map(s => (
          <Field key={s.key} label={s.label}>
            <Combobox
              value={device.settings[s.key] ?? s.default}
              options={s.choices}
              onChange={value => onChange({ settings: { ...device.settings, [s.key]: value } })}
              disabled={inUse}
            />
          </Field>
        ))}
      </div>
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}
