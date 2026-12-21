import {
  Activity, Battery, Compass, Crosshair, Gauge, LayoutDashboard, Map, Mountain, Navigation, Radio, Satellite, Signal,
  type LucideIcon,
} from 'lucide-react'
import { driverById } from '@shared/drivers'
import { fitRect, settle, type Item } from './layout'
import { isPanelKind, panelConfig, panelType, type PanelKind } from './panels'

/**
 * The user's pages as data: their shape, the starter pages, and the checks
 * that turn JSON from layouts.json or an imported file into pages the app can
 * show. No side effects, so it can be tested. See docs/layout-format.md.
 */

/** One panel on a page's grid. */
export interface PanelItem extends Item {
  kind: PanelKind
  config: Record<string, string>
  /** The id of the device it shows; none if it was never set to one. */
  device?: string
  /** That device's driver, to find one like it in a flight recorded with other devices. */
  driver?: string
}

/** A page the user builds from panels. Listed in the sidebar, in order. */
export interface Dashboard {
  id: string
  name: string
  icon: PageIcon
  panels: PanelItem[]
}

/** Icons a page can have. Saved by key, so keep the keys stable. */
export const PAGE_ICONS = {
  dashboard: LayoutDashboard,
  radio: Radio,
  map: Map,
  gauge: Gauge,
  activity: Activity,
  mountain: Mountain,
  compass: Compass,
  navigation: Navigation,
  crosshair: Crosshair,
  satellite: Satellite,
  signal: Signal,
  battery: Battery,
} satisfies Record<string, LucideIcon>

export type PageIcon = keyof typeof PAGE_ICONS

export const PAGE_NAME_MAX = 24
const UNTITLED = 'Untitled'

export const newId = () => crypto.randomUUID()

type Placed = Omit<PanelItem, 'id' | 'config'> & { config?: Record<string, string> }

const TRACKING: readonly Placed[] = [
  { kind: 'altitude', x: 0, y: 0, w: 5, h: 6 },
  { kind: 'map',      x: 5, y: 0, w: 4, h: 12 },
  { kind: 'roll',     x: 9, y: 0, w: 3, h: 6 },
  { kind: 'speed',    x: 0, y: 6, w: 5, h: 6 },
  { kind: 'angle',    x: 9, y: 6, w: 3, h: 6 },
]

const MAP: readonly Placed[] = [
  { kind: 'map',   x: 0, y: 0, w: 9, h: 12 },
  { kind: 'gps',   x: 9, y: 0, w: 3, h: 7 },
  { kind: 'value', x: 9, y: 7, w: 3, h: 5, config: { field: 'altitude' } },
]

function place(layout: readonly Placed[]): PanelItem[] {
  return layout.map(p => ({ ...p, id: newId(), config: panelConfig(p.kind, p.config) }))
}

/** The pages a new install starts with. `tracking` replaces the Tracking page's panels, e.g. with an earlier version's layout. */
export function starterPages(tracking: PanelItem[] = []): Dashboard[] {
  return [
    { id: newId(), name: 'Tracking', icon: 'radio', panels: tracking.length > 0 ? tracking : place(TRACKING) },
    { id: newId(), name: 'Map', icon: 'map', panels: place(MAP) },
  ]
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isPageIcon = (v: unknown): v is PageIcon => typeof v === 'string' && Object.hasOwn(PAGE_ICONS, v)

export function cleanName(v: unknown): string {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, PAGE_NAME_MAX) : UNTITLED
}

export interface SanitizeOptions {
  /** Give every page and panel a new id, as when importing, so nothing clashes with pages already here. */
  freshIds?: boolean
  /** Forget devices not in this list if their driver isn't given either, as when importing: they mean nothing here. */
  devices?: readonly string[]
}

/** Panels from JSON: unknown kinds dropped, sizes and options made valid, overlaps resolved. */
export function sanitizePanels(raw: unknown, { freshIds = false, devices }: SanitizeOptions = {}): PanelItem[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const items = raw.flatMap((p): PanelItem[] => {
    if (!isObject(p) || !isPanelKind(p.kind)) return []
    const { x, y, w, h } = p
    if (![x, y, w, h].every(n => typeof n === 'number' && Number.isFinite(n))) return []
    const id = !freshIds && typeof p.id === 'string' && p.id && !seen.has(p.id) ? p.id : newId()
    seen.add(id)
    const rect = fitRect({ x: x as number, y: y as number, w: w as number, h: h as number }, panelType(p.kind).min)
    const driver = typeof p.driver === 'string' && driverById(p.driver) ? p.driver : undefined
    const device = typeof p.device === 'string' && p.device && (!devices || driver || devices.includes(p.device)) ? p.device : undefined
    return [{ id, kind: p.kind, ...rect, config: panelConfig(p.kind, p.config), ...(device && { device }), ...(device && driver && { driver }) }]
  })
  return settle(items)
}

/** Pages from JSON, checked as `sanitizePanels` checks panels. Null when it isn't a list at all. */
export function sanitizePages(raw: unknown, options: SanitizeOptions = {}): Dashboard[] | null {
  if (!Array.isArray(raw)) return null
  const seen = new Set<string>()
  return raw.flatMap((p): Dashboard[] => {
    if (!isObject(p)) return []
    const id = !options.freshIds && typeof p.id === 'string' && p.id && !seen.has(p.id) ? p.id : newId()
    seen.add(id)
    return [{
      id,
      name: cleanName(p.name),
      icon: isPageIcon(p.icon) ? p.icon : 'dashboard',
      panels: sanitizePanels(p.panels, options),
    }]
  })
}
