import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Relative Pfade: Die App läuft so unter jeder Adresse, auch in einem Unterordner bei GitHub Pages.
  base: './',
  plugins: [
    react(),
    VitePWA({
      // Neue Versionen werden beim nächsten Öffnen mit Netz von selbst übernommen.
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Training',
        short_name: 'Training',
        description: 'Persönliches Trainingstagebuch',
        lang: 'de',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        background_color: '#F8EFE6',
        theme_color: '#F8EFE6',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Alles, was die App zum Laufen braucht, wird für den Offline-Betrieb aufs Gerät gelegt.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff,woff2,bin,m4a}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
})
