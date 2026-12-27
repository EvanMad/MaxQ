import { statSync } from 'fs'
import { basename } from 'path'
import { FileError, OwnFile, isObject, readText, writeWhole } from '../ownFile'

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

/** The pages in a layout file's text. `name` is the file name, for messages. */
export function parseLayouts(text: string, name: string): unknown[] {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new FileError(`${name} isn't a layout file`, 'wrong-kind')
  }
  if (!isObject(data) || data.format !== LAYOUT_FORMAT) throw new FileError(`${name} isn't a layout file`, 'wrong-kind')
  const { version, pages } = data
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new FileError(`${name} is damaged`, 'damaged')
  }
  if (version > LAYOUT_VERSION) throw new FileError(`${name} needs a newer version of the app`, 'newer')
  if (!Array.isArray(pages)) throw new FileError(`${name} is damaged`, 'damaged')
  return pages
}

export function serializeLayouts(pages: readonly unknown[]): string {
  return `${JSON.stringify({ format: LAYOUT_FORMAT, version: LAYOUT_VERSION, pages }, null, 2)}\n`
}

/** Reads a layout file from disk, refusing anything too large to be one. */
export function readLayoutFile(path: string): unknown[] {
  const name = basename(path)
  const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0
  if (size > LAYOUT_MAX_BYTES) throw new FileError(`${name} isn't a layout file`, 'too-large')
  return parseLayouts(readText(path), name)
}

function layoutText(pages: readonly unknown[]): string {
  const text = serializeLayouts(pages)
  if (Buffer.byteLength(text) > LAYOUT_MAX_BYTES) throw new FileError('Too many pages to save', 'too-large')
  return text
}

export function writeLayoutFile(path: string, pages: readonly unknown[]): void {
  writeWhole(path, layoutText(pages))
}

/** The app's own layouts.json. */
export class LayoutStore {
  private readonly file: OwnFile<unknown[]>

  constructor(path: string) {
    this.file = new OwnFile(path, readLayoutFile)
  }

  /** Null when there is no file yet, or it couldn't be used: the app then starts from its starter pages. */
  load(): { pages: unknown[] | null; error?: string } {
    const { value, ...rest } = this.file.load()
    return { pages: value, ...rest }
  }

  save(pages: unknown): void {
    if (!Array.isArray(pages)) throw new FileError('Invalid pages', 'damaged')
    this.file.save(layoutText(pages))
  }
}
