import type { FlightInfo } from '@shared/ipc'
import { createStore } from '@/lib/createStore'

/** The active flight as main last reported it, and whether the Start flight dialog is open. */

const flight = createStore({ active: null as FlightInfo | null, dialogOpen: false })
let started = false

/** Starts following the flight's state. Safe to call more than once. */
export function startFlightState(): void {
  if (started || !window.api) return
  started = true
  window.api.flight.onState(flight.patch)
  window.api.flight.getState().then(flight.patch)
}

/** The flight being recorded, or null. */
export function useFlight(): FlightInfo | null {
  return flight.use(s => s.active)
}

export function openStartFlightDialog(): void {
  flight.patch({ dialogOpen: true })
}

export function closeStartFlightDialog(): void {
  flight.patch({ dialogOpen: false })
}

export function useStartFlightDialogOpen(): boolean {
  return flight.use(s => s.dialogOpen)
}

/** Local date and time of an ISO timestamp, e.g. "19 Jun 2026, 14:48". */
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
