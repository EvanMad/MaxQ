import { readdir, rm, stat } from 'fs/promises'
import { join } from 'path'

/** Total size of the files in a folder and its subfolders; 0 if there is no such folder. */
export async function folderSize(dir: string): Promise<number> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  const sizes = await Promise.all(
    entries.filter(e => e.isFile()).map(e => stat(join(e.parentPath, e.name)).then(s => s.size, () => 0)),
  )
  return sizes.reduce((a, b) => a + b, 0)
}

export async function deleteFolder(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 3 }) // a tile may be being saved into it
}
