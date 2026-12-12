/**
 * @SL-279 „Spiel fortsetzen“ nach einem Golden Goal. Am Prüfstand tests/e2e/harness/cockpit-hallenton.html, Fall `goldengoal` (echtes `LiveCockpit`, echte Engine:
 * Halbfinale 0:0, Verlängerung mit Golden Goal, Tor für FC Nord bei Restzeit 2:10, zehn Sekunden danach). Die Taste gilt nur, wenn der Dev-Server mit
 * `VITE_FF_GOLDEN_GOAL_FORTSETZEN=true` gestartet wurde (Schalter für die Datenbank-Änderung 20261212_001); ohne ihn bleibt sie aus (Stand wie vor @SL-279).
 * Bilder nur mit GOLDEN_GOAL_BILDER (Ordner; Handy 390 × 844, Laptop 1440 × 900, Deutsch). Läuft nur im Projekt `desktop`.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';

const GROESSEN = [{ name: 'handy-390', width: 390, height: 844 }, { name: 'laptop-1440', width: 1440, height: 900 }] as const;
const SCHALTER_AN = process.env.VITE_FF_GOLDEN_GOAL_FORTSETZEN === 'true';

async function bild(page: Page, name: string, groesse: string): Promise<void> {
  const ordner = process.env.GOLDEN_GOAL_BILDER;
  if (!ordner) { return; }
  // Erst nach dem Ende der Einblendungen (endliche Animationen), dann ein Bild
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: `${ordner}/${name}-${groesse}.png` });
}

test.describe('Cockpit: Spiel fortsetzen nach einem Golden Goal (@SL-279)', () => {
  for (const g of GROESSEN) {
    test(`[E2E] @SL-279 ${g.name}: nach dem Golden Goal steht „Spiel fortsetzen“ (Schalter an) bzw. nicht (Schalter aus); fortgesetzt steht es 0:0 und die Verlängerung läuft`, async ({ page, browserName }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
      test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
      await page.setViewportSize({ width: g.width, height: g.height });
      await page.emulateMedia({ colorScheme: 'light' });
      await page.goto('/tests/e2e/harness/cockpit-hallenton.html?fall=goldengoal');
      await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0', { timeout: 15_000 });
      await expect(page.getByTestId('scoreboard-state')).toContainText('Ende');
      if (!SCHALTER_AN) {
        await bild(page, 'golden-goal-endstand-vorher', g.name);
        await expect(page.getByTestId('match-continue-button')).toHaveCount(0);
        return;
      }
      await expect(page.getByTestId('match-continue-button')).toHaveText(/Spiel fortsetzen/);
      await bild(page, 'golden-goal-endstand-nachher', g.name);
      await page.getByTestId('match-continue-button').click();
      const dialog = page.getByTestId('resume-finished-dialog');
      await expect(dialog.getByTestId('resume-ohne-regler')).toContainText('Restzeit von vorher');
      await bild(page, 'golden-goal-dialog', g.name);
      await dialog.getByTestId('resume-apply').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('scoreboard-score')).toHaveText('0:0');
      await expect(page.getByTestId('scoreboard-state')).toContainText('Verlängerung');
      await expect(page.getByTestId('match-pause-button')).toBeVisible();
      await bild(page, 'golden-goal-fortgesetzt', g.name);
    });
  }
});
