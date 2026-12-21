import { protocol } from 'electron'
import type { MapLibrary } from './MapLibrary'
import type { OnlineMap } from './onlineMap'

/**
 * `map://tiles/{z}/{x}/{y}.mvt`, the map view's vector tiles: from the saved
 * maps first, then the online map.
 */
const SCHEME = 'map'

const TILE_RE = /^\/(\d{1,2})\/(\d+)\/(\d+)\.mvt$/

/** Not kept by Chromium, so importing or deleting a map shows at once. */
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }

const reply = (status: number, body: BodyInit | null = null) => new Response(body, { status, headers: HEADERS })

/** Call before the app is ready. */
export function registerMapScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: true } },
  ])
}

/** Call once the app is ready. */
export function handleMapRequests(saved: MapLibrary, online: OnlineMap): void {
  protocol.handle(SCHEME, async request => {
    const { host, pathname } = new URL(request.url)
    const tile = host === 'tiles' ? TILE_RE.exec(pathname) : null
    if (!tile) return reply(400)
    const [z, x, y] = tile.slice(1).map(Number)
    try {
      const data = (await saved.tile(z, x, y)) ?? (await online.tile(z, x, y))
      return data ? reply(200, data) : reply(204)
    } catch {
      return reply(503) // offline, and never seen
    }
  })
}
