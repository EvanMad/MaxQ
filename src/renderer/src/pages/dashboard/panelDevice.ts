import type { Device } from '@shared/device'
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
  /** That device's driver. */
  driver?: string
}

/**
 * The device a panel is set to or, in a flight recorded with other devices (on
 * another computer, say), the only one there of the same kind. Two devices that
 * are both set up here never stand in for each other.
 */
export function deviceFor(
  panel: Pick<DevicePanel, 'device' | 'driver'>,
  available: readonly ColoredData[],
  setUp: ReadonlyMap<string, Device>,
): ColoredData | null {
  if (panel.device === undefined) return null
  const exact = available.find(d => d.device.id === panel.device)
  if (exact) return exact
  const known = setUp.get(panel.device)
  const alike = available.filter(d => d.driver.id === (known?.driver ?? panel.driver))
  return alike.length === 1 && !(known && setUp.has(alike[0].device.id)) ? alike[0] : null
}

/**
 * `available`: the devices in the flight or replay on screen, or those set up if
 * there is none. `setUp`: every device set up here, by id.
 */
export function panelSource(panel: DevicePanel, available: readonly ColoredData[], setUp: ReadonlyMap<string, Device>): PanelSource {
  const type = panelType(panel.kind)
  if (panel.device !== undefined) {
    const device = deviceFor(panel, available, setUp)
    if (!device) return { problem: `${setUp.get(panel.device)?.name ?? 'Device'} isn’t in this flight` }
    return type.supports(device.driver, panel.config) ? { show: [device] } : { problem: `Not sent by ${device.device.name}` }
  }
  const able = available.filter(d => type.supports(d.driver, panel.config))
  if (able.length === 1 || (able.length > 0 && type.several)) return { show: able }
  if (able.length > 1) return { choose: able }
  if (available.length === 0) return { problem: 'No devices' }
  return { problem: available.length === 1 ? `Not sent by ${available[0].device.name}` : 'Not sent by any device' }
}
