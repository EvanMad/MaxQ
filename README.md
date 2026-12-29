# MaxQ Ground Station

MaxQ aims to be the rocketry ground station software of my dreams. Universal to all major flight computers and customisable for any team's needs! Plug your ground stations into one computer and display live telemetry data for all your flight computers. 

![Altitude, speed, map and attitude at apogee](docs/screenshots/flight-light.png)

During my time at [LURA](https://leedsrocketry.co.uk/) I was responsible for manning the avionics ground station. This often meant opening multiple windows of AltOS, Fluctus Control Software, or (god forbid) the Reperix app that only works on some android phones. To get around this I gradually reverse engineered the protocols to communicate with each flight computer's ground stations and built up tools to simplify our setup. Now that I've graduated, I've been building this out into a proper application with the intent of eventually distributing it.

**Features:** 
- Shows live telemetry from **Fluctus, TeleMetrum and Reperix** on one computer
- Build custom views to get exactly the information you want on screen.
- Send commands such as arming a Fluctus.
- Runs on Mac, Linux, Windows
- Fully offline mapping

**What's next:**
- Support for more flight computers.
- Tools to add your own homebrew ones.
- More advanced replay/analysis tooling.
- Simulator integration(?)

**Caveats:**
- This is a project of mine, and is unaffiliated with Silicdyne, Altus Metrum, etc. They may be less willing to help you resolve any issues that arise.
- It doesn't support programming the flight computers (yet...)

**Want to try it?**
- I am looking for beta testers want to try this with on actual flights soon!
- Aiming to publish this in the next few weeks

## Demo
https://github.com/user-attachments/assets/2f6121db-f430-46c9-a52c-7b49b08d2d7c

| | |
|---|---|
| ![Map of a flight drifting out to sea](docs/screenshots/map-coast-light.png) | ![Map of a landing at an airfield, in dark mode](docs/screenshots/map-airfield-dark.png) |

![Two flight computers compared, in dark mode](docs/screenshots/flight-dark.png)

## Documentation
Documentation for you (and your agents) to understand and extend the MaxQ Ground Station.
| | |
|---|---|
| [architecture.md](docs/architecture.md) | Project software architecture |
| [supported.md](docs/supported.md) | Flight Computer documentation: what is reverse-engineered, and what still needs to be done |
| [flight-computers.md](docs/flight-computers.md) | How to support a new flight computer |
| [ui.md](docs/ui.md) | UI design guidelines |
| [decisions.md](docs/decisions.md) | Development decisions + motivations |
| [shortcuts.md](docs/shortcuts.md) | Known shortcuts and limits |
| [rpd-format.md](docs/rpd-format.md), [layout-format.md](docs/layout-format.md) | Flight data file format(s) |

## Tooling

```bash
npm ci             # exactly the versions in package-lock.json; npm install to change one
npm run dev        # run the app with hot reload
npm run typecheck  # main/preload and renderer
npm test           # unit tests, run under Electron's Node (for better-sqlite3)
npm run build
npm run package    # the installable app, in dist/, for the system this is run on
```

- `scripts/gui.mjs` drives the built app for screenshots, GIFs (needs ffmpeg) and
  checks, in a throwaway profile. Designed for use by agents.
- `scripts/fake-radio.py` plays a recording into pretend serial ports, to try a live flight with
  no hardware. macOS and Linux only.
- `scripts/pr-media.sh` uploads images for a PR description to the `pr-assets`
  branch, which is never merged. Mostly used by agents.