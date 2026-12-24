import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ shell: {} }))
const { isReload, isWebLink } = await import('./lockdown')

describe('isWebLink', () => {
  it('is only true of https', () => {
    expect(isWebLink('https://www.openstreetmap.org/copyright')).toBe(true)
    for (const url of ['http://example.com', 'file:///etc/hosts', 'smb://server/share', 'javascript:alert(1)', 'nonsense', '']) {
      expect(isWebLink(url)).toBe(false)
    }
  })
})

describe('isReload', () => {
  it('allows the page itself, and nothing else', () => {
    const app = 'file:///app/out/renderer/index.html'
    expect(isReload(app, app)).toBe(true)
    expect(isReload(app, `${app}#top`)).toBe(true)
    expect(isReload(app, 'file:///app/out/renderer/index.html.rpd')).toBe(false)
    expect(isReload('', '')).toBe(false)
  })
})
