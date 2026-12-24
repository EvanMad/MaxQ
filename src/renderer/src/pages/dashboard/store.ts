import { useMemo, useSyncExternalStore } from 'react'
import { FIRST_ROCKET, type Device, type Rocket } from '@shared/device'
import type { Driver } from '@shared/drivers'
import { firstFit, settle } from './layout'
import { panelConfig, panelType, type PanelKind } from './panels'
import {
  PAGE_NAME_MAX, cleanName, copyPages, newId, sanitizePages, sanitizePanels, starterPages,
  type Dashboard, type PageIcon, type PanelItem,
} from './pageData'

export { PAGE_ICONS, PAGE_NAME_MAX } from './pageData'
export type { Dashboard, PageIcon, PanelItem } from './pageData'

/**
 * Every rocket's views while the app runs ("pages" in the code). Kept in layouts.json by the main
 * process (see docs/layout-format.md); every change is saved straight away.
 */

/** Where earlier versions kept pages, in the renderer's localStorage. Moved into layouts.json on first run. */
const OLD_PAGES_KEY = 'dashboards'
const OLD_TRACKING_KEY = 'tracking-layout'

function readOldJson(key: string): unknown {
  try {
    const stored = localStorage.getItem(key)
    return stored === null ? undefined : JSON.parse(stored)
  } catch {
    return undefined
  }
}

const listeners = new Set<() => void>()
/** Why layouts.json couldn't be used this run, if it couldn't. */
let loadProblem: string | null = null
/** Why the last change couldn't be saved, if it couldn't. */
let saveProblem: string | null = null
/** There were no usable pages in layouts.json, so rockets get starter views. */
let noFile = false

function save(next: readonly Dashboard[]): void {
  void window.api.layouts.save([...next]).then(res => {
    const problem = res.ok ? null : res.error
    if (problem !== saveProblem) {
      saveProblem = problem
      listeners.forEach(l => l())
    }
    if (!res.ok) return
    localStorage.removeItem(OLD_PAGES_KEY)
    localStorage.removeItem(OLD_TRACKING_KEY)
  })
}

function initialPages(): readonly Dashboard[] {
  const loaded = window.api.layouts.load()
  if (loaded.pages) return sanitizePages(loaded.pages) ?? []
  noFile = true
  if (loaded.error) {
    loadProblem = loaded.error
    console.warn(`Pages: ${loaded.error}`)
  }
  const old = sanitizePages(readOldJson(OLD_PAGES_KEY))
  if (old) return old
  const panels = sanitizePanels(readOldJson(OLD_TRACKING_KEY))
  if (panels.length === 0) return []
  return starterPages(FIRST_ROCKET.id, FIRST_ROCKET.devices).map((p, i) => (i === 0 ? { ...p, panels } : p))
}

let pages: readonly Dashboard[] = initialPages()

function commit(next: readonly Dashboard[]): void {
  pages = next
  save(next)
  listeners.forEach(l => l())
}

function update(id: string, change: (page: Dashboard) => Dashboard): void {
  commit(pages.map(p => (p.id === id ? change(p) : p)))
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePagesSaveProblem(): string | null {
  return useSyncExternalStore(subscribe, () => saveProblem)
}

/** A rocket's views, in sidebar order. */
export function usePages(rocket: string | undefined): readonly Dashboard[] {
  const all = useSyncExternalStore(subscribe, () => pages)
  return useMemo(() => all.filter(p => p.rocket === rocket), [all, rocket])
}

/** Whether there are views from before there were rockets, and so a rocket to make for them. */
export function hasPages(): boolean {
  return pages.length > 0
}

/** Once the rockets are known: every one has views, unless the user deleted them, and every view a rocket. */
export function matchPages(rockets: readonly Rocket[]): void {
  if (rockets.length === 0) return
  // Only if rockets.json was lost: removing a rocket removes its views.
  const kept = pages.map(p => (rockets.some(r => r.id === p.rocket) ? p : { ...p, rocket: rockets[0].id }))
  const added = noFile ? rockets.filter(r => !kept.some(p => p.rocket === r.id)).flatMap(r => starterPages(r.id, r.devices)) : []
  if (noFile || kept.some((p, i) => p !== pages[i])) commit([...kept, ...added])
}

/** Why the saved pages couldn't be loaded this run, e.g. a damaged file that was set aside. */
export function pagesLoadProblem(): string | null {
  return loadProblem
}

export const dashboards = {
  /** Adds the views a new rocket starts with. */
  addRocket(rocket: Rocket): void {
    commit([...pages, ...starterPages(rocket.id, rocket.devices)])
  },
  /** Copies a rocket's views to a duplicate of it, whose devices are in the same order. */
  copyRocket(from: Rocket, to: Rocket): void {
    const devices = new Map(from.devices.map((d, i) => [d.id, to.devices[i].id]))
    commit([...pages, ...copyPages(pages.filter(p => p.rocket === from.id), to.id, devices)])
  },
  removeRocket(id: string): void {
    commit(pages.filter(p => p.rocket !== id))
  },

  /** Adds an empty view at the end, returning its id. */
  create(rocket: string): string {
    const id = newId()
    commit([...pages, { id, rocket, name: 'New view', icon: 'dashboard', panels: [] }])
    return id
  },
  /** Kept as typed, so the field can be cleared while editing; `finishEditing` tidies it. */
  rename(id: string, name: string): void {
    update(id, p => ({ ...p, name: name.slice(0, PAGE_NAME_MAX) }))
  },
  finishEditing(id: string): void {
    const page = pages.find(p => p.id === id)
    if (page && page.name !== cleanName(page.name)) update(id, p => ({ ...p, name: cleanName(p.name) }))
  },
  setIcon(id: string, icon: PageIcon): void {
    update(id, p => ({ ...p, icon }))
  },
  remove(id: string): void {
    commit(pages.filter(p => p.id !== id))
  },
  /** Moves a page to `index` among its rocket's. */
  move(id: string, index: number): void {
    const page = pages.find(p => p.id === id)
    if (!page) return
    const list = pages.filter(p => p.rocket === page.rocket && p.id !== id)
    list.splice(Math.max(0, Math.min(index, list.length)), 0, page)
    commit([...pages.filter(p => p.rocket !== page.rocket), ...list])
  },

  /** Exports these views to a file the user picks. `name` suggests its name. */
  export(chosen: readonly Dashboard[], name: string) {
    return window.api.layouts.export([...chosen], name)
  },
  /** Adds the views in an imported file after the rocket's own, with new ids. Returns how many. */
  import(raw: unknown[], rocket: string): number {
    const added = sanitizePages(raw, { freshIds: true, rocket }) ?? []
    if (added.length > 0) commit([...pages, ...added])
    return added.length
  },

  setPanels(id: string, panels: readonly PanelItem[]): void {
    update(id, p => ({ ...p, panels: settle(panels) }))
  },
  /** Adds a panel in the first gap it fits, returning its id. */
  addPanel(id: string, kind: PanelKind, device?: Device): string {
    const { size } = panelType(kind)
    const panelId = newId()
    update(id, p => ({
      ...p,
      panels: settle([...p.panels, { id: panelId, kind, ...firstFit(p.panels, size), ...size, config: panelConfig(kind, {}), ...(device && { device: device.id }) }]),
    }))
    return panelId
  },
  removePanel(id: string, panelId: string): void {
    update(id, p => ({ ...p, panels: settle(p.panels.filter(q => q.id !== panelId)) }))
  },
  /** Sets the device a panel shows; undefined for all of them, on a kind that can show several. */
  setPanelDevice(id: string, panelId: string, device: Device | undefined, driver?: Driver): void {
    update(id, p => ({
      ...p,
      panels: p.panels.map(panel => {
        if (panel.id !== panelId) return panel
        const { device: _device, ...q } = panel
        // A value the new device doesn't send goes back to the default.
        const config = !driver || panelType(q.kind).supports(driver, q.config) ? q.config : panelConfig(q.kind, { ...q.config, field: undefined })
        return { ...q, config, ...(device && { device: device.id }) }
      }),
    }))
  },
  configurePanel(id: string, panelId: string, key: string, value: string): void {
    update(id, p => ({
      ...p,
      panels: p.panels.map(q => (q.id === panelId ? { ...q, config: panelConfig(q.kind, { ...q.config, [key]: value }) } : q)),
    }))
  },
}
