/**
 * @W3-047, @W3-046: „Veranstalter stellt“ schlägt so viele Schiedsrichter wie Felder vor. Stellt Olli weniger ein,
 * sagt die Vorschau, wie viele Spiele noch keinen haben, und das Turnier lässt sich trotzdem fertigstellen.
 * Dasselbe gilt für „Neuplanung prüfen“ beim wieder geöffneten Entwurf. Am Handy (390) und am Laptop (1440).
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

/** Neues Turnier mit 8 Teams, 3 Feldern und nur 2 Schiedsrichtern bis zur Vorschau. */
async function zurVorschau(page: Page): Promise<void> {
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('09:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await stelle(page, 'Anzahl Teams', 8);
  await stelle(page, 'Anzahl Felder', 3);
  await page.getByRole('button', { name: /Schiedsrichter/ }).and(page.locator('[aria-expanded]')).click();
  await page.getByLabel('Schiedsrichter-Modus').selectOption('organizer');
  expect(await zahl(page, 'Anzahl Schiedsrichter')).toBe(3);
  await stelle(page, 'Anzahl Felder', 4);
  expect(await zahl(page, 'Anzahl Schiedsrichter')).toBe(4);
  await stelle(page, 'Anzahl Felder', 3);
  await stelle(page, 'Anzahl Schiedsrichter', 2);
  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await weiter(page, 6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });
}

/** Gespeichertes Turnier dieses Geräts (ohne Konto): Kennung, Stand und Zahl der Spiele ohne Schiedsrichter. */
const gespeichert = (page: Page): Promise<{ id: string; status?: string; offen: number } | undefined> =>
  page.evaluate(() => new Promise<{ id: string; status?: string; offen: number } | undefined>((resolve) => {
    const open = indexedDB.open('hallenfussball');
    open.onsuccess = () => {
      const get = open.result.transaction('cache', 'readonly').objectStore('cache').get('tournaments');
      get.onsuccess = () => {
        const list = ((get.result as { value?: unknown } | undefined)?.value ?? []) as Array<{ id: string; status?: string; matches?: Array<{ referee?: number }> }>;
        const t = list[0];
        resolve(t && { id: t.id, status: t.status, offen: (t.matches ?? []).filter((m) => m.referee === undefined).length });
        open.result.close();
      };
    };
  }));

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`@W3-046 @W3-047 Vorgabe folgt den Feldern, offene Spiele werden gemeldet (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await zurVorschau(page);

    const hinweis = page.getByTestId('referee-open-hint');
    await expect(hinweis).toHaveCount(1);
    await page.getByRole('heading', { name: /Manuelle Schiedsrichter-Zuweisung/ }).click();
    const offen = await page.locator('[data-testid^="referee-select-"]')
      .evaluateAll((felder) => felder.filter((feld) => (feld as HTMLSelectElement).value === '').length);
    expect(offen).toBeGreaterThan(1);
    await expect(hinweis).toContainText(`${String(offen)} Spiele haben noch keinen Schiedsrichter`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.locator('[data-testid="preview-publish"]').click();
    await expect(page).toHaveURL(/\/tournament\/(?!new)[^/?]+/, { timeout: 15000 });
  });

  test(`@W3-046 wieder geöffneter Entwurf: „Neuplanung prüfen“ nennt die offenen Spiele (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await zurVorschau(page);
    await expect.poll(async () => (await gespeichert(page))?.status, { timeout: 15000 }).toBe('draft');

    await page.goto(`/#/tournament/${(await gespeichert(page))!.id}/edit?step=6`);
    await page.locator('[data-testid="wizard-show-preview"]').click();
    const hinweis = page.getByRole('dialog').getByTestId('referee-open-hint');
    await expect(hinweis).toHaveCount(1);
    const genannt = Number(/(\d+) Spiele? ha/.exec(await hinweis.innerText())?.[1]);
    expect(genannt).toBeGreaterThan(1);

    await page.getByTestId('replan-confirm').click();
    await expect.poll(async () => (await gespeichert(page))?.status, { timeout: 15000 }).toBe('published');
    expect((await gespeichert(page))!.offen).toBe(genannt);
  });
}
