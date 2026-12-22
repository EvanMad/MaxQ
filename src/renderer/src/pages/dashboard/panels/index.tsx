import type { ReactNode } from 'react'
import {
  ArrowUpFromLine, Compass, Gauge, Hash, LineChart, Map, Rocket, RotateCcw, Satellite, ScrollText, type LucideIcon,
} from 'lucide-react'
import type { ParsedFrame } from '@/state/telemetry'
import type { Size } from '../layout'
import { SERIES, WINDOWS, formatValue, latestValue, seriesByKey, valueOf, type Series } from '../series'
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
  render: (frames: readonly ParsedFrame[], config: Readonly<Record<string, string>>) => ReactNode
}

const FIELD: PanelOption = {
  key: 'field',
  label: 'Value',
  choices: SERIES.map(s => ({ value: s.key, label: s.label })),
  default: 'altitude',
}
const WINDOW: PanelOption = { key: 'window', label: 'Time span', choices: WINDOWS, default: '120' }

const altitude = seriesByKey('altitude')
const speed = seriesByKey('speed')
const agl = seriesByKey('agl')
const accel = seriesByKey('accel')
const maxAltitude = seriesByKey('maxAltitude')
const maxSpeed = seriesByKey('maxSpeed')

/** The tracker's maximum, or the current value if higher: each maximum is only sent every few packets. */
function peakSoFar(max: Series, current: Series, frames: readonly ParsedFrame[]): number {
  return Math.max(latestValue(max, frames) ?? -Infinity, latestValue(current, frames) ?? -Infinity)
}

/**
 * Every kind of panel a page can show. Saved layouts refer to these
 * by key, so keep the keys stable. To add a kind, add an entry here.
 */
export const PANEL_TYPES = {
  altitude: {
    label: 'Altitude', icon: ArrowUpFromLine, size: { w: 6, h: 6 }, min: { w: 3, h: 3 }, options: [WINDOW],
    render: (frames, c) => {
      const latest = frames.at(-1)
      return (
        <SeriesPanel frames={frames} series={altitude} seconds={Number(c.window)}
          aside={latest && `AGL ${formatValue(agl, valueOf(agl, latest))} m · Max ${formatValue(maxAltitude, peakSoFar(maxAltitude, altitude, frames))} m`} />
      )
    },
  },
  speed: {
    label: 'Speed', icon: Gauge, size: { w: 6, h: 6 }, min: { w: 3, h: 3 }, options: [WINDOW],
    render: (frames, c) => {
      const latest = frames.at(-1)
      return (
        <SeriesPanel frames={frames} series={speed} seconds={Number(c.window)}
          aside={latest && `${formatValue(accel, valueOf(accel, latest))} m/s² · Max ${formatValue(maxSpeed, peakSoFar(maxSpeed, speed, frames))} m/s`} />
      )
    },
  },
  stage: {
    label: 'Flight stage', icon: Rocket, size: { w: 3, h: 3 }, min: { w: 2, h: 2 },
    render: frames => <StagePanel frames={frames} />,
  },
  roll: {
    label: 'Roll', icon: RotateCcw, size: { w: 3, h: 6 }, min: { w: 2, h: 4 },
    render: frames => <RollPanel frames={frames} />,
  },
  angle: {
    label: 'Angle', icon: Compass, size: { w: 3, h: 6 }, min: { w: 2, h: 4 },
    render: frames => <AnglePanel frames={frames} />,
  },
  chart: {
    label: 'Chart', icon: LineChart, size: { w: 6, h: 5 }, min: { w: 3, h: 3 },
    options: [{ ...FIELD, default: 'rssi' }, WINDOW],
    render: (frames, c) => <SeriesPanel frames={frames} series={seriesByKey(c.field)} seconds={Number(c.window)} />,
  },
  value: {
    label: 'Value', icon: Hash, size: { w: 3, h: 3 }, min: { w: 2, h: 2 }, options: [FIELD],
    render: (frames, c) => <ValuePanel frames={frames} series={seriesByKey(c.field)} />,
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
    render: (frames, c) => <MapPanel frames={frames} limit={c.track === 'all' ? Infinity : Number(c.track)} follow={c.follow === 'on'} />,
  },
  gps: {
    label: 'GPS', icon: Satellite, size: { w: 3, h: 6 }, min: { w: 2, h: 4 },
    render: frames => <GpsPanel frames={frames} />,
  },
  packet: {
    label: 'Packet', icon: ScrollText, size: { w: 4, h: 8 }, min: { w: 3, h: 4 },
    render: frames => <PacketPanel frames={frames} />,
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
