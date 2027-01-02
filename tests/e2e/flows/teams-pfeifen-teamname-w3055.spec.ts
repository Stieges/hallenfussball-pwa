/**
 * @W3-055: Vom Assistenten bis ins Cockpit mit „Teams pfeifen“ – überall steht der Teamname, nie „Schiedsrichter 3“.
 * Vorschau, Spielplan, Planeditor (Liste und Raster) und Cockpit, am Handy (390) und am Laptop (1440), ein Teamname mit
 * 47 Zeichen.
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const LANG = 'Sportfreunde Oberweiler-Niederstetten 1919 e.V.';
const TEAMS = [LANG, 'FC Nordheim', 'SV Süd', 'TSV Westhausen', 'SG Osttal/Mitterfeld', 'VfB Talheim'];
const NUMMER = /Schiedsrichter:? ?\d/;

const weiter = async (page: Page, schritt: number): Promise<void> => {
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
};

const stelle = async (page: Page, label: string, ziel: number): Promise<void> => {
  const feld = page.locator(`label:text-is("${label}")`).locator('..');
  const wert = async (): Promise<number> => Number((await feld.innerText()).replace(label, '').replace(/\D/g, ''));
  for (let ist = await wert(); ist !== ziel; ist = await wert()) {
    await feld.getByRole('button', { name: ist < ziel ? '+' : '−' }).click();
  }
};

async function zurVorschau(page: Page): Promise<void> {
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('09:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await stelle(page, 'Anzahl Teams', TEAMS.length);
  await stelle(page, 'Anzahl Felder', 2);
  await page.getByRole('button', { name: /Schiedsrichter/ }).and(page.locator('[aria-expanded]')).click();
  await page.getByLabel('Schiedsrichter-Modus').selectOption('teams');
  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  const namen = page.locator('[class*="teamNameInput"] input');
  await expect(namen).toHaveCount(TEAMS.length);
  for (const [i, name] of TEAMS.entries()) { await namen.nth(i).fill(name); }
  await weiter(page, 6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });
}

const ohneQuerrollen = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Alle sichtbaren Schiedsrichter-Zeilen nennen ein Team aus der Liste; nirgends steht eine Nummer. */
async function nurTeamnamen(page: Page, zeilen = page.locator('[data-testid^="referee-of-"]:visible')): Promise<void> {
  await expect(zeilen.first()).toBeVisible();
  for (const zeile of await zeilen.allTextContents()) {
    expect(TEAMS.some((name) => zeile.endsWith(`Schiedsrichter: ${name}`)), zeile).toBe(true);
  }
  expect(await page.locator('body').innerText()).not.toMatch(NUMMER);
  expect(await ohneQuerrollen(page)).toBeLessThanOrEqual(0);
}

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`@W3-055 Assistent bis Cockpit: überall der Teamname (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await zurVorschau(page);
    await nurTeamnamen(page);

    // Auswahl in der Vorschau: der gewählte Teamname steht ganz da, nichts wird mit „…“ abgeschnitten
    await page.getByRole('heading', { name: /Manuelle Schiedsrichter-Zuweisung/ }).click();
    const auswahl = page.locator('.referee-assignment-editor [data-select-value]').first();
    await expect(auswahl).toBeVisible();
    expect(await auswahl.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

    await page.locator('[data-testid="preview-publish"]').click();
    await expect(page).toHaveURL(/\/tournament\/(?!new)[^/?]+/, { timeout: 15000 });
    const id = /tournament\/([^/?]+)/.exec(page.url())?.[1] ?? '';

    await page.goto(`/#/tournament/${id}/schedule`);
    await expect(page.getByTestId('schedule-edit-start')).toBeVisible({ timeout: 15000 });
    await nurTeamnamen(page);

    await page.getByTestId('schedule-edit-start').click();
    // Handy: Abzeichen an der Karte statt Auswahlfeld, der Vorlesename nennt das Team
    const zuteilung = breite < 768
      ? page.getByRole('button', { name: `Schiedsrichter: ${LANG}` }).first()
      : page.locator('[data-select-value]:visible', { hasText: LANG }).first();
    await expect(zuteilung).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(NUMMER);

    if (breite >= 1280) {
      await page.getByTestId('schedule-view-grid').click();
      await nurTeamnamen(page);
    }

    await page.goto(`/#/tournament/${id}/live`);
    await nurTeamnamen(page);
  });
}
