import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

/** The rules in CLAUDE.md and docs/ that can be checked by reading the code. */

const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .map(f => join('src', f).replaceAll('\\', '/'))
  .filter(f => /\.tsx?$/.test(f) && !f.includes('.test.'))
  .map(path => ({ path, text: readFileSync(path, 'utf8') }))

/** Files in `folder`, unless in `except`, with something matching `pattern`. */
function offenders(folder: string, pattern: RegExp, except = '(none)'): string[] {
  return files.filter(f => f.path.startsWith(folder) && !f.path.startsWith(except) && pattern.test(f.text)).map(f => f.path)
}

const imports = (what: string) => new RegExp(`(?:from |import |import\\()['"](?:${what})`)

describe('rules', () => {
  it('finds the code', () => {
    expect(files.length).toBeGreaterThan(50)
    expect(offenders('src/main/', imports('electron'))).toContain('src/main/ipc.ts')
  })

  it('shared code runs anywhere: nothing from Electron, Node, React or the app', () => {
    expect(offenders('src/shared/', imports('electron|node:|fs|path|react|@/|(?:\\.\\./)+(?:main|renderer|preload)/'))).toEqual([])
  })

  it('the page reaches main only through window.api', () => {
    expect(offenders('src/renderer/', imports('electron|node:|fs|path[\'"]|(?:\\.\\./)+(?:main|preload)/'))).toEqual([])
    expect(offenders('src/main/', imports('@/|(?:\\.\\./)+renderer/'))).toEqual([])
  })

  it('nothing outside the drivers knows a particular flight computer', () => {
    const drivers = readdirSync('src/shared/drivers', { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
    expect(drivers).toContain('reperix')
    const ids = drivers.join('|')
    const particular = new RegExp(`drivers/(?:${ids})['"/]|[!=]== ['"](?:${ids})['"]`)
    expect(offenders('src/main/', particular).concat(offenders('src/renderer/', particular))).toEqual([])
  })

  it('drop-downs are the shared Combobox', () => {
    expect(offenders('src/renderer/', /<select\b/)).toEqual([])
  })
})
