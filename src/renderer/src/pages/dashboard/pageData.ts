import {
  Activity, Battery, Compass, Crosshair, Gauge, LayoutDashboard, Map, Mountain, Navigation, Radio, Satellite, Signal,
  type LucideIcon,
} from 'lucide-react'
import { FIRST_ROCKET, type Device } from '@shared/device'
import { driverById } from '@shared/drivers'
import { fitRect, settle, type Item } from './layout'
import { isPanelKind, panelConfig, panelType, type PanelKind } from './panels'

/**
 * The user's views as data ("pages" in the code and in saved files): their shape, the starter views, and the checks
 * that turn JSON from layouts.json or an imported file into pages the app can
 * show. No side effects, so it can be tested. See docs/layout-format.md.
 */

/** One panel on a page's grid. */
export interface PanelItem extends Item {
  kind: PanelKind
  config: Record<string, string>
  /** The id of the device it shows; none if it was never set to one. */
  device?: string
}

/** A view the user builds from panels. Listed in its rocket's sidebar, in order. */
export interface Dashboard {
  id: string
  /** The id of its rocket. */
  rocket: string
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

const canFill = (device: Device, kind: PanelKind) => {
  const driver = driverById(device.driver)
  return driver !== null && panelType(kind).supports(driver, panelConfig(kind, {}))
}

/** A row of panels for each device, beside a map of them all, then what only some flight computers send. */
function trackingLayout(devices: readonly Device[]): Placed[] {
  const one = devices.length === 1
  const own = (d: Device, kinds: readonly PanelKind[]) => kinds.filter(k => canFill(d, k)).map(kind => ({ kind, device: d.id }))
  if (one) {
    const side = own(devices[0], ['roll', 'angle', 'stage', 'pyros']).slice(0, 2)
    return [
      { kind: 'altitude', x: 0, y: 0, w: 5, h: 6 },
      { kind: 'map', x: 5, y: 0, w: 4, h: 12 },
      { kind: 'speed', device: devices[0].id, x: 0, y: 6, w: 5, h: 6 },
      ...side.map((p, i) => ({ ...p, x: 9, y: i * 6, w: 3, h: 6 })),
    ]
  }
  const rows = devices.length * 6
  const extras = (d: Device) => own(d, ['roll', 'angle', ...(driverById(d.driver)?.arm ? ['stage' as const] : []), 'pyros'])
  return [
    { kind: 'map', x: 8, y: 0, w: 4, h: Math.max(rows, 6) },
    ...devices.flatMap((d, i) => own(d, ['altitude', 'speed']).map((p, n) => ({ ...p, x: n * 4, y: i * 6, w: 4, h: 6 }))),
    ...devices.flatMap(extras).map((p, i) => ({ ...p, x: (i % 4) * 3, y: rows + Math.floor(i / 4) * 6, w: 3, h: 6 })),
  ]
}

function mapLayout(devices: readonly Device[]): Placed[] {
  return [
    { kind: 'map', x: 0, y: 0, w: 9, h: 12 },
    ...devices.map((d, i): Placed => ({ kind: 'gps', device: d.id, x: 9, y: i * 7, w: 3, h: 7 })),
    ...(devices.length === 1 ? [{ kind: 'value', device: devices[0].id, x: 9, y: 7, w: 3, h: 5, config: { field: 'altitude' } } as const] : []),
  ]
}

/** The views a rocket starts with, for what its devices send. Always the same ids for the same rocket, so one shown again is still the same. */
export function starterPages(rocket: string, devices: readonly Device[]): Dashboard[] {
  const page = (key: string, name: string, icon: PageIcon, layout: readonly Placed[]): Dashboard => ({
    id: `${rocket}:${key}`,
    rocket,
    name,
    icon,
    panels: settle(layout.map((p, i) => ({ ...p, id: `${rocket}:${key}:${i}`, config: panelConfig(p.kind, p.config) }))),
  })
  return [page('tracking', 'Tracking', 'radio', trackingLayout(devices)), page('map', 'Map', 'map', mapLayout(devices))]
}

/** Copies of a rocket's views for a duplicate of it. `devices`: the id each device has in the copy. */
export function copyPages(pages: readonly Dashboard[], rocket: string, devices: ReadonlyMap<string, string>): Dashboard[] {
  return pages.map(p => ({
    ...p,
    id: newId(),
    rocket,
    panels: p.panels.map(({ device, ...q }) => {
      const copy = device && devices.get(device)
      return { ...q, id: newId(), ...(copy && { device: copy }) }
    }),
  }))
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isPageIcon = (v: unknown): v is PageIcon => typeof v === 'string' && Object.hasOwn(PAGE_ICONS, v)

export function cleanName(v: unknown): string {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, PAGE_NAME_MAX) : UNTITLED
}

export interface SanitizeOptions {
  /** Give every page and panel a new id, as when importing, so nothing clashes with pages already here. */
  freshIds?: boolean
  /** The rocket to give every page; otherwise its own, or the first one for pages from before there were rockets. */
  rocket?: string
}

/** Panels from JSON: unknown kinds dropped, sizes and options made valid, overlaps resolved. */
export function sanitizePanels(raw: unknown, { freshIds = false }: SanitizeOptions = {}): PanelItem[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const items = raw.flatMap((p): PanelItem[] => {
    if (!isObject(p) || !isPanelKind(p.kind)) return []
    const { x, y, w, h } = p
    if (![x, y, w, h].every(n => typeof n === 'number' && Number.isFinite(n))) return []
    const id = !freshIds && typeof p.id === 'string' && p.id && !seen.has(p.id) ? p.id : newId()
    seen.add(id)
    const rect = fitRect({ x: x as number, y: y as number, w: w as number, h: h as number }, panelType(p.kind).min)
    const device = typeof p.device === 'string' && p.device ? p.device : undefined
    return [{ id, kind: p.kind, ...rect, config: panelConfig(p.kind, p.config), ...(device && { device }) }]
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
    const rocket = options.rocket ?? (typeof p.rocket === 'string' && p.rocket ? p.rocket : FIRST_ROCKET.id)
    return [{
      id,
      rocket,
      name: cleanName(p.name),
      icon: isPageIcon(p.icon) ? p.icon : 'dashboard',
      panels: sanitizePanels(p.panels, options),
    }]
  })
}
