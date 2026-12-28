/**
 * @W4-026 / @W4-010: Vor der Finalrunde liegt eine Pause, die die Mindestpause einhält; sie steht als eigene Zeile da.
 * 2 Gruppen mit je 3 Teams auf 2 Feldern, 10 Minuten Spielzeit, 2 Minuten Wechsel, 5 Minuten vor der Finalrunde,
 * Beginn 10:00: die Gruppenphase endet 10:58, die Finalrunde beginnt 14 Minuten später.
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const HINWEIS = 'Müsste ein Team sonst direkt weiterspielen, verlängert die App diese Pause.';

/** Zahlenfeld mit Minus- und Plus-Taste auf den Zielwert stellen. */
const stelle = async (page: Page, label: string, ziel: number): Promise<void> => {
  const feld = page.locator(`label:text-is("${label}")`).locator('..');
  const wert = async (): Promise<number> => Number((await feld.innerText()).replace(label, '').replace(/\D/g, ''));
  for (let ist = await wert(); ist !== ziel; ist = await wert()) {
    await feld.getByRole('button', { name: ist < ziel ? '+' : '−' }).click();
  }
};

test('@W4-026 Vorschau: Pause vor der Finalrunde mit Grund, am PC und am Handy; Hinweis am Eingabefeld', async ({ page }) => {
  const weiter = async (schritt: number): Promise<void> => {
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
  };
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  const datum = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await page.locator('input[type="date"]').first().fill(datum);
  await page.locator('input[type="time"]').first().fill('10:00');
  await weiter(2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(3);
  await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
  await stelle(page, 'Anzahl Teams', 6);
  await stelle(page, 'Anzahl Gruppen', 2);
  await stelle(page, 'Anzahl Felder', 2);
  await page.getByRole('button', { name: /Zeitplanung/ }).click();
  await expect(page.getByTestId('phase-break-hint')).toHaveText(HINWEIS);
  await weiter(4);
  await weiter(5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await page.locator('[data-testid="wizard-auto-assign-groups"]').click();
  await weiter(6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });

  await expect(page.getByTestId('phase-pause-row')).toHaveText('Pause 10:58–11:12 · Mindestpause');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('phase-pause-card')).toBeVisible();
  await expect(page.getByTestId('phase-pause-card')).toHaveText('Pause 10:58–11:12 · Mindestpause');
});
