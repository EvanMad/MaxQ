import { PMTiles, ResolvedValueCache } from 'pmtiles'
import type { MapDownload, MapDownloadResult, MapMeasureResult } from '@shared/ipc'
import type { MapArea } from '@shared/mapArea'
import { planExtract, writeExtract, type Extract } from './extract'
import type { MapLibrary } from './MapLibrary'
import { worldMapUrl } from './worldMap'

/** How often progress is reported. */
const REPORT_MS = 200

/** This cache forgets failed reads, so they can be tried again. */
const openWorldMap = async () => new PMTiles(await worldMapUrl(), new ResolvedValueCache())

function explain(err: unknown): string {
  const { name, message, code } = err as Error & { code?: string }
  if (code === 'ENOSPC') return 'Not enough disk space'
  if (name === 'TimeoutError' || message === 'fetch failed') return "Couldn't reach the map server"
  return message
}

const sameArea = (a: MapArea, b: MapArea) => a.lat === b.lat && a.lng === b.lng && a.radiusKm === b.radiusKm

/** Downloads areas of the world map into the library, one at a time. */
export class MapDownloads {
  private current: MapDownload = { status: 'idle' }
  private cancelling: AbortController | null = null
  /** The last area measured, so downloading it doesn't look everything up again. */
  private measured: Extract | null = null

  constructor(
    private readonly library: MapLibrary,
    private readonly onState: (state: MapDownload) => void,
    private readonly openMap: () => Promise<PMTiles> = openWorldMap,
  ) {}

  get state(): MapDownload {
    return this.current
  }

  private report(state: MapDownload): void {
    this.current = state
    this.onState(state)
  }

  private async plan(area: MapArea, signal: AbortSignal): Promise<Extract> {
    if (!this.measured || !sameArea(this.measured.area, area)) {
      this.measured = await planExtract(await this.openMap(), area, signal)
    }
    return this.measured
  }

  /** How big an area would be to download. */
  async measure(area: MapArea): Promise<MapMeasureResult> {
    try {
      return { ok: true, bytes: (await this.plan(area, new AbortController().signal)).bytes }
    } catch (err) {
      return { ok: false, error: explain(err) }
    }
  }

  /** Starts a download, which then reports its progress and how it ended. */
  start(name: string, area: MapArea): MapDownloadResult {
    if (this.current.status === 'running') return { ok: false, error: 'A map is already downloading' }
    void this.run(name, area)
    return { ok: true }
  }

  cancel(): void {
    this.cancelling?.abort()
  }

  /** Resolves once the download has ended, however it ended. */
  async run(name: string, area: MapArea): Promise<void> {
    const cancelling = new AbortController()
    const { signal } = cancelling
    this.cancelling = cancelling
    this.report({ status: 'running', name, bytesDone: 0, bytesTotal: null })
    try {
      const plan = await this.plan(area, signal)
      const progress = (bytesDone: number) => this.report({ status: 'running', name, bytesDone, bytesTotal: plan.bytes })
      progress(0)
      let reported = Date.now()
      const file = await this.library.add(name, path =>
        writeExtract(plan, path, signal, done => {
          if (Date.now() - reported < REPORT_MS) return
          reported = Date.now()
          progress(done)
        }),
      )
      this.report({ status: 'done', file })
    } catch (err) {
      if (signal.aborted) {
        this.report({ status: 'idle' })
        return
      }
      this.measured = null // the world map may have been replaced since
      this.report({ status: 'failed', name, error: explain(err) })
    }
  }
}
