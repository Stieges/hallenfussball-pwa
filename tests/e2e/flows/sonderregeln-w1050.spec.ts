/**
 * E2E (offline, Gast): @W1-050 – „Sonderregeln“ gibt es im Assistenten nur für ein Bambini-Turnier; echter Bedienweg mit Wechsel hin und zurück.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { t } from '../helpers/i18n';

async function weiter(page: Page, schritt: number): Promise<void> {
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`\\?step=${String(schritt)}`));
}

async function zurueck(page: Page, schritt: number): Promise<void> {
  await page.getByTestId('wizard-footer-bar').getByRole('button', { name: t('wizard:navigation.back') }).click();
  await expect(page).toHaveURL(new RegExp(`\\?step=${String(schritt)}`));
}

test('@W1-050 Sonderregeln nur beim Bambini-Turnier, auch nach dem Wechsel hin und zurück', async ({ page }) => {
  const datum = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const sonderregeln = page.getByRole('button', { name: new RegExp(t('wizard:step2.specialRules')) });
  await page.goto('/#/tournament/new');
  await page.locator(`input[placeholder*="${t('wizard:step3.tournamentNamePlaceholder')}"]`).first().fill('Probe-Cup');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nord');
  await page.locator('input[type="date"]').first().fill(datum);
  await page.locator('input[type="time"]').first().fill('10:00');
  await page.getByTestId('wizard-age-class-group-uClasses').click();
  await page.getByTestId('wizard-age-class-chip-U11').click();
  await weiter(page, 2);
  await page.getByTestId('wizard-type-classic').click();
  await weiter(page, 3);
  await expect(page.getByRole('heading', { name: t('wizard:step2.title') })).toBeVisible();
  await expect(sonderregeln).toHaveCount(0);

  await zurueck(page, 2);
  await page.getByTestId('wizard-type-bambini').click();
  await page.getByRole('button', { name: t('wizard:typeSwitch.confirm'), exact: true }).click();
  await weiter(page, 3);
  await sonderregeln.click();
  await page.getByText(t('wizard:bambini.title')).click();
  await expect(page.getByRole('checkbox', { name: t('wizard:bambini.hideScores') })).toBeVisible();

  await zurueck(page, 2);
  await page.getByTestId('wizard-type-classic').click();
  await page.getByRole('button', { name: t('wizard:typeSwitch.confirm'), exact: true }).click();
  await weiter(page, 3);
  await expect(page.getByRole('heading', { name: t('wizard:step2.title') })).toBeVisible();
  await expect(sonderregeln).toHaveCount(0);
});
