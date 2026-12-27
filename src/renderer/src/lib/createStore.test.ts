import { describe, expect, it } from 'vitest'
import { createStore } from './createStore'

describe('createStore', () => {
  it('tells listeners after the value has changed, until they leave', () => {
    const store = createStore({ a: 1, b: 2 })
    const seen: unknown[] = []
    const leave = store.subscribe(() => seen.push(store.get()))
    store.patch({ b: 3 })
    store.set({ a: 0, b: 0 })
    leave()
    store.patch({ a: 9 })
    expect(seen).toEqual([{ a: 1, b: 3 }, { a: 0, b: 0 }])
    expect(store.get()).toEqual({ a: 9, b: 0 })
  })

  it('replaces the value and leaves the old one as it was', () => {
    const first = { a: 1 }
    const store = createStore(first)
    store.patch({ a: 2 })
    expect(first).toEqual({ a: 1 })
    expect(store.get()).not.toBe(first)
  })
})
