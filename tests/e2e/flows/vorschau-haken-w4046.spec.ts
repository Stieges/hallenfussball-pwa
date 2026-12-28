/**
 * @W4-046 / @W4-001: Haken „Halbfinale gleichzeitig austragen“ in der Vorschau wegnehmen und sofort fertigstellen.
 * Der Spielplan des Turniers hat dieselben Anstöße wie die Vorschau und endet damit zur selben Zeit.
 * 8 Teams in 2 Gruppen auf 2 Feldern mit Halbfinale und Finale.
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

/**
 * Alle sichtbaren Anstoßzeiten der Spielliste, sortiert. „Ende (ca.)“ im Kopf der Vorschau ist auch eine Uhrzeit,
 * aber kein Anstoß, und wird abgezogen.
 */
const anstoesse = async (page: Page): Promise<string[]> => {
  const zeiten = (await page.getByText(/^\d\d:\d\d$/).filter({ visible: true }).allInnerTexts()).map((s) => s.trim()).sort();
  const kopf = page.getByTestId('preview-end-time');
  if ((await kopf.count()) > 0) {
    const ende = /\d\d:\d\d/.exec(await kopf.innerText())?.[0] ?? '';
    zeiten.splice(zeiten.indexOf(ende), 1);
  }
  return zeiten;
};

/**
 * Nach „Turnier fertigstellen“: erst wenn die Vorschau weg ist, gehören die gelesenen Zeiten zum Spielplan des Turniers.
 * Die Adresse wechselt schon vorher, während die Vorschau noch steht.
 */
async function warteAufTurnier(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/tournament\/(?!new)[^/?]+/, { timeout: 15000 });
  await expect(page.getByTestId('preview-publish')).toHaveCount(0, { timeout: 15000 });
}

async function oeffneVorschau(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  const datum = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await page.locator('input[type="date"]').first().fill(datum);
  await page.locator('input[type="time"]').first().fill('09:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
  await stelle(page, 'Anzahl Teams', 8);
  await stelle(page, 'Anzahl Felder', 2);
  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await page.locator('[data-testid="wizard-auto-assign-groups"]').first().click();
  await weiter(page, 6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });
}

test('@W4-046 Haken weg und fertigstellen: der Spielplan des Turniers endet wie die Vorschau', async ({ page }) => {
  await oeffneVorschau(page);
  const ende = page.getByTestId('preview-end-time');
  const haken = page.getByRole('checkbox', { name: 'Halbfinale gleichzeitig austragen' });
  await expect(haken).toBeChecked();
  const endeMitHaken = await ende.innerText();
  const mitHaken = await anstoesse(page);

  await haken.uncheck();
  await expect(ende).not.toHaveText(endeMitHaken, { useInnerText: true });
  const gezeigt = await anstoesse(page);
  expect(gezeigt.at(-1)).not.toBe(mitHaken.at(-1));

  await page.locator('[data-testid="preview-publish"]').click();
  await warteAufTurnier(page);
  await expect.poll(async () => anstoesse(page), { timeout: 15000 }).toEqual(gezeigt);
});

test('@W4-046 Haken weg und im selben Zug fertigstellen: die Änderung gilt trotzdem', async ({ page }) => {
  await oeffneVorschau(page);
  const haken = page.getByRole('checkbox', { name: 'Halbfinale gleichzeitig austragen' });
  await haken.uncheck();
  const gezeigt = await anstoesse(page);
  await haken.check();

  // beide Klicks in einer Aufgabe des Browsers, ohne dass dazwischen neu gezeichnet werden kann
  await page.evaluate(() => {
    document.querySelector<HTMLInputElement>('.finals-config-box input[type="checkbox"]')!.click();
    document.querySelector<HTMLButtonElement>('[data-testid="preview-publish"]')!.click();
  });
  await warteAufTurnier(page);
  await expect.poll(async () => anstoesse(page), { timeout: 15000 }).toEqual(gezeigt);
});
