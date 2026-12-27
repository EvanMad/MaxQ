import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { moveUserData } from './userData'

describe('moveUserData', () => {
  let dir: string
  let from: string
  let to: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'user-data-'))
    from = join(dir, 'old')
    to = join(dir, 'new')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const make = (folder: string, text: string) => {
    mkdirSync(join(folder, 'recordings'), { recursive: true })
    writeFileSync(join(folder, 'recordings', 'a.rpd'), text)
  }
  const recording = (folder: string) => readFileSync(join(folder, 'recordings', 'a.rpd'), 'utf8')

  it('moves everything in the old folder', () => {
    make(from, 'old')
    expect(moveUserData(from, to)).toBe(to)
    expect(recording(to)).toBe('old')
    expect(existsSync(from)).toBe(false)
  })

  it('moves it over the empty folder Electron makes', () => {
    make(from, 'old')
    mkdirSync(to)
    expect(moveUserData(from, to)).toBe(to)
    expect(recording(to)).toBe('old')
  })

  it('never replaces a new folder, and leaves the old one', () => {
    make(from, 'old')
    make(to, 'new')
    expect(moveUserData(from, to)).toBe(to)
    expect([recording(from), recording(to)]).toEqual(['old', 'new'])
  })

  it('makes nothing on a first start', () => {
    expect(moveUserData(from, to)).toBe(to)
    expect(existsSync(to)).toBe(false)
  })

  it('keeps using the old folder if it cannot be moved', () => {
    make(from, 'old')
    expect(moveUserData(from, join(dir, 'missing', 'new'))).toBe(from)
    expect(recording(from)).toBe('old')
  })
})
