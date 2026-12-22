import { useMemo } from 'react'
import { DEFAULT_BAUD, FIRST_ROCKET, rocketOf, type Device, type FlightSource, type Rocket, type RocketRef } from '@shared/device'
import { useFlight } from './flight'
import { useReplay } from './replay'
import { useRockets, useSelectedRocket } from './rockets'
import { useTelemetry, useTelemetrySource, withDevices, type DeviceData } from './telemetry'

/** The rocket whose views are shown: the one flying or replayed or, with neither, the one selected. */
export interface CurrentRocket {
  rocket: RocketRef & { devices: readonly Device[] }
  /** It is only known from a recording: made elsewhere, say, or since removed. */
  fromRecording: boolean
  /** The flight on screen is its. */
  onScreen: boolean
}

/** `live`: there is a flight or a replay, not just what one left on screen. */
export function currentRocket(
  source: FlightSource | null,
  live: boolean,
  rockets: readonly Rocket[],
  selected: Rocket | null,
): CurrentRocket | null {
  const flown = source && rocketOf(source, rockets)
  if (source && live) {
    return flown
      ? { rocket: flown, fromRecording: false, onScreen: true }
      : { rocket: { ...(source.rocket ?? { id: FIRST_ROCKET.id, name: source.devices[0].name }), devices: source.devices }, fromRecording: true, onScreen: true }
  }
  return selected && { rocket: selected, fromRecording: false, onScreen: flown?.id === selected.id }
}

export function useCurrentRocket(): CurrentRocket | null {
  const source = useTelemetrySource()
  const flight = useFlight()
  const replay = useReplay()
  const rockets = useRockets()
  const selected = useSelectedRocket()
  const live = flight !== null || replay.status !== 'empty'
  return useMemo(() => currentRocket(source, live, rockets, selected), [source, live, rockets, selected])
}

/** A rocket's devices with what is on screen from them. Those only the flight has, such as one since removed, go last. */
export function rocketData({ rocket, onScreen }: CurrentRocket, telemetry: readonly DeviceData[]) {
  const all = withDevices(rocket.devices)
  if (!onScreen) return { all, inFlight: new Set(all.map(d => d.device.id)) }
  const flown = new Map(telemetry.map(d => [d.device.id, d]))
  const known = new Set(all.map(d => d.device.id))
  return {
    all: [...all.map(d => flown.get(d.device.id) ?? d), ...telemetry.filter(d => !known.has(d.device.id))],
    inFlight: new Set(flown.keys()),
  }
}

export function useRocketData(current: CurrentRocket | null) {
  const telemetry = useTelemetry()
  return useMemo(() => (current ? rocketData(current, telemetry) : { all: [], inFlight: new Set<string>() }), [current, telemetry])
}

/** A rocket to set up here from what a recording says of it. */
export function rocketFromRecording({ id, name, devices }: CurrentRocket['rocket'], rockets: readonly Rocket[]): Rocket {
  return {
    id: rockets.some(r => r.id === id) ? crypto.randomUUID() : id,
    name,
    devices: devices.map(d => ({ ...d, port: '', usb: null, baud: DEFAULT_BAUD })),
  }
}
