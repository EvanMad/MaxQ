# Decisions

What was chosen, over what, and why. Read this before redesigning something: it may have been tried.
To go against one, ask Evan. Then change its entry rather than adding another.

## The model

- **A rocket is set up once, and has devices and views. A flight is of one rocket.**
  Before, there was a list of devices, and layouts that belonged to nothing. It was unclear which rocket a layout was for.
- **A panel shows one of the rocket's devices, or all of them**, chosen by the device, not by its type.
  A rocket may have two Reperix, each with its own altitude panel. Tying panels to the exact device in one
  recording was tried too, and left them saying "Fluctus isn't in this flight".
- **Starting a flight connects all its rocket's devices.** One that fails doesn't stop the flight.
- **A rocket that is only in a recording is shown while it replays**, and kept only if the user adds it.

## Recording and replay

- **Recordings hold the messages exactly as received**, not decoded values. A better driver then improves old flights,
  and a message nobody could read isn't lost.
- **One file per flight**, rather than one database of everything. A flight can be copied, sent or deleted by itself.
- **Every packet is fully on disk before the next.** It takes about 4 ms instead of 0.01, which is nothing at a few
  packets a second, and a power cut then loses nothing.
- **Replays keep silences at their real length.** Shortening them to 2 s was tried and rejected: losing signal is part of the flight.
- **A replay sends its frames down the same path as a radio's**, so every page works for both without knowing which it is.

## Flight computers

- **Everything particular to one is in its driver.** The app is meant to be universal: a new one shouldn't change any page.
- **Drivers say whether a position was measured or estimated.** The app first worked it out from the Reperix's
  own `gpsState`, which means nothing for others.
- **The Fluctus follows steady-rs** where Silicdyne's document is unclear, because it has read real flights.
- **Nothing the app sends may ever fire anything.**

## Interface

- **Two sidebars, on the left.** Views as tabs in a toolbar, and the second sidebar on the right, were both tried.
- **No page listing the rockets.** The sidebar is the list.

## Maps

- **MapLibre with Protomaps data.** One file holds an area, it works offline, and it needs no API key.
- **The app downloads areas itself**, and can import files too.
- **Tiles come from our own copy of the map** at release, not from somebody else's server. Not done yet: [shortcuts.md](shortcuts.md).
