# How the app fits together

The [README](../README.md) lists what each file is for. This is how they work together, and why.

## The parts

| | Does | Never |
|---|---|---|
| **main** (`src/main/`) | Everything outside the window: radios, recordings, setup files, maps, playback. | Decides how anything looks. |
| **preload** (`src/preload/`) | Exposes main's calls to the page as `window.api`. | Has logic of its own. |
| **renderer** (`src/renderer/`) | The page: decodes packets and draws them. | Touches files or radios. |
| **shared** (`src/shared/`) | The drivers, and the types both sides use. | Imports from the others. |

`src/shared/ipc.ts` is the contract between main and the page. Main checks every argument it is sent.

## The things it is about

- A **driver** is a kind of flight computer: how to read one, and nothing about any flight.
- A **device** is one flight computer the user has, with a name and a driver.
- A **rocket** has devices, each with its own radio, and views.
- A **flight** is of one rocket, and is one recording.
- A **view** (`Dashboard` in the code) is a grid of panels. A panel shows one of the rocket's devices.
- A **channel** is a value a driver can report. Panels ask for channels, never for a packet's fields.

Ids tie these together, in setup files and in recordings, so an id never changes. Names can.

## A packet's journey

1. `SerialService` reads bytes from a radio. Each device has its own, and one failing doesn't affect another.
2. The driver's splitter cuts the stream into messages. Everything but blank space comes out, understood or not.
3. `FlightService.record` saves the message to the recording, exactly as received. This comes before showing it.
4. It goes to the page as `telemetry:event`.
5. `state/telemetry.ts` has the driver read it, once, and keeps it with its device's others.
6. Panels draw from there, through `useTelemetry()`.

A replay joins at step 4, so pages can't tell a replay from a flight, except for the times and
the controls. Recordings hold messages, not decoded values, so improving a driver improves old flights.

## Setup

Rockets and views are held in the page while it runs. A change shows at once and is saved straight away.
Main owns the files, and checks rockets before saving them.

## Where things are kept

In the user data folder, which on macOS is `~/Library/Application Support/maxq-groundstation/`:

| | |
|---|---|
| `rockets.json` | rockets, their devices, and the radio each uses |
| `layouts.json` | every rocket's views: [layout-format.md](layout-format.md) |
| `recordings/` | flights: [rpd-format.md](rpd-format.md). In development they are in the repository's `data/` |
| `maps/` | maps saved for offline use |
| `map-cache/` | parts of the map already looked at online. Safe to delete |

Small preferences, such as the sidebar's width, are in the page's `localStorage`.
