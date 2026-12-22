# Reperix recording format (`.rpd`), version 1

An `.rpd` file holds one flight: what the ground station received from the
Reperix tracker between *Start flight* and *End flight*, with the flight's name
and details. The ground-station app writes one per flight and replays them.

This document specifies the **container**: how frames and flight details are
stored. The bytes inside each frame are the tracker's telemetry payload, defined
by the radio firmware's protocol, not here (see [Frame payload](#frame-payload)).

The reference implementation is `src/main/rpd/format.ts`.

## Container

An `.rpd` file is a [SQLite 3](https://www.sqlite.org/fileformat.html) database,
identified by two fields in the SQLite header:

| Header field | Offset | Value |
|---|---|---|
| `application_id` | 68 | `0x52504420`, the ASCII bytes `RPD ` |
| `user_version` | 60 | `1`, the format version |

Both are 32-bit big-endian integers, set with `PRAGMA application_id` and
`PRAGMA user_version`. A reader must check them before reading anything else:

- `application_id` not `0x52504420`: not a recording. Refuse it.
- `user_version` greater than the newest version the reader knows: written by
  newer software. Refuse it, rather than misread it.
- `user_version` 0: damaged. Refuse it.

The file name is free. The app names its files
`YYYY-MM-DD_HHMM_<name>.rpd`, with the date and time the flight started in the
computer's local time, and `<name>` the flight's name in lowercase letters,
digits and hyphens (`2026-06-19_1422_test-launch.rpd`).

## Tables

### `flight`

Exactly one row, with `id` 1.

| Column | Type | |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY CHECK (id = 1)` | always 1 |
| `name` | `TEXT NOT NULL`, not empty | the flight's name, as the user gave it (the app allows up to 100 characters) |
| `notes` | `TEXT NOT NULL DEFAULT ''` | free-text details: location, vehicle, motor, weather… (the app allows up to 5000 characters) |
| `started_at` | `TEXT NOT NULL` | when recording started, UTC, ISO 8601 with milliseconds: `2026-06-19T13:22:30.000Z` |
| `ended_at` | `TEXT`, nullable | when recording ended, same format; `NULL` until the flight is ended |

### `frames`

One row per frame received from the tracker, in the order received.

| Column | Type | |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | increases in the order frames were received; gaps are allowed |
| `ts` | `TEXT NOT NULL` | receive time at the ground station, UTC time of day, `HH:MM:SS.mmm` (see [Receive times](#receive-times)) |
| `raw_hex` | `TEXT NOT NULL` | the frame payload, two hex digits per byte (see [Frame payload](#frame-payload)) |
| `rssi` | `INTEGER`, nullable | signal strength the ground station reported for this frame, in dBm |
| `snr` | `INTEGER`, nullable | signal-to-noise ratio the ground station reported, in dB |

Times are the receiving computer's clock, not the tracker's. The tracker's own
time is in the payload.

## Frame payload

The ground station sends each frame as a line of ASCII:

```
RB<hex payload>|Grssi-60/Gsnr7
```

`raw_hex` is the `<hex payload>`: the characters between `RB` and `|`, with any
non-hex characters removed and an odd trailing digit dropped. It is stored in the
case the ground station sent; readers must accept either case. `rssi` and `snr`
come from the `Grssi…/Gsnr…` suffix, or are `NULL` if it was missing.

The payload's layout (which bytes are altitude, GPS position and so on) is the
Reperix telemetry protocol, defined by the radio firmware. This format stores
the payload as received and doesn't interpret it, so a firmware change doesn't
change the format. The app decodes payloads with `src/shared/drivers/reperix/packet.ts`, which
follows that protocol. The app only writes payloads of at least 40 bytes.

Readers should skip, not fail on, rows whose `raw_hex` is not an even number of
hex digits, or is shorter than 40 bytes.

## Receive times

`ts` has no date. To get a full UTC time, take the date from `started_at` and
read the frames in `id` order:

1. The first frame is on `started_at`'s UTC date, unless its time of day is more
   than 60 seconds before `started_at`'s. In that case it was received after
   midnight, on the next day.
2. Each later frame is on the same day as the frame before it, unless its time
   of day is earlier than that frame's. In that case the clock has passed
   midnight, and it is a day later.

The app does this in `receivedAtTimes()` in `src/main/replay/timeline.ts`.

## File states

| State | `ended_at` | Journal mode | Files |
|---|---|---|---|
| **Recording** | `NULL` | WAL | `x.rpd`, `x.rpd-wal`, `x.rpd-shm` |
| **Finished** | set | rollback (`DELETE`) | `x.rpd` only |
| **Interrupted** | `NULL` | WAL or rollback | `x.rpd`, perhaps with `-wal` and `-shm` |

While recording, the file is in WAL mode, so every frame is on disk as soon as
it is saved. The `-wal` and `-shm` files belong to the recording: copy or move
them with it, or not at all.

Ending a flight sets `ended_at`, switches the journal back to `DELETE` and
closes the file. A finished recording is one self-contained file that any
SQLite reader can open read-only.

A file with `ended_at` `NULL` that nothing is writing to was interrupted, for
example by a crash. The app lists it as *Interrupted* and can resume it: it
reopens the file, appends frames and later ends it as usual.

## Writing

A writer:

1. Creates the file exclusively, never overwriting an existing one.
2. Sets `application_id` and `user_version`, then switches to WAL.
3. Creates both tables and inserts the `flight` row, in one transaction.
4. Inserts one `frames` row per frame as it arrives.
5. To end: sets `ended_at`, sets `journal_mode = DELETE` and closes.

Only one program writes to a recording at a time.

## Versions

| Version | |
|---|---|
| 1 | First version: the `flight` and `frames` tables above. |

A change that older readers would misread gets a new version number, and
readers refuse versions newer than they know.

Older ground-station recordings (`packets.db`, `reperix_packets.db`) are not
`.rpd` files. They have a `frames` table like this one but no `flight` table
and no identifying header, and the app doesn't open them.

## Reading an `.rpd` file elsewhere

Any SQLite library can read a finished recording:

```bash
sqlite3 -readonly flight.rpd "SELECT name, started_at, ended_at FROM flight"
sqlite3 -readonly flight.rpd "SELECT id, ts, raw_hex, rssi, snr FROM frames ORDER BY id"
```

```python
import sqlite3
db = sqlite3.connect("file:flight.rpd?mode=ro", uri=True)
app_id, version = db.execute("PRAGMA application_id").fetchone()[0], db.execute("PRAGMA user_version").fetchone()[0]
assert app_id == 0x52504420 and version == 1, "not a version 1 .rpd file"
name, started_at = db.execute("SELECT name, started_at FROM flight").fetchone()
for frame_id, ts, raw_hex, rssi, snr in db.execute("SELECT id, ts, raw_hex, rssi, snr FROM frames ORDER BY id"):
    payload = bytes.fromhex(raw_hex)
```

For analysis, the app's **Export CSV** (on the Flights page) is usually easier.
It writes one row per frame with the payload already decoded: `frame`,
`received_at` (full UTC time), `t_s` (seconds since the first frame), `rssi`,
`snr`, every decoded field, the tracker's own maximums (one per packet), `message` and `raw_hex`. CSV is an export only; the
app doesn't read it back.
