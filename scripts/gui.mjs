/**
 * Drives the built app for screenshots and checks. Uses a throwaway profile and
 * a copy of the recordings, so it never touches the user's pages or flights.
 *
 *   import { openApp } from '<repo>/scripts/gui.mjs'
 *   const { window, replay, shot, gif, close } = await openApp()   // { theme: 'dark' } for dark
 *   await replay('example_warnings-tour.rpd', 25)                  // paused after 25 frames
 *   await window.click('text=Map')                                 // a Playwright page
 *   await shot('/tmp/map.png')
 *   await gif('/tmp/play.gif', 6, () => window.evaluate(() => window.api.replay.play()))
 *   await close()
 */
import { execFileSync } from 'child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'fs'
import { createRequire } from 'module'
import { tmpdir } from 'os'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { _electron } from 'playwright-core'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const electron = createRequire(import.meta.url)('electron')

export async function openApp({ theme = 'light' } = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'reperix-gui-'))
  mkdirSync(join(temp, 'data'))
  for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.rpd')) cpSync(join(ROOT, 'data', f), join(temp, 'data', f))

  // Unpackaged, the app keeps recordings in data/ under its working directory.
  const app = await _electron.launch({ executablePath: electron, args: [ROOT, `--user-data-dir=${join(temp, 'profile')}`], cwd: temp })
  const window = await app.firstWindow()
  window.setDefaultTimeout(5000)
  window.on('pageerror', e => console.error('page error:', e.message))
  await window.evaluate(t => localStorage.setItem('theme', t), theme)
  await window.reload()
  await window.waitForSelector('aside')

  return {
    app,
    window,
    /** Loads a recording, paused after `frames` packets. */
    async replay(file, frames = 0) {
      const res = await window.evaluate(f => window.api.replay.openRecording(f), file)
      if (!res.ok) throw new Error(res.error)
      await window.evaluate(n => window.api.replay.seek(n), frames)
      await window.waitForTimeout(800) // map tiles and transitions
    },
    shot: path => window.screenshot({ path }),
    /** Records `seconds` of the window, after running `start`. Needs ffmpeg. */
    async gif(path, seconds, start = async () => {}) {
      const dir = mkdtempSync(join(temp, 'gif-'))
      await start()
      const t0 = Date.now()
      let n = 0
      for (; Date.now() - t0 < seconds * 1000; n++) {
        await window.screenshot({ path: join(dir, `${String(n).padStart(4, '0')}.png`) })
        await window.waitForTimeout(Math.max(0, t0 + (n + 1) * 125 - Date.now())) // at most 8 a second
      }
      const fps = (n / ((Date.now() - t0) / 1000)).toFixed(2) // as captured, so it plays at real speed
      const filter = 'scale=1000:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse'
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', fps, '-i', join(dir, '%04d.png'), '-vf', filter, path])
    },
    async close() {
      await app.close()
      rmSync(temp, { recursive: true, force: true })
    },
  }
}
