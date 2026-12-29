# Supporting a new flight computer

Everything particular to a flight computer is in its driver, a folder in
`src/shared/drivers/`. Once it is listed in `drivers/index.ts`, setup, recording, replay,
panels, maps and CSV export work with it. If one of those needs changing, change it for every driver.

## Before writing it

Get the maker's protocol document and, if at all possible, a log of a real flight.
Check one against the other: documents have mistakes. Note in a comment where each
fact comes from, and what isn't confirmed.

## The driver

| File | |
|---|---|
| `packet.ts` | The packet layout: a table of fields (`../fields.ts`), from which decoding, details and export follow. |
| `framing.ts` | What a message looks like, and whether it arrived whole. If the ground station sends one a line, give `../lines.ts` a function that reads a line. |
| `index.ts` | The `Driver`: channels, radio settings, start command, and `read`, which turns a message into `Telemetry`. |
| `<id>.test.ts` | Tests, on real packets where there are any. |

`telemetrum/` is an example with several types of packet; `fluctus/` with one.

## Rules

- **The id never changes.** Recordings and layouts refer to it. The same goes for channel keys.
- **Standard channels only for the same thing.** `verticalSpeed` isn't `speed`, and height above
  the ground is `agl`, not `altitude`. Anything else is the driver's own, as `<id>.<key>`.
- **Say null when a packet doesn't say.** Mark a channel only some packets have as `intermittent`, and
  panels show the last one sent. `stage` and `gpsState` work the same way.
- **Refuse damaged packets.** If there is a checksum or CRC, check it. What is refused is still recorded, as `unread`.
- **A position is `gps` only if it was measured.** With no fix, it is `estimated` or null.
- **Send only the start command, and `arm` if the maker documents one.** `arm` is sent when the user
  confirms it, never by the app itself. Give the stage it can be armed from: the app shows it as armed
  only once its packets do. Never add a command that fires anything.

## Finishing

1. List it in `DRIVERS` in `drivers/index.ts`.
2. Add a message to `SAMPLES` and `SIGNAL` in `drivers.test.ts`, which checks every driver the same way.
3. Add it to the drivers in [rpd-format.md](rpd-format.md).
4. Describe it in [supported.md](supported.md), with what isn't confirmed.
5. Replay a recording of it and look at every page. `data/example_*.rpd` has one for each driver.
