import { useSyncExternalStore } from 'react'
import type { FlightInfo, FlightState } from '@shared/ipc'

/** The active flight as main last reported it, and whether the Start flight dialog is open. */

let state: FlightState = { active: null }
let dialogOpen = false
const listeners = new Set<() => void>()
let started = false

function notify(): void {
  listeners.forEach(l => l())
}

/** Starts following the flight's state. Safe to call more than once. */
export function startFlightState(): void {
  if (started || !window.api) return
  started = true
  const set = (next: FlightState) => {
    state = next
    notify()
  }
  window.api.flight.onState(set)
  window.api.flight.getState().then(set)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The flight being recorded, or null. */
export function useFlight(): FlightInfo | null {
  return useSyncExternalStore(subscribe, () => state.active)
}

export function openStartFlightDialog(): void {
  dialogOpen = true
  notify()
}

export function closeStartFlightDialog(): void {
  dialogOpen = false
  notify()
}

export function useStartFlightDialogOpen(): boolean {
  return useSyncExternalStore(subscribe, () => dialogOpen)
}

/** Local date and time of an ISO timestamp, e.g. "19 Jun 2026, 14:48". */
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
