import { useSyncExternalStore } from 'react'
import { firstFit, fitRect, settle, type Item } from './layout'
import { isPanelKind, panelConfig, panelType, type PanelKind } from './panels'

/** One panel on the Tracking grid. */
export interface PanelItem extends Item {
  kind: PanelKind
  config: Record<string, string>
}

const STORAGE_KEY = 'tracking-layout'

const DEFAULT_LAYOUT: readonly Omit<PanelItem, 'id' | 'config'>[] = [
  { kind: 'altitude', x: 0, y: 0, w: 5, h: 6 },
  { kind: 'map',      x: 5, y: 0, w: 4, h: 12 },
  { kind: 'roll',     x: 9, y: 0, w: 3, h: 6 },
  { kind: 'speed',    x: 0, y: 6, w: 5, h: 6 },
  { kind: 'angle',    x: 9, y: 6, w: 3, h: 6 },
]

const newId = () => crypto.randomUUID()

function defaults(): PanelItem[] {
  return DEFAULT_LAYOUT.map(p => ({ ...p, id: newId(), config: panelConfig(p.kind, {}) }))
}

/** A saved layout, cleaned up: unknown panels dropped, sizes and options made valid. */
function sanitize(raw: unknown): PanelItem[] | null {
  if (!Array.isArray(raw)) return null
  const items = raw.flatMap((p): PanelItem[] => {
    if (!p || typeof p !== 'object' || !isPanelKind(p.kind)) return []
    const nums = [p.x, p.y, p.w, p.h]
    if (!nums.every(n => typeof n === 'number' && Number.isFinite(n))) return []
    return [{
      id: typeof p.id === 'string' && p.id ? p.id : newId(),
      kind: p.kind,
      ...fitRect(p, panelType(p.kind).min),
      config: panelConfig(p.kind, p.config),
    }]
  })
  return settle(items.filter((p, i) => items.findIndex(q => q.id === p.id) === i))
}

function load(): PanelItem[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return (stored !== null && sanitize(JSON.parse(stored))) || defaults()
  } catch {
    return defaults()
  }
}

let panels: readonly PanelItem[] = load()
const listeners = new Set<() => void>()

function commit(next: readonly PanelItem[]): void {
  panels = next
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  listeners.forEach(l => l())
}

/** The panels on the Tracking page, saved between runs. */
export function usePanels(): readonly PanelItem[] {
  return useSyncExternalStore(
    l => (listeners.add(l), () => listeners.delete(l)),
    () => panels,
  )
}

export const dashboard = {
  /** Replaces the layout, e.g. after a drag. */
  set(next: readonly PanelItem[]): void {
    commit(settle(next))
  },
  /** Adds a panel in the first gap it fits, returning its id. */
  add(kind: PanelKind): string {
    const { size } = panelType(kind)
    const id = newId()
    commit(settle([...panels, { id, kind, ...firstFit(panels, size), ...size, config: panelConfig(kind, {}) }]))
    return id
  },
  remove(id: string): void {
    commit(settle(panels.filter(p => p.id !== id)))
  },
  configure(id: string, key: string, value: string): void {
    commit(panels.map(p => (p.id === id ? { ...p, config: panelConfig(p.kind, { ...p.config, [key]: value }) } : p)))
  },
  reset(): void {
    commit(defaults())
  },
}
