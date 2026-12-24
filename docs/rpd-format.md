# Flight recording format (`.rpd`), version 2

An `.rpd` file holds one flight: everything the radios received from one or more
flight computers between *Start flight* and *End flight*, with the flight's name
and details. The ground-station app writes one per flight and replays them.

This document specifies the **container**: how frames and flight details are
stored. The bytes inside each frame are a message in the flight computer's own
protocol, defined by its maker, not here (see [Messages](#messages)).

Most existing recordings are version 1, which held a single Reperix. They stay
valid: see [Version 1](#version-1).

The reference implementation is `src/main/rpd/format.ts`.

## Container

An `.rpd` file is a [SQLite 3](https://www.sqlite.org/fileformat.html) database,
identified by two fields in the SQLite header:

| Header field | Offset | Value |
|---|---|---|
| `application_id` | 68 | `0x52504420`, the ASCII bytes `RPD ` |
| `user_version` | 60 | `2`, the format version |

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
| `notes` | `TEXT NOT NULL DEFAULT ''` | free-text details: motor, weather… (the app allows up to 5000 characters) |
| `started_at` | `TEXT NOT NULL` | when recording started, UTC, ISO 8601 with milliseconds: `2026-06-19T13:22:30.000Z` |
| `ended_at` | `TEXT`, nullable | when recording ended, same format; `NULL` until the flight is ended |
| `location` | `TEXT NOT NULL DEFAULT ''` | where it was launched, as the user gave it (the app allows up to 100 characters) |

### `rocket`

The rocket flown: one row, with `id` 1, or none if it isn't known.

| Column | Type | |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY CHECK (id = 1)` | always 1 |
| `uid` | `TEXT NOT NULL` | the app's own id for it, the same in every flight it makes |
| `name` | `TEXT NOT NULL` | its name when it was flown |

### `devices`

One row per flight computer the flight was set up to record, whether or not
anything was received from it. At least one.

| Column | Type | |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY` | refers to it within this file |
| `uid` | `TEXT NOT NULL UNIQUE` | the app's own id for it, the same in every flight it is part of |
| `name` | `TEXT NOT NULL` | the name the user gave it |
| `driver` | `TEXT NOT NULL` | the kind of flight computer, and so the protocol of its messages: `reperix`, `fluctus` or `telemetrum` |
| `settings` | `TEXT NOT NULL DEFAULT '{}'` | its radio settings for this flight, as a JSON object of strings: `{"band":"1","channel":"04"}` |

A reader that doesn't know a `driver` can't read that device's messages. The app
refuses such a file, rather than show part of a flight as if it were all of it.

### `frames`

One row per message received, in the order received, from all devices together.

| Column | Type | |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | increases in the order messages were received; gaps are allowed |
| `device` | `INTEGER NOT NULL REFERENCES devices (id)` | the device whose radio received it |
| `ts` | `TEXT NOT NULL` | receive time at the ground station, UTC time of day, `HH:MM:SS.mmm` (see [Receive times](#receive-times)) |
| `kind` | `TEXT NOT NULL` | what the app took it for: `packet` (telemetry), `status` (the ground station's own reply, or text), or `unread` (damaged or not understood) |
| `raw` | `BLOB NOT NULL` | the message, exactly as received (see [Messages](#messages)) |

Times are the receiving computer's clock, not the flight computer's, whose own
time may be in the message.

## Messages

`raw` is the message's bytes as they came from the radio, without the spaces or
line end after it. For the drivers so far it is a line of ASCII, but a reader
mustn't assume that of others:

| Driver | A telemetry packet | |
|---|---|---|
| `reperix` | `RB<hex payload>\|Grssi-60/Gsnr7` | payload layout in `src/shared/drivers/reperix/packet.ts` |
| `fluctus` | `FB<hex payload>\|Grssi-65/Gsnr6` | payload layout in `src/shared/drivers/fluctus/packet.ts` |
| `telemetrum` | `TELEM 22<hex packet><rssi><status><checksum>` | packet layout in `src/shared/drivers/telemetrum/packet.ts`, the rest in `framing.ts` |

`Grssi…/Gsnr…` is the signal strength (dBm) and signal-to-noise ratio (dB), added
by the ground station. A TeleDongle adds only the signal strength.

This format doesn't interpret messages, so a firmware change doesn't change it.
Everything received is kept, blank space aside. `kind` is only what the app made
of it at the time: a reader may try to read `unread` messages again, as the app
does, and should skip any it can't read.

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

While recording, the file is in WAL mode with `synchronous = FULL` (and `fullfsync`,
for macOS), so every frame is on disk as soon as it is saved, even if the computer loses power. The `-wal` and `-shm` files belong to the recording: copy or move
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
2. Sets `application_id` and `user_version`, then switches to WAL with `synchronous = FULL`.
3. Creates the tables and inserts the `flight`, `rocket` and `devices` rows, in one transaction.
4. Inserts one `frames` row per message as it arrives.
5. To end: sets `ended_at`, sets `journal_mode = DELETE` and closes.

Only one program writes to a recording at a time.

## Versions

| Version | |
|---|---|
| 2 | Several flight computers in one flight, and every message kept whole. |
| 1 | One Reperix, payloads only. |

A change that older readers would misread gets a new version number, and
readers refuse versions newer than they know.

### Version 1

`user_version` is `1`. There is no `rocket` or `devices` table: the flight has
one device, a Reperix, on an unnamed rocket. `flight` is as above, without `location`. `frames` has only its telemetry packets, taken apart:

| Column | Type | |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | as above |
| `ts` | `TEXT NOT NULL` | as above |
| `raw_hex` | `TEXT NOT NULL` | the hex payload alone, in either case. Skip rows that aren't an even number of hex digits, or are shorter than 40 bytes |
| `rssi` | `INTEGER`, nullable | signal strength in dBm, if it was received |
| `snr` | `INTEGER`, nullable | signal-to-noise ratio in dB, if it was received |

The app reads these files as they are and never converts them. Resuming an
interrupted version 1 flight adds version 1 rows.

Older ground-station recordings (`packets.db`, `reperix_packets.db`) are not
`.rpd` files. They have a `frames` table like this one but no `flight` table
and no identifying header, and the app doesn't open them.

## Reading an `.rpd` file elsewhere

Any SQLite library can read a finished recording:

```bash
sqlite3 -readonly flight.rpd "SELECT name, started_at, ended_at FROM flight"
sqlite3 -readonly flight.rpd "SELECT f.id, d.name, f.ts, f.kind, CAST(f.raw AS TEXT) FROM frames f JOIN devices d ON d.id = f.device ORDER BY f.id"
```

```python
import sqlite3
db = sqlite3.connect("file:flight.rpd?mode=ro", uri=True)
app_id, version = db.execute("PRAGMA application_id").fetchone()[0], db.execute("PRAGMA user_version").fetchone()[0]
assert app_id == 0x52504420 and version == 2, "not a version 2 .rpd file"
name, started_at = db.execute("SELECT name, started_at FROM flight").fetchone()
for driver, ts, raw in db.execute(
    "SELECT d.driver, f.ts, f.raw FROM frames f JOIN devices d ON d.id = f.device WHERE f.kind = 'packet' ORDER BY f.id"
):
    if driver == "reperix":
        payload = bytes.fromhex(raw.decode("ascii")[2:].split("|")[0])
```

For analysis, the app's **Export CSV** (on the Flights page) is usually easier.
It writes a file for each device, with one row per packet, already decoded:
`frame`, `received_at` (full UTC time), `t_s` (seconds since the recording's first
packet, so the files line up), `rssi`, `snr`, every field of the packet and
`raw_hex`. CSV is an export only; the app doesn't read it back.
