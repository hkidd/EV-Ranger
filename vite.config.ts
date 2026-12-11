import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true } }
  },
  preview: { host: '127.0.0.1', port: 4174, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        // Separate large dependencies into their own chunks for better caching
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('mapbox-gl')) {
              return 'mapbox'
            }
            if (id.includes('react-dom') || id.includes('react/')) {
              return 'react-vendor'
            }
            if (
              id.includes('zustand') ||
              id.includes('@tanstack/react-query')
            ) {
              return 'state-vendor'
            }
          }
        }
      }
    }
  }
})
