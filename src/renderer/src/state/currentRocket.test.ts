import { describe, expect, it, vi } from 'vitest'
import { FIRST_DEVICE, type FlightSource, type Rocket } from '@shared/device'

// The views' panels pull in MapLibre, which needs a browser, and the rest what the preload provides.
vi.mock('./rockets', () => ({}))
const { RECORDING, currentRocket, liveRocket, rocketData, rocketFromRecording } = await import('./currentRocket')
const { withDevices } = await import('./telemetry')

const config = { settings: {}, port: '', usb: null, baud: 115200 }
const BOOSTER = { ...config, id: 'b', name: 'Booster', driver: 'reperix' }
const SUSTAINER = { ...config, id: 's', name: 'Sustainer', driver: 'reperix' }
const G2B2: Rocket = { id: 'g', name: 'G2B2', devices: [BOOSTER, SUSTAINER] }
const FIRST_ROCKET: Rocket = { id: 'reperix', name: 'First', devices: [{ ...config, ...FIRST_DEVICE }] }
const rockets = [FIRST_ROCKET, G2B2]
const flight = (rocket: Rocket) => ({ rocket: { id: rocket.id, name: rocket.name }, devices: rocket.devices })

const shown = (source: FlightSource | null, live: boolean, list: readonly Rocket[], selected: string) =>
  currentRocket(source, liveRocket(source, live, list), list, selected)

describe('currentRocket', () => {
  it('is the one selected, whichever is flying, and says whether the flight is its', () => {
    for (const live of [true, false]) {
      expect(shown(flight(G2B2), live, rockets, 'g')).toEqual({ rocket: G2B2, fromRecording: false, onScreen: true })
      expect(shown(flight(G2B2), live, rockets, 'reperix')).toEqual({ rocket: FIRST_ROCKET, fromRecording: false, onScreen: false })
    }
    expect(shown(null, false, rockets, 'gone')?.rocket).toBe(FIRST_ROCKET)
    expect(shown(null, false, [], '')).toBeNull()
  })
  it("can be the recording's while it is replayed, if it isn't set up here", () => {
    const list = [FIRST_ROCKET]
    expect(shown(flight(G2B2), true, list, RECORDING)).toMatchObject({ rocket: { id: RECORDING, name: 'G2B2' }, fromRecording: true, onScreen: true })
    expect(shown(flight(G2B2), false, list, RECORDING)?.rocket).toBe(FIRST_ROCKET)
  })
})

describe('liveRocket', () => {
  it('goes by the device for a recording that names no rocket', () => {
    expect(liveRocket({ rocket: null, devices: FIRST_ROCKET.devices }, true, rockets)?.rocket).toBe(FIRST_ROCKET)
    expect(liveRocket({ rocket: null, devices: FIRST_ROCKET.devices }, true, [G2B2])?.rocket).toMatchObject({ id: RECORDING, name: 'Reperix' })
    expect(liveRocket(flight(G2B2), false, rockets)).toBeNull()
  })
})

describe('rocketFromRecording', () => {
  it('is then found as the rocket of the recording', () => {
    const added = rocketFromRecording(flight(G2B2), [FIRST_ROCKET])
    expect(added).toEqual(G2B2)
    expect(liveRocket(flight(G2B2), true, [added])).toMatchObject({ rocket: added, fromRecording: false })
  })
  it('is also found for a recording that names no rocket', () => {
    const old = { rocket: null, devices: FIRST_ROCKET.devices }
    const added = rocketFromRecording(old, [G2B2])
    expect(liveRocket(old, true, [G2B2, added])?.rocket).toBe(added)
  })
  it('never has an id that is taken', () => {
    expect(rocketFromRecording(flight(G2B2), [G2B2]).id).not.toBe('g')
  })
})

describe('rocketData', () => {
  const at = (rocket: Rocket, onScreen: boolean, ids: string[]) => {
    const { all, inFlight } = rocketData({ rocket, onScreen, fromRecording: false }, withDevices([...G2B2.devices].filter(d => ids.includes(d.id))))
    return [all.map(d => d.device.id), [...inFlight]]
  }
  it('has every device of the rocket, and says which are in the flight', () => {
    expect(at(G2B2, true, ['s'])).toEqual([['b', 's'], ['s']])
    expect(at(G2B2, false, ['s'])).toEqual([['b', 's'], ['b', 's']])
  })
  it('keeps a device that was in the flight but is since removed from the rocket', () => {
    expect(at({ ...G2B2, devices: [SUSTAINER] }, true, ['b', 's'])).toEqual([['s', 'b'], ['b', 's']])
  })
})
