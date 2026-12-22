import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, Copy, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { DEFAULT_BAUD, DEVICE_NAME_MAX, ROCKET_NAME_MAX, type DeviceConfig, type PortInfo, type Rocket } from '@shared/device'
import { DRIVERS, driverById, driverSettings, type Driver } from '@shared/drivers'
import { Combobox } from '@/components/ui/Combobox'
import { buttonStyles, Dialog } from '@/components/ui/Dialog'
import { BAUD_RATES } from '@/lib/settings'
import { cn } from '@/lib/utils'
import { dashboards } from '@/pages/dashboard/store'
import { useFlight } from '@/state/flight'
import { saveRockets, selectRocket, useLinks, useRockets, useSelectedRocket } from '@/state/rockets'

const iconButton =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'
const textInput =
  'min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ring'

function parseBaudRate(text: string): string | null {
  const digits = text.replace(/[\s,.]/g, '')
  return /^\d{1,8}$/.test(digits) && Number(digits) > 0 ? String(Number(digits)) : null
}

/** A device named after its driver, numbered if another has that name. */
function newDevice(driver: Driver, devices: readonly DeviceConfig[]): DeviceConfig {
  const taken = new Set(devices.map(d => d.name))
  let name = driver.name
  for (let n = 2; taken.has(name); n++) name = `${driver.name} ${n}`
  return { id: crypto.randomUUID(), name, driver: driver.id, settings: driverSettings(driver, {}), port: '', usb: null, baud: DEFAULT_BAUD }
}

/** The rockets, the flight computers on each, and the radio each of those is received through. */
export default function RocketsPage() {
  const rockets = useRockets()
  const selected = useSelectedRocket()
  const flight = useFlight()
  const [ports, setPorts] = useState<PortInfo[]>([])
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The rocket shown in full; the selected one until another is opened, or '' for none. */
  const [opened, setOpened] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [removing, setRemoving] = useState<{ name: string; remove: () => void } | null>(null)
  const open = opened ?? selected?.id

  const scan = useCallback(async () => {
    setScanning(true)
    try {
      setPorts(await window.api.listSerialPorts())
    } finally {
      setScanning(false)
    }
  }, [])
  useEffect(() => void scan(), [scan])

  /** Returns whether it was saved. */
  async function save(next: readonly Rocket[]): Promise<boolean> {
    const problem = await saveRockets(next)
    setError(problem)
    return problem === null
  }
  const changed = (id: string, change: Partial<Rocket>) => rockets.map(r => (r.id === id ? { ...r, ...change } : r))

  async function add(rocket: Rocket, copyOf?: Rocket) {
    if (!(await save([...rockets, rocket]))) return
    if (copyOf) dashboards.copyRocket(copyOf, rocket)
    else dashboards.addRocket(rocket)
    if (!flight) selectRocket(rocket.id)
    setOpened(rocket.id)
  }

  async function remove(id: string) {
    if (await save(rockets.filter(r => r.id !== id))) dashboards.removeRocket(id)
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-8 py-10">
        <div className="mb-8 flex items-center gap-2">
          <h1 className="flex-1 text-xl font-semibold tracking-tight">Rockets</h1>
          <button onClick={scan} disabled={scanning} className={iconButton} aria-label="Scan ports" title="Scan ports">
            <RefreshCw className={cn('h-4 w-4', scanning && 'animate-spin')} />
          </button>
          <button className={buttonStyles.outline} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New rocket
          </button>
        </div>

        {error && <p className="mb-3 text-xs text-destructive">{error}</p>}

        <div className="space-y-4">
          {rockets.map(r => (
            <RocketCard
              key={r.id}
              rocket={r}
              ports={ports}
              open={open === r.id}
              onToggle={() => setOpened(open === r.id ? '' : r.id)}
              onChange={change => void save(changed(r.id, change))}
              onDuplicate={() =>
                void add(
                  {
                    id: crypto.randomUUID(),
                    name: `${r.name} copy`.slice(0, ROCKET_NAME_MAX),
                    devices: r.devices.map(d => ({ ...d, id: crypto.randomUUID() })),
                  },
                  r,
                )
              }
              onRemove={() => setRemoving({ name: r.name, remove: () => void remove(r.id) })}
              onRemoveDevice={d =>
                setRemoving({ name: d.name, remove: () => void save(changed(r.id, { devices: r.devices.filter(o => o.id !== d.id) })) })
              }
            />
          ))}
          {rockets.length === 0 && (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
              No rockets
            </p>
          )}
        </div>
      </div>

      {creating && <NewRocketDialog onClose={() => setCreating(false)} onCreate={rocket => void add(rocket)} />}

      <Dialog open={!!removing} onClose={() => setRemoving(null)} title={`Remove “${removing?.name}”?`}>
        <div className="flex justify-end gap-2">
          <button className={buttonStyles.outline} onClick={() => setRemoving(null)}>Cancel</button>
          <button
            className={buttonStyles.destructive}
            onClick={() => {
              removing!.remove()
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

function NewRocketDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (rocket: Rocket) => void }) {
  const [name, setName] = useState('')
  const [devices, setDevices] = useState<readonly DeviceConfig[]>([])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    onCreate({
      id: crypto.randomUUID(),
      name: name.trim(),
      devices: devices.map(d => ({ ...d, name: d.name.trim() || driverById(d.driver)!.name })),
    })
    onClose()
  }

  return (
    <Dialog open onClose={onClose} title="New rocket">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input value={name} onChange={e => setName(e.target.value)} maxLength={ROCKET_NAME_MAX} autoFocus className={cn(textInput, 'w-full')} />
        </Field>
        {devices.map(d => (
          <div key={d.id}>
            <span className="mb-1.5 block text-xs text-muted-foreground">{driverById(d.driver)!.name}</span>
            <div className="flex gap-2">
              <input
                value={d.name}
                onChange={e => setDevices(devices.map(o => (o.id === d.id ? { ...o, name: e.target.value } : o)))}
                maxLength={DEVICE_NAME_MAX}
                aria-label={`${driverById(d.driver)!.name} name`}
                className={textInput}
              />
              <button type="button" className={iconButton} onClick={() => setDevices(devices.filter(o => o.id !== d.id))} aria-label={`Remove ${d.name}`} title="Remove">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
        <AddDevice onAdd={driver => setDevices([...devices, newDevice(driver, devices)])} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonStyles.outline} onClick={onClose}>Cancel</button>
          <button type="submit" className={buttonStyles.primary} disabled={!name.trim() || devices.length === 0}>Create</button>
        </div>
      </form>
    </Dialog>
  )
}

function RocketCard({ rocket, ports, open, onToggle, onChange, onDuplicate, onRemove, onRemoveDevice }: {
  rocket: Rocket
  ports: readonly PortInfo[]
  open: boolean
  onToggle: () => void
  onChange: (change: Partial<Rocket>) => void
  onDuplicate: () => void
  onRemove: () => void
  onRemoveDevice: (device: DeviceConfig) => void
}) {
  const links = useLinks()
  const flight = useFlight()
  const { devices } = rocket
  const flying = flight?.rocket?.id === rocket.id || (flight !== null && links.some(l => devices.some(d => d.id === l.device)))

  return (
    <section className="rounded-lg border border-border bg-card" aria-label={rocket.name}>
      <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={onToggle} aria-expanded={open}>
        <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
        <span className="truncate text-sm font-semibold">{rocket.name}</span>
        <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">{devices.map(d => d.name).join(' · ')}</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-border p-4">
          <div className="flex items-center gap-2">
            <NameInput value={rocket.name} max={ROCKET_NAME_MAX} label="Rocket name" onChange={name => onChange({ name })} />
            <button onClick={onDuplicate} className={iconButton} aria-label={`Duplicate ${rocket.name}`} title="Duplicate">
              <Copy className="h-4 w-4" />
            </button>
            <button onClick={onRemove} disabled={flying} className={iconButton} aria-label={`Remove ${rocket.name}`} title="Remove">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          {devices.map(d => (
            <DeviceCard
              key={d.id}
              device={d}
              ports={ports}
              inUse={flying && links.some(l => l.device === d.id && l.status !== 'off')}
              onChange={change => onChange({ devices: devices.map(o => (o.id === d.id ? { ...o, ...change } : o)) })}
              onRemove={() => onRemoveDevice(d)}
            />
          ))}
          <AddDevice onAdd={driver => onChange({ devices: [...devices, newDevice(driver, devices)] })} />
        </div>
      )}
    </section>
  )
}

/** Saved when left; put back if left empty. */
function NameInput({ value, max, label, onChange }: { value: string; max: number; label: string; onChange: (name: string) => void }) {
  const [name, setName] = useState(value)
  useEffect(() => setName(value), [value])

  function save() {
    const next = name.trim()
    if (next && next !== value) onChange(next)
    else setName(value)
  }

  return (
    <input
      value={name}
      onChange={e => setName(e.target.value)}
      onBlur={save}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
      maxLength={max}
      aria-label={label}
      className={textInput}
    />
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
    <div ref={ref} className="relative w-fit">
      <button type="button" className={buttonStyles.outline} onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <Plus className="h-4 w-4" /> Add device
      </button>
      {open && (
        <div className="absolute left-0 top-full z-10 mt-1.5 w-44 rounded-lg border border-border bg-popover p-1 shadow-lg">
          {DRIVERS.map(d => (
            <button
              key={d.id}
              type="button"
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

  // Where its radio is now, which may not be where it was chosen.
  const port = (device.usb && ports.find(p => p.usb === device.usb)?.path) || device.port
  const paths = ports.map(p => p.path)
  // The saved port stays in the list even while it is unplugged.
  const choices = port && !paths.includes(port) ? [port, ...paths] : paths

  function pickPort(path: string) {
    const usb = ports.find(p => p.path === path)?.usb ?? null
    // Some radios all give the same serial number, which then identifies none of them.
    onChange({ port: path, usb: ports.filter(p => p.usb === usb).length === 1 ? usb : null })
  }

  return (
    <section className="rounded-lg border border-border px-4 py-4" aria-label={device.name}>
      <p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">{driver.name}</p>
      <div className="mb-4 flex items-center gap-2">
        <NameInput value={device.name} max={DEVICE_NAME_MAX} label="Name" onChange={name => onChange({ name })} />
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
