/**
 * Reiter „Tabellen“, Gesamtplatzierung im Browser (@ET-083, @ET-084, @ET-085): Zahlen aus allen Spielen, Zustandszeile der
 * Finalrunde, Zahl der Spiele am Handy, Kontrast der Kennzeichen „Entschieden durch“ (≥ 4,5 : 1, hell und dunkel).
 * Daten: „Hallencup Nord“ aus den Vitest-Testdaten, per IndexedDB in die App gelegt. Bilder: Ordner aus REITER_BILDER.
 */
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
// @ts-expect-error – .mjs ohne Typen; die echte Messfunktion von `npm run visual:metrics` (nimmt bei Verläufen die schlechteste Farbe)
import { messeSeite } from '../../scripts/visual-metrics/browser-messung.mjs';
import { test, expect } from './helpers/test-fixtures';
import { kontrastVon } from './helpers/kontrast';
import { animationenFertig } from './helpers/animationenFertig';
import { FINALE, gesamtzahlenCup, type CupStates } from '../../src/features/tournament-management/__tests__/gesamtzahlenKit';

const LANGE_NAMEN: Record<string, string> = {
  'DJK Berg': 'Deutsche Jugendkraft Grün-Weiß Oberberg 1921',
  'TSV West': 'Turn- und Sportverein Westend-Musterstadt',
};

const LAGEN: Record<string, CupStates> = {
  'nicht-gestartet': { hf1: 'offen', hf2: 'offen' },
  laeuft: {},
  entschieden: { finale: FINALE },
};

const GRENZEN = {
  'ueberlauf.dokument': 1, 'ueberlauf.element': 1, 'text.abgeschnitten': 1, 'ueberlappung.text': 2, 'verdeckt.bedienelement': true,
  'titel.wortbruch': 0, 'kontrast.text': 4.5, 'kontrast.text-gross': 3, 'touch.min': 44, 'touch.primaer': 56, 'primaer.sichtbar': 0, 'schrift.min': 11,
};

interface Befund { metrik: string; selektor: string; ist: unknown; schwere?: string }

async function hartBefunde(page: Page, art: 'desktop' | 'handy'): Promise<Befund[]> {
  const m: { befunde: Befund[] } = await page.evaluate(messeSeite, {
    art, g: GRENZEN, randPx: 0, primarySelektor: '[data-primary], [data-variant="primary"]', extraInhalte: [],
  });
  return m.befunde.filter((b) => b.schwere === undefined || b.schwere === 'HART');
}

type Seed = (data: Record<string, unknown>) => Promise<void>;

async function oeffnen(page: Page, seed: Seed, lage: CupStates = {}, langeNamen = false): Promise<void> {
  const basis = gesamtzahlenCup(lage);
  const tournament = {
    ...basis,
    id: 'reiter-tabellen',
    title: 'Hallencup Nord',
    sportId: 'football-indoor',
    teams: basis.teams.map((t) => ({ ...t, name: (langeNamen ? LANGE_NAMEN[t.name] : undefined) ?? t.name })),
  };
  await seed({ tournaments: [tournament] });
  await page.goto('/#/tournament/reiter-tabellen/standings?ansicht=platzierung');
  await expect(page.getByRole('heading', { name: 'Gesamtplatzierung' })).toBeVisible({ timeout: 25000 });
  const hinweis = page.getByRole('button', { name: /notwendig/i });
  if (await hinweis.isVisible()) { await hinweis.click(); }
  await animationenFertig(page);
}

const zeile = (page: Page, team: string) => page.locator('.ranking-tables tbody tr').filter({ hasText: team });

test.describe('Reiter Tabellen: Gesamtplatzierung', () => {
  // setzt Fenster und Thema selbst
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'nur Projekt desktop (setzt Fenster selbst)');
  });

  test('@ET-083 Laptop 1440: Berg 4 Spiele, 6 Punkte, 0 vor Süd 4 Spiele, 6 Punkte, −1; @ET-084 Zeile zur Finalrunde', async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await oeffnen(page, seedIndexedDB);
    const zellen = async (team: string) => (await zeile(page, team).getByRole('cell').allTextContents()).map((t) => t.trim());
    const berg = await zellen('DJK Berg');
    const sued = await zellen('SV Süd');
    expect([berg[0], berg[4], berg[9], berg[10]]).toEqual(['3', '4', '0', '6']);
    expect([sued[0], sued[4], sued[9], sued[10]]).toEqual(['4', '4', '−1', '6']);
    await expect(page.getByTestId('final-round-status')).toContainText('Finalrunde läuft (2 von 3 Spielen entschieden)');
  });

  for (const [lage, text] of [
    ['nicht-gestartet', 'Finalrunde noch nicht gestartet'],
    ['entschieden', 'Alle Spiele der Finalrunde sind entschieden'],
  ] as const) {
    test(`@ET-084 ${lage}: „${text}“, nirgends „Turnier abgeschlossen“`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await oeffnen(page, seedIndexedDB, LAGEN[lage]);
      await expect(page.getByTestId('final-round-status')).toContainText(text);
      await expect(page.getByText(/Turnier abgeschlossen/)).toHaveCount(0);
    });
  }

  for (const breite of [360, 390]) {
    test(`@ET-085 Handy ${String(breite)}: Zahl der Spiele beim Team, lange Namen, keine waagrechte Rollleiste`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: breite, height: 844 });
      await oeffnen(page, seedIndexedDB, {}, true);
      await expect(zeile(page, 'Westend')).toContainText('A · 3 Spiele');
      await expect(zeile(page, 'Oberberg')).toContainText('Verlierer Halbfinale · 4 Spiele');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  for (const thema of ['light', 'dark'] as const) {
    for (const [breite, hoehe] of [[1440, 900], [390, 844]] as const) {
      test(`Kennzeichen „Entschieden durch“ ${thema}, ${String(breite)}: Kontrast mindestens 4,5 : 1`, async ({ page, seedIndexedDB }) => {
        await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
        await page.setViewportSize({ width: breite, height: hoehe });
        await oeffnen(page, seedIndexedDB);
        const marken = page.getByTestId('ranking-badge');
        await expect(marken.first()).toBeVisible();
        for (const marke of await marken.all()) {
          const wert = await kontrastVon(marke);
          test.info().annotations.push({ type: 'kontrast', description: `${thema} ${String(breite)}: ${wert.toFixed(2)}` });
          console.info(`KONTRAST ${thema} ${String(breite)} ${wert.toFixed(2)}`);
          expect(wert).toBeGreaterThanOrEqual(4.5);
        }
        const befunde = await hartBefunde(page, breite > 1000 ? 'desktop' : 'handy');
        console.info(`MESSUNG ${thema} ${String(breite)} ${JSON.stringify(befunde.map((b) => [b.metrik, b.selektor, b.ist]))}`);
        expect(befunde.filter((b) => b.metrik.startsWith('kontrast') && b.selektor.includes('ranking-badge')), 'Kontrast der Kennzeichen (auch schlechteste Verlaufsfarbe)').toEqual([]);
      });
    }
  }

  test('Bilder (nur mit REITER_BILDER)', async ({ page, seedIndexedDB }) => {
    const ordner = process.env.REITER_BILDER;
    test.skip(ordner === undefined, 'nur auf Anforderung');
    test.setTimeout(180_000);
    mkdirSync(ordner ?? '', { recursive: true });
    const bild = (name: string) => page.screenshot({ path: join(ordner ?? '', `${name}.png`), fullPage: true });
    for (const thema of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1440, height: 900 });
      await oeffnen(page, seedIndexedDB);
      await bild(`gesamt-1440-${thema}`);
      await page.setViewportSize({ width: 390, height: 1900 }); // hoch statt fullPage: die feste Leiste unten verdeckt sonst Zeilen
      await oeffnen(page, seedIndexedDB, {}, true);
      await bild(`gesamt-390-${thema}`);
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    for (const [name, lage] of Object.entries(LAGEN)) {
      await page.setViewportSize({ width: 390, height: 844 });
      await oeffnen(page, seedIndexedDB, lage);
      await page.getByRole('heading', { name: 'Gesamtplatzierung' }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: join(ordner ?? '', `zeile-390-${name}.png`) });
    }
  });
});
