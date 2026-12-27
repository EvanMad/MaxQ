import { useSyncExternalStore } from 'react'

/** A value shared by every page, kept outside React so it outlives them. */
export interface Store<T> {
  get(): T
  /** Replaces the value, never mutate it: components compare by reference. */
  set(next: T): void
  /** Changes some of an object's properties. */
  patch(changes: Partial<T>): void
  /** Hook: what `select` picks, rendering again when that changes. It must not make a new object each time. */
  use<S>(select: (value: T) => S): S
  subscribe(listener: () => void): () => void
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial
  const listeners = new Set<() => void>()
  const store: Store<T> = {
    get: () => value,
    set(next) {
      value = next
      listeners.forEach(l => l())
    },
    patch: changes => store.set({ ...value, ...changes }),
    use: select => useSyncExternalStore(store.subscribe, () => select(value)),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return store
}
