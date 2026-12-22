type Point = readonly [ms: number, altitude: number]

/**
 * An SVG path of altitude over a stretch of a recording, in a 1000 x 100 box.
 * It breaks wherever packets were lost, rather than draw what wasn't received.
 */
export function altitudePath(points: readonly Point[], gapMs: number, [fromMs, toMs]: readonly [number, number], [low, high]: readonly [number, number]): string {
  const x = (ms: number) => (((ms - fromMs) / Math.max(1, toMs - fromMs)) * 1000).toFixed(1)
  const y = (alt: number) => (100 - ((alt - low) / Math.max(1, high - low)) * 100).toFixed(1)
  let path = ''
  let prev: number | null = null
  for (const [ms, alt] of points) {
    if (ms < fromMs || ms > toMs) continue
    // A point on its own needs a line of no length, to show as a dot.
    path += prev !== null && ms - prev <= gapMs ? `L${x(ms)} ${y(alt)}` : `M${x(ms)} ${y(alt)}h0`
    prev = ms
  }
  return path
}
