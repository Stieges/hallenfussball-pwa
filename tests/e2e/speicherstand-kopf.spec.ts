/**
 * @FU-126 @FU-157 @FU-158 im Browser (Prüfstand tests/e2e/harness/speicherstand.html): echte Turnierverwaltung mit echter
 * Warteschlange, nachgebauter Server. Zustände gespeichert, wartet, nicht übernommen, Anmeldung abgelaufen; Handy bis PC,
 * hell und dunkel: Wortlaut, Tasten ≥ 44 px, kein Überlauf, `messeSeite` ohne HART-Befund. Bilder: SPEICHERSTAND_BILDER;
 * `SPEICHERSTAND_VORHER=1` nimmt nur die Bilder auf (Vergleich mit dem Stand vor der Änderung, gleiche Daten).
 */
import { test, expect } from './helpers/test-fixtures';
import type { Page } from '@playwright/test';
import { hartBefunde, speichereBild } from './helpers/hallentonPruefstand';

const GROESSEN = [
  { name: '390x844', width: 390, height: 844, art: 'handy' },
  { name: '768x1024', width: 768, height: 1024, art: 'tablet' },
  { name: '1024x768', width: 1024, height: 768, art: 'desktop' },
  { name: '1440x900', width: 1440, height: 900, art: 'desktop' },
] as const;

const ZUSTAENDE = [
  { name: 'gespeichert', fall: 'ok', anzeige: 'Gespeichert', zeile: null },
  { name: 'wartet', fall: 'ok', anzeige: 'Auf dem Gerät gespeichert', zeile: null },
  { name: 'nicht-uebernommen', fall: 'konflikt', anzeige: 'Nicht übernommen', zeile: 'Nicht übernommen: Turnier wurde inzwischen auf einem anderen Gerät geändert' },
  { name: 'anmeldung', fall: 'anmeldung', anzeige: 'Auf dem Gerät gespeichert', zeile: 'Deine Anmeldung ist abgelaufen – bitte melde dich neu an' },
] as const;

const NUR_BILDER = !!process.env.SPEICHERSTAND_VORHER;

// Befunde im Formular der Einstellungen, die es vor dieser Änderung genauso gab (mit denselben Daten am alten Stand gemessen)
const BESTAND = ['fieldset > div', 'data-testid="field-management-derived"', 'data-testid="settings-age-class-chip-', 'div > div:nth-of-type(1) > button > span:nth-of-type(2)'];

const warteschlange = (page: Page) => page.evaluate(() => {
  const liste = (key: string) => (JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown[]).length;
  return { wartet: liste('mutation_queue_v1'), abgelegt: liste('mutation_queue_failed_v1') };
});

async function speichern(page: Page, zustand: (typeof ZUSTAENDE)[number], name = ''): Promise<void> {
  await page.goto(`/tests/e2e/harness/speicherstand.html?fall=${zustand.fall}&reiter=settings${name}`);
  await page.getByText('Metadaten bearbeiten').click({ timeout: 30_000 });
  await page.getByLabel(/^Veranstaltungsort/).fill('Halle Z4-4');
  if (zustand.name === 'wartet') { await page.context().setOffline(true); }
  await page.getByRole('button', { name: 'Speichern' }).click();
  const erwartet = { gespeichert: { wartet: 0, abgelegt: 0 }, wartet: { wartet: 1, abgelegt: 0 }, 'nicht-uebernommen': { wartet: 0, abgelegt: 1 }, anmeldung: { wartet: 1, abgelegt: 0 } }[zustand.name];
  await expect.poll(() => warteschlange(page)).toEqual(erwartet);
}

test.describe('Speicherstand in der Turnierverwaltung (Prüfstand)', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
    test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
  });

  for (const g of GROESSEN) {
    for (const thema of ['light', 'dark'] as const) {
      for (const zustand of ZUSTAENDE) {
        test(`@FU-157 ${zustand.name}, ${g.name}, ${thema}`, async ({ page }, testInfo) => {
          await page.setViewportSize({ width: g.width, height: g.height });
          await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
          await speichern(page, zustand);
          const bild = (was: string, ganz = false) => speichereBild(page, testInfo.outputDir, 'SPEICHERSTAND_BILDER', `${zustand.name}-${was}-${g.name}-${thema}`, ganz);
          if (!NUR_BILDER) {
            await expect(page.getByTestId('settings-save-state')).toHaveText(zustand.anzeige);
            if (zustand.zeile) { await expect(page.getByTestId('tournament-sync-line')).toContainText(zustand.zeile, { timeout: 10_000 }); }
            else { await expect(page.getByTestId('tournament-sync-line')).toHaveCount(0); }
            if (zustand.name === 'wartet') { await expect(page.getByTestId('engine-outbox-waiting')).toHaveAttribute('aria-label', '1 Eintrag wartet'); }
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'kein seitlicher Überlauf').toBe(true);
          }
          await page.evaluate(() => window.scrollTo(0, 0));
          await bild('kopf');
          if (!NUR_BILDER) { expect((await hartBefunde(page, g.art)).filter((befund) => !BESTAND.some((teil) => befund.includes(teil)))).toEqual([]); }
          if (zustand.name === 'nicht-uebernommen' && !NUR_BILDER) {
            const taste = page.getByTestId('sync-status-rejected');
            expect((await taste.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
            await taste.click();
            await expect(page.getByTestId('sync-failed-list')).toBeInViewport();
            await bild('liste');
          }
        });
      }
    }
    test(`@FU-126 langer Turniername, Spielplan-Reiter, ${g.name}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await speichern(page, ZUSTAENDE[2], '&name=lang');
      if (!NUR_BILDER) { await expect(page.getByTestId('tournament-sync-line')).toBeVisible(); }
      await page.evaluate(() => window.scrollTo(0, 0));
      await speichereBild(page, testInfo.outputDir, 'SPEICHERSTAND_BILDER', `lang-kopf-${g.name}-light`, false);
      const reiter = g.width < 768 ? page.locator('nav').getByText('Spielplan', { exact: true }) : page.getByTestId('desktop-tab-spielplan');
      await reiter.click();
      await expect(page.getByTestId('settings-save-state')).toHaveCount(0); // der Reiter hat wirklich gewechselt
      if (!NUR_BILDER) {
        await expect(page.getByTestId('tournament-sync-line')).toContainText('Nicht übernommen');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await speichereBild(page, testInfo.outputDir, 'SPEICHERSTAND_BILDER', `lang-spielplan-${g.name}-light`, false);
    });
  }
});
