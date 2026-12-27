import { FIRST_ROCKET, rocketOf, type Link, type Rocket } from '@shared/device'
import { createStore } from '@/lib/createStore'
import { readSetting, writeSetting } from '@/lib/settings'
import { hasPages, matchPages } from '@/pages/dashboard/store'

/** The rockets the user has set up, which one is selected, and its radios' connections, as main last reported them. */

const store = createStore({
  rockets: [] as readonly Rocket[],
  /** Why rockets.json couldn't be used this run, if it couldn't. */
  loadProblem: null as string | null,
  selected: readSetting('rocket'),
  links: [] as readonly Link[],
})
/** The recording started or resumed last, so its rocket is only selected once. */
let flight: string | null = null
let started = false

/** Loads the rockets, resolving once they are known, and follows their links. Safe to call more than once. */
export async function startRockets(): Promise<void> {
  if (started || !window.api) return
  started = true
  const setLinks = (links: readonly Link[]) => store.patch({ links })
  window.api.devices.onLinks(setLinks)
  void window.api.devices.getLinks().then(setLinks)
  // Starting or resuming a flight selects its rocket. Others can be opened while it flies.
  window.api.flight.onState(({ active }) => {
    if (active && active.file !== flight) {
      const flown = rocketOf(active, store.get().rockets)
      if (flown) selectRocket(flown.id)
    }
    flight = active?.file ?? null
  })

  const { rockets, isNew, problem } = await window.api.rockets.get()
  store.patch({ rockets, loadProblem: problem })
  // Before there were rockets, Settings had the one radio's port, and the views were for it.
  const port = readSetting('serialPort')
  if (isNew && rockets.length === 0 && (port || hasPages())) {
    const devices = FIRST_ROCKET.devices.map(d => ({ ...d, port, baud: readSetting('baudRate') }))
    await saveRockets([{ ...FIRST_ROCKET, devices }])
  }
  matchPages(store.get().rockets)
}

/** Shown at once; if it can't be saved, it goes back and the reason is returned. */
export async function saveRockets(next: readonly Rocket[]): Promise<string | null> {
  const before = store.get().rockets
  store.patch({ rockets: next })
  const res = await window.api.rockets.save(next)
  if (store.get().rockets !== next) return res.ok ? null : res.error // changed again since
  store.patch({ rockets: res.ok ? res.rockets : before })
  return res.ok ? null : res.error
}

export function selectRocket(id: string): void {
  writeSetting('rocket', id)
  store.patch({ selected: id })
}

export function useRockets(): readonly Rocket[] {
  return store.use(s => s.rockets)
}

export function useRocketsProblem(): string | null {
  return store.use(s => s.loadProblem)
}

/** The id last selected, which may not be a rocket set up here. */
export function useSelection(): string {
  return store.use(s => s.selected)
}

/** The one new flights are of unless another is chosen; null only if there are none. */
export function useSelectedRocket(): Rocket | null {
  return store.use(({ rockets, selected }) => rockets.find(r => r.id === selected) ?? rockets[0] ?? null)
}

/** One per device that has been told to connect in this flight. */
export function useLinks(): readonly Link[] {
  return store.use(s => s.links)
}
