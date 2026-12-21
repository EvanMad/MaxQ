import { useSyncExternalStore } from 'react'
import { FIRST_DEVICE, type DeviceConfig, type Link } from '@shared/device'
import { readSetting } from '@/lib/settings'

/** The flight computers the user has set up, and their radios' connections, as main last reported them. */

let devices: readonly DeviceConfig[] = []
let links: readonly Link[] = []
const listeners = new Set<() => void>()
let started = false

function notify(): void {
  listeners.forEach(l => l())
}

/** Loads the devices and follows their links. Safe to call more than once. */
export function startDevices(): void {
  if (started || !window.api) return
  started = true
  const setLinks = (next: readonly Link[]) => {
    links = next
    notify()
  }
  window.api.devices.onLinks(setLinks)
  void window.api.devices.getLinks().then(setLinks)
  void window.api.devices.get().then(loaded => {
    devices = loaded.devices
    notify()
    // Settings had the one radio's port before there could be several.
    const port = readSetting('serialPort')
    if (loaded.isNew && port) {
      void saveDevices(devices.map(d => (d.id === FIRST_DEVICE.id ? { ...d, port, baud: readSetting('baudRate') } : d)))
    }
  })
}

/** Shown at once; if it can't be saved, it goes back and the reason is returned. */
export async function saveDevices(next: readonly DeviceConfig[]): Promise<string | null> {
  const before = devices
  devices = next
  notify()
  const res = await window.api.devices.save(next)
  if (devices !== next) return res.ok ? null : res.error // changed again since
  devices = res.ok ? res.devices : before
  notify()
  return res.ok ? null : res.error
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useDevices(): readonly DeviceConfig[] {
  return useSyncExternalStore(subscribe, () => devices)
}

/** One per device that has been told to connect in this flight. */
export function useLinks(): readonly Link[] {
  return useSyncExternalStore(subscribe, () => links)
}
