import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'path';
import fs from 'fs';

const packageJson = JSON.parse(fs.readFileSync('./package.json', 'utf-8'));

export default defineConfig(({ mode }) => {
  const base = process.env.VITE_BASE_URL || (mode === 'gh-pages' ? '/Workout-Wise/' : '/');
  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return {
    base,
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version),
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'firebase-core': ['firebase/app', 'firebase/auth', 'firebase/storage'],
            'firebase-firestore': ['firebase/firestore'],
            'state-vendor': ['zustand'],
            'icons-vendor': ['lucide-react'],
          },
        },
      },
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'Workout Wise',
          short_name: 'Workout Wise',
          description: 'Adaptive strength training & recovery coach for experienced lifters.',
          theme_color: '#171720',
          background_color: '#171720',
          display: 'standalone',
          orientation: 'portrait',
          scope: base,
          start_url: base,
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
          maximumFileSizeToCacheInBytes: 3000000,
          navigateFallback: 'index.html',
          navigateFallbackAllowlist: [new RegExp(`^${escapedBase}`)],
          navigateFallbackDenylist: [/^\/api\//, /^\/_/, /\/[^/?]+\.[^/]+$/],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
  };
});
