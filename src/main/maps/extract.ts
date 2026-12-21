import { open } from 'fs/promises'
import { gzipSync } from 'zlib'
import { Compression, findTile, zxyToTileId, type Entry, type Header, type PMTiles } from 'pmtiles'
import { areaBounds, type MapArea } from '@shared/mapArea'
import { TIMEOUT_MS } from './worldMap'

/**
 * Cuts an area out of the world map into a `.pmtiles` file of its own, as the
 * `pmtiles extract` tool does. Tiles are copied as they are, never re-encoded.
 * Format: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
 */

const HEADER_BYTES = 127
/** Readers fetch this much first, and the header and root directory must fit in it. */
const FIRST_READ_BYTES = 16_384
const LEAF_ENTRIES = 4096
const PARALLEL = 6
const ATTEMPTS = 3
/** Wait before the first retry; doubled for each one after. */
export const retry = { delayMs: 1000 }
/** Tiles this close together are fetched in one request, gap included. */
const MAX_GAP_BYTES = 64 * 1024
const MAX_REQUEST_BYTES = 4 * 1024 * 1024

/** Where the area is recorded in the file's metadata. */
export const AREA_KEY = 'reperix:area'

export interface Extract {
  archive: PMTiles
  header: Header
  area: MapArea
  /** The area's tiles, in tile order, with where each is in the world map. */
  tiles: { id: number; offset: number; length: number }[]
  /** Size of the tile data, which is nearly all of the file. */
  bytes: number
}

async function forEachParallel<T>(items: readonly T[], run: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  let failed = false
  const worker = async () => {
    while (next < items.length && !failed) {
      try {
        await run(items[next++])
      } catch (err) {
        failed = true // stop the others too
        throw err
      }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: PARALLEL }, worker))
  const problem = results.find(r => r.status === 'rejected')
  if (problem) throw problem.reason
}

/** Tries again after a dropped connection, unless cancelled. */
async function retrying<T>(signal: AbortSignal, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted()
    try {
      return await run(AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]))
    } catch (err) {
      if (signal.aborted || attempt === ATTEMPTS) throw err
      await new Promise(resolve => setTimeout(resolve, retry.delayMs * 2 ** (attempt - 1)))
    }
  }
}

/** Ids of every tile touching the area, at every zoom up to `maxZoom`, in order. */
export function tileIds(area: MapArea, maxZoom: number): number[] {
  const [west, south, east, north] = areaBounds(area)
  const ids: number[] = []
  for (let z = 0; z <= maxZoom; z++) {
    const n = 2 ** z
    const column = (lng: number) => Math.min(Math.floor(((lng + 180) / 360) * n), n - 1)
    const row = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n)
    const first = column(west)
    // Across the date line, columns carry on from the last back to the first.
    const columns = west <= east ? column(east) - first + 1 : Math.min(column(east) + n - first + 1, n)
    for (let i = 0; i < columns; i++) {
      for (let y = row(north); y <= row(south); y++) ids.push(zxyToTileId(z, (first + i) % n, y))
    }
  }
  return ids.sort((a, b) => a - b)
}

/** Finds an area's tiles in the world map, without fetching them. */
export async function planExtract(archive: PMTiles, area: MapArea, signal: AbortSignal): Promise<Extract> {
  const header = await retrying(signal, () => archive.getHeader())
  const tiles: Extract['tiles'] = []

  async function look(ids: readonly number[], offset: number, length: number): Promise<void> {
    const directory = await retrying(signal, s => archive.cache.getDirectory(archive.source, offset, length, header, s))
    const leaves = new Map<Entry, number[]>()
    for (const id of ids) {
      const entry = findTile(directory, id)
      if (!entry) continue
      if (entry.runLength > 0) tiles.push({ id, offset: entry.offset, length: entry.length })
      else if (leaves.has(entry)) leaves.get(entry)!.push(id)
      else leaves.set(entry, [id])
    }
    await forEachParallel([...leaves], ([leaf, inLeaf]) => look(inLeaf, header.leafDirectoryOffset + leaf.offset, leaf.length))
  }
  await look(tileIds(area, header.maxZoom), header.rootDirectoryOffset, header.rootDirectoryLength)

  tiles.sort((a, b) => a.id - b.id)
  // Identical tiles, such as open sea, are stored once.
  const sizes = new Map(tiles.map(t => [t.offset, t.length]))
  return { archive, header, area, tiles, bytes: [...sizes.values()].reduce((a, b) => a + b, 0) }
}

function writeVarint(out: number[], n: number): void {
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128)
  out.push(n)
}

function directoryBytes(entries: readonly Entry[]): Buffer {
  const out: number[] = []
  writeVarint(out, entries.length)
  entries.forEach((e, i) => writeVarint(out, e.tileId - (i > 0 ? entries[i - 1].tileId : 0)))
  entries.forEach(e => writeVarint(out, e.runLength))
  entries.forEach(e => writeVarint(out, e.length))
  entries.forEach((e, i) => {
    const follows = i > 0 && e.offset === entries[i - 1].offset + entries[i - 1].length
    writeVarint(out, follows ? 0 : e.offset + 1)
  })
  return gzipSync(Buffer.from(out))
}

function directories(entries: readonly Entry[]): { root: Buffer; leaves: Buffer } {
  const single = directoryBytes(entries)
  if (single.length <= FIRST_READ_BYTES - HEADER_BYTES) return { root: single, leaves: Buffer.alloc(0) }
  const leaves: Buffer[] = []
  const pointers: Entry[] = []
  let offset = 0
  for (let i = 0; i < entries.length; i += LEAF_ENTRIES) {
    const leaf = directoryBytes(entries.slice(i, i + LEAF_ENTRIES))
    pointers.push({ tileId: entries[i].tileId, offset, length: leaf.length, runLength: 0 })
    leaves.push(leaf)
    offset += leaf.length
  }
  return { root: directoryBytes(pointers), leaves: Buffer.concat(leaves) }
}

/** Fetches a planned area into a new file at `path`. */
export async function writeExtract(
  { archive, header, area, tiles, bytes }: Extract,
  path: string,
  signal: AbortSignal,
  onProgress: (bytesDone: number) => void,
): Promise<void> {
  const metadata = (await retrying(signal, () => archive.getMetadata())) as object

  /** Each different tile: where it is in the world map, and where it goes in the new file. */
  const copies = new Map<number, { from: number; to: number; length: number }>()
  const entries: Entry[] = []
  let end = 0
  for (const { id, offset, length } of tiles) {
    let copy = copies.get(offset)
    if (!copy) {
      copy = { from: offset, to: end, length }
      copies.set(offset, copy)
      end += length
    }
    const last = entries.at(-1)
    if (last && last.offset === copy.to && last.tileId + last.runLength === id) last.runLength++
    else entries.push({ tileId: id, offset: copy.to, length, runLength: 1 })
  }

  const { root, leaves } = directories(entries)
  const info = gzipSync(JSON.stringify({ ...metadata, [AREA_KEY]: area }))
  const infoAt = HEADER_BYTES + root.length
  const leavesAt = infoAt + info.length
  const tilesAt = leavesAt + leaves.length

  const head = Buffer.alloc(HEADER_BYTES)
  head.write('PMTiles')
  head[7] = 3
  ;[
    HEADER_BYTES, root.length, infoAt, info.length, leavesAt, leaves.length, tilesAt, bytes,
    tiles.length, entries.length, copies.size,
  ].forEach((n, i) => head.writeBigUInt64LE(BigInt(n), 8 + i * 8))
  head.set([1, Compression.Gzip, header.tileCompression, header.tileType, 0, header.maxZoom], 96)
  const [west, south, east, north] = areaBounds(area)
  ;[west, south, east, north].forEach((deg, i) => head.writeInt32LE(Math.round(deg * 1e7), 102 + i * 4))
  head[118] = Math.min(10, header.maxZoom)
  ;[area.lng, area.lat].forEach((deg, i) => head.writeInt32LE(Math.round(deg * 1e7), 119 + i * 4))

  /** Parts of the file to fetch, and the pieces of each to keep. Tiles that stay side by side are one piece. */
  const requests: { from: number; length: number; pieces: { from: number; to: number; length: number }[] }[] = []
  for (const copy of [...copies.values()].sort((a, b) => a.from - b.from)) {
    const last = requests.at(-1)
    const length = last ? copy.from + copy.length - last.from : 0
    if (last && copy.from - (last.from + last.length) <= MAX_GAP_BYTES && length <= MAX_REQUEST_BYTES) {
      const piece = last.pieces.at(-1)!
      if (copy.from === piece.from + piece.length && copy.to === piece.to + piece.length) piece.length += copy.length
      else last.pieces.push({ ...copy })
      last.length = length
    } else {
      requests.push({ from: copy.from, length: copy.length, pieces: [{ ...copy }] })
    }
  }

  const file = await open(path, 'w')
  try {
    await file.write(Buffer.concat([head, root, info, leaves]), 0, null, 0)
    let done = 0
    await forEachParallel(requests, async request => {
      const data = await retrying(signal, async s => {
        const res = await archive.source.getBytes(header.tileDataOffset + request.from, request.length, s, header.etag)
        if (res.data.byteLength !== request.length) throw new Error('The map server sent an incomplete reply')
        return new Uint8Array(res.data)
      })
      for (const { from, to, length } of request.pieces) {
        await file.write(data, from - request.from, length, tilesAt + to)
        done += length
      }
      onProgress(done)
    })
    await file.sync()
  } finally {
    await file.close()
  }
}
