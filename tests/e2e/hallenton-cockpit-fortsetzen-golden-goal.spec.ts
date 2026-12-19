/**
 * @SL-279 „Spiel fortsetzen“ nach einem Golden Goal (Teil B). Am Prüfstand tests/e2e/harness/cockpit-hallenton.html, Fall `goldengoal` (echtes `LiveCockpit`, echte
 * Engine: Halbfinale 0:0, Verlängerung mit Golden Goal, Tor für FC Nord bei Restzeit 2:10, zehn Sekunden danach) und zum Vergleich Fall `abgepfiffen` (Abpfiff von Hand).
 * Kein Schalter mehr, aber die Spec läuft in CI und Pre-Push NICHT: sie überspringt bei CI_E2E_USE_PREVIEW wie alle Prüfstand-Specs (Befund C-PRUEFSTAND-SPECS-OHNE-CI, hf-0h2); sie läuft nur von Hand am Dev-Server. Maßgeblich für Z. 2 ist nur handy-390 Deutsch; die übrigen Größen und Sprachen (nur mit Bilderordner) sind Zusatz. Ohne GOLDEN_GOAL_BILDER nur Handy 390, Deutsch; mit dem Ordner zusätzlich Handy 360, Tablet quer, Englisch und Bilder (hell).
 * Läuft nur im Projekt `desktop`.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';

const ORDNER = process.env.GOLDEN_GOAL_BILDER;
const ALLE = [{ name: 'handy-360', width: 360, height: 740 }, { name: 'handy-390', width: 390, height: 844 }, { name: 'tablet-quer', width: 1024, height: 768 }] as const;
const GROESSEN = ORDNER ? ALLE : ALLE.filter((g) => g.name === 'handy-390');
const SPRACHEN = ORDNER ? (['de', 'en'] as const) : (['de'] as const);

async function bild(page: Page, name: string, groesse: string, sprache: string): Promise<void> {
  if (!ORDNER) { return; }
  // Erst nach dem Ende der Einblendungen (endliche Animationen), dann ein Bild
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: `${ORDNER}/${name}-${groesse}-${sprache}.png` });
}

test.describe('Cockpit: Spiel fortsetzen nach einem Golden Goal (@SL-279, Teil B)', () => {
  for (const g of GROESSEN) {
    for (const sprache of SPRACHEN) {
      test(`${g.name === 'handy-390' && sprache === 'de' ? '[E2E] @SL-279 Z. 2' : '[E2E] Zusatz (Bildmatrix, ohne Kennung)'} ${g.name} ${sprache}: nach dem Golden Goal steht „Spiel fortsetzen“, der Dialog nennt das zurückgenommene Tor; fortgesetzt steht es 0:0 und die Verlängerung läuft`, async ({ page, browserName }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
        test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
        await page.setViewportSize({ width: g.width, height: g.height });
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto(`/tests/e2e/harness/cockpit-hallenton.html?fall=goldengoal&lang=${sprache}`);
        await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0', { timeout: 15_000 });
        await expect(page.getByTestId('match-continue-button')).toBeVisible();
        if (sprache === 'de') { await expect(page.getByTestId('match-continue-button')).toHaveText(/Spiel fortsetzen/); }
        await bild(page, 'golden-goal-endstand-nachher', g.name, sprache);
        await page.getByTestId('match-continue-button').click();
        const dialog = page.getByTestId('resume-finished-dialog');
        await expect(dialog.getByTestId('resume-ohne-regler')).toBeVisible();
        await expect(dialog.getByTestId('resume-tor-zurueck')).toContainText(sprache === 'de' ? 'Das Tor für FC Nord (14:50) wird zurückgenommen.' : 'The goal for FC Nord (14:50) will be retracted.');
        await bild(page, 'golden-goal-dialog', g.name, sprache);
        await dialog.getByTestId('resume-apply').click();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByTestId('scoreboard-score')).toHaveText('0:0');
        if (sprache === 'de') { await expect(page.getByTestId('scoreboard-state')).toContainText('Verlängerung'); }
        await expect(page.getByTestId('match-pause-button')).toBeVisible();
        await bild(page, 'golden-goal-fortgesetzt', g.name, sprache);
      });

      test(`[E2E] Zusatz (ohne Kennung) ${g.name} ${sprache}: nach einem Abpfiff von Hand bleibt der Dialog ohne Zeile zum Tor`, async ({ page, browserName }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
        test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
        await page.setViewportSize({ width: g.width, height: g.height });
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto(`/tests/e2e/harness/cockpit-hallenton.html?fall=abgepfiffen&lang=${sprache}`);
        await page.getByTestId('match-continue-button').waitFor({ timeout: 15_000 });
        await page.getByTestId('match-continue-button').click();
        const dialog = page.getByTestId('resume-finished-dialog');
        await expect(dialog.getByTestId('resume-ohne-regler')).toBeVisible();
        await expect(dialog.getByTestId('resume-tor-zurueck')).toHaveCount(0);
        await bild(page, 'abpfiff-dialog', g.name, sprache);
      });
    }
  }
});
