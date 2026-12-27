/**
 * @W4-051: Die beim Anlegen erzeugte Vorschau behält die eingeplanten Pausen der Gruppenphase in den Uhrzeiten.
 * 6 Teams „jeder gegen jeden“ auf 2 Feldern, 10 Minuten Spielzeit, 2 Minuten Wechsel, Beginn 10:00:
 * mit dem besten Plan (@W4-052) und seinen Pausen endet das Turnier um 12:10 (verdichtet wäre es 11:46).
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const weiter = async (page: Page, schritt: number): Promise<void> => {
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
};

/** Zahlenfeld mit Minus- und Plus-Taste auf den Zielwert stellen. */
const stelle = async (page: Page, label: string, ziel: number): Promise<void> => {
  const feld = page.locator(`label:text-is("${label}")`).locator('..');
  const wert = async (): Promise<number> => Number((await feld.innerText()).replace(label, '').replace(/\D/g, ''));
  for (let ist = await wert(); ist !== ziel; ist = await wert()) {
    await feld.getByRole('button', { name: ist < ziel ? '+' : '−' }).click();
  }
};

test('@W4-051 Vorschau: Anstöße und Ende behalten die Pausen der Gruppenphase', async ({ page }) => {
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  const datum = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await page.locator('input[type="date"]').first().fill(datum);
  await page.locator('input[type="time"]').first().fill('10:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await page.locator('select').filter({ has: page.locator('option[value="roundRobin"]') }).selectOption('roundRobin');
  await stelle(page, 'Anzahl Teams', 6);
  await stelle(page, 'Anzahl Felder', 2);
  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await weiter(page, 6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });

  // „Ende (ca.)“ steht im Turnierkopf, den es nur in der schmalen Ansicht gibt
  await page.setViewportSize({ width: 390, height: 844 });
  const kopf = page.locator('.tournament-header');
  await expect(kopf).toContainText(/Ende \(ca\.\):\s*12:10/);
  await expect(page.getByText('12:00', { exact: true }).filter({ visible: true })).toHaveCount(2);
});
