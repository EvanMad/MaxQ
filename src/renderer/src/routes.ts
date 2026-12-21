import type { ComponentType } from 'react'
import { HardDriveDownload, History, RadioReceiver, ScrollText, Settings, type LucideIcon } from 'lucide-react'
import FlightsPage from '@/pages/FlightsPage'
import DevicesPage from '@/pages/DevicesPage'
import DebugPage from '@/pages/DebugPage'
import MapsPage from '@/pages/MapsPage'
import SettingsPage from '@/pages/SettingsPage'

/**
 * The app's fixed pages, grouped at the bottom of the sidebar in this order
 * until the user drags them into another. The user's own pages
 * (pages/dashboard) are listed at the top.
 */
export const ROUTES = [
  { id: 'flights',  label: 'Flights',  icon: History,    page: FlightsPage },
  { id: 'devices',  label: 'Devices',  icon: RadioReceiver, page: DevicesPage },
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

/** A fixed page's id, or a user page's id. */
export type PageId = string

export function fixedRoute(id: PageId): Route | undefined {
  return ROUTES.find(r => r.id === id)
}

/** The fixed pages in a saved order; ids it doesn't know are skipped, and pages it lacks go last. */
export function orderRoutes(order: readonly string[]): Route[] {
  const known = order.flatMap(id => fixedRoute(id) ?? [])
  return [...new Set([...known, ...ROUTES])]
}
