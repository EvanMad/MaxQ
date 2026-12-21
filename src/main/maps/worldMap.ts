/**
 * The world map: one Protomaps file covering everywhere, on any storage that
 * serves parts of a file. No server is needed: the file has its own index, and
 * only the parts wanted are fetched.
 *
 * Set this to our own copy before release. While it is null, the newest build on
 * Protomaps' server is used, which is for development only: they ask apps not
 * to rely on it, and each build is deleted after about a week.
 * https://docs.protomaps.com/basemaps/downloads
 */
const WORLD_MAP_URL: string | null = null

const PROTOMAPS_BUILDS = 'https://build.protomaps.com'
const DAY_MS = 86_400_000
export const TIMEOUT_MS = 15_000

export async function worldMapUrl(): Promise<string> {
  if (WORLD_MAP_URL) return WORLD_MAP_URL
  for (let daysAgo = 0; daysAgo < 7; daysAgo++) {
    const date = new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10).replaceAll('-', '')
    const url = `${PROTOMAPS_BUILDS}/${date}.pmtiles`
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.ok) return url
  }
  throw new Error('No recent Protomaps build found')
}
