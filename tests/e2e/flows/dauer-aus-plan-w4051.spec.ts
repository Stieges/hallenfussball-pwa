/**
 * @W4-051 (hf-xdnc): Die Schätzung im Assistenten nennt bei Gruppen dieselbe Dauer, aus der die Vorschau ihr Ende
 * rechnet. 6 Teams in 2 Gruppen auf 2 Feldern, 10 Minuten Spielzeit, 2 Minuten Wechsel, Beginn 10:00.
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

test('@W4-051 Schätzung bei Gruppen = Ende in der Vorschau', async ({ page }) => {
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  const datum = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await page.locator('input[type="date"]').first().fill(datum);
  await page.locator('input[type="time"]').first().fill('10:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
  await stelle(page, 'Anzahl Teams', 6);
  await stelle(page, 'Anzahl Gruppen', 2);
  await stelle(page, 'Anzahl Felder', 2);

  const schaetzung = page.getByTestId('duration-estimate');
  const gesamtdauer = async (): Promise<number> => {
    const gesamt = /Geschätzte Turnierdauer:\s*(?:(\d+) h )?(\d+) Minuten?/.exec(await schaetzung.innerText());
    return gesamt ? Number(gesamt[1] ?? 0) * 60 + Number(gesamt[2]) : 0;
  };
  // Formel ohne eingeplante Pausen: unter 58 Minuten Gruppenphase
  await expect(schaetzung).toContainText('Gruppenphase: 6 Spiele (~0 h 58 Minuten)');
  const minuten = await gesamtdauer();

  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await page.locator('[data-testid="wizard-auto-assign-groups"]').click();
  await weiter(page, 6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });

  // „Ende (ca.)“ steht im Turnierkopf, den es nur in der schmalen Ansicht gibt
  await page.setViewportSize({ width: 390, height: 844 });
  const uhr = 10 * 60 + minuten;
  const ende = `${String(Math.floor(uhr / 60))}:${String(uhr % 60).padStart(2, '0')}`;
  await expect(page.locator('.tournament-header')).toContainText(new RegExp(`Ende \\(ca\\.\\):\\s*${ende}`));
});
