# Reperix Ground Station (GSE)

Electron app that receives Reperix telemetry from the ground-station radio over
serial, logs every frame to SQLite, and shows it live. Python tools for working
with the recordings are in `scripts/`.

```
src/        the Electron app (layout below)
resources/  app icon
scripts/    Python tools: decoder, CLI sniffer, CSV exports
  prototypes/  early decoder attempts, kept for reference
data/       recordings: packets.db (the app's flight log), older logs, CSV exports
```

## App

```bash
npm install
npm run dev        # run the app with hot reload
npm run typecheck  # main/preload and renderer
npm test           # unit tests (packet decoding, serial framing)
npm run build
```

### Layout

```
src/
  shared/              used by main, preload and renderer
    packet.ts          packet layout: decoding and display, driven by PACKET_FIELDS
    ipc.ts             the main <-> renderer contract (channels, events, window.api type)
  main/                Electron main process
    index.ts           app lifecycle; wires the services below together
    serial/framing.ts  splits the radio's byte stream into frames and status tokens
    serial/SerialService.ts  opening, closing and reading the serial port
    replay/            plays a recording (.db or exported .csv) back as if live
    db.ts              FrameStore: the SQLite frame log (packets.db)
    ipc.ts             request handlers for the renderer
    tiles.ts           tiles:// protocol, offline map tile cache
  preload/index.ts     exposes the ipc.ts contract as window.api
  renderer/src/
    state/telemetry.ts the one store of received frames, shared by every page
    state/replay.ts    replay progress, as the main process reports it
    routes.ts          the list of pages (sidebar and page switcher read it)
    lib/settings.ts    persisted settings (serial port, baud rate)
    pages/             Tracking, Map, Raw, Settings
    components/        shell (Sidebar, StatusBar), ui/, charts/
```

Data flow: serial bytes → `FrameDecoder` → `FrameStore.insert` → `telemetry:event`
→ `state/telemetry.ts` decodes once → pages read it with `useFrames()`.
A replay sends its frames down the same `telemetry:event` channel, skipping the
database, so every page works the same for replays.

### Common changes

- **New telemetry field:** add an entry to `PACKET_FIELDS` in
  `src/shared/packet.ts`. The `Packet` type, the decoder and the Raw page follow.
  Mirror it in `decode_payload()` in `scripts/parser.py` for the export scripts.
- **New page:** create it under `src/renderer/src/pages/` and add it to `ROUTES`
  in `src/renderer/src/routes.ts`.
- **New main-process call:** add the channel and its type to `src/shared/ipc.ts`,
  handle it in `src/main/ipc.ts` and expose it in `src/preload/index.ts`; the
  compiler flags any of the three that is missing.

## Scripts

Run from the repo root with [uv](https://docs.astral.sh/uv/), which installs
the dependencies on first use:

```bash
uv run scripts/export_csv.py          # data/packets.db -> data/packets_<today>.csv
uv run scripts/export_gps_today.py    # GPS columns only
uv run scripts/export_latlon_today.py # lat/lon only
uv run scripts/main.py --demo         # decode the built-in sample frames
uv run scripts/main.py --port /dev/cu.usbmodem3101   # live CLI sniffer
```

`scripts/parser.py` is the Python decoder the others import.

## Data

In development the app logs every frame to `data/packets.db` (WAL mode), where
the scripts read it. A packaged build keeps its log in the app's user-data
folder instead.
