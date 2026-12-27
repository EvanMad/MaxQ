import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { basename } from 'path'

/**
 * The files the app keeps its setup in (`rockets.json`, `layouts.json`), read and
 * written so that nothing in them is ever lost.
 */

/** Why a file couldn't be used. */
export type FileProblem = 'wrong-kind' | 'damaged' | 'newer' | 'unreadable' | 'too-large' | 'unwritable'

/** The message says why, in words for the user. */
export class FileError extends Error {
  constructor(message: string, readonly problem: FileProblem) {
    super(message)
  }
}

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Its text. Throws a FileError if it can't be opened. */
export function readText(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    throw new FileError(`Couldn't open ${basename(path)}`, 'unreadable')
  }
}

const WRITE_ERRORS: Readonly<Record<string, string>> = {
  EACCES: 'permission denied',
  EPERM: 'permission denied',
  ENOSPC: 'the disk is full',
}

/** Writes beside the target, then renames over it, so a crash mid-write leaves the old file whole. */
export function writeWhole(path: string, text: string): void {
  const tmp = `${path}.tmp`
  try {
    writeFileSync(tmp, text, 'utf8')
    renameSync(tmp, path)
  } catch (err) {
    const { code = '', message } = err as NodeJS.ErrnoException
    throw new FileError(`Couldn't save ${basename(path)}: ${WRITE_ERRORS[code] ?? message}`, 'unwritable')
  }
}

export class OwnFile<T> {
  /** Kept as found and never saved over, e.g. one made by a newer app. */
  private readOnly = false

  /** `read` throws a FileError if what is there can't be used. */
  constructor(readonly path: string, private readonly read: (path: string) => T) {}

  /**
   * What it holds; null when there is no file yet, or it couldn't be used, and `error`
   * says why. A damaged file is renamed aside, not overwritten. One from a newer version
   * of the app, or that can't be read, is left alone, and this run doesn't save over it.
   */
  load(): { value: T | null; error?: string } {
    if (!existsSync(this.path)) return { value: null }
    try {
      return { value: this.read(this.path) }
    } catch (err) {
      const { message, problem } = err as FileError
      if (problem === 'newer' || problem === 'unreadable') {
        this.readOnly = true
        return { value: null, error: message }
      }
      const aside = `${this.path}.damaged-${Date.now()}`
      try {
        renameSync(this.path, aside)
      } catch {
        this.readOnly = true // couldn't move it: keep it rather than save over it
        return { value: null, error: message }
      }
      return { value: null, error: `${message}; kept as ${basename(aside)}` }
    }
  }

  get keptAsFound(): boolean {
    return this.readOnly
  }

  save(text: string): void {
    if (this.readOnly) throw new FileError(`Not saving over ${basename(this.path)}, which couldn't be read`, 'unreadable')
    writeWhole(this.path, text)
  }
}
