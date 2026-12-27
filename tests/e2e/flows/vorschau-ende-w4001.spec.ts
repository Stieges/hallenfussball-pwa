/**
 * @W4-001 / @W4-051: Die Vorschau im Assistenten zeigt „Ende (ca.)“ auch am PC, wo der Turnierkopf ausgeblendet ist,
 * und mit demselben Wert wie der Turnierkopf in der schmalen Ansicht.
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const weiter = async (page: Page, schritt: number): Promise<void> => {
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
};

test('@W4-001 Vorschau am PC: voraussichtliches Ende im farbigen Kopf, wie im Turnierkopf am Handy', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  const datum = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await page.locator('input[type="date"]').first().fill(datum);
  await page.locator('input[type="time"]').first().fill('10:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await weiter(page, 6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });

  const ende = page.getByTestId('preview-end-time');
  const kopf = page.locator('.tournament-header');
  await expect(kopf).toBeHidden();
  await expect(ende).toBeVisible();
  await expect(ende).toContainText('Ende (ca.)');
  await expect(ende).toContainText(/\d\d:\d\d/);
  const uhrzeit = /\d\d:\d\d/.exec(await ende.innerText())?.[0] ?? '';

  // Bei 1280 Breite stehen alle sieben Felder in einer Zeile, und keines ist abgeschnitten.
  const felder = page.locator('.tournament-info-grid > div');
  await expect(felder).toHaveCount(7);
  const masse = await felder.evaluateAll((elemente) => elemente.map((feld) => ({
    oben: Math.round(feld.getBoundingClientRect().top),
    abgeschnitten: [feld, ...feld.querySelectorAll('span')].some((e) => e.scrollWidth > feld.clientWidth + 1),
  })));
  expect(new Set(masse.map((m) => m.oben)).size).toBe(1);
  expect(masse.filter((m) => m.abgeschnitten)).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(ende).toBeVisible();
  await expect(kopf).toContainText(new RegExp(`Ende \\(ca\\.\\):\\s*${uhrzeit}`));
});
