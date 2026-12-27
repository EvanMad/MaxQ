import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'

const shared = { '@shared': resolve('src/shared') }

/**
 * What the built page may load: its own files and `map://` tiles. The map's worker is
 * inlined as a data: URL, and React and MapLibre set styles inline. Not in development,
 * where Vite needs inline scripts and its own connection.
 */
const CONTENT_POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "worker-src 'self' data: blob:",
  "connect-src 'self' data: blob: map:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_POLICY }, injectTo: 'head-prepend' },
  ],
}

export default defineConfig({
  main: {
    resolve: { alias: shared },
    plugins: [externalizeDepsPlugin()],
  },
  preload: {
    resolve: { alias: shared },
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    resolve: {
      alias: {
        ...shared,
        '@': resolve('src/renderer/src'),
      },
    },
    plugins: [react(), tailwindcss(), contentPolicy],
  },
})
