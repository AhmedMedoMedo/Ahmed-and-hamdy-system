import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function hasaballahHtmlPlugin(): Plugin {
  return {
    name: 'hasaballah-html-branding',
    transformIndexHtml(html) {
      return html
        .replace('<html lang="ar" dir="rtl">', '<html lang="ar" dir="rtl" class="dark" data-pwa-variant="hasaballah">')
        .replace(
          /<meta name="apple-mobile-web-app-title" content="[^"]*">/,
          '<meta name="apple-mobile-web-app-title" content="حسب الله">'
        )
        .replace(
          /<title>[^<]*<\/title>/,
          '<title>حسب الله - إدارة الحسابات</title>'
        )
        .replace(
          /<meta property="og:title" content="[^"]*"\s*\/>/,
          '<meta property="og:title" content="حسب الله - إدارة الحسابات" />'
        );
    },
  };
}

export default defineConfig(({ mode }) => {
  const isHasaballah = mode === 'hasaballah';
  const rawBase = isHasaballah ? process.env.VITE_HASABALLAH_BASE || './' : './';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const outDir = isHasaballah ? process.env.VITE_HASABALLAH_OUTDIR || 'dist/hasaballah' : 'dist';

  return {
    base: normalizedBase,
    publicDir: isHasaballah ? 'public-hasaballah' : 'public',
    define: isHasaballah
      ? { 'import.meta.env.VITE_APP_VARIANT': JSON.stringify('hasaballah') }
      : { 'import.meta.env.VITE_APP_VARIANT': JSON.stringify('main') },
    build: {
      outDir,
      emptyOutDir: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(isHasaballah ? [hasaballahHtmlPlugin()] : []),
      VitePWA(
        isHasaballah
          ? {
              registerType: 'autoUpdate',
              manifestFilename: 'manifest.json',
              injectRegister: false,
              scope: normalizedBase,
              includeAssets: [
                'apple-touch-icon.png',
                'pwa-192x192.png',
                'pwa-512x512.png',
                'tenant-sw.js',
              ],
              devOptions: { enabled: false },
              workbox: {
                cacheId: 'hasaballah-pwa-v1',
                importScripts: ['tenant-sw.js'],
                maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,ttf}'],
                globIgnores: ['**/tenant-pwa/**'],
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                skipWaiting: true,
                navigateFallback: 'index.html',
                navigateFallbackDenylist: [/^\/api\//, /\/tenant-pwa\//],
                runtimeCaching: [
                  {
                    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'hasaballah-google-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'hasaballah-gstatic-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                ],
              },
              manifest: {
                id: `${normalizedBase}?app=hasaballah`,
                name: 'حسب الله - إدارة الحسابات',
                short_name: 'حسب الله',
                description:
                  'نسخة حسب الله لإدارة الحسابات والمعاملات المالية والقيود مع العمل بدون إنترنت والمزامنة السحابية.',
                display: 'standalone',
                orientation: 'portrait',
                start_url: normalizedBase,
                scope: normalizedBase,
                theme_color: '#0f172a',
                background_color: '#0f172a',
                dir: 'rtl',
                lang: 'ar',
                icons: [
                  {
                    src: 'pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any maskable',
                  },
                  {
                    src: 'pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any maskable',
                  },
                ],
              },
            }
          : {
              registerType: 'autoUpdate',
              manifestFilename: 'manifest.json',
              injectRegister: false,
              scope: './',
              includeAssets: [
                'app-icon.png',
                'apple-touch-icon.png',
                'pwa-192x192.png',
                'pwa-512x512.png',
                'pwa-maskable-512x512.png',
                'tenant-sw.js',
              ],
              devOptions: { enabled: true },
              workbox: {
                importScripts: ['tenant-sw.js'],
                maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,ttf}'],
                globIgnores: ['**/hasaballah/**', '**/tenant-pwa/**'],
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                skipWaiting: true,
                navigateFallback: 'index.html',
                navigateFallbackDenylist: [/^\/api\//, /\/hasaballah(\/|$)/, /\/tenant-pwa\//],
                runtimeCaching: [
                  {
                    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'google-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'gstatic-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                ],
              },
              manifest: {
                id: './?app=ahmed-and-hamdy',
                name: 'Ahmed And Hamdy - إدارة الحسابات',
                short_name: 'Ahmed&Hamdy',
                description:
                  'نظام متكامل لإدارة الحسابات والمعاملات المالية والقيود مع العمل بدون إنترنت والمزامنة السحابية.',
                display: 'standalone',
                orientation: 'portrait',
                start_url: './',
                scope: './',
                theme_color: '#0f172a',
                background_color: '#0f172a',
                dir: 'rtl',
                lang: 'ar',
                icons: [
                  { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                  { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                  {
                    src: 'pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
            }
      ),
    ],
    resolve: {
      alias: {
        '@': path.resolve('.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
