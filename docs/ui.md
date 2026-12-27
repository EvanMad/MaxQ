# How the app should look and behave

Evan's preferences, for any change to the UI. `src/renderer/src/components/ui/` has the shared controls: use them.

## Words

- **No explanatory text.** Labels, values, statuses and errors only: no hints, reassurance or "how it works"
  under a control, in an empty state or in a dialog. "Saved maps work without internet" was removed for this.
  Before finishing, reread every string you added and cut what the control already makes clear.
- Errors say what went wrong in plain words, not the system's: "Couldn't save rockets.json: permission denied".
- A failure is always shown. Nothing fails silently.

## Controls

- **Drop-downs can be typed into**: `Combobox`, never `<select>`. A number field takes values that aren't in its list.
  When there is only a fixed set to pick from, such as the rocket in Start flight, use `typeable={false}`.
- Something you can click has to look like it. Rockets in the sidebar have an icon because bare names didn't.
- What can be done to a rocket or a view is in its right-click menu, including Setup and delete.
- Icons are from Lucide.

## Layout

- **Two sidebars on the left**: rockets, then the open rocket's views and Setup. The second can be resized and collapsed.
- **A view always belongs to a rocket you can see.** Views on their own confused people.
- **The logo goes to the home page**, which is where the app opens.
- **Flight data goes in panels.** The top bar is for the app's state: recording, replay, link.
- The map is light grey, without place names, so the track stands out.

## Data

- **An old value never looks live.** It is dimmed or says its age once its packet is late.
- **An estimated position never looks measured.** It is hollow and amber, and the panel says there is no fix.
- **Everything is shown by default**: the whole track, not the last few positions.
- With several devices on screen, each value says whose it is.
