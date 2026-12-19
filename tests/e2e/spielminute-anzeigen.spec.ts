/**
 * PR-01 „Spielminute“, Task 1.6: Cockpit-Verlauf und Zuschauer-Zeile nennen dieselbe Spielminute (@AE-023), am Prüfstand
 * tests/e2e/harness/spielminute.html (echter `Sidebar`, echte `LiveInfoExpand`; ein Spiel von 2 mal 10 Minuten, neutrale Teamnamen).
 * Cockpit „13'“, Zuschauer „13.“; genau 10:00 → 10 (@AE-022); 10:30 nach verspätetem Pfiff → „10(+1)“ ohne Punkt (@AE-022);
 * die Verlängerung zeigt bis PR-25 im Cockpit mm:ss, beim Zuschauer die durchlaufende Zahl (Befund R3-12c). Der Export ist in
 * `Exports.spielminute.test.tsx` (Vitest) über die echte Komponente geprüft; der Server-Fall liegt in `scripts/public-payload-check.sh`.
 */
import { expect, test } from '@playwright/test';

const SEITE = '/tests/e2e/harness/spielminute.html';

test.describe('@AE-023 @AE-021 @SL-184 Spielminute im Cockpit-Verlauf', () => {
  test.beforeEach(() => {
    test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
  });

  test('@AE-023 Tor bei 12:20 → „13\'“; 3:12 → „4\'“; genau 10:00 → „10\'“; 10:30 → „10(+1)“; Verlängerung bleibt mm:ss', async ({ page }) => {
    await page.goto(`${SEITE}?ansicht=verlauf`);
    const zeiten = page.getByText(/^(\d+'|\d+\(\+\d+\)|\d{2}:\d{2})$/);

    await expect(page.getByText("13'", { exact: true })).toBeVisible();
    await expect(page.getByText("4'", { exact: true })).toBeVisible();
    await expect(page.getByText("10'", { exact: true })).toBeVisible();
    await expect(page.getByText('10(+1)', { exact: true })).toBeVisible();
    await expect(page.getByText('21:30', { exact: true })).toBeVisible();
    await expect(zeiten).toHaveCount(5);
  });

  test('@SL-184 Gegenbeispiel: keine Zeile zeigt die Zeit je Halbzeit („2:20“) oder 12:20 als mm:ss', async ({ page }) => {
    await page.goto(`${SEITE}?ansicht=verlauf`);

    await expect(page.getByText('12:20', { exact: true })).toHaveCount(0);
    await expect(page.getByText('02:20', { exact: true })).toHaveCount(0);
    await expect(page.getByText("3'", { exact: true })).toHaveCount(0);
  });
});

test.describe('@AE-023 Spielminute in der Zuschauer-Ereigniszeile', () => {
  test.beforeEach(() => {
    test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
  });

  test('@AE-023 Tor bei 12:20 → „Tor SV Süd, #11, 13.“; genau 10:00 → „10.“; 10:30 → „10(+1)“ ohne Punkt', async ({ page }) => {
    await page.goto(`${SEITE}?ansicht=zuschauer`);

    await expect(page.getByText('Tor SV Süd, #11, 13.', { exact: true })).toBeVisible();
    await expect(page.getByText('Tor SV Süd, #4, 10.', { exact: true })).toBeVisible();
    await expect(page.getByText('Tor FC Nord, #7, 10(+1)', { exact: true })).toBeVisible();
  });

  test('@AE-023 Cockpit und Zuschauer nennen für 12:20 dieselbe Zahl (13)', async ({ page }) => {
    await page.goto(`${SEITE}?ansicht=verlauf`);
    const cockpit = await page.getByText(/^13'$/).innerText();
    await page.goto(`${SEITE}?ansicht=zuschauer`);
    const zuschauer = await page.getByText(/Tor SV Süd, #11, \d+\.$/).innerText();

    expect(cockpit.replaceAll("'", '')).toBe(zuschauer.match(/(\d+)\.$/)?.[1]);
  });
});
