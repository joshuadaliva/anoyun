import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // The mobile app has its files inside it already: a service worker could keep showing old ones after an update
      disable: mode === 'app',
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      manifest: {
        name: 'AnoYun',
        short_name: 'AnoYun',
        description: 'Your second brain for moments, people, and the little things you forget.',
        theme_color: '#f97316',
        background_color: '#faf7f2',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Voice note', url: '/capture?mode=voice', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Quick note', url: '/capture', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Where did I put it?', url: '/where', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Ask your memory', url: '/?mode=ask', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Did I already do it?', url: '/checks', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
        globIgnores: ['**/*cyrillic*', '**/*vietnamese*', '**/*greek*'],
        navigateFallback: '/index.html',
      },
    }),
  ],
}))
