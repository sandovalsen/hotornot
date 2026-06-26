import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// On GitHub Pages a project site is served under /<repo>/, so the CI build sets
// PAGES_BASE (e.g. "/Hotornot/"). Locally it's unset and we serve from root.
const base = process.env.PAGES_BASE || '/'

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Hotornot — find your temperature',
        short_name: 'Hotornot',
        description:
          'Set a temperature range and find nearby areas to drive to that match it.',
        theme_color: '#1f6feb',
        background_color: '#ffffff',
        display: 'standalone',
        // Relative so it resolves correctly under a /<repo>/ base path.
        start_url: '.',
      },
      workbox: {
        // App shell + bundled places dataset are precached for offline launch;
        // live weather always needs connectivity.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
        // The European places asset is ~2.4MB, above workbox's 2MB default.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
})
