import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer'
import { VitePWA } from 'vite-plugin-pwa'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { legalCheckPlugin } from './scripts/vite/legalCheckPlugin.ts'
import tailwindcss from '@tailwindcss/vite'

// Build identifier — short Vercel commit SHA in production, timestamp marker locally.
// Injected at build time via `define` and consumed by Sentry release-tag + boot-context telemetry.
function resolveBuildHash(): string {
  const vercelSha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (vercelSha && vercelSha.length >= 8) {
    return vercelSha.slice(0, 8);
  }
  return `local-${Date.now().toString(36)}`;
}

const BUILD_HASH = resolveBuildHash();

// Pakete, die nur die PDF-Erzeugung braucht, landen im Chunk `pdf-vendor` (@PW-001, @PW-004): jsPDF (bis zum Umstieg), PDFKit
// und dessen Abhängigkeiten (fontkit samt Hilfspaketen, Deflate, Verschlüsselung). Kein anderer Code nutzt sie.
const PDF_VENDOR_PACKAGES = [
  'jspdf', 'pdfkit/', 'fontkit/', 'restructure/', 'unicode-properties/', 'unicode-trie/', 'dfa/', 'linebreak/', 'png-js/',
  'fflate/', '@noble/ciphers/', '@noble/hashes/',
];

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  define: {
    __BUILD_HASH__: JSON.stringify(BUILD_HASH),
  },
  resolve: {
    alias: [
      // fontkit liest damit WOFF2; wir betten TrueType ein. Der Stub spart rund 60 KB gzip im PDF-Chunk (Plan PDFKit-Umstieg, A6).
      { find: 'brotli/decompress.js', replacement: fileURLToPath(new URL('./src/lib/pdf/surface/brotliStub.ts', import.meta.url)) },
    ],
  },
  plugins: [
    react(),
    // Tailwind 4 (@GS-001): eigene Verkleinerung aus. Das Vite-Plugin beachtet build.cssTarget nicht und
    // übersetzt mit festen, jüngeren Zielen (Chrome 111); Verkleinern und Herunterübersetzen macht allein Vite.
    tailwindcss({ optimize: false }),
    // @RE-004: Betreiberangaben vollständig? Warnung; mit LEGAL_REQUIRE_COMPLETE=1 (Produktions-Build) bricht der Bau ab
    legalCheckPlugin(),
    // PWA Plugin - Enables offline functionality
    VitePWA({
      // 'prompt' gives our swRegistration.setupSwAutoReload control over the
      // update flow (toast + hard reload). 'autoUpdate' silently installs the
      // new SW but never reloads the open tab, which leaves users on the
      // stale precached bundle — root cause of the 2026-05-24 login-bug.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'icons/*.svg'],
      manifest: {
        name: 'Hallenfußball Turnier-Manager',
        short_name: 'Turnier',
        description: 'Turnier-Management für Hallenfußball - Spielpläne, Live-Ergebnisse und mehr',
        theme_color: '#00e676',
        background_color: '#1a1a2e',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
          },
          {
            src: '/icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
          },
          {
            src: '/icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'maskable',
          },
        ],
        categories: ['sports', 'utilities'],
        lang: 'de',
      },
      workbox: {
        // Keine Quellkarten für den Service Worker (sie entstehen nach dem Bundle, das Sentry-Plugin erreicht sie nicht). hf-aiq
        sourcemap: false,
        // Clean up outdated caches from previous builds
        // This prevents "Importing a module script failed" errors when old chunks are requested
        cleanupOutdatedCaches: true,
        // Cache all static assets. Die Hupen gehören dazu (@HT-033 Zeile 11: Laptop ohne Netz, der Cockpit-Ton tönt auch
        // nach einem Neuladen); `scripts/check-sw-precache.mjs` hält das am Build fest.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}', 'sounds/*.mp3'],
        // Runtime caching for external resources
        runtimeCaching: [
          {
            // Cache Supabase API responses for public views
            // NetworkFirst: Try network, fall back to cache for offline support
            urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60, // 1 hour cache for API responses
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
              networkTimeoutSeconds: 10, // Fall back to cache after 10s timeout
            },
          },
          {
            // Cache Supabase Auth API (for session validation)
            urlPattern: /^https:\/\/.*\.supabase\.co\/auth\/v1\/.*/i,
            handler: 'NetworkOnly', // Auth should always be fresh
            options: {
              cacheName: 'supabase-auth-cache',
            },
          },
        ],
        // prompt-Flow (registerType oben): Der neue SW WARTET, bis
        // swRegistration.setupSwAutoReload nach Toast updateSW(true) ruft
        // (SKIP_WAITING-Signal). skipWaiting:true würde onNeedRefresh nie
        // feuern lassen und Clients still auf gemischte Bundles kippen.
        skipWaiting: false,
        clientsClaim: true,
      },
      // Development options
      devOptions: {
        enabled: false, // Enable in dev with: enabled: true
      },
    }),
    // Bundle analyzer - generates stats.html after build
    visualizer({
      filename: 'dist/stats.html',
      open: false, // Set to true to auto-open after build
      gzipSize: true,
      brotliSize: true,
    }),
    // Sentry: Quellkarten werden im Production-Build immer aus dist entfernt (delete: true gilt laut Plugin 11 auch
    // ohne Token und ohne Upload). Mit Token werden sie vorher hochgeladen. hf-aiq
    mode === 'production'
      ? sentryVitePlugin({
          org: 'stiegler-is',
          project: 'javascript-react',
          authToken: process.env.SENTRY_AUTH_TOKEN,
          sourcemaps: {
            delete: true,
          },
          telemetry: false,
        })
      : null,
  ].filter(Boolean),
  server: {
    port: 3000,
    open: true
  },
  build: {
    outDir: 'dist',
    // Bauziel (@GS-001): die Monitor-Seiten laufen auf dem Hallen-PC mit Chrome 109. Gilt für JS und CSS aller Seiten.
    // Ein Test (src/test/__tests__/buildZiel.test.ts) hält es fest; ein Paketupdate verschiebt es nicht.
    target: ['chrome109', 'edge109', 'firefox128', 'safari16.4', 'ios16.4'],
    cssTarget: ['chrome109', 'edge109', 'firefox128', 'safari16.4', 'ios16.4'],
    sourcemap: true,
    chunkSizeWarningLimit: 600, // Erhöht von 500KB auf 600KB
    rolldownOptions: {
      output: {
        // Vite 8 / Rolldown: `codeSplitting.groups` ersetzt das veraltete `manualChunks`
        // (gleiche Funktion, gleiche Chunk-Namen).
        codeSplitting: {
          groups: [
            // Vites Preload-Helfer (`import()` mit Vorladen) braucht jeder Chunk. Lägen er in `pdf-vendor` (als Abhängigkeit
            // von jsPDF mitgezogen), zöge schon der Einstieg den ganzen PDF-Block (Review PR #723, @PW-004): eigener Chunk,
            // höhere Priorität, damit die PDF-Gruppe ihn nicht einsammelt.
            { name: 'preload-helper', test: /vite[\\/]preload-helper/, priority: 10 },
            {
              name: (id) => {
                if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
                  return 'react-vendor';
                }
                if (PDF_VENDOR_PACKAGES.some((name) => id.includes(`node_modules/${name}`))) {
                  return 'pdf-vendor';
                }
                return null;
              },
            },
          ],
        },
      },
    },
  },
}))
