import { existsSync, renameSync, rmdirSync } from 'fs'

/**
 * Moves the user data folder from its old name, if it is still there and there is nothing in the new one.
 * Returns the folder to use: the old one if it couldn't be moved, so its rockets, views and
 * recordings are still found. It is then tried again at the next start.
 */
export function moveUserData(from: string, to: string): string {
  if (!existsSync(from)) return to
  try {
    rmdirSync(to) // Electron makes it when asked where it is. Only ever removes an empty folder.
  } catch {
    if (existsSync(to)) return to // in use already
  }
  try {
    renameSync(from, to)
    return to
  } catch {
    return from
  }
}
