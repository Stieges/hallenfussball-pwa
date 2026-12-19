/**
 * @GS-002 Ansicht mit geöffneter Spielplan-Vorschau des Assistenten (Nachreview PR 605, Auflage 1): `ScheduleDisplay` zeigt dort
 * den Turnierkopf in einem Rahmen mit der Klasse `schedule-kopf-nur-mobil` (bis 2.0e `md:hidden`), dessen Regel als CSS-Text in `ScheduleDisplayStyles.tsx` steht
 * (ab 769 Bildpunkten ausgeblendet). Der Test baut die App wie der Stil-Vergleich (ohne .env, ohne Datenbank), öffnet die Ansicht
 * `wizard-vorschau-offen` aus `scripts/visual-metrics/ansichten.json` mit ihren Bedienschritten und liest die berechneten Stile.
 * Lauf: `npm run test:stilvergleich` (braucht Chromium und baut die App einmal).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { fuehreVorbedingungen, starteApp } from '../stilvergleich.mjs';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { installiereSaat, leseSaat } from '../../visual-metrics/saat/lader.mjs';

interface Ansicht { id: string; app: string; erwarte: string; klick?: string[]; saat?: string | false }
interface App { basisUrl: string; stop: () => Promise<void> }
const WURZEL = resolve(__dirname, '..', '..', '..');
const liste = JSON.parse(readFileSync(resolve(WURZEL, 'scripts/visual-metrics/ansichten.json'), 'utf8')) as { saat: string; ansichten: Ansicht[] };
const ansicht = liste.ansichten.find((a) => a.id === 'wizard-vorschau-offen');
const baue = starteApp as (wurzel: string, cacheName: string) => Promise<App>;
const vorbedingungen = fuehreVorbedingungen as (page: unknown, klicks: string[], probleme: string[], id: string, vorwaerts: (ms: number) => Promise<void>, hinweise: string[]) => Promise<void>;
const saatLesen = leseSaat as (name: string) => unknown;
const saatInstallieren = installiereSaat as (ctx: unknown, saat: unknown) => Promise<void>;

const FESTE_ZEIT = '2026-12-04T10:00:00';
interface Kopf { vorhanden: boolean; imSpielplan: boolean; display: string; hoehe: number }
let app: App;
let browser: Browser;
beforeAll(async () => {
  app = await baue(WURZEL, 'dist-wizard-vorschau');
  browser = await chromium.launch();
}, 600000);
afterAll(async () => {
  await browser?.close();
  await app?.stop();
});

/** Öffnet die Ansicht bei der Breite und liest den Rahmen des Turnierkopfes (Klasse `schedule-kopf-nur-mobil`). */
async function kopfBei(breite: number): Promise<Kopf> {
  if (!ansicht) { throw new Error('Ansicht wizard-vorschau-offen fehlt in ansichten.json'); }
  const ctx = await browser.newContext({ viewport: { width: breite, height: 900 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    // feste Uhr wie im Stil-Vergleich: das Startdatum der Ansicht (16.01.2027) muss „in der Zukunft“ liegen, heute und in einem Jahr
    let uhr = new Date(FESTE_ZEIT).getTime();
    await ctx.clock.setFixedTime(uhr);
    await saatInstallieren(ctx, saatLesen(typeof ansicht.saat === 'string' ? ansicht.saat : liste.saat));
    const page = await ctx.newPage();
    await page.goto(new URL(ansicht.app, app.basisUrl).href, { waitUntil: 'networkidle' });
    const probleme: string[] = [];
    await vorbedingungen(page, ansicht.klick ?? [], probleme, `wizard-vorschau-offen@${breite}`, async (ms) => { uhr += ms; await ctx.clock.setFixedTime(uhr); }, []);
    expect(probleme).toEqual([]);
    await page.locator(ansicht.erwarte).first().waitFor({ state: 'visible', timeout: 15000 });
    return await page.evaluate((): Kopf => {
      const rahmen = document.querySelector('.schedule-kopf-nur-mobil');
      if (!rahmen) { return { vorhanden: false, imSpielplan: false, display: '', hoehe: 0 }; }
      return { vorhanden: true, imSpielplan: rahmen.closest('.schedule-display') !== null, display: getComputedStyle(rahmen).display, hoehe: rahmen.getBoundingClientRect().height };
    });
  } finally {
    await ctx.close();
  }
}

describe('@GS-002 Spielplan-Vorschau des Assistenten: Turnierkopf', () => {
  it('@GS-002 die Ansicht mit offener Vorschau enthält den Turnierkopf bei 390 Bildpunkten sichtbar und bei 1440 ausgeblendet', async () => {
    const handy = await kopfBei(390);
    expect(handy.vorhanden, 'Rahmen schedule-kopf-nur-mobil in der geöffneten Vorschau').toBe(true);
    expect(handy.imSpielplan).toBe(true);
    expect(handy.display).not.toBe('none');
    expect(handy.hoehe).toBeGreaterThan(0);
    const desktop = await kopfBei(1440);
    expect(desktop.vorhanden).toBe(true);
    expect(desktop.display).toBe('none');
    expect(desktop.hoehe).toBe(0);
  });

  it('@GS-002 der Turnierkopf der Vorschau ist bei 768 Bildpunkten sichtbar und ab 769 ausgeblendet', async () => {
    expect((await kopfBei(768)).display).not.toBe('none');
    expect((await kopfBei(769)).display).toBe('none');
  });
});
