import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react()],
    // Inlined fonts would be data: URLs, which the page's CSP blocks.
    build: { assetsInlineLimit: 0 }
  }
})
