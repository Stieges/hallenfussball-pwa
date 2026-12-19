/**
 * @SL-288 (Befund C-PROTOKOLL-SPIELPLAN-ROH), Ebene [E2E-Prüfstand]: Spielplan → „Protokoll ansehen“ eines beendeten Spiels NACH dem Neuladen
 * (Live-Speicher leer, Zeilen werden beim Öffnen gezielt geholt): „Tor FC Nord, #3“ und „Tor SC Ost, #9“ beim richtigen Team, in Worten wie
 * das Cockpit, Schüsse unter „Strafstoßschießen“; ohne Netz ein verständlicher Hinweis. Handy 390 und Laptop 1280, hell und dunkel, `messeSeite`
 * (visual:metrics) ohne HART-Befund. Bilder: Ordner aus SL288_BILDER (sonst Testausgabe). Läuft nur im Projekt `desktop` am Dev-Server.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { hartBefunde, speichereBild } from './helpers/hallentonPruefstand';

const GROESSEN = [
  { name: 'handy-390', width: 390, height: 844, art: 'handy' },
  { name: 'laptop-1280', width: 1280, height: 720, art: 'desktop' },
] as const;

/** Das Blatt fährt von unten ein: erst Bild/Messung, wenn es steht. */
async function wartePlatziert(page: Page): Promise<void> {
  const blatt = page.getByTestId('event-log-sheet');
  let zuletzt = -1;
  await expect.poll(async () => {
    const oben = (await blatt.boundingBox())?.y ?? -2;
    const steht = oben === zuletzt;
    zuletzt = oben;
    return steht;
  }, { intervals: [150], timeout: 5000 }).toBe(true);
}

for (const g of GROESSEN) {
  for (const thema of ['light', 'dark'] as const) {
    test.describe(`@SL-288 Protokoll ansehen nach dem Neuladen, ${g.name}, ${thema}`, () => {
      test.beforeEach(async ({ page, browserName }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
        test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
        await page.setViewportSize({ width: g.width, height: g.height });
        await page.emulateMedia({ colorScheme: thema });
        await page.clock.setFixedTime(new Date(2026, 10, 21, 14, 0));
      });

      test('@SL-288 Dann-Zeilen 1–3: Tore beim richtigen Team mit Minute, in Worten, Schüsse unter „Strafstoßschießen“', async ({ page }, testInfo) => {
        await page.goto('/tests/e2e/harness/protokoll-ansehen-strafstoss.html');
        const liste = page.getByTestId('event-log-sheet');
        await liste.getByTestId('event-shootout-heading').waitFor({ timeout: 15_000 });
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const tore = (await liste.locator('[data-event-type="GOAL"]').allTextContents()).map((t) => t.replace(/\u00a0/g, ' '));
        expect(tore).toHaveLength(2);
        expect(tore.find((t) => t.includes('Tor FC Nord'))).toMatch(/#3/);
        expect(tore.find((t) => t.includes('Tor SC Ost'))).toMatch(/#9/);
        await expect(liste.getByText(/MATCH_START|MATCH_END|SHOOTOUT_KICK/)).toHaveCount(0);
        expect((await liste.getByTestId('event-shootout-kick').allTextContents()).map((t) => t.replace(/\u00a0/g, ' '))).toEqual(['Treffer FC Nord, #7', 'Fehlschuss SC Ost']);
        await wartePlatziert(page);
        await speichereBild(page, testInfo.outputDir, 'SL288_BILDER', `sl288-protokoll-${g.name}-${thema}`, false);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'kein waagerechtes Scrollen').toBe(true);
        expect(await hartBefunde(page, g.art), 'kein HART-Befund der visuellen Messung').toEqual([]);
      });

      test('@SL-288 ohne Netz: Hinweis „konnte nicht geladen werden“ mit „Erneut versuchen“ statt einer leeren Liste', async ({ page }, testInfo) => {
        await page.goto('/tests/e2e/harness/protokoll-ansehen-strafstoss.html?fall=offline');
        const hinweis = page.getByTestId('protocol-load-failed');
        await hinweis.waitFor({ timeout: 15_000 });
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await expect(hinweis).toContainText('Das Protokoll konnte nicht geladen werden');
        await expect(page.getByTestId('protocol-retry')).toBeVisible();
        await expect(page.getByText('Noch keine Ereignisse')).toHaveCount(0);
        await wartePlatziert(page);
        await speichereBild(page, testInfo.outputDir, 'SL288_BILDER', `sl288-offline-${g.name}-${thema}`, false);
        expect(await hartBefunde(page, g.art), 'kein HART-Befund der visuellen Messung').toEqual([]);
      });
    });
  }
}
