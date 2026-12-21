import { useSyncExternalStore } from 'react'
import type { Device } from '@shared/device'
import type { Driver } from '@shared/drivers'
import { firstFit, settle } from './layout'
import { panelConfig, panelType, type PanelKind } from './panels'
import {
  PAGE_NAME_MAX, cleanName, newId, sanitizePages, sanitizePanels, starterPages,
  type Dashboard, type PageIcon, type PanelItem,
} from './pageData'

export { PAGE_ICONS, PAGE_NAME_MAX } from './pageData'
export type { Dashboard, PageIcon, PanelItem } from './pageData'

/**
 * The user's pages while the app runs. Kept in layouts.json by the main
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

function save(next: readonly Dashboard[]): void {
  void window.api.layouts.save([...next]).then(res => {
    if (!res.ok) {
      console.error(`Couldn't save pages: ${res.error}`)
      return
    }
    localStorage.removeItem(OLD_PAGES_KEY)
    localStorage.removeItem(OLD_TRACKING_KEY)
  })
}

function initialPages(): readonly Dashboard[] {
  const loaded = window.api.layouts.load()
  if (loaded.pages) return sanitizePages(loaded.pages) ?? []
  if (loaded.error) {
    loadProblem = loaded.error
    console.warn(`Pages: ${loaded.error}`)
  }
  const first =
    sanitizePages(readOldJson(OLD_PAGES_KEY)) ?? starterPages(sanitizePanels(readOldJson(OLD_TRACKING_KEY)))
  save(first) // saved straight away, so starter pages keep their ids from run to run
  return first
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

/** The user's pages, in sidebar order. */
export function usePages(): readonly Dashboard[] {
  return useSyncExternalStore(
    l => (listeners.add(l), () => listeners.delete(l)),
    () => pages,
  )
}

/** Why the saved pages couldn't be loaded this run, e.g. a damaged file that was set aside. */
export function pagesLoadProblem(): string | null {
  return loadProblem
}

export const dashboards = {
  /** Adds an empty page at the end, returning its id. */
  create(): string {
    const id = newId()
    commit([...pages, { id, name: 'New page', icon: 'dashboard', panels: [] }])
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
  /** Moves a page to `index` in the sidebar. */
  move(id: string, index: number): void {
    const page = pages.find(p => p.id === id)
    if (!page) return
    const rest = pages.filter(p => p.id !== id)
    rest.splice(Math.max(0, Math.min(index, rest.length)), 0, page)
    commit(rest)
  },

  /** Exports these pages (all of them by default) to a file the user picks. */
  export(ids?: readonly string[]) {
    const chosen = ids ? pages.filter(p => ids.includes(p.id)) : pages
    const name = chosen.length === 1 ? chosen[0].name : 'Reperix pages'
    return window.api.layouts.export([...chosen], name)
  },
  /** Adds the pages in an imported file after the existing ones, with new ids. `devices` are the ids set up here. Returns how many. */
  import(raw: unknown[], devices: readonly string[]): number {
    const added = sanitizePages(raw, { freshIds: true, devices }) ?? []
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
      panels: settle([...p.panels, { id: panelId, kind, ...firstFit(p.panels, size), ...size, config: panelConfig(kind, {}), ...(device && { device: device.id, driver: device.driver }) }]),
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
        const { device: _device, driver: _driver, ...q } = panel
        // A value the new device doesn't send goes back to the default.
        const config = !driver || panelType(q.kind).supports(driver, q.config) ? q.config : panelConfig(q.kind, { ...q.config, field: undefined })
        return { ...q, config, ...(device && { device: device.id, driver: device.driver }) }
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
