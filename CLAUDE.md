# MaxQ Ground Station

Goal: a universal rocketry ground station that is customisable, functional and better than vendor software.

Read what the task needs, before starting:

| | |
|---|---|
| Finding your way around, or a common change | `README.md` |
| Anything across main and the page | `docs/architecture.md` |
| **Anything the user sees** | `docs/ui.md` |
| **Redesigning something, or choosing between approaches** | `docs/decisions.md` |
| A flight computer | `docs/supported.md`, and `docs/flight-computers.md` to add one |
| Recordings, or layout files | `docs/rpd-format.md`, `docs/layout-format.md` |
| Something that looks wrong or unfinished | `docs/shortcuts.md` |

## `auto:` task → PR

Only when the prompt starts with `auto:`. Take the task all the way to an open PR, without stopping to check in.
Without `auto:`, work normally: do what was asked, and don't branch, commit, push or open a PR unless told to.
The other sections always apply.

Work in a worktree: Evan is using the main checkout, so don't switch its branch or touch its files.

1. Branch from `origin/main`, as `feat/…` or `fix/…`, one concern per PR. From the project root:
   ```bash
   git fetch
   git worktree add --no-track -b fix/name .claude/worktrees/name origin/main
   cp -cR node_modules .claude/worktrees/name/   # instant on macOS; npm ci works too
   ```
   Do everything below in there, with its own paths. If the task changes dependencies, `npm install` there too.
2. Make the smallest change that solves it. Add tests for logic. Update the docs it makes wrong.
3. Run in parallel, and fix what fails: `npm run typecheck`, `npm test`, `npm run build`.
4. GUI change: look at it running (below).
5. Commit only this task's files, push, `gh pr create`. Never merge, and never push to `main`.
6. `git worktree remove .claude/worktrees/name`, so Evan can check the branch out. Never `--force`: if it refuses, look at what is left.
   For later changes to the PR, add it again without `-b`: `git worktree add .claude/worktrees/name fix/name`.
7. Reply with the link, what changed, and anything untested or assumed.

Ask first only if the answer changes what gets built. Otherwise pick the sensible option and say so.

## Commits and PRs

- Title: `feat: …` or `fix: …`, lower case, short.
- PR body: 2–4 plain bullets on what the user now gets. No headings, file lists or test plans.
- Evan is the sole author: no `Co-Authored-By`, no "Generated with", no mention of AI.

## Keeping this up to date

The next agent only knows what is in this repository. In the same PR as the work:

- Evan corrects you, or states a preference: add it to `docs/ui.md`, or here if it isn't about the UI.
- Evan picks between options, or rejects one: add it to `docs/decisions.md`, with the reason given.
- You take a shortcut, or put one right: `docs/shortcuts.md`.
- You learn something about a flight computer: `docs/supported.md`, with the evidence in the driver.
- A rule can be checked by a test: add it to `src/rules.test.ts`.

Each fact goes in one place. Keep entries short, and remove what is no longer true.

## GUI changes

Put light-mode media in the PR body under the bullets: a screenshot, or a GIF if it moves. Add a "before" if the difference isn't obvious.

- `scripts/gui.mjs` drives the built app in a throwaway profile with a copy of `data/`. Write a short script in a temp folder that imports it, from the worktree if you are in one; run `npm run build` first.
- Look at every image before posting it.
- `scripts/pr-media.sh <branch> <files…>` uploads them and prints the markdown.
- `data/example_full-demo.rpd` shows most of the app in 9 min: the real G2B2 Flight 2 Reperix and a simulated Fluctus, to touchdown, with each lost alone and both at once.
- `data/example_warnings-tour.rpd` covers GPS loss, late and lost signal in 55 s.
- `data/example_two-computers.rpd` is a simulated Reperix and Fluctus on one rocket, with the Fluctus lost for 20 s.
- `data/example_telemetrum.rpd` is a real TeleMetrum flight, whose values are spread over several types of packet.
- `data/example_telemetrum-fluctus.rpd` is that TeleMetrum flight with a simulated Fluctus on the same track, which is lost for 24 s in the descent while the TeleMetrum carries on.
- `scripts/fake-radio.py` plays a recording into pretend serial ports, to try a live flight with no hardware.

## Principles

- Show what really happened. Never hide, smooth or shorten flight data, and never let old or estimated values look live.
- Knowledge of one flight computer stays in its driver (`src/shared/drivers/`), behind `driver.ts`. UI code doesn't interpret raw packets.
- Flight data belongs in panels on layout pages. The top bar is for app state: recording, replay, link.
- Losing data is the worst bug. Save frames before anything else, and never overwrite a recording.
- Protocol facts are reverse-engineered: check them against `data/*.rpd`, and note the evidence in a comment.
- Never add a command that fires anything.
