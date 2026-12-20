import { protocol } from 'electron'
import { createHash } from 'crypto'
import { dirname, join } from 'path'
import { mkdir, readFile, rename, unlink, writeFile } from 'fs/promises'

/**
 * Map tiles, served from a disk cache so the map works offline anywhere it
 * has been viewed before. Tiles not yet cached are fetched and stored.
 *
 * Tiles come from CARTO Basemaps, which needs an API key. The renderer adds
 * it to each request as `?key=` (Settings → Map), and it is passed upstream.
 */

export const TILE_SCHEME = 'tiles'

const UPSTREAM = 'https://basemaps.cartocdn.com/rastertiles/light_all'
/**
 * CARTO answers a missing or invalid key with HTTP 200 and an "API key
 * required" watermark tile whose ETag starts with "wm-" (seen, not documented).
 * Such tiles are shown but never cached, so they vanish once a key is set.
 */
const WATERMARK_ETAG_RE = /^(W\/)?"wm-/
/**
 * That watermark tile, which earlier versions of this app cached. A cached
 * copy is treated as missing, so it is fetched again with the key.
 */
const CACHED_WATERMARK = {
  bytes: 2049,
  sha256: '69be4aecf9f814ba45d585801a5aa41e79b16fc88eafec5b1954a9f06a69e6be',
}
const TILE_PATH_RE = /^\/\d{1,2}\/\d+\/\d+\.png$/
const PNG_HEADERS = { 'Content-Type': 'image/png' }
/** For watermark tiles, so Chromium never reuses one after a key is added. */
const UNCACHEABLE_PNG_HEADERS = { ...PNG_HEADERS, 'Cache-Control': 'no-store' }

type Tile = Buffer<ArrayBuffer>
interface Fetched {
  tile: Tile
  /** False for a watermark tile, which must not be kept. */
  cacheable: boolean
}

function isCachedWatermark(tile: Buffer): boolean {
  return (
    tile.length === CACHED_WATERMARK.bytes &&
    createHash('sha256').update(tile).digest('hex') === CACHED_WATERMARK.sha256
  )
}

/** Call before the app is ready. */
export function registerTileScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: TILE_SCHEME, privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: true } },
  ])
}

/** Call once the app is ready. */
export function handleTileRequests(cacheDir: string): void {
  // One upstream fetch per tile, however many requests ask for it at once.
  const inFlight = new Map<string, Promise<Fetched | null>>()

  protocol.handle(TILE_SCHEME, async request => {
    const url = new URL(request.url)
    const tilePath = url.pathname // e.g. /5/16/11.png
    const apiKey = url.searchParams.get('key') ?? ''
    if (!TILE_PATH_RE.test(tilePath)) return new Response(null, { status: 400 })

    const cacheFile = join(cacheDir, tilePath)
    const cached = await readFile(cacheFile).catch(() => null)
    if (cached) {
      if (!isCachedWatermark(cached)) return new Response(cached, { headers: PNG_HEADERS })
      await unlink(cacheFile).catch(() => {})
    }

    let pending = inFlight.get(tilePath)
    if (!pending) {
      pending = fetchAndCache(tilePath, apiKey, cacheFile).finally(() => inFlight.delete(tilePath))
      inFlight.set(tilePath, pending)
    }
    const fetched = await pending
    if (!fetched) return new Response(null, { status: 503 })
    return new Response(fetched.tile, { headers: fetched.cacheable ? PNG_HEADERS : UNCACHEABLE_PNG_HEADERS })
  })
}

async function fetchAndCache(tilePath: string, apiKey: string, cacheFile: string): Promise<Fetched | null> {
  let tile: Tile
  try {
    const query = apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''
    const res = await fetch(UPSTREAM + tilePath + query)
    if (!res.ok) return null
    tile = Buffer.from(await res.arrayBuffer())
    if (WATERMARK_ETAG_RE.test(res.headers.get('etag') ?? '')) return { tile, cacheable: false }
  } catch {
    return null // offline
  }

  // Write then rename, so a crash can never leave a half-written tile in the cache.
  try {
    await mkdir(dirname(cacheFile), { recursive: true })
    const tmp = `${cacheFile}.${process.pid}.tmp`
    await writeFile(tmp, tile)
    await rename(tmp, cacheFile)
  } catch {
    // The tile is still good even if it could not be cached.
  }
  return { tile, cacheable: true }
}
