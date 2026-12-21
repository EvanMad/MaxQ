import type { ComponentType } from 'react'
import { History, Map, Radio, ScrollText, Settings, type LucideIcon } from 'lucide-react'
import TrackingPage from '@/pages/tracking/TrackingPage'
import MapPage from '@/pages/MapPage'
import RawPage from '@/pages/RawPage'
import FlightsPage from '@/pages/FlightsPage'
import SettingsPage from '@/pages/SettingsPage'

/**
 * Every page in the app. To add one, add an entry here: the sidebar and the
 * page switcher both read this list.
 */
export const ROUTES = [
  { id: 'tracking', label: 'Tracking', icon: Radio,      page: TrackingPage, placement: 'top' },
  { id: 'map',      label: 'Map',      icon: Map,        page: MapPage,      placement: 'top' },
  { id: 'raw',      label: 'Raw',      icon: ScrollText, page: RawPage,      placement: 'top' },
  { id: 'flights',  label: 'Flights',  icon: History,    page: FlightsPage,  placement: 'top' },
  { id: 'settings', label: 'Settings', icon: Settings,   page: SettingsPage, placement: 'bottom' },
] as const satisfies readonly {
  id: string
  label: string
  icon: LucideIcon
  page: ComponentType
  placement: 'top' | 'bottom'
}[]

export type Route = (typeof ROUTES)[number]
export type PageId = Route['id']

export const DEFAULT_PAGE: PageId = 'tracking'
