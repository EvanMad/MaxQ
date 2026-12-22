# Layout files

The user's views (the sidebar pages built from panels) are stored as JSON, where they are
called pages. Each belongs to one rocket.
The app keeps its own copy in `layouts.json` in Electron's user data folder
(`~/Library/Application Support/<app>/` on macOS). Settings → Views exports and
imports the same format, for the rocket selected, and a view's right-click menu exports it alone.

## File

```json
{
  "format": "reperix-layouts",
  "version": 1,
  "pages": [
    {
      "id": "3f2a…",
      "rocket": "b3bc…",
      "name": "Tracking",
      "icon": "radio",
      "panels": [
        { "id": "9c1e…", "kind": "chart", "x": 0, "y": 0, "w": 6, "h": 5,
          "config": { "field": "rssi", "window": "120" } }
      ]
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `format` | Always `reperix-layouts`. Anything else is refused. |
| `version` | Format version, an integer. This document describes 1. A file with a higher version is refused, with "needs a newer version of the app". |
| `pages` | In sidebar order. |
| `page.id` | Any unique string. Imported pages always get new ids. |
| `page.rocket` | The id of its rocket, from `rockets.json`. Left out before there were rockets, which means the first, `reperix`. Imported pages go to the rocket selected. |
| `page.name` | Up to 24 characters. Blank becomes "Untitled". |
| `page.icon` | A key of `PAGE_ICONS` (`src/renderer/src/pages/dashboard/pageData.ts`), e.g. `radio`, `map`, `gauge`. Unknown icons become `dashboard`. |
| `panel.kind` | A key of `PANEL_TYPES` (`src/renderer/src/pages/dashboard/panels/index.tsx`), e.g. `altitude`, `chart`, `map`. |
| `panel.x`, `y`, `w`, `h` | Position and size in grid cells. The grid is 12 columns wide and as many rows tall as the panels need. |
| `panel.device` | The id of the device it shows, one of the rocket's. Left out if it was never set to one: the panel then shows the only device that can fill it, or shows them all if its kind can, or asks. |
| `panel.config` | The panel's options, all strings. The keys and allowed values are each kind's `options`. |

Only what makes a panel distinct is stored. How it looks, its minimum size and
its defaults come from the app, so a panel kind's improvements reach every saved
copy of it.

## Reading

Readers must accept anything and keep what they can:

- Panels of unknown kinds, and panels without numeric `x`, `y`, `w`, `h`, are
  dropped.
- Sizes are kept to the grid and to the kind's minimum. Overlapping panels are
  moved down until they don't overlap.
- A device that isn't in the flight on screen is kept, and the panel says so. One the rocket
  doesn't have, because it was removed or the page was imported, is as if left out.
- Unknown or invalid options fall back to the kind's default. Unknown keys are
  dropped.

So adding a panel kind, an option or an icon doesn't need a new version.
Renaming one, or changing what a value means, does: raise `version` and convert
older files when reading them.

## Writing

`layouts.json` is rewritten after every change: written to `layouts.json.tmp`,
then renamed over the old file, so a crash mid-write leaves the previous file
whole.

If `layouts.json` can't be read as a layout file, it is renamed to
`layouts.json.damaged-<time>` and the app starts from starter views. A
file from a newer version of the app, or one that can't be opened, is left as it
is and the app doesn't save over it that run.

Files over 5 MB are refused.

## Earlier versions

Before `layouts.json`, pages were kept in the renderer's localStorage under
`dashboards`, and before that a single Tracking layout under `tracking-layout`.
On the first run without `layouts.json` the app moves those into it and removes
them.
