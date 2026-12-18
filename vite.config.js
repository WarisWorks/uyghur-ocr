import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pdfjsAssets from './scripts/pdfjs-assets.mjs'
import pageMeta from './scripts/page-meta.mjs'
import precacheManifest from './scripts/precache-manifest.mjs'

const root = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), pdfjsAssets(), pageMeta(), precacheManifest()],
  resolve: {
    // `@/` is the project's src/ folder, as in shadcn/ui: `@/components/ui/…`.
    alias: { '@': resolve(root, 'src') },
  },
  build: {
    rollupOptions: {
      // Two pages, each with its own HTML (title, description, canonical
      // URL) for search engines. Both run the same app, which picks the page
      // from the URL; /ocr/index.html is what /ocr serves.
      input: {
        main: resolve(root, 'index.html'),
        ocr: resolve(root, 'ocr/index.html'),
      },
    },
  },
})
