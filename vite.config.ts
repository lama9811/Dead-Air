import { defineConfig } from 'vitest/config';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'node:path';

// Phones only allow the microphone over https, so the dev server uses a self-signed cert.
// GitHub Pages serves the app from /<repo-name>/; relative base works for both.
export default defineConfig({
  base: process.env.BASE ?? './',
  plugins: [
    // NO_SSL=1 serves plain http on localhost (still a secure context) for automated browser checks.
    ...(process.env.NO_SSL ? [] : [basicSsl()]),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Dead Air',
        short_name: 'Dead Air',
        description: 'Emergency messages over dial-up modem sound. When the towers fall, sound still travels.',
        theme_color: '#030a05',
        background_color: '#030a05',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // ggwave inlines its WebAssembly into the JS bundle.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  optimizeDeps: { include: ['ggwave'] },
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), proof: resolve(__dirname, 'proof.html') },
    },
  },
  test: { include: ['test/**/*.test.ts'] },
});
