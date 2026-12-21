import { useEffect, useRef, useState } from 'react'
import { FLIGHT_NAME_MAX, FLIGHT_NOTES_MAX } from '@shared/ipc'
import { buttonStyles, Dialog } from '@/components/ui/Dialog'
import { useConnection } from '@/context/ConnectionContext'
import { readSetting } from '@/lib/settings'
import { closeStartFlightDialog, useFlight, useStartFlightDialogOpen } from '@/state/flight'

const label = 'mb-1.5 block text-xs font-medium text-muted-foreground'
const input =
  'w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-ring focus:ring-2 focus:ring-ring/20'

/** Mounted once, at the app root; opened with `openStartFlightDialog()`. */
export function StartFlightDialog() {
  const open = useStartFlightDialogOpen()
  const { connect } = useConnection()
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [connectNow, setConnectNow] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  const port = open ? readSetting('serialPort') : ''
  const baud = open ? readSetting('baudRate') : 0

  // Fresh form each time it opens.
  useEffect(() => {
    if (!open) return
    setName('')
    setNotes('')
    setError(null)
    setConnectNow(true)
    requestAnimationFrame(() => nameRef.current?.focus())
  }, [open])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await window.api.flight.start({ name, notes })
      if (!res.ok) {
        setError(res.error)
        return
      }
      closeStartFlightDialog()
      // A failed connection shows in the status bar; the flight stays started.
      if (connectNow && port) void connect()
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

        <label className="flex items-start gap-2.5 rounded-md border border-border px-3 py-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 accent-primary"
            checked={connectNow && !!port}
            disabled={!port}
            onChange={e => setConnectNow(e.target.checked)}
          />
          <span>
            Connect radio
            <span className="block text-xs text-muted-foreground">
              {port ? (
                <>
                  <span className="font-mono">{port.split('/').pop()}</span> @ {baud.toLocaleString()}
                </>
              ) : (
                'No port set'
              )}
            </span>
          </span>
        </label>

        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonStyles.outline} onClick={closeStartFlightDialog} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={buttonStyles.primary} disabled={busy || !name.trim()}>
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
