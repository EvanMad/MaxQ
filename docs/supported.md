# Supported flight computers

What the app knows about each one, and what still needs checking. To add another, see
[flight-computers.md](flight-computers.md).

| | Reperix | Fluctus | TeleMetrum |
|---|---|---|---|
| Maker | Silicdyne | Silicdyne | Altus Metrum |
| Ground station | Steady | Steady | TeleDongle |
| Protocol from | recordings: no document found | [Silicdyne's document](https://silicdyne.net//resources/docs/fluctus_sgs_interface_protocol_1_7b.pdf), [steady-rs](https://github.com/leedsrocketry/steady-rs) | [Altus Metrum's document](https://altusmetrum.org/AltOS/doc/telemetry.html), the AltOS source |
| Checked with a real flight | yes | no | yes, 2024 recording |
| Tried with a real radio | yes | not with this app | not with this app |
| Versions | | firmware 1.7b | hardware v2 and newer |
| Radio settings | none: fixed, see below | band, channel | frequency, telemetry rate |
| Damaged packets | can't be told: no checksum | can't be told: no checksum | refused by its checksum and CRC |
| Position without a fix | sent, shown as estimated | sent, shown as estimated | not sent |
| Height | sea level and ground | not documented which | sea level (by pressure) and ground |
| Speed | total | vertical | vertical |
| Its own maximums | yes | yes | no |

A packet is late after 5 s and the signal lost after 15 s for all three.

## Reperix

- **Message:** `RB<hex>|Grssi-60/Gsnr7`, 40 bytes or more. The station answers `GstartOk…`.
- **Started with:** `start101Reperix`
- **Stages:** 0 pad, 1 ascent, 2 descent. None for having landed has been seen.

**To check**

- The start command looks like the Fluctus's, `start<band><channel>…`, which would make it always the EU band and
  channel 1. If so, the band and channel should be settings, as the Fluctus's are.
- `gpsState`: only 1 (no fix) and 3 (fix) have been seen. 2 and up is taken as a fix if there are satellites.
- `config`, `sysstate` and `blackbox` are shown on the Debug page as numbers. Their meanings aren't known.

## Fluctus

- **Message:** a line, `FB<hex>|Grssi-65/Gsnr6`, of 38 bytes, or 42 with user inputs. `FC…` is text, `G…` the station.
- **Started with:** `start<band><channel>Fluctus`
- **Stages:** idle, armed, countdown, waiting for launch, ascent, descent, touchdown.

**To check**, all of it needing a real one:

| What | Taken as | How to check |
|---|---|---|
| Maximums | ten times the value | The highest altitude should be close to the maximum altitude. If it is ten times as much, change `PEAK_SCALE`. |
| `gpsState` | 2, 3 and 4 are a fix | Watch it go from no fix to a fix outdoors. |
| Altitude | unknown whether above ground or sea level | Read it on the pad, somewhere well above sea level. |
| Angle | unknown what from | Read it upright, then lying down. |
| How often it sends | as often as a Reperix | Time some packets. If slower than every 5 s, change `link`. |
| Warnings | a number on the Debug page | The document doesn't say what each bit means. |
| Pyro value 2 | unknown | Not documented. |

## TeleMetrum

- **Message:** a line, `TELEM <hex>`, of one of five types. A value is only in some, so panels show the last one sent.
- **Started with:** a few commands that set the TeleDongle's radio, and save nothing to it.
- **Stages:** startup, idle, pad, boost, fast, coast, drogue, main, landed.
- The document is wrong in three places, listed in `telemetrum/packet.ts` with the evidence.
- Altitude above sea level is worked out from pressure, as Altus Metrum's software does, so the weather
  shifts it: in the recording it is 13 m on the ground, where GPS has 107 m.

**To check**

- That the start commands work on a real TeleDongle.
- Data from a companion board isn't read. It is recorded.
