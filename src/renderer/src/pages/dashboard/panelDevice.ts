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
  /** The id of the device it was set to; none if it was never set to one. */
  device?: string
}

/**
 * `available`: the devices in the flight or replay on screen, or those set up if
 * there is none. `known`: names of others, by id.
 */
export function panelSource(panel: DevicePanel, available: readonly ColoredData[], known: ReadonlyMap<string, string>): PanelSource {
  const type = panelType(panel.kind)
  if (panel.device !== undefined) {
    const device = available.find(d => d.device.id === panel.device)
    if (!device) return { problem: `${known.get(panel.device) ?? 'Device'} isn’t in this flight` }
    return type.supports(device.driver, panel.config) ? { show: [device] } : { problem: `Not sent by ${device.device.name}` }
  }
  const able = available.filter(d => type.supports(d.driver, panel.config))
  if (able.length === 1 || (able.length > 0 && type.several)) return { show: able }
  if (able.length > 1) return { choose: able }
  if (available.length === 0) return { problem: 'No devices' }
  return { problem: available.length === 1 ? `Not sent by ${available[0].device.name}` : 'Not sent by any device' }
}
