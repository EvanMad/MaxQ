import type { ReactNode } from 'react'
import {
  ArrowUpFromLine, Compass, Flame, Gauge, Hash, LineChart, Map, Rocket, RotateCcw, Satellite, ScrollText, type LucideIcon,
} from 'lucide-react'
import type { Driver } from '@shared/drivers'
import type { DeviceData } from '@/state/telemetry'
import type { Size } from '../layout'
import { SERIES, WINDOWS, formatValue, latestValue, seriesByKey, valueOf, type Series } from '../series'
import { ComparePanel } from './ComparePanel'
import { PyroPanel } from './PyroPanel'
import { SeriesPanel } from './SeriesPanel'
import { ValuePanel } from './ValuePanel'
import { StagePanel } from './StagePanel'
import { RollPanel } from './RollPanel'
import { AnglePanel } from './AnglePanel'
import { MapPanel } from './MapPanel'
import { PacketPanel } from './PacketPanel'
import { GpsPanel } from './GpsPanel'

/** A setting a panel offers while the layout is being edited. Values are strings so layouts save as plain JSON. */
export interface PanelOption {
  key: string
  label: string
  choices: readonly { value: string; label: string }[]
  default: string
}

export interface PanelType {
  label: string
  icon: LucideIcon
  /** Size when added, in grid cells. */
  size: Size
  min: Size
  options?: readonly PanelOption[]
  /** Whether the flight computer sends what the panel shows. */
  supports: (driver: Driver, config: Config) => boolean
  /** It can show several devices at once, and does unless set to one. */
  several?: boolean
  /** `data` is one device's, or several's for a kind that can show them. Never empty. */
  render: (data: readonly ColoredData[], config: Config) => ReactNode
}

type Config = Readonly<Record<string, string>>

/** A device's data, with the colour that marks it where several are shown. */
export interface ColoredData extends DeviceData {
  color: string
}

const sends = (...keys: string[]) => (driver: Driver) => keys.some(key => driver.channels.some(c => c.key === key))
const always = () => true

const FIELD: PanelOption = {
  key: 'field',
  label: 'Value',
  choices: SERIES.map(s => ({ value: s.key, label: s.label })),
  default: 'altitude',
}
const WINDOW: PanelOption = { key: 'window', label: 'Time span', choices: WINDOWS, default: '120' }

/** A value and the extra facts beside it, from whichever of them the flight computer sends. */
function mainPanel({ driver, frames }: DeviceData, config: Config, key: string, maxKey: string, extra: string, extraLabel = '') {
  const channel = (k: string) => driver.channels.find(c => c.key === k)
  const series = seriesByKey(key)
  const beside = channel(extra)
  const max = channel(maxKey)
  const latest = frames.at(-1)
  const facts = latest && [
    beside && `${extraLabel}${formatValue(beside, valueOf(beside, latest))} ${beside.unit}`,
    max && `Max ${formatValue(max, peakSoFar(max, series, frames))} ${max.unit}`,
  ].filter(Boolean).join(' · ')
  return <SeriesPanel frames={frames} series={series} seconds={Number(config.window)} aside={facts} />
}

/** The flight computer's maximum, or the current value if higher: each maximum is only sent every few packets. */
function peakSoFar(max: Series, current: Series, frames: DeviceData['frames']): number {
  return Math.max(latestValue(max, frames) ?? -Infinity, latestValue(current, frames) ?? -Infinity)
}

/**
 * Every kind of panel a page can show. Saved layouts refer to these
 * by key, so keep the keys stable. To add a kind, add an entry here.
 */
export const PANEL_TYPES = {
  altitude: {
    label: 'Altitude', icon: ArrowUpFromLine, size: { w: 6, h: 6 }, min: { w: 3, h: 3 }, options: [WINDOW],
    supports: sends('altitude'),
    several: true,
    render: (data, c) =>
      data.length > 1 ? (
        <ComparePanel data={data} series={seriesByKey('altitude')} seconds={Number(c.window)} />
      ) : (
        mainPanel(data[0], c, 'altitude', 'maxAltitude', 'agl', 'AGL ')
      ),
  },
  speed: {
    label: 'Speed', icon: Gauge, size: { w: 6, h: 6 }, min: { w: 3, h: 3 }, options: [WINDOW],
    supports: sends('speed', 'verticalSpeed'),
    // Whichever it sends, under its own name: they aren't the same thing.
    render: ([d], c) =>
      sends('speed')(d.driver)
        ? mainPanel(d, c, 'speed', 'maxSpeed', 'accel')
        : mainPanel(d, c, 'verticalSpeed', 'maxVerticalSpeed', 'accel'),
  },
  stage: {
    label: 'Flight stage', icon: Rocket, size: { w: 3, h: 3 }, min: { w: 2, h: 2 },
    supports: always,
    render: ([d]) => <StagePanel frames={d.frames} />,
  },
  roll: {
    label: 'Roll', icon: RotateCcw, size: { w: 3, h: 6 }, min: { w: 2, h: 4 },
    supports: sends('roll'),
    render: ([d]) => <RollPanel frames={d.frames} />,
  },
  angle: {
    label: 'Angle', icon: Compass, size: { w: 3, h: 6 }, min: { w: 2, h: 4 },
    supports: sends('angle'),
    render: ([d]) => <AnglePanel frames={d.frames} />,
  },
  pyros: {
    label: 'Pyros', icon: Flame, size: { w: 3, h: 4 }, min: { w: 2, h: 3 },
    supports: driver => driver.channels.some(c => c.group === 'pyro'),
    render: ([d]) => <PyroPanel data={d} />,
  },
  chart: {
    label: 'Chart', icon: LineChart, size: { w: 6, h: 5 }, min: { w: 3, h: 3 },
    options: [{ ...FIELD, default: 'rssi' }, WINDOW],
    supports: (driver, c) => sends(c.field)(driver),
    several: true,
    render: (data, c) =>
      data.length > 1 ? (
        <ComparePanel data={data} series={seriesByKey(c.field)} seconds={Number(c.window)} />
      ) : (
        <SeriesPanel frames={data[0].frames} series={seriesByKey(c.field)} seconds={Number(c.window)} />
      ),
  },
  value: {
    label: 'Value', icon: Hash, size: { w: 3, h: 3 }, min: { w: 2, h: 2 }, options: [FIELD],
    supports: (driver, c) => sends(c.field)(driver),
    render: ([d], c) => <ValuePanel frames={d.frames} series={seriesByKey(c.field)} />,
  },
  map: {
    label: 'Map', icon: Map, size: { w: 6, h: 8 }, min: { w: 3, h: 4 },
    options: [
      {
        // Not `trail`, the key when the default was the last 20: layouts saved then get the whole flight too.
        key: 'track', label: 'Track', default: 'all',
        choices: [{ value: 'all', label: 'Whole flight' }, ...['100', '20'].map(n => ({ value: n, label: `Last ${n} positions` }))],
      },
      {
        key: 'follow', label: 'Follow', default: 'on',
        choices: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }],
      },
    ],
    supports: always,
    several: true,
    render: (data, c) => <MapPanel data={data} limit={c.track === 'all' ? Infinity : Number(c.track)} follow={c.follow === 'on'} />,
  },
  gps: {
    label: 'GPS', icon: Satellite, size: { w: 3, h: 6 }, min: { w: 2, h: 4 },
    supports: always,
    render: ([d]) => <GpsPanel data={d} />,
  },
  packet: {
    label: 'Packet', icon: ScrollText, size: { w: 4, h: 8 }, min: { w: 3, h: 4 },
    supports: always,
    render: ([d]) => <PacketPanel frames={d.frames} />,
  },
} satisfies Record<string, PanelType>

export type PanelKind = keyof typeof PANEL_TYPES

export function isPanelKind(kind: unknown): kind is PanelKind {
  return typeof kind === 'string' && Object.hasOwn(PANEL_TYPES, kind)
}

export function panelType(kind: PanelKind): PanelType {
  return PANEL_TYPES[kind]
}

/** A kind's options filled in from `config`, falling back to defaults for anything missing or unknown. */
export function panelConfig(kind: PanelKind, config: unknown): Record<string, string> {
  const given = (config && typeof config === 'object' ? config : {}) as Record<string, unknown>
  const out: Record<string, string> = {}
  for (const o of panelType(kind).options ?? []) {
    const v = given[o.key]
    out[o.key] = typeof v === 'string' && o.choices.some(c => c.value === v) ? v : o.default
  }
  return out
}

/** The options to offer for a panel showing these flight computers: only values that one of them sends. */
export function panelOptions(kind: PanelKind, drivers: readonly Driver[]): readonly PanelOption[] {
  return (panelType(kind).options ?? []).map(o =>
    o.key === FIELD.key ? { ...o, choices: o.choices.filter(c => drivers.some(sends(c.value))) } : o,
  )
}
