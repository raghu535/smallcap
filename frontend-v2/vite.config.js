import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 9100,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:9180',
      '/upload': {
        target: 'http://localhost:9180',
        bypass(req) {
          if (req.headers.accept && req.headers.accept.includes('text/html')) return req.url
        },
      },
      '/day-trades': {
        target: 'http://localhost:9180',
        bypass(req) {
          if (req.headers.accept && req.headers.accept.includes('text/html')) return req.url
        },
      },
      '/swing-trades': {
        target: 'http://localhost:9180',
        bypass(req) {
          if (req.headers.accept && req.headers.accept.includes('text/html')) return req.url
        },
      },
      '/etrade': {
        target: 'http://localhost:9180',
        bypass(req) {
          if (req.headers.accept && req.headers.accept.includes('text/html')) return req.url
        },
      },
      '/symbol': {
        target: 'http://localhost:9180',
        bypass(req) {
          if (req.headers.accept && req.headers.accept.includes('text/html')) return req.url
        },
      },
      '/whale-tape': {
        target: 'http://localhost:9180',
        bypass(req) {
          if (req.headers.accept && req.headers.accept.includes('text/html')) return req.url
        },
      },
      '/health': 'http://localhost:9180',
    },
  },
})
