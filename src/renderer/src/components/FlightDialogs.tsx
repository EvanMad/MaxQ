import { useEffect, useRef, useState } from 'react'
import { FLIGHT_LOCATION_MAX, FLIGHT_NAME_MAX, FLIGHT_NOTES_MAX } from '@shared/ipc'
import { Combobox } from '@/components/ui/Combobox'
import { buttonStyles, Dialog } from '@/components/ui/Dialog'
import { cn } from '@/lib/utils'
import { closeStartFlightDialog, useFlight, useStartFlightDialogOpen } from '@/state/flight'
import { useRockets, useSelectedRocket } from '@/state/rockets'

const label = 'mb-1.5 block text-xs font-medium text-muted-foreground'
const input =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-ring focus:ring-2 focus:ring-ring/20'

/** Mounted once, at the app root; opened with `openStartFlightDialog()`. */
export function StartFlightDialog() {
  const open = useStartFlightDialogOpen()
  const rockets = useRockets()
  const selected = useSelectedRocket()
  /** Another than the one selected. */
  const [picked, setPicked] = useState<string | null>(null)
  const rocket = rockets.find(r => r.id === picked) ?? selected
  /** Devices not flying this time. */
  const [left, setLeft] = useState<readonly string[]>([])
  const flying = (rocket?.devices ?? []).filter(d => !left.includes(d.id))
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  // Fresh form each time it opens.
  useEffect(() => {
    if (!open) return
    setName('')
    setLocation('')
    setNotes('')
    setLeft([])
    setPicked(null)
    setError(null)
    requestAnimationFrame(() => nameRef.current?.focus())
  }, [open])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !rocket) return
    setBusy(true)
    setError(null)
    try {
      const res = await window.api.flight.start({ rocket: rocket.id, devices: flying.map(d => d.id), name, location, notes })
      if (!res.ok) {
        setError(res.error)
        return
      }
      closeStartFlightDialog()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={closeStartFlightDialog}
      locked={busy}
      title="New flight"
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className={label} htmlFor="flight-rocket">
            Rocket
          </label>
          <Combobox
            id="flight-rocket"
            value={rocket?.id ?? ''}
            options={rockets.map(r => ({ value: r.id, label: r.name }))}
            onChange={setPicked}
            typeable={false}
          />
          <ul className="mt-2 divide-y divide-border rounded-md border border-border text-sm">
            {rocket?.devices.map(d => (
              <li key={d.id}>
                <label className="flex items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-green-500"
                    checked={!left.includes(d.id)}
                    onChange={e => setLeft(e.target.checked ? left.filter(id => id !== d.id) : [...left, d.id])}
                  />
                  <span className="min-w-0 flex-1 truncate">{d.name}</span>
                  <span className={cn('truncate text-xs text-muted-foreground', d.port ? 'font-mono' : 'text-amber-500')}>
                    {d.port ? d.port.split('/').pop() : 'No port set'}
                  </span>
                </label>
              </li>
            ))}
            {rocket?.devices.length === 0 && <li className="px-3 py-2 text-muted-foreground">No devices</li>}
          </ul>
        </div>
        <div>
          <label className={label} htmlFor="flight-name">
            Name
          </label>
          <input
            id="flight-name"
            ref={nameRef}
            className={input}
            value={name}
            maxLength={FLIGHT_NAME_MAX}
            onChange={e => setName(e.target.value)}
          />
        </div>
        <div>
          <label className={label} htmlFor="flight-location">
            Location
          </label>
          <input
            id="flight-location"
            className={input}
            value={location}
            maxLength={FLIGHT_LOCATION_MAX}
            onChange={e => setLocation(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <div>
          <label className={label} htmlFor="flight-notes">
            Notes
          </label>
          <textarea
            id="flight-notes"
            className={`${input} min-h-[84px] resize-y`}
            value={notes}
            maxLength={FLIGHT_NOTES_MAX}
            onChange={e => setNotes(e.target.value)}
            placeholder="Optional"
          />
        </div>

        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonStyles.outline} onClick={closeStartFlightDialog} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={buttonStyles.primary} disabled={busy || !name.trim() || flying.length === 0}>
            Start
          </button>
        </div>
      </form>
    </Dialog>
  )
}

/** Confirms ending the active flight. */
export function EndFlightDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const flight = useFlight()
  const [busy, setBusy] = useState(false)

  // Closes itself if the flight ends some other way.
  useEffect(() => {
    if (open && !flight && !busy) onClose()
  }, [open, flight, busy, onClose])

  async function end() {
    setBusy(true)
    try {
      await window.api.flight.end()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  if (!flight) return null

  return (
    <Dialog
      open={open}
      onClose={onClose}
      locked={busy}
      title={<>End “{flight.name}”?</>}
    >
      <div className="flex justify-end gap-2">
        <button className={buttonStyles.outline} onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button className={buttonStyles.destructive} onClick={end} disabled={busy}>
          End flight
        </button>
      </div>
    </Dialog>
  )
}
