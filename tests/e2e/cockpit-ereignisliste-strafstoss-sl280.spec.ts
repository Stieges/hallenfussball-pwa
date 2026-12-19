/**
 * @SL-280 (Befund C-STRAFSTOSS-NICHT-IN-EREIGNISSEN), Ebene [E2E-Prüfstand]: Die Ereignisliste des Spiels im echten Cockpit (echte Engine) zeigt die
 * Schüsse des Strafstoßschießens nach den Einträgen der Spielzeit unter einer Zeile „Strafstoßschießen“, in Worten („Treffer FC Nord, #7“).
 * Laptop 1280×720: Liste neben dem Cockpit (Sidebar); Handy 390×844: Blatt über die Taste „Ereignisse“. Strafstoßschießen läuft (`schiessen`) und
 * Spiel beendet (`nachher`); hell und dunkel; `messeSeite` (visual:metrics) ohne HART-Befund. Bilder: Ordner aus SL280_BILDER (sonst Testausgabe).
 * Läuft nur im Projekt `desktop` am Dev-Server.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { hartBefunde, speichereBild } from './helpers/hallentonPruefstand';

const GROESSEN = [
  { name: 'handy-390', width: 390, height: 844, art: 'handy' },
  { name: 'laptop-1280', width: 1280, height: 720, art: 'desktop' },
] as const;

async function oeffne(page: Page, fall: 'schiessen' | 'nachher', g: (typeof GROESSEN)[number], thema: 'light' | 'dark'): Promise<void> {
  await page.setViewportSize({ width: g.width, height: g.height });
  await page.emulateMedia({ colorScheme: thema });
  await page.clock.setFixedTime(new Date(2026, 10, 21, 14, 0));
  await page.goto(`/tests/e2e/harness/cockpit-ereignisliste-strafstoss.html?fall=${fall}`);
  await page.getByTestId('cockpit-tastenflaeche').waitFor({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if (g.art === 'handy') {
    await page.getByTestId('match-event-log-button').click();
    await page.getByTestId('event-log-sheet').waitFor();
  }
}

test.describe('@SL-280 Ereignisliste mit Strafstoßschießen im Cockpit (Prüfstand)', () => {
  test.beforeEach(({ browserName, page }, testInfo) => {
    page.on('pageerror', (e) => { testInfo.annotations.push({ type: 'seitenfehler', description: e.message.slice(0, 300) }); });
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
    test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
  });

  for (const g of GROESSEN) {
    for (const thema of ['light', 'dark'] as const) {
      for (const fall of ['schiessen', 'nachher'] as const) {
        test(`@SL-280 ${fall} ${g.name}, ${thema}: Schüsse unter „Strafstoßschießen“ nach den Einträgen der Spielzeit, in Worten`, async ({ page }, testInfo) => {
          await oeffne(page, fall, g, thema);
          const liste = g.art === 'handy' ? page.getByTestId('event-log-sheet') : page;
          await expect(liste.getByTestId('event-shootout-heading')).toHaveText('Strafstoßschießen');
          const kicks = liste.getByTestId('event-shootout-kick');
          const texte = (await kicks.allTextContents()).map((t) => t.replace(/\u00a0/g, ' '));
          expect(texte.slice(0, 2)).toEqual(['Treffer FC Nord, #7', 'Fehlschuss SC Ost']);
          expect(texte).toHaveLength(fall === 'nachher' ? 4 : 2);
          // Reihenfolge: die Tore der Spielzeit stehen vor der Zeile „Strafstoßschießen“
          const kopfY = (await liste.getByTestId('event-shootout-heading').boundingBox())?.y ?? 0;
          for (const text of [/Tor FC Nord/, /Tor SC Ost/]) {
            const box = await liste.getByText(text).first().boundingBox();
            expect(box?.y ?? Infinity, `${String(text)} steht vor der Zeile „Strafstoßschießen“`).toBeLessThan(kopfY);
          }
          // Der Stand der Spielzeit bleibt 1:1 (die Schüsse sind keine Tore)
          await expect(liste.getByText(/Tor FC Nord/)).toHaveCount(1);
          await expect(liste.getByText(/Tor SC Ost/)).toHaveCount(1);
          await page.getByTestId('event-shootout').scrollIntoViewIfNeeded(); // Handy-Blatt scrollt: der Block soll im Bild stehen
          await speichereBild(page, testInfo.outputDir, 'SL280_BILDER', `sl280-${fall}-${g.name}-${thema}`, false);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'kein waagerechtes Scrollen').toBe(true);
          expect(await hartBefunde(page, g.art), 'kein HART-Befund der visuellen Messung').toEqual([]);
        });
      }
    }
  }

  // Weg Spielplan → „Protokoll ansehen“ (MatchProtocolSheet, Daten aus match_events-Zeilen)
  for (const g of GROESSEN) {
    for (const thema of ['light', 'dark'] as const) {
      test(`@SL-280 Spielplan „Protokoll ansehen“ ${g.name}, ${thema}: Schüsse unter „Strafstoßschießen“ in Worten, kein roher Ereignistyp`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width: g.width, height: g.height });
        await page.emulateMedia({ colorScheme: thema });
        await page.clock.setFixedTime(new Date(2026, 10, 21, 14, 0));
        await page.goto('/tests/e2e/harness/protokoll-ansehen-strafstoss.html');
        const liste = page.getByTestId('event-log-sheet');
        await liste.waitFor({ timeout: 15_000 });
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await expect(liste.getByTestId('event-shootout-heading')).toHaveText('Strafstoßschießen');
        const texte = (await liste.getByTestId('event-shootout-kick').allTextContents()).map((t) => t.replace(/\u00a0/g, ' '));
        expect(texte).toEqual(['Treffer FC Nord, #7', 'Fehlschuss SC Ost']);
        await expect(liste.getByText('SHOOTOUT_KICK')).toHaveCount(0);
        await page.getByTestId('event-shootout').scrollIntoViewIfNeeded();
        await speichereBild(page, testInfo.outputDir, 'SL280_BILDER', `sl280-spielplan-protokoll-${g.name}-${thema}`, false);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'kein waagerechtes Scrollen').toBe(true);
        expect(await hartBefunde(page, g.art), 'kein HART-Befund der visuellen Messung').toEqual([]);
      });
    }
  }
});
