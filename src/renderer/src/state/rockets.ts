import { useSyncExternalStore } from 'react'
import { FIRST_ROCKET, rocketOf, type Link, type Rocket } from '@shared/device'
import { readSetting, writeSetting } from '@/lib/settings'
import { hasPages, matchPages } from '@/pages/dashboard/store'

/** The rockets the user has set up, which one is selected, and its radios' connections, as main last reported them. */

let rockets: readonly Rocket[] = []
/** Why rockets.json couldn't be used this run, if it couldn't. */
let loadProblem: string | null = null
let selected = readSetting('rocket')
/** The recording started or resumed last, so its rocket is only selected once. */
let flight: string | null = null
let links: readonly Link[] = []
const listeners = new Set<() => void>()
let started = false

function notify(): void {
  listeners.forEach(l => l())
}

/** Loads the rockets, resolving once they are known, and follows their links. Safe to call more than once. */
export async function startRockets(): Promise<void> {
  if (started || !window.api) return
  started = true
  const setLinks = (next: readonly Link[]) => {
    links = next
    notify()
  }
  window.api.devices.onLinks(setLinks)
  void window.api.devices.getLinks().then(setLinks)
  // Starting or resuming a flight selects its rocket. Others can be opened while it flies.
  window.api.flight.onState(({ active }) => {
    if (active && active.file !== flight) {
      const flown = rocketOf(active, rockets)
      if (flown) selectRocket(flown.id)
    }
    flight = active?.file ?? null
  })

  const loaded = await window.api.rockets.get()
  rockets = loaded.rockets
  loadProblem = loaded.problem
  // Before there were rockets, Settings had the one radio's port, and the views were for it.
  const port = readSetting('serialPort')
  if (loaded.isNew && rockets.length === 0 && (port || hasPages())) {
    const devices = FIRST_ROCKET.devices.map(d => ({ ...d, port, baud: readSetting('baudRate') }))
    await saveRockets([{ ...FIRST_ROCKET, devices }])
  }
  matchPages(rockets)
  notify()
}

/** Shown at once; if it can't be saved, it goes back and the reason is returned. */
export async function saveRockets(next: readonly Rocket[]): Promise<string | null> {
  const before = rockets
  rockets = next
  notify()
  const res = await window.api.rockets.save(next)
  if (rockets !== next) return res.ok ? null : res.error // changed again since
  rockets = res.ok ? res.rockets : before
  notify()
  return res.ok ? null : res.error
}

export function selectRocket(id: string): void {
  selected = id
  writeSetting('rocket', id)
  notify()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useRockets(): readonly Rocket[] {
  return useSyncExternalStore(subscribe, () => rockets)
}

export function useRocketsProblem(): string | null {
  return useSyncExternalStore(subscribe, () => loadProblem)
}

/** The id last selected, which may not be a rocket set up here. */
export function useSelection(): string {
  return useSyncExternalStore(subscribe, () => selected)
}

/** The one new flights are of unless another is chosen; null only if there are none. */
export function useSelectedRocket(): Rocket | null {
  return useSyncExternalStore(subscribe, () => rockets.find(r => r.id === selected) ?? rockets[0] ?? null)
}

/** One per device that has been told to connect in this flight. */
export function useLinks(): readonly Link[] {
  return useSyncExternalStore(subscribe, () => links)
}
