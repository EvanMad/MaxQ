import { useId } from 'react'

/**
 * A per-instance id safe to use in SVG `url(#id)` references, so two charts
 * on screen never share a gradient or clip path. React's own ids contain
 * characters those references do not accept.
 */
export function useSvgId(): string {
  return 'svg' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
}
