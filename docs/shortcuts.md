# Shortcuts and limits

What was done the quick way, or can't be done yet, and what it would take to put right. Remove an
entry when it is no longer true.

## Before release

- **The online map uses someone else's server.** `WORLD_MAP_URL` in `src/main/maps/worldMap.ts` isn't set,
  so the app uses Protomaps' daily builds, which are for development only and deleted after about a week.
  *Host our own copy and set it.*
- **The user data folder is called `reperix-gs`**, after the package. Renaming either loses everyone's
  setup unless the old folder is moved. *Decide on a name before others install it.*
- **Fluctus and TeleMetrum have never been tried with a real radio** through this app:
  [what to check](supported.md).

## Recording

- **Frames have a time of day but no date.** Dates are worked out from when the flight started, and a clock
  that goes backwards is taken as passing midnight. So a computer clock corrected backwards mid-flight looks
  like nearly a day passing, and a silence of over a day looks shorter. *Needs a new version of the `.rpd` format.*
- **Closing the laptop's lid sleeps it**, and nothing is received while it is asleep.
- **Resuming a flight of a rocket that isn't set up here** connects no radios, as the recording doesn't say
  which port each used. *Set the rocket up first.*

## Radios

- **A Reperix's band and channel can't be chosen.** `reperix/index.ts` always sends `start101Reperix`, probably the EU
  band and channel 1. Two Reperix on one channel may not both be heard. *Confirm with a Steady, then add the settings.*

## Setup files

- **What this version doesn't know is dropped.** A device or panel of a kind only a newer version has is left
  out when the file is loaded, so it is gone from the file at the next save. *Keep unknown ones and show them as such.*

## Showing

- **Only the last 50,000 frames from each device are on screen** (`FRAME_HISTORY_LIMIT`), over 8 hours of a
  Reperix. The recording has them all.
- **Every packet copies its device's list of frames**, so that pages can compare by reference. Fine at a few
  packets a second. *Worth measuring before supporting anything much faster.*

## Security

- **The preload isn't sandboxed**, as Electron can't sandbox one that is an ES module. *Build it as CommonJS.*
- **`enable-unsafe-swiftshader` is on**, so the map draws on laptops without graphics acceleration. Chromium
  warns against it for untrusted pages. The app only loads its own.

## Kept for older versions

Each can go once nobody has the old files.

| | Reads |
|---|---|
| `rpd/format.ts` | version 1 recordings, of a single Reperix. `data/` has some, so keep this |
| `RocketStore`, `devices.json` | devices, from before there were rockets |
| `dashboard/store.ts`, `OLD_PAGES_KEY` and `OLD_TRACKING_KEY` | views, from when they were kept in `localStorage` |
| `state/rockets.ts`, `serialPort` and `baudRate` | the one radio's settings, from before there were devices |
| `FIRST_ROCKET` and `FIRST_DEVICE` | what those become. Their ids are always `reperix` |
| `scripts/*.py`, except `fake-radio.py` | the old `packets.db`. Nothing in the app uses them |
