import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    // The glass library is lazy-loaded by its own routes; the rest of the
    // vendor stack rides in one long-lived cacheable chunk. Two initial
    // requests beat a dozen on a cold load, and the app chunk stays tiny.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('simple-liquid-glass')) return 'glass'
          return 'vendor'
        },
      },
    },
  },
})
