import { useMemo } from 'react'
import { DEFAULT_BAUD, rocketOf, type Device, type FlightSource, type Rocket, type RocketRef } from '@shared/device'
import { useFlight } from './flight'
import { useReplay } from './replay'
import { useRockets, useSelection } from './rockets'
import { useTelemetry, useTelemetrySource, withDevices, type DeviceData } from './telemetry'

/** Stands for the rocket of the recording replayed, when it isn't set up here. */
export const RECORDING = 'recording'

/** The rocket whose pages are open. */
export interface CurrentRocket {
  rocket: RocketRef & { devices: readonly Device[] }
  /** It is only known from a recording: made elsewhere, say, or since removed. Its id is `RECORDING`. */
  fromRecording: boolean
  /** The flight on screen is its. */
  onScreen: boolean
}

/** The rocket flying or being replayed. `live`: there is a flight or a replay, not just what one left on screen. */
export function liveRocket(source: FlightSource | null, live: boolean, rockets: readonly Rocket[]): CurrentRocket | null {
  if (!source || !live) return null
  const flown = rocketOf(source, rockets)
  return flown
    ? { rocket: flown, fromRecording: false, onScreen: true }
    : { rocket: { id: RECORDING, name: source.rocket?.name ?? source.devices[0].name, devices: source.devices }, fromRecording: true, onScreen: true }
}

/** `selected`: a rocket's id, or `RECORDING`, which gives way to the first rocket once the replay is closed. */
export function currentRocket(source: FlightSource | null, live: CurrentRocket | null, rockets: readonly Rocket[], selected: string): CurrentRocket | null {
  if (live && live.rocket.id === selected) return live
  const rocket = rockets.find(r => r.id === selected) ?? rockets[0]
  return rocket ? { rocket, fromRecording: false, onScreen: source !== null && rocketOf(source, rockets) === rocket } : null
}

export function useLiveRocket(): CurrentRocket | null {
  const source = useTelemetrySource()
  const flight = useFlight()
  const replay = useReplay()
  const rockets = useRockets()
  const live = flight !== null || replay.status !== 'empty'
  return useMemo(() => liveRocket(source, live, rockets), [source, live, rockets])
}

export function useCurrentRocket(): CurrentRocket | null {
  const source = useTelemetrySource()
  const rockets = useRockets()
  const live = useLiveRocket()
  const selected = useSelection()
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
export function rocketFromRecording({ rocket, devices }: FlightSource, rockets: readonly Rocket[]): Rocket {
  const { id, name } = rocket ?? { id: crypto.randomUUID(), name: devices[0].name } // found again by its device
  return {
    id: rockets.some(r => r.id === id) ? crypto.randomUUID() : id,
    name,
    devices: devices.map(d => ({ ...d, port: '', usb: null, baud: DEFAULT_BAUD })),
  }
}
