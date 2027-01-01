import { defineConfig, devices } from '@playwright/test';
import { getLocalSupabaseStatus } from './scripts/lib/localSupabaseStatus';
import { cloudAuswahl } from './tests/e2e/cloud/cloudTeile';

// ═══════════════════════════════════════════════════════════════════════════
// C1 (Abschluss-Review, final-review.md; Ruling AG): CI_E2E_USE_PREVIEW baut per `npm run
// build` — Vite bettet VITE_SUPABASE_* dabei FEST in das Bundle ein (build-time replacement,
// keine Laufzeit-Variable). Außerhalb der CI existiert kein Mechanismus, der diese Variablen vor
// dem Build leert (die CI-Workflows tun das implizit: ein frischer Checkout hat nie eine
// `.env.local`) — ein lokaler Preview-Build würde also GENAU die echten Produktions-Zugangsdaten
// aus `.env.local` fest einbacken, und der `env`-Override des "offline"-webServer weiter unten
// (der nur den DEV-Server, nicht den fertigen Preview-Build erreicht) hätte darauf keinen
// Einfluss mehr. Harter Abbruch statt eines stillen Fallbacks — dieselbe Regel wie beim
// Guard in scripts/lib/assertLocalSupabaseTarget.ts.
//
// EINZIGE bewusste Ausnahme: `npm run test:visual`/`test:visual:update` (I1-Fix, package.json)
// setzen NEBEN `CI_E2E_USE_PREVIEW=1` explizit auch `CI=true` UND leeren `VITE_SUPABASE_URL`/
// `VITE_SUPABASE_ANON_KEY` selbst per Docker-`-e`-Flag (Vite-Priorität: eine bereits gesetzte
// Prozess-Variable schlägt jede `.env*`-Datei, siehe Kommentar beim "offline"-webServer unten) —
// dieser Container-Lauf simuliert absichtlich GENAU den CI-Ablauf (`visual.yml`), `CI=true` ist
// hier ehrlich, keine Umgehung: der Build sieht garantiert leere Werte, unabhängig davon, ob
// `.env.local` über den Bind-Mount im Container sichtbar ist.
if (process.env.CI_E2E_USE_PREVIEW && !process.env.CI) {
  throw new Error(
    'CI_E2E_USE_PREVIEW ist außerhalb der CI gesetzt. Ein lokaler `npm run build` würde ' +
      '`.env.local` (Produktions-Zugangsdaten) fest in das Preview-Bundle einbauen, siehe C1 ' +
      '(.superpowers/sdd/2026-09-24-testumgebung/final-review.md). Für den offiziellen ' +
      'Visual-Container-Lauf: `npm run test:visual` / `npm run test:visual:update` (setzen ' +
      'CI=true + LEERE VITE_SUPABASE_* selbst, siehe package.json). Ein roher lokaler ' +
      'Preview-Build außerhalb dieser Skripte ist nicht vorgesehen.'
  );
}

// In CI with preview mode, Vite uses port 4173; otherwise dev server uses 3000
const usePreview = !!process.env.CI_E2E_USE_PREVIEW;
// eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty PORT env var should use default
const PORT = process.env.PORT || (usePreview ? '4173' : '3000');
const baseURL = `http://localhost:${PORT}`;

// ═══════════════════════════════════════════════════════════════════════════
// CLOUD-WEBSERVER (Task T3, .superpowers/sdd/2026-09-24-testumgebung/task-T3-brief.md)
// ═══════════════════════════════════════════════════════════════════════════
//
// Zweiter, unabhängiger Vite-Server auf Port 3100 GEGEN DEN LOKALEN SUPABASE-STACK (niemals
// gegen die Produktion — es gibt hier keinen Pfad zu einer Cloud-URL, nur `supabase status`
// gegen den lokalen Docker-Container dieses Repos, siehe scripts/lib/localSupabaseStatus.ts).
const CLOUD_PORT = '3100';
const cloudBaseURL = `http://localhost:${CLOUD_PORT}`;

/**
 * URL/Anon-Key des lokalen Supabase-Stacks für den `cloud`-Webserver — dieselbe Quelle wie
 * `scripts/e2e-seed.ts` (Brief: "Dieselbe Quelle wie das Seed-Skript"), keine hartkodierten
 * Werte.
 *
 * Playwright startet ALLE `webServer`-Einträge bei JEDEM Lauf, unabhängig von `--project`
 * (belegt: microsoft/playwright.dev, "Multiple web servers" — ein Array hat kein Konzept von
 * "gehört zu Projekt X"). Deshalb darf dieser Aufruf NIEMALS werfen, auch nicht wenn
 * `npm run test:e2e` (offline, von der CI erwartet) ohne laufenden lokalen Stack ausgeführt
 * wird — sonst bräche der komplette offline-Lauf. Fallback bei fehlendem Stack: leere Strings
 * (= identisch zum "kein Supabase konfiguriert"-Zustand, siehe src/lib/supabase.ts). Bewusst
 * KEIN hartkodierter "öffentlicher Standard-JWT" als Fallback (die zweite, im Brief genannte
 * Option) — der Supabase-CLI-Quellcode (Context7 /supabase/cli) zeigt, dass dieser JWT aus
 * `jwt_secret`+Claims neu signiert wird; ein von uns nachgebauter, ungeprüfter Wert wäre genau
 * die Art Annahme, die dieses Projekt explizit verbietet ("belegen, nicht annehmen"). Für echte
 * cloud-Läufe (`npm run test:e2e:cloud`) prüft `scripts/require-local-stack.sh` VOR diesem
 * Config-Load, dass ein Stack läuft — dann liefert der try-Zweig unten echte Werte.
 */
function getCloudSupabaseEnv(): { VITE_SUPABASE_URL: string; VITE_SUPABASE_ANON_KEY: string } {
  try {
    const status = getLocalSupabaseStatus();
    return { VITE_SUPABASE_URL: status.url, VITE_SUPABASE_ANON_KEY: status.anonKey };
  } catch {
    return { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' };
  }
}

// Network Throttling Presets for performance testing
export const networkProfiles = {
  'fast-4g': {
    offline: false,
    downloadThroughput: (1.5 * 1024 * 1024) / 8, // 1.5 Mbps
    uploadThroughput: (750 * 1024) / 8, // 750 Kbps
    latency: 40,
  },
  'slow-3g': {
    offline: false,
    downloadThroughput: (500 * 1024) / 8, // 500 Kbps
    uploadThroughput: (250 * 1024) / 8, // 250 Kbps
    latency: 300,
  },
  offline: {
    offline: true,
    downloadThroughput: 0,
    uploadThroughput: 0,
    latency: 0,
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// VISUAL REGRESSION (Task T5, .superpowers/sdd/2026-09-24-testumgebung/task-T5-brief.md)
// ═══════════════════════════════════════════════════════════════════════════
//
// Basisverzeichnis für die eingecheckten Referenzbilder. Per Umgebungsvariable
// überschreibbar -- so kann lokal (ohne den offiziellen Playwright-Container, siehe Ruling Y der
// Task-T5-Vorgabe) gegen ein TEMPORÄRES Verzeichnis geprüft werden, ob Selektoren/Masken/
// page.clock greifen, ohne die eingecheckten, im Container erzeugten Vorlagen mit
// Mac-gerenderten Bildern zu überschreiben. Ohne die Variable (CI, `npm run test:visual[:update]`
// im Docker-Container) zeigt es auf den eingecheckten Ordner.
const VISUAL_SNAPSHOT_ROOT = process.env.VISUAL_SNAPSHOT_DIR ?? 'tests/e2e/visual/__screenshots__';

// @TA-048: Die CI fährt die cloud-Projekte in zwei Teilen (CLOUD_TEIL), siehe tests/e2e/cloud/cloudTeile.ts.
const cloudTests = cloudAuswahl(process.env.CLOUD_TEIL, [/auth\.setup\.ts/, /__tests__\//]);

export default defineConfig({
  testDir: './tests/e2e',
  // Die cloud-Projekte (testDir: './tests/e2e/cloud', s.u.) haben ihre eigenen relativen Pfade
  // ohne "cloud"-Segment -- dieses testIgnore trifft deshalb nur die offline-Projekte (testDir
  // bleibt hier './tests/e2e', relative Pfade wie "cloud/smoke.spec.ts" matchen das Muster).
  // Ohne das würde Playwright hier auch tests/e2e/cloud/__tests__/*.test.ts (Vitest-Syntax,
  // Task T2) als Playwright-Test laden und mit "Cannot read properties of undefined (reading
  // 'config')" abstürzen (reproduziert vor dieser Änderung).
  //
  // "visual" ist hier bewusst NICHT mitausgeschlossen: die visual-*-Projekte unten setzen ihr
  // eigenes testDir/testMatch (wie die cloud-Projekte), und die bestehenden Breakpoint-/
  // Device-Projekte (mobile-sm, desktop, ...) laufen weiterhin nur gegen ihr eigenes,
  // unverändertes testDir -- ihr `testMatch` ist implizit "alles außer cloud", das schließt
  // tests/e2e/visual/**/*.visual.spec.ts nicht aus. Deshalb bekommen die Breakpoint-Projekte
  // unten zusätzlich ein explizites testIgnore für den visual-Ordner (Ruling Y, Punkt 1: die
  // Visual-Specs dürfen NICHT in den bestehenden E2E-Jobs mitlaufen -- andere Fonts/kein
  // Container dort liefern andere Pixel).
  testIgnore: ['**/cloud/**', '**/visual/**', '**/auth-slow/**', '**/prod-smoke/**'],
  // Kein {platform}-Token (Ruling Y, Punkt 6): CI-Runner und der lokale Docker-Lauf sind BEIDE
  // derselbe Linux-Container (mcr.microsoft.com/playwright:v1.66.1-noble) -- ein
  // Plattform-Suffix würde hier nie zwischen zwei legitimen Quellen unterscheiden, nur
  // versehentlich verhindern, dass ein lokaler Mac-Lauf (siehe VISUAL_SNAPSHOT_ROOT oben) sich
  // als "gleich" ausgeben könnte. {projectName} bleibt nötig, weil visual-mobile/-tablet/-desktop
  // sonst denselben Dateinamen (z.B. "dashboard.png") träfen.
  snapshotPathTemplate: `${VISUAL_SNAPSHOT_ROOT}/{projectName}/{testFilePath}/{arg}{ext}`,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Use 4 parallel workers in CI for faster execution (was 1)
  workers: process.env.CI ? 4 : undefined,

  // Global timeout: 60s in CI (cold-start variance), 30s locally
  timeout: process.env.CI ? 60000 : 30000,

  reporter: [['html', { open: 'never' }], ['list']],

  use: {
    baseURL,
    // Force German locale so i18n's navigator.language detection picks 'de'.
    // Without this, CI runners report en-US and the app renders English while
    // most E2E selectors still target the German UI strings.
    locale: 'de-DE',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // Action and navigation timeouts
    actionTimeout: process.env.CI ? 15000 : 10000,
    navigationTimeout: process.env.CI ? 30000 : 15000,
    // Disable Service Worker to prevent PWA cache conflicts in E2E tests
    // This avoids "Importing a module script failed" errors from stale chunks
    serviceWorkers: 'block',
  },

  expect: {
    // Expect timeout: 10s in CI, 5s locally
    timeout: process.env.CI ? 10000 : 5000,
    // Task T5 (Visual Regression): Animationen/Caret aus (sonst flackert jeder Lauf anders),
    // siehe Ruling im Brief ("Animationen aus (animations: 'disabled')"). Kleine Toleranz gegen
    // Sub-Pixel-Antialiasing-Rauschen, das selbst im selben Container zwischen zwei Läufen
    // auftreten kann (pragmatische Ingenieurs-Entscheidung, keine Brief-Vorgabe) -- 1% der
    // Pixel einer Seite, nicht mehr. Gilt global (auch für die bestehenden Projekte), betrifft
    // aber nur `toHaveScreenshot`-Aufrufe -- bislang ausschließlich in tests/e2e/visual/*.
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.01,
    },
  },

  projects: [
    // ═══════════════════════════════════════════════════════════════
    // BREAKPOINT-BASIERT (Primary) - Zeitlos, unabhängig von Geräten
    // ═══════════════════════════════════════════════════════════════
    {
      name: 'mobile-sm',
      use: {
        viewport: { width: 360, height: 800 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      },
    },
    {
      name: 'mobile-md',
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'mobile-lg',
      use: {
        viewport: { width: 430, height: 932 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      // Cockpit Scheibe 3 (Plan Abschluss PR 2): kleinstes Handy mit 360 × 640, nur die Cockpit-Specs (@SL-061, @OB-025).
      name: 'cockpit-360x640',
      testMatch: /cockpit-(s3|laptop|endstand|fortsetzen|tasten|handy-platz|handy-waechter|tafel-masse|teamfarben|kopf-schrift)\.spec\.ts/,
      use: {
        viewport: { width: 360, height: 640 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      },
    },
    {
      // Cockpit Paket A (@SL-061, @SL-179, @SL-155): kleines Handy mit Browserleisten (390 × 664). Schlank: nur Tafel-Maß und Wächter
      // (Cockpit-Paket K5: alle Tasten ohne Scrollen, „Nächstes“ in der Tafel), damit die Prüfung in der CI läuft.
      name: 'cockpit-390x664',
      testMatch: /cockpit-(tafel-masse|handy-waechter)\.spec\.ts/,
      use: {
        viewport: { width: 390, height: 664 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      },
    },
    {
      name: 'tablet-portrait',
      use: {
        viewport: { width: 768, height: 1024 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'tablet-landscape',
      use: {
        viewport: { width: 1024, height: 768 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'desktop',
      use: {
        viewport: { width: 1280, height: 720 },
        isMobile: false,
        hasTouch: false,
      },
    },
    {
      // B-17 Fixrunde 2 (Daniel 15.10.): Desktop Safari (WebKit) nur für die Monitor-Spec (und seit T5 die Logo-Upload-Spec: SVG und
      // createImageBitmap verhalten sich in WebKit anders, @W3-030). Die übrige Suite
      // bleibt bei Chromium. Lokal vorher: `npx playwright install webkit`. Dazu @OB-095 (Verlauf: WebKit landet bei `back()` anders).
      name: 'desktop-webkit',
      testMatch: /(monitor-dauerbetrieb|cockpit-tasten|cockpit-hoehen|cockpit-kopf-schrift|turnierlogo-pdf|dialog-seitenwechsel-ob095)\.spec\.ts$/,
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1280, height: 720 },
      },
    },

    // ═══════════════════════════════════════════════════════════════
    // NETWORK THROTTLING (für Performance-Tests)
    // ═══════════════════════════════════════════════════════════════
    {
      name: 'mobile-slow-3g',
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        // Network Throttling via CDP in Tests
        launchOptions: {
          args: ['--enable-features=NetworkService'],
        },
      },
    },

    // ═══════════════════════════════════════════════════════════════
    // DEVICE-PRESETS (Secondary, für spezifische Regressionstests)
    // ═══════════════════════════════════════════════════════════════
    {
      name: 'iPhone-16',
      use: {
        ...devices['iPhone 15'], // Closest available in Playwright
        hasTouch: true,
      },
    },
    {
      name: 'Pixel-9',
      use: {
        ...devices['Pixel 7'], // Closest available in Playwright
        hasTouch: true,
      },
    },

    // ═══════════════════════════════════════════════════════════════
    // CLOUD (Task T3) — gegen den LOKALEN Supabase-Stack, Port 3100.
    // testDir zeigt exklusiv auf tests/e2e/cloud; die offline-Projekte oben ignorieren
    // diesen Ordner (siehe testIgnore auf Config-Ebene).
    // ═══════════════════════════════════════════════════════════════
    {
      name: 'cloud-setup',
      testDir: './tests/e2e/cloud',
      testMatch: /auth\.setup\.ts/,
      testIgnore: [],
      use: { baseURL: cloudBaseURL },
    },
    {
      name: 'cloud-desktop',
      testDir: './tests/e2e/cloud',
      // auth.setup.ts läuft nur im cloud-setup-Projekt; __tests__/ enthält Vitest- (nicht
      // Playwright-)Tests (registrationCodeParity.test.ts, Task T2) — ohne diesen Ausschluss
      // versucht Playwright, sie zu laden, und stürzt mit "Cannot read properties of undefined
      // (reading 'config')" ab (reproduziert).
      ...cloudTests,
      dependencies: ['cloud-setup'],
      use: {
        baseURL: cloudBaseURL,
        viewport: { width: 1280, height: 800 },
        isMobile: false,
        hasTouch: false,
      },
    },
    {
      name: 'cloud-mobile',
      testDir: './tests/e2e/cloud',
      ...cloudTests,
      dependencies: ['cloud-setup'],
      use: {
        baseURL: cloudBaseURL,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    },

    // ═══════════════════════════════════════════════════════════════
    // VISUAL REGRESSION (Task T5) — Bildvergleiche, NUR im offiziellen Playwright-Container
    // (Ruling Y). testDir zeigt exklusiv auf tests/e2e/visual; die Breakpoint-/Device-/Cloud-
    // Projekte oben schließen diesen Ordner per testIgnore aus, laufen hier also nicht mit.
    //
    // deviceScaleFactor bewusst 1 (nicht wie mobile-md/tablet-portrait 2-3): für Visual-Diffs
    // zählt Bild-zu-Bild-Stabilität zwischen zwei Container-Läufen, nicht Geräte-Realismus —
    // ein DSF>1 vervielfacht nur Pixelzahl (und damit Diff-Fläche bei Sub-Pixel-Rauschen), ohne
    // zusätzliche Aussagekraft für Layout-Regressionen. Viewport-Maße exakt wie im Brief
    // (Handy 390, Tablet 768, Desktop 1280); Höhen an die bestehenden mobile-md/tablet-portrait/
    // desktop-Projekte angelehnt.
    // ═══════════════════════════════════════════════════════════════
    {
      name: 'visual-mobile',
      testDir: './tests/e2e/visual',
      testIgnore: [],
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'visual-tablet',
      testDir: './tests/e2e/visual',
      testIgnore: [],
      use: {
        viewport: { width: 768, height: 1024 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
    },
    {
      name: 'visual-desktop',
      testDir: './tests/e2e/visual',
      testIgnore: [],
      use: {
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        isMobile: false,
        hasTouch: false,
      },
    },
  ],

  // C1 (Abschluss-Review, final-review.md; Ruling AG): BEIDE Webserver dürfen NIE einen bereits
  // laufenden Server auf ihrem Port übernehmen — vorher `reuseExistingServer: !process.env.CI`
  // (lokal also `true`): lief zufällig bereits ein `npm run dev` auf Port 3000 (Vite-Standardport,
  // `vite.config.ts:162`, der gleiche Port, den der "offline"-webServer unten fest belegt) — z.B.
  // weil Daniel gerade entwickelt und dieser Dev-Server GEGEN DIE PRODUKTION läuft
  // (`.env.local`) — übernahm Playwright diesen fremden Server kommentarlos. Der `env`-Override
  // unten (leere VITE_SUPABASE_*) greift nur beim SELBST gestarteten Prozess, nicht bei einem
  // übernommenen. `reuseExistingServer: false` (jetzt IMMER, nicht nur in der CI) plus
  // `--strictPort` (Vite/`vite preview`-CLI-Flag: beendet sich sofort, wenn der Port belegt ist,
  // statt automatisch auf den nächsten freien Port auszuweichen) erzwingen einen harten Abbruch
  // in genau diesem Fall — "Port belegt → Abbruch statt Ausweichen" (Auftrag). Gegenprobe
  // (final-fix-report.md): `npm run dev` auf Port 3000 laufen lassen, danach die Offline-Suite
  // starten — der eigene webServer-Start scheitert am belegten Port (EADDRINUSE via
  // `--strictPort`), Playwright bricht den Lauf ab, KEIN Test läuft gegen den fremden Server.
  webServer: [
    {
      // offline — fester, eigener Port 3000 (bzw. 4173 mit CI_E2E_USE_PREVIEW — beides der
      // bisherige, dokumentierte Port dieses Projekts, absichtlich UNVERÄNDERT: genau auf diesem
      // Port kollidiert ein versehentlich laufender `npm run dev` mit diesem webServer, siehe
      // Kommentar oben), NIEMALS gegen Supabase konfiguriert. In CI with CI_E2E_USE_PREVIEW, use
      // production build (faster, no Vite cold-start). Locally, use dev server for hot reload.
      name: 'offline',
      command: process.env.CI_E2E_USE_PREVIEW
        ? `npm run preview -- --port ${PORT} --strictPort`
        : `npm run dev -- --port ${PORT} --strictPort --bypass-lock`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 120000,
      // Explizit leer — auch wenn eine .env.local existiert, gewinnt diese Prozess-Variable
      // (Vite-Doku, Context7 /vitejs/vite: "environment variables that already exist when Vite
      // is executed have the highest priority and will not be overwritten by .env files").
      // Beweis dafür + dass offline dadurch nie *.supabase.co erreicht:
      // tests/e2e/flows/production-lockout.spec.ts (Task T3, Nachweis 2).
      env: {
        VITE_SUPABASE_URL: '',
        VITE_SUPABASE_ANON_KEY: '',
      },
    },
    // Vite >= 8.4 sperrt je Projekt-Wurzel/Config/Modus nur EINEN `vite`-Dev-Prozess (Lockdatei in
    // `node_modules/.vite/lock`, Doku "Process locks"); der zweite beendet sich mit "Found another
    // Vite dev process". Offline (3000) und cloud (3100) sind hier ABSICHTLICH zwei Dev-Server
    // derselben Wurzel mit verschiedener Umgebung -- deshalb `--bypass-lock` an beiden. Der Schutz vor
    // fremden Servern bleibt `--strictPort` + `reuseExistingServer: false`.
    // cloud (Task T3) — fester, eigener Port 3100, gegen den LOKALEN Supabase-Stack (nie
    // Produktion, siehe getCloudSupabaseEnv() oben). `--strictPort` aus demselben Grund wie
    // beim offline-Server oben (kein stilles Ausweichen auf einen anderen Port).
    // E2E_OHNE_CLOUD_SERVER=1 (Vor-Push-Prüfung, scripts/vor-push/vor-push.mjs, @TA-020): nur die
    // Projekte ohne Datenbank laufen; ohne diesen Schalter belegte jeder Lauf Port 3100 und
    // kollidierte mit parallelen Läufen anderer Arbeitskopien.
    ...(process.env.E2E_OHNE_CLOUD_SERVER
      ? []
      : [
          {
            name: 'cloud',
            command: `npm run dev -- --port ${CLOUD_PORT} --strictPort --bypass-lock`,
            url: cloudBaseURL,
            reuseExistingServer: false,
            timeout: 120000,
            env: getCloudSupabaseEnv(),
          },
        ]),
  ],
});
