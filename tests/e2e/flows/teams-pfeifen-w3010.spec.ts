/**
 * „Teams pfeifen“ in der Vorschau des Assistenten: offene Spiele werden gemeldet (@W3-010), ungleiche Einsätze auch
 * (@W3-056); die Auswahl für die Finalrunde kennt nur „Keine“ und „Unbeteiligte Teams“ (@W3-052). Handy und Laptop.
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const weiter = async (page: Page, schritt: number): Promise<void> => {
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
};

const zahlenfeld = (page: Page, label: string) => page.locator(`label:text-is("${label}")`).locator('..');
const zahl = async (page: Page, label: string): Promise<number> =>
  Number((await zahlenfeld(page, label).innerText()).replace(label, '').replace(/\D/g, ''));

/** Zahlenfeld mit Minus- und Plus-Taste auf den Zielwert stellen. */
const stelle = async (page: Page, label: string, ziel: number): Promise<void> => {
  for (let ist = await zahl(page, label); ist !== ziel; ist = await zahl(page, label)) {
    await zahlenfeld(page, label).getByRole('button', { name: ist < ziel ? '+' : '−' }).click();
  }
};

/** Neues Turnier „jeder gegen jeden“ mit „Teams pfeifen“ bis zur Vorschau. */
async function zurVorschau(page: Page, teams: number, felder: number): Promise<void> {
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('09:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await stelle(page, 'Anzahl Teams', teams);
  await stelle(page, 'Anzahl Felder', felder);
  await page.getByRole('button', { name: /Schiedsrichter/ }).and(page.locator('[aria-expanded]')).click();
  await page.getByLabel('Schiedsrichter-Modus').selectOption('teams');
  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await weiter(page, 6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });
}

const ohneQuerrollen = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`@W3-010 4 Teams, 2 Felder: 6 Spiele ohne Schiedsrichter werden gemeldet (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await zurVorschau(page, 4, 2);

    await expect(page.getByTestId('referee-open-hint')).toContainText('6 Spiele haben noch keinen Schiedsrichter');
    await expect(page.getByTestId('referee-uneven-hint')).toHaveCount(0);
    expect(await ohneQuerrollen(page)).toBeLessThanOrEqual(0);
  });

  test(`@W3-056 9 Teams, 3 Felder: die Vorschau nennt Team und Zahl, Fertigstellen geht (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await zurVorschau(page, 9, 3);

    await expect(page.getByTestId('referee-uneven-hint')).toContainText(/\S+.* pfeift 10-mal, das Team mit den wenigsten Einsätzen 3-mal\./);
    expect(await ohneQuerrollen(page)).toBeLessThanOrEqual(0);

    await page.locator('[data-testid="preview-publish"]').click();
    await expect(page).toHaveURL(/\/tournament\/(?!new)[^/?]+/, { timeout: 15000 });
  });
}
