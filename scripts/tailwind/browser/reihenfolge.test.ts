/**
 * Reihenfolge der Stile und Prüfseite „Gestaltung“ im Browser (Plan Schritt 3, @GS-006, @GS-007, @GS-008).
 * Die Tests starten einen eigenen Vite-Server (Port ab 5240) mit der echten `global.css` und der echten Prüfseite
 * (`src/dev/gestaltung`) und messen berechnete Stile in Chromium. Kein App-Server, keine Daten, keine Anmeldung.
 * Lauf: `npm run test:stilvergleich` (braucht Chromium). Die Prüfseite gibt es nur im Entwicklungs-Build; deshalb kann
 * dieser Test nicht Teil des Playwright-Laufs `test:e2e` sein (der läuft gegen den Produktions-Bau).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { chromium, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const THEMEN = ['dark', 'light', 'high-contrast'] as const;

let browser: Browser;
let server: ViteDevServer;
let basis = '';

const SEITE = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div>
<script type="module">
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import '/src/styles/global.css';
import { GestaltungPruefseite } from '/src/dev/gestaltung/GestaltungPruefseite.tsx';
createRoot(document.getElementById('root')).render(createElement(GestaltungPruefseite));
</script></body></html>`;

beforeAll(async () => {
  server = await createServer({
    root: WURZEL,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    plugins: [react(), tailwindcss({ optimize: false }), {
      name: 'pruefseite-eintritt',
      configureServer(s) {
        s.middlewares.use(async (req, res, next) => {
          if (req.url !== '/' && !req.url?.startsWith('/?')) { next(); return; }
          res.setHeader('Content-Type', 'text/html');
          res.end(await s.transformIndexHtml('/', SEITE));
        });
      },
    }],
    // `react` und `react-dom/client` stehen nur im Inline-Skript der Seite, nicht im Einstieg: ohne `include`
    // findet Vite sie erst beim ersten Laden, baut sie neu und lädt mit hmr:false nicht neu (zwei React-Kopien, Vite 8.4).
    optimizeDeps: { entries: ['src/dev/gestaltung/GestaltungPruefseite.tsx'], include: ['react', 'react-dom/client'] },
    server: { port: 5240, strictPort: false, host: '127.0.0.1', hmr: false, watch: null },
  });
  await server.listen();
  basis = server.resolvedUrls?.local[0] ?? '';
  browser = await chromium.launch();
}, 120000);
afterAll(async () => { await browser?.close(); await server?.close(); });

/** Öffnet die Prüfseite in einem frischen Kontext; Übergänge und Animationen aus, damit berechnete Stile sofort stimmen. */
async function oeffne(breite = 1000): Promise<{ page: Page; schliessen: () => Promise<void> }> {
  const ctx = await browser.newContext({ viewport: { width: breite, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(basis);
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none !important;animation:none !important}' });
  await page.locator('[data-testid="gestaltung-pruefseite"]').waitFor({ timeout: 60000 });
  return { page, schliessen: () => ctx.close() };
}
const stil = (page: Page, testId: string, eigenschaft: string): Promise<string> =>
  page.evaluate(([id, e]) => getComputedStyle(document.querySelector(`[data-testid="${id}"]`) as Element).getPropertyValue(e as string), [testId, eigenschaft]);
const wurzelWert = (page: Page, name: string): Promise<string> =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const setzeThema = async (page: Page, thema: string): Promise<void> => { await page.locator(`[data-testid="thema-${thema}"]`).click(); };

describe('@GS-007 Eine Klasse wirkt trotz der allgemeinen Rücksetz-Regel der globalen Stildatei', () => {
  it('@GS-007 p-md wirkt trotz globalem Reset (Innenabstand 16 px)', async () => {
    const { page, schliessen } = await oeffne();
    try {
      expect(await wurzelWert(page, '--spacing-md')).toBe('16px');
      expect(await stil(page, 'kasten-p-md', 'padding-top')).toBe('16px');
      expect(await stil(page, 'kasten-p-md', 'padding-left')).toBe('16px');
    } finally { await schliessen(); }
  });

  it('@GS-007 die Rücksetz-Regel steht in einer Schicht (@layer base) und der Rest von global.css bleibt ungeschichtet', () => {
    const css = readFileSync(resolve(WURZEL, 'src/styles/global.css'), 'utf8');
    expect(css).toMatch(/@layer base\s*\{\s*\*\s*\{\s*box-sizing: border-box;\s*margin: 0;\s*padding: 0;\s*\}\s*\}/);
    expect(css.match(/@layer\b/g)).toHaveLength(1);
  });

  it('@GS-007 rounded-md im Fokus zeigt den Radius von *:focus-visible (Bestandsverhalten, R1)', async () => {
    const { page, schliessen } = await oeffne();
    try {
      const ruhe = await stil(page, 'kasten-fokus', 'border-top-left-radius');
      expect(ruhe).toBe(await wurzelWert(page, '--border-radius-md'));
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press('Tab');
        if (await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'kasten-fokus')) { break; }
      }
      expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('kasten-fokus');
      const imFokus = await stil(page, 'kasten-fokus', 'border-top-left-radius');
      expect(imFokus).toBe(await wurzelWert(page, '--border-radius-sm'));
      expect(imFokus).not.toBe(ruhe);
    } finally { await schliessen(); }
  });
});

describe('Regel R1 (Planinhalt, ohne eigene Kennung; Grundlage zu @GS-008): Stilbogen-Regel und Klasse für dieselbe Eigenschaft', () => {
  it('R1: eine Modul-Klasse schlägt eine Utility für dieselbe Eigenschaft (die Meldung des Doppelwegs prüft der Wächter-Test)', async () => {
    const { page, schliessen } = await oeffne();
    try {
      // Das Element trägt p-md (16 px) und eine Modul-Klasse mit padding: var(--spacing-xs): der Stilbogen gewinnt, die Klasse ist wirkungslos.
      expect(await stil(page, 'kasten-p-md-modul', 'padding-top')).toBe(await wurzelWert(page, '--spacing-xs'));
      expect(await stil(page, 'kasten-p-md-modul', 'padding-top')).not.toBe(await stil(page, 'kasten-p-md', 'padding-top'));
    } finally { await schliessen(); }
  });
});

describe('@GS-006 Die drei Themen wirken auch auf Klassen, zum Beispiel beim Schatten', () => {
  it('@GS-006 bg-surface und shadow-md haben in light, dark und high-contrast je den Wert des Themas', async () => {
    const { page, schliessen } = await oeffne();
    try {
      const schatten = new Map<string, string>();
      for (const thema of THEMEN) {
        await setzeThema(page, thema);
        expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe(thema);
        expect(await stil(page, 'kasten-flaeche', 'background-color'), `${thema}: Farbe`).toBe(await stil(page, 'ref-flaeche', 'background-color'));
        expect(await stil(page, 'kasten-flaeche', 'box-shadow'), `${thema}: Schatten`).toBe(await stil(page, 'ref-flaeche', 'box-shadow'));
        schatten.set(thema, await stil(page, 'kasten-flaeche', 'box-shadow'));
      }
      expect(schatten.get('light')).not.toBe(schatten.get('dark'));
    } finally { await schliessen(); }
  });
});

describe('Breakpoints auf der Prüfseite (Planinhalt E-5, ohne eigene Kennung)', () => {
  it('E-5: jeder Breakpoint greift bei der erwarteten Breite', async () => {
    const breiten = JSON.parse(JSON.stringify(readBreakpoints())) as [string, number][];
    expect(breiten).toHaveLength(8);
    for (const [name, breite] of breiten) {
      for (const [viewport, erwartet] of [[breite - 1, 'none'], [breite, 'block']] as const) {
        const { page, schliessen } = await oeffne(viewport);
        try {
          expect(await stil(page, `kasten-bp-${name}`, 'display'), `${name} bei ${viewport}`).toBe(erwartet);
        } finally { await schliessen(); }
      }
    }
  }, 120000);
});

/** Breakpoint-Namen (kebab) und Bildpunkte aus tailwind.css, unabhängig von der Seite gelesen. */
function readBreakpoints(): [string, number][] {
  const css = readFileSync(resolve(WURZEL, 'src/styles/tailwind.css'), 'utf8');
  return [...css.matchAll(/--breakpoint-([a-z0-9-]+)\s*:\s*(\d+)px;/g)].map((m) => [m[1], Number(m[2])]);
}
