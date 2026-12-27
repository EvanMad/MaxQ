import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, Download, Plus, RefreshCw, Trash2, Upload, X } from 'lucide-react'
import { DEFAULT_BAUD, DEVICE_NAME_MAX, ROCKET_NAME_MAX, rocketOf, type DeviceConfig, type PortInfo, type Rocket } from '@shared/device'
import { DRIVERS, driverById, driverSettings, type Driver } from '@shared/drivers'
import { Combobox } from '@/components/ui/Combobox'
import { buttonStyles, Dialog } from '@/components/ui/Dialog'
import { BAUD_RATES } from '@/lib/settings'
import { cn } from '@/lib/utils'
import { dashboards, pagesLoadProblem, usePages } from '@/pages/dashboard/store'
import { useFlight } from '@/state/flight'
import { saveRockets, useLinks, useRockets } from '@/state/rockets'

const iconButton =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50'
const heading = 'mb-3 text-xs font-medium uppercase tracking-widest text-muted-foreground'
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

/** One rocket: its flight computers, the radio each is received through, and its views as files. */
export default function RocketSetup({ rocket, onAdd, onDelete }: {
  rocket: Rocket
  /** Adds another rocket; a copy also takes the views of the one it is of. Returns what went wrong. */
  onAdd: (rocket: Rocket, copyOf?: Rocket) => Promise<string | null>
  /** Asks first. */
  onDelete: () => void
}) {
  const rockets = useRockets()
  const links = useLinks()
  const flight = useFlight()
  const { devices } = rocket
  const flying = flight !== null && rocketOf(flight, rockets) === rocket
  const [ports, setPorts] = useState<PortInfo[]>([])
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The device waiting on confirmation. */
  const [removing, setRemoving] = useState<{ name: string; remove: () => void } | null>(null)

  const scan = useCallback(async () => {
    setScanning(true)
    try {
      setPorts(await window.api.listSerialPorts())
    } finally {
      setScanning(false)
    }
  }, [])
  useEffect(() => void scan(), [scan])

  const change = async (next: Partial<Rocket>) => setError(await saveRockets(rockets.map(r => (r.id === rocket.id ? { ...r, ...next } : r))))

  async function duplicate() {
    const copy = {
      id: crypto.randomUUID(),
      name: `${rocket.name} copy`.slice(0, ROCKET_NAME_MAX),
      devices: devices.map(d => ({ ...d, id: crypto.randomUUID() })),
    }
    setError(await onAdd(copy, rocket))
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-8 px-8 py-8">
        <section>
          <h2 className={heading}>Rocket</h2>
          <div className="flex items-center gap-2">
            <NameInput value={rocket.name} max={ROCKET_NAME_MAX} label="Rocket name" onChange={name => void change({ name })} />
            <button onClick={() => void duplicate()} className={iconButton} aria-label={`Duplicate ${rocket.name}`} title="Duplicate">
              <Copy className="h-4 w-4" />
            </button>
            <button
              onClick={onDelete}
              disabled={flying}
              className={iconButton}
              aria-label={`Delete ${rocket.name}`}
              title="Delete"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
        </section>

        <section>
          <div className="mb-3 flex items-center gap-2">
            <h2 className={cn(heading, 'mb-0 flex-1')}>Devices</h2>
            <button onClick={scan} disabled={scanning} className={iconButton} aria-label="Scan ports" title="Scan ports">
              <RefreshCw className={cn('h-4 w-4', scanning && 'animate-spin')} />
            </button>
            <AddDevice onAdd={driver => void change({ devices: [...devices, newDevice(driver, devices)] })} />
          </div>
          <div className="space-y-4">
            {devices.map(d => (
              <DeviceCard
                key={d.id}
                device={d}
                ports={ports}
                inUse={flying && links.some(l => l.device === d.id && l.status !== 'off')}
                onChange={next => void change({ devices: devices.map(o => (o.id === d.id ? { ...o, ...next } : o)) })}
                onRemove={() => setRemoving({ name: d.name, remove: () => void change({ devices: devices.filter(o => o.id !== d.id) }) })}
              />
            ))}
            {devices.length === 0 && (
              <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">No devices</p>
            )}
          </div>
        </section>

        <ViewFiles rocket={rocket} />
      </div>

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

export function NewRocketDialog({ onClose, onCreate }: {
  onClose: () => void
  /** Returns what went wrong. */
  onCreate: (rocket: Rocket) => Promise<string | null>
}) {
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [devices, setDevices] = useState<readonly DeviceConfig[]>([])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const problem = await onCreate({
      id: crypto.randomUUID(),
      name: name.trim(),
      devices: devices.map(d => ({ ...d, name: d.name.trim() || driverById(d.driver)!.name })),
    })
    if (problem) setError(problem)
    else onClose()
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
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonStyles.outline} onClick={onClose}>Cancel</button>
          <button type="submit" className={buttonStyles.primary} disabled={!name.trim() || devices.length === 0}>Create</button>
        </div>
      </form>
    </Dialog>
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
    <section className="rounded-lg border border-border bg-card px-4 py-4" aria-label={device.name}>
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

/** The rocket's views to and from layout files, e.g. to back them up or share a layout. */
function ViewFiles({ rocket }: { rocket: Rocket }) {
  const pages = usePages(rocket.id)
  const [notice, setNotice] = useState<string | null>(pagesLoadProblem())

  async function exportAll() {
    const res = await dashboards.export(pages, `${rocket.name} views`)
    if (res.ok) setNotice(`Saved ${res.path.split(/[\\/]/).pop()}`)
    else if (res.error) setNotice(res.error)
  }

  async function importFile() {
    const res = await window.api.layouts.import()
    if (!res.ok) {
      if (res.error) setNotice(res.error)
      return
    }
    const n = dashboards.import(res.pages, rocket.id)
    setNotice(n === 0 ? `No views in ${res.file}` : `Added ${n} view${n === 1 ? '' : 's'}`)
  }

  return (
    <section>
      <h2 className={heading}>Views</h2>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <p className="min-w-0 truncate text-sm text-muted-foreground" title={notice ?? undefined}>
          {notice ?? `${pages.length} view${pages.length === 1 ? '' : 's'}`}
        </p>
        <div className="flex shrink-0 gap-2">
          <button className={buttonStyles.outline} onClick={importFile}>
            <Upload className="h-4 w-4" /> Import…
          </button>
          <button className={buttonStyles.outline} onClick={exportAll} disabled={pages.length === 0}>
            <Download className="h-4 w-4" /> Export…
          </button>
        </div>
      </div>
    </section>
  )
}
