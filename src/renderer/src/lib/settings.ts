import { useCallback, useState } from 'react'

/** Settings kept in localStorage as JSON. Keys match what earlier versions saved. */
const SETTINGS = {
  /** The radio's, from before devices had their own. Only read, to set up the first rocket. */
  serialPort: { key: 'serial-port', fallback: '' },
  baudRate:   { key: 'baud-rate',   fallback: 115200 },
  /** The id of the rocket selected. */
  rocket: { key: 'rocket', fallback: '' },
  /** The sidebar of the rocket open: its width in pixels, and whether only its icons are shown. */
  viewsWidth:     { key: 'views-width',     fallback: 160 },
  viewsCollapsed: { key: 'views-collapsed', fallback: false as boolean },
  /** The order of the fixed pages at the bottom of the sidebar, by route id. */
  sidebarOrder: { key: 'sidebar-order', fallback: [] as string[] },
}

type SettingName = keyof typeof SETTINGS
type SettingValue<N extends SettingName> = (typeof SETTINGS)[N]['fallback']

export const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600]

export function readSetting<N extends SettingName>(name: N): SettingValue<N> {
  const { key, fallback } = SETTINGS[name]
  const stored = localStorage.getItem(key)
  if (stored === null) return fallback
  try {
    const value = JSON.parse(stored)
    return typeof value === typeof fallback ? value : fallback
  } catch {
    return fallback
  }
}

export function writeSetting<N extends SettingName>(name: N, value: SettingValue<N>): void {
  localStorage.setItem(SETTINGS[name].key, JSON.stringify(value))
}

/** A setting as React state, saved whenever it is set. */
export function useSetting<N extends SettingName>(name: N) {
  const [value, setValue] = useState(() => readSetting(name))
  const set = useCallback(
    (v: SettingValue<N>) => {
      setValue(v)
      writeSetting(name, v)
    },
    [name],
  )
  return [value, set] as const
}
