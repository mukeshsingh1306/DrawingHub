import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    viteStaticCopy({
      targets: [
        { src: 'node_modules/@mlightcad/cad-simple-viewer/dist/mtext-renderer-worker.js', dest: 'cad-assets', rename: { stripBase: true } },
        { src: 'node_modules/@mlightcad/libredwg-converter/dist/libredwg-parser-worker.js', dest: 'cad-assets', rename: { stripBase: true } },
        { src: 'node_modules/@mlightcad/libredwg-converter/dist/libredwg-web.wasm', dest: 'cad-assets', rename: { stripBase: true } },
        { src: 'node_modules/@mlightcad/libredwg-converter/LICENSE', dest: 'cad-assets', rename: { stripBase: true, name: 'LICENSE-GPL-3.0.txt' } },
      ],
    }),
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
})
