# MaxQ Ground Station

Goal: a universal rocketry ground station that is customisable, functional and better than vendor software.
Layout, data flow and common changes: @README.md

## `auto:` task → PR

Only when the prompt starts with `auto:`. Take the task all the way to an open PR, without stopping to check in.
Without `auto:`, work normally: do what was asked, and don't branch, commit, push or open a PR unless told to.
The other sections always apply.

1. `git fetch`, then branch from `origin/main`: `feat/…` or `fix/…`. One concern per PR.
2. Make the smallest change that solves it. Add tests for logic. Update the docs it makes wrong.
3. Run in parallel, and fix what fails: `npm run typecheck`, `npm test`, `npm run build`.
4. GUI change: look at it running (below).
5. Commit only this task's files, push, `gh pr create`. Never merge, and never push to `main`.
6. Reply with the link, what changed, and anything untested or assumed.

Ask first only if the answer changes what gets built. Otherwise pick the sensible option and say so.

## Commits and PRs

- Title: `feat: …` or `fix: …`, lower case, short.
- PR body: 2–4 plain bullets on what the user now gets. No headings, file lists or test plans.
- Evan is the sole author: no `Co-Authored-By`, no "Generated with", no mention of AI.

## GUI changes

Put light-mode media in the PR body under the bullets: a screenshot, or a GIF if it moves. Add a "before" if the difference isn't obvious.

- `scripts/gui.mjs` drives the built app in a throwaway profile with a copy of `data/`. Write a short script in a temp folder that imports it; run `npm run build` first.
- Look at every image before posting it.
- `scripts/pr-media.sh <branch> <files…>` uploads them and prints the markdown.
- `data/example_warnings-tour.rpd` covers GPS loss, late and lost signal in 55 s.
- `data/example_two-computers.rpd` is a simulated Reperix and Fluctus on one rocket, with the Fluctus lost for 20 s.
- `data/example_telemetrum.rpd` is a real TeleMetrum flight, whose values are spread over several types of packet.

## Principles

- Show what really happened. Never hide, smooth or shorten flight data, and never let old or estimated values look live.
- Knowledge of one flight computer stays in its driver (`src/shared/drivers/`), behind `driver.ts`. UI code doesn't interpret raw packets.
- Flight data belongs in panels on layout pages. The top bar is for app state: recording, replay, link.
- Losing data is the worst bug. Save frames before anything else, and never overwrite a recording.
- Protocol facts are reverse-engineered: check them against `data/*.rpd`, and note the evidence in a comment.
