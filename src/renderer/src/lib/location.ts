import type { Coordinates } from './coordinates'

/** Long enough for a computer to work it out from nearby Wi-Fi. */
const TIMEOUT_MS = 10_000
const MAX_AGE_MS = 60_000

/**
 * Where this computer is, from its operating system. Rejects when it can't tell
 * or the app isn't allowed to know. Electron never asks macOS for permission, and
 * a request without it times out instead of being refused (seen with Electron 42).
 */
export function currentLocation(): Promise<Coordinates> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => reject(new Error('Couldn’t get your location. Check Location Services allows this app.')),
      { timeout: TIMEOUT_MS, maximumAge: MAX_AGE_MS },
    ),
  )
}
