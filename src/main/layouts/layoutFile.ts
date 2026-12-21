import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { basename } from 'path'

/**
 * Layout files: the user's pages, as JSON. The app keeps its own copy in
 * `layouts.json` in the user data folder, and exports and imports the same
 * format, so one exported page and a full backup read the same way.
 * See docs/layout-format.md.
 *
 * Only the envelope is checked here. Pages are checked by the renderer, which
 * knows the panel kinds, and anything it doesn't recognise is dropped there.
 */

export const LAYOUT_FORMAT = 'reperix-layouts'
export const LAYOUT_VERSION = 1
/** Larger than any real set of pages; keeps a wrong file from being read whole. */
export const LAYOUT_MAX_BYTES = 5 * 1024 * 1024

/** Why a file couldn't be used as layouts. */
export type LayoutProblem = 'not-layout' | 'damaged' | 'newer' | 'unreadable' | 'too-large'

export class LayoutError extends Error {
  constructor(message: string, readonly problem: LayoutProblem) {
    super(message)
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The pages in a layout file's text. `name` is the file name, for messages. */
export function parseLayouts(text: string, name: string): unknown[] {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new LayoutError(`${name} isn't a layout file`, 'not-layout')
  }
  if (!isObject(data) || data.format !== LAYOUT_FORMAT) throw new LayoutError(`${name} isn't a layout file`, 'not-layout')
  const { version, pages } = data
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new LayoutError(`${name} is damaged`, 'damaged')
  }
  if (version > LAYOUT_VERSION) throw new LayoutError(`${name} needs a newer version of the app`, 'newer')
  if (!Array.isArray(pages)) throw new LayoutError(`${name} is damaged`, 'damaged')
  return pages
}

export function serializeLayouts(pages: readonly unknown[]): string {
  return `${JSON.stringify({ format: LAYOUT_FORMAT, version: LAYOUT_VERSION, pages }, null, 2)}\n`
}

/** Reads a layout file from disk, refusing anything too large to be one. */
export function readLayoutFile(path: string): unknown[] {
  const name = basename(path)
  let text: string
  try {
    const buf = readFileSync(path)
    if (buf.length > LAYOUT_MAX_BYTES) throw new LayoutError(`${name} isn't a layout file`, 'too-large')
    text = buf.toString('utf8')
  } catch (err) {
    if (err instanceof LayoutError) throw err
    throw new LayoutError(`Couldn't open ${name}`, 'unreadable')
  }
  return parseLayouts(text, name)
}

/** Writes beside the target, then renames over it, so a crash mid-write leaves the old file whole. */
export function writeLayoutFile(path: string, pages: readonly unknown[]): void {
  const text = serializeLayouts(pages)
  if (Buffer.byteLength(text) > LAYOUT_MAX_BYTES) throw new LayoutError('Too many pages to save', 'too-large')
  const tmp = `${path}.tmp`
  writeFileSync(tmp, text, 'utf8')
  renameSync(tmp, path)
}

export interface LoadedLayouts {
  /** Null when there is no file yet, or it couldn't be used. */
  pages: unknown[] | null
  /** Why the file couldn't be used. */
  error?: string
}

/** The app's own layouts.json. */
export class LayoutStore {
  /** Set when the file is kept as found and never saved over, e.g. one made by a newer app. */
  private readOnly = false

  constructor(readonly path: string) {}

  /**
   * A damaged file is renamed aside, not overwritten, so nothing is lost; the
   * app then starts from its starter pages. A file from a newer version of the
   * app, or one that can't be read, is left alone, and this run doesn't save
   * over it.
   */
  load(): LoadedLayouts {
    if (!existsSync(this.path)) return { pages: null }
    try {
      return { pages: readLayoutFile(this.path) }
    } catch (err) {
      const { message, problem } = err as LayoutError
      // Left as found: a newer app's file, or one we can't read right now (permissions, a lock).
      if (problem === 'newer' || problem === 'unreadable') {
        this.readOnly = true
        return { pages: null, error: message }
      }
      const aside = `${this.path}.damaged-${Date.now()}`
      try {
        renameSync(this.path, aside)
      } catch {
        this.readOnly = true // couldn't move it: keep it rather than save over it
        return { pages: null, error: message }
      }
      return { pages: null, error: `${message}; kept as ${basename(aside)}` }
    }
  }

  save(pages: unknown): void {
    if (this.readOnly) throw new LayoutError(`Not saving over ${basename(this.path)}, which couldn't be read`, 'unreadable')
    if (!Array.isArray(pages)) throw new LayoutError('Invalid pages', 'damaged')
    writeLayoutFile(this.path, pages)
  }
}
