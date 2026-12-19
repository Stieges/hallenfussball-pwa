/**
 * Fortsetzen PR-6 (@AP-045): nach „Spiel fortsetzen“ steht 10 Sekunden lang „Spiel wieder offen – Halle informieren“, wenn für Feld 1 ein Hallen-Lautsprecher
 * eingetragen ist. Am Prüfstand tests/e2e/harness/cockpit-hallenton.html, Fall `abgepfiffen` (echtes `LiveCockpit`, echte Engine, Spiel von Hand abgepfiffen,
 * Server-Stand gefälscht: Lautsprecher Feld 1 bereit). Bilder nur mit FORTSETZEN_PR6_BILDER (Handy 390 × 844, Laptop 1440 × 900). Läuft nur im Projekt `desktop`.
 */
import { test, expect } from './helpers/test-fixtures';

const GROESSEN = [{ name: 'handy-390', width: 390, height: 844 }, { name: 'laptop-1440', width: 1440, height: 900 }] as const;

test.describe('Cockpit: Hinweis „Halle informieren“ nach „Spiel fortsetzen“ (@AP-045)', () => {
  for (const g of GROESSEN) {
    test(`[E2E] @AP-045 ${g.name}: mit eingetragenem Lautsprecher steht nach dem Fortsetzen 10 Sekunden „Spiel wieder offen – Halle informieren“`, async ({ page, browserName }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
      test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
      await page.setViewportSize({ width: g.width, height: g.height });
      await page.emulateMedia({ colorScheme: 'light' });
      await page.goto('/tests/e2e/harness/cockpit-hallenton.html?fall=abgepfiffen');
      await page.getByTestId('match-continue-button').waitFor({ timeout: 15_000 });
      await expect(page.getByTestId('match-reopened-hint')).toHaveCount(0);
      await page.getByTestId('match-continue-button').click();
      const dialog = page.getByTestId('resume-finished-dialog');
      await expect(dialog.getByTestId('resume-ohne-regler')).toBeVisible();
      await dialog.getByTestId('resume-apply').click();
      const hinweis = page.getByTestId('match-reopened-hint');
      await expect(hinweis).toContainText('Spiel wieder offen – Halle informieren');
      const ordner = process.env.FORTSETZEN_PR6_BILDER;
      if (ordner) { await page.screenshot({ path: `${ordner}/hinweis-halle-informieren-${g.name}.png` }); }
      await expect(hinweis).toHaveCount(0, { timeout: 12_000 });
    });
  }
});
