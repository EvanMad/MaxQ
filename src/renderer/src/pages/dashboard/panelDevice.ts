import { panelType, type ColoredData, type PanelKind } from './panels'

/** Which device's data a panel shows. A panel never shows one device's data as another's. */

export type PanelSource =
  | { show: readonly ColoredData[] }
  /** It could be any of these, and the user hasn't said which. */
  | { choose: readonly ColoredData[] }
  /** Why there is nothing to show. */
  | { problem: string }

export interface DevicePanel {
  kind: PanelKind
  config: Readonly<Record<string, string>>
  /** The id of the device it shows; none if it was never set to one. */
  device?: string
}

/**
 * `devices`: the rocket's. `inFlight`: the ids of those in the flight or replay on
 * screen, or all if there is none. A panel for a device since removed from the
 * rocket is as if never set to one.
 */
export function panelSource(panel: DevicePanel, devices: readonly ColoredData[], inFlight: ReadonlySet<string>): PanelSource {
  const type = panelType(panel.kind)
  const own = devices.find(d => d.device.id === panel.device)
  if (own) {
    if (!inFlight.has(own.device.id)) return { problem: `${own.device.name} isn’t in this flight` }
    return type.supports(own.driver, panel.config) ? { show: [own] } : { problem: `Not sent by ${own.device.name}` }
  }
  const available = devices.filter(d => inFlight.has(d.device.id))
  const able = available.filter(d => type.supports(d.driver, panel.config))
  if (able.length === 1 || (able.length > 0 && type.several)) return { show: able }
  if (able.length > 1) return { choose: able }
  if (available.length === 0) return { problem: 'No devices' }
  return { problem: available.length === 1 ? `Not sent by ${available[0].device.name}` : 'Not sent by any device' }
}
