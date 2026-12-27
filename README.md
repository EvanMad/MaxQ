# MaxQ Ground Station

Electron app that receives telemetry from rocket flight computers over
serial, shows it live, and records each flight to its own `.rpd` file for
replay and export.

```
src/        the Electron app (layout below)
resources/  app icon
scripts/    dev tools for screenshots and PRs, plus deprecated Python tools
data/       recordings: one .rpd file per flight (plus older logs)
docs/       see below
```

| | |
|---|---|
| [architecture.md](docs/architecture.md) | how the app fits together |
| [supported.md](docs/supported.md) | each flight computer: what is known, and what to check |
| [flight-computers.md](docs/flight-computers.md) | supporting a new one |
| [ui.md](docs/ui.md) | how it should look and behave |
| [decisions.md](docs/decisions.md) | what was chosen, and why |
| [shortcuts.md](docs/shortcuts.md) | shortcuts taken, and limits |
| [rpd-format.md](docs/rpd-format.md), [layout-format.md](docs/layout-format.md) | file formats |

## App

```bash
npm ci             # exactly the versions in package-lock.json; npm install to change one
npm run dev        # run the app with hot reload
npm run typecheck  # main/preload and renderer
npm test           # unit tests, run under Electron's Node (for better-sqlite3)
npm run build
npm run package    # the installable app, in dist/, for the system this is run on
```

GitHub runs the last three on every PR (`.github/workflows/check.yml`).

### Packaging

`electron-builder.yml` says how the app is packaged: a `.dmg` on macOS, an installer on Windows and
an AppImage on Linux. Each has to be made on its own system; only macOS has been tried.

It isn't signed by a known developer, so macOS blocks it when downloaded until it is allowed in
System Settings → Privacy & Security. That needs a paid Apple developer account to avoid.

`dependencies` in `package.json` are what the main process loads when running, and are packaged. The
page is bundled, so what only it uses goes in `devDependencies`.

An installed copy and `npm run dev` share the user data folder, so don't change rockets or views in both at once.

### Layout

```
src/
  shared/              used by main, preload and renderer
    drivers/           one folder per flight computer: everything particular to it
      driver.ts        what the app needs from any flight computer
      channels.ts      values with the same meaning whichever one sends them
      reperix/         stream splitting, packet layout (PACKET_FIELDS) and driver for Silicdyne's
                       Reperix, through a Steady ground station
      fluctus/         the same for Silicdyne's Fluctus, also through a Steady
      telemetrum/      the same for Altus Metrum's TeleMetrum (v2 and newer), through a TeleDongle
      fields.ts        for describing a packet as a table of fields
      lines.ts         splits the stream of a ground station that sends a message a line
    time.ts            the times frames are received at
    device.ts          a rocket and its flight computers, as the user has set them up
    ipc.ts             the main <-> renderer contract (channels, events, window.api type)
  main/                Electron main process
    index.ts           app lifecycle; wires the services below together
    rockets/RocketStore.ts        rockets.json: the rockets the user has set up
    userData.ts        moves the user data folder from its old name
    ownFile.ts         keeps rockets.json and layouts.json safe from crashes and other versions
    devices/DeviceConnections.ts  a flight's radios, each connected and failing on its own
    serial/SerialService.ts       opening, closing and reading one serial port
    rpd/format.ts      the .rpd recording format: the only code that reads or writes it
    rpd/csv.ts         Export CSV, one file per device
    replay/            plays a recording back as if live
    replay/timeline.ts recorded times, and when it launched and landed
    replay/library.ts  lists the recordings in data/ for the Flights page, with a summary of each
    flight/FlightService.ts  the flight being recorded: start, end, resume
    lockdown.ts        keeps the window on the app, and what it may ask the system for
    flight/keepAwake.ts      keeps the computer awake during a flight
    ipc.ts             request handlers for the renderer
    maps/MapLibrary.ts the maps saved for offline use: import, list, delete, read tiles
    maps/MapDownloads.ts  downloads an area into the library, one at a time
    maps/extract.ts    cuts an area out of the world map into a .pmtiles file
    maps/onlineMap.ts  tiles for places not saved, and the cache of those already looked at
    maps/worldMap.ts   where the world map is hosted
    maps/protocol.ts   map:// protocol: tiles, from saved maps first, then online
    layouts/layoutFile.ts  layouts.json: the user's pages, export and import
  preload/index.ts     exposes the ipc.ts contract as window.api
  renderer/src/
    state/telemetry.ts the one store of received frames, kept apart by device, shared by every page
    state/rockets.ts   the rockets, which is selected, and their links, as the main process reports them
    state/replay.ts    replay progress, as the main process reports it
    state/flight.ts    the active flight, as the main process reports it
    state/currentRocket.ts  the rocket that is open, and its devices' data
    routes.ts          the fixed pages: Flights, Maps, Debug, Settings
    lib/createStore.ts what everything in state/ is kept in
    lib/settings.ts    persisted settings
    pages/dashboard/   each rocket's views: panels on a grid, saved to layouts.json
      panelDevice.ts   which device's data a panel shows
      panels/          the kinds of panel, and what each needs a device to send
    pages/             the home page, the fixed pages, and a rocket's setup
    components/        shell (Sidebar, RocketSidebar, StatusBar), ui/, charts/
```

The app is always in one of three modes, shown in the status bar:

- **No flight.** Nothing is recorded, and no radio can connect.
- **Flight.** Started with *Start flight*, which creates the flight's own
  `.rpd` recording and connects the devices of the rocket chosen. Radio frames are
  saved into it until *End flight*. Each radio can disconnect and reconnect within a flight; quitting asks first, and a flight
  the app stopped without ending shows as *Interrupted* and can be resumed.
- **Replay.** A recording plays back; nothing is saved and the radios are locked. The status bar has a
  scrub bar for the whole recording and, under it, one from launch to landing (or the last signal).

Data flow: serial bytes → the driver's splitter → `FlightService.record` (everything
received is saved) → `telemetry:event` → `state/telemetry.ts` decodes packets once → pages
read it with `useTelemetry()`, which keeps each device's frames apart. A replay sends its frames down the same
`telemetry:event` channel, skipping the recording, so every page works the same
for replays.

### Common changes

- **New telemetry field:** add an entry to `PACKET_FIELDS` in
  `src/shared/drivers/reperix/packet.ts`. The `Packet` type, the decoder and the
  Debug page follow. To show or plot it, add a channel in `reperix/index.ts` too.
- **New flight computer:** write its driver in a folder under `src/shared/drivers/`
  and list it in `drivers/index.ts`. [docs/flight-computers.md](docs/flight-computers.md) has the steps.
- **New panel:** add a kind to `PANEL_TYPES` in `pages/dashboard/panels/index.tsx`.
  `supports` says which flight computers can fill it.
- **New page:** create it under `src/renderer/src/pages/` and add it to `ROUTES`
  in `src/renderer/src/routes.ts`.
- **New main-process call:** add the channel and its type to `src/shared/ipc.ts`,
  handle it in `src/main/ipc.ts` and expose it in `src/preload/index.ts`; the
  compiler flags any of the three that is missing.

## Rockets

The sidebar lists the rockets. The one open has a second sidebar with its views and its Setup.
A rocket is set up once: its flight computers, each with a name
and its own radio. A flight is of one rocket, and its recording keeps the rocket's
name. They are saved in `rockets.json` in the user data folder. Like `layouts.json`, it is set aside if it is
damaged, and left alone if a newer version of the app made it. A radio with a USB
serial number is found again if its port changes.

What was set up before there were rockets becomes the first one, whose id is always
`reperix`, as is its device's. Recordings that name no rocket are taken as its.

## Recordings

Each flight is one `.rpd` file in `data/` (a packaged build uses `recordings/` in
the user data folder; the Flights page opens it), named `YYYY-MM-DD_HHMM_<name>.rpd`. It is
SQLite underneath; [docs/rpd-format.md](docs/rpd-format.md) is the
specification. The Flights page lists every `.rpd` file in the folder, replays
them, and exports any of them to CSV for analysis.

The other files in `data/` (`reperix_packets.db`, `packets.db`, the CSVs) are
from before flights existed. The app doesn't open them.

## Views

A rocket's views, `Dashboard` in the code, are listed in its sidebar. A new rocket gets starter
views for what its flight computers send. Starting a flight or opening a replay opens its rocket,
and others can be opened meanwhile. A rocket replayed that isn't set up here is listed until the
replay is closed, with starter views, unless *Add rocket* keeps it. Panels refer to the rocket's devices, so the same view
works for all its flights.

They are kept in `layouts.json` in the user data folder. A rocket's Setup exports and
imports them, and a view's right-click menu exports it. The format is in [docs/layout-format.md](docs/layout-format.md).

## Maps

The map is drawn by [MapLibre](https://maplibre.org) from
[Protomaps](https://protomaps.com) data, which is OpenStreetMap in a single
`.pmtiles` file. There is no API key. The "© OpenStreetMap contributors" credit
is a licence condition, so it must stay visible.

- **Saved maps** are `.pmtiles` files covering an area, downloaded or imported on the
  Maps page and kept in `maps/` in the user data folder. They work with no internet.
  There is no index: a downloaded map's centre and radius are in its own metadata
  (`reperix:area`), so the file can be copied to another laptop and imported there.
- **My location** on the Maps page comes from the operating system. On macOS, allow
  the app (Electron, in development) in System Settings → Privacy & Security →
  Location Services: Electron doesn't ask. A packaged build's reason for
  asking is in `electron-builder.yml`.
- **Online**, tiles come from one world file and are cached in `map-cache/` as they
  are looked at. The Maps page can clear them. `WORLD_MAP_URL` in `src/main/maps/worldMap.ts` says where from.
  **Set it to our own copy before release:** until then the app uses Protomaps' own
  server, which is for development only.

To make a file for an area without the app, use the
[pmtiles tool](https://docs.protomaps.com/pmtiles/cli) with a
[recent build](https://maps.protomaps.com/builds/):

```bash
pmtiles extract https://build.protomaps.com/YYYYMMDD.pmtiles cape-wrath.pmtiles --bbox=-5.30,58.42,-4.58,58.80
```

The colours are in `src/renderer/src/lib/mapStyle.ts`.

## Dev tools

- `scripts/gui.mjs` drives the built app for screenshots, GIFs (needs ffmpeg) and
  checks, in a throwaway profile. Usage is at the top of the file.
- `scripts/fake-radio.py` plays a recording into pretend serial ports, to try a live flight with
  no hardware. macOS and Linux only.
- `scripts/pr-media.sh` uploads images for a PR description to the `pr-assets`
  branch, which is never merged.

## Scripts (deprecated)

The other Python files in `scripts/` are one-off tools written early on to turn the first
recordings into particular outputs. They read the old `packets.db` layout, not
`.rpd`, and are kept for reference only. For analysis, use **Export CSV** on the
Flights page, or read the `.rpd` file directly as the spec shows.
