import type { ComponentType } from 'react'
import { HardDriveDownload, History, ScrollText, Settings, type LucideIcon } from 'lucide-react'
import FlightsPage from '@/pages/FlightsPage'
import DebugPage from '@/pages/DebugPage'
import MapsPage from '@/pages/MapsPage'
import SettingsPage from '@/pages/SettingsPage'

/**
 * The app's fixed pages, grouped at the bottom of the sidebar in this order
 * until the user drags them into another. The rockets are listed above them,
 * and each has its own pages: its views (pages/dashboard) and its setup.
 */
export const ROUTES = [
  { id: 'flights',  label: 'Flights',  icon: History,    page: FlightsPage },
  { id: 'maps',     label: 'Maps',     icon: HardDriveDownload, page: MapsPage },
  { id: 'debug',    label: 'Debug',    icon: ScrollText, page: DebugPage },
  { id: 'settings', label: 'Settings', icon: Settings,   page: SettingsPage },
] as const satisfies readonly {
  id: string
  label: string
  icon: LucideIcon
  page: ComponentType
}[]

export type Route = (typeof ROUTES)[number]

/** The page the app opens on. */
export const HOME = 'home'
/** The page a rocket is set up on. */
export const SETUP = 'setup'

/** `HOME`, a fixed page's id or, for the rocket open, a view's id or `SETUP`. */
export type PageId = string

export function fixedRoute(id: PageId): Route | undefined {
  return ROUTES.find(r => r.id === id)
}

/** The fixed pages in a saved order; ids it doesn't know are skipped, and pages it lacks go last. */
export function orderRoutes(order: readonly string[]): Route[] {
  const known = order.flatMap(id => fixedRoute(id) ?? [])
  return [...new Set([...known, ...ROUTES])]
}
