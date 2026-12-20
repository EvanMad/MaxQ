/// <reference types="vite/client" />
import type { GseApi } from '@shared/ipc'

declare global {
  interface Window {
    /** Exposed by src/preload/index.ts. */
    api: GseApi
  }
}
