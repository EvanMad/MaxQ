import { describe, expect, it, vi } from 'vitest'
import { FIRST_ROCKET, type Rocket } from '@shared/device'

// The views' panels pull in MapLibre, which needs a browser, and the rest what the preload provides.
vi.mock('./rockets', () => ({}))
const { currentRocket, rocketData, rocketFromRecording } = await import('./currentRocket')
const { withDevices } = await import('./telemetry')

const config = { settings: {}, port: '', usb: null, baud: 115200 }
const BOOSTER = { ...config, id: 'b', name: 'Booster', driver: 'reperix' }
const SUSTAINER = { ...config, id: 's', name: 'Sustainer', driver: 'reperix' }
const G2B2: Rocket = { id: 'g', name: 'G2B2', devices: [BOOSTER, SUSTAINER] }
const rockets = [FIRST_ROCKET, G2B2]
const flight = (rocket: Rocket) => ({ rocket: { id: rocket.id, name: rocket.name }, devices: rocket.devices })

describe('currentRocket', () => {
  it('is the one flying or replayed, whichever is selected', () => {
    expect(currentRocket(flight(G2B2), true, rockets, FIRST_ROCKET)).toEqual({ rocket: G2B2, fromRecording: false, onScreen: true })
    expect(currentRocket({ rocket: null, devices: FIRST_ROCKET.devices }, true, rockets, G2B2)?.rocket).toBe(FIRST_ROCKET)
  })
  it('is the one selected otherwise, with what its last flight left on screen', () => {
    expect(currentRocket(flight(G2B2), false, rockets, G2B2)).toMatchObject({ rocket: G2B2, onScreen: true })
    expect(currentRocket(flight(G2B2), false, rockets, FIRST_ROCKET)).toMatchObject({ rocket: FIRST_ROCKET, onScreen: false })
    expect(currentRocket(null, false, [], null)).toBeNull()
  })
  it("comes from the recording if it isn't set up here, and is found once it is", () => {
    const current = currentRocket(flight(G2B2), true, [FIRST_ROCKET], FIRST_ROCKET)!
    expect(current).toMatchObject({ rocket: { id: 'g', name: 'G2B2' }, fromRecording: true })
    const added = rocketFromRecording(current.rocket, [FIRST_ROCKET])
    expect(added).toEqual(G2B2)
    expect(currentRocket(flight(G2B2), true, [added], null)).toMatchObject({ fromRecording: false })
  })
  it('never gives an added rocket an id that is taken', () => {
    const old = { rocket: null, devices: [FIRST_ROCKET.devices[0]] }
    const mine = { ...FIRST_ROCKET, devices: [SUSTAINER] } // its first device since removed
    const added = rocketFromRecording(currentRocket(old, true, [mine], mine)!.rocket, [mine])
    expect(added.id).not.toBe(mine.id)
    expect(currentRocket(old, true, [mine, added], mine)?.rocket).toBe(added)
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
