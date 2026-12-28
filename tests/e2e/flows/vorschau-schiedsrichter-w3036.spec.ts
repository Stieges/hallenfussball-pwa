/**
 * @W3-036: In der Vorschau des Assistenten beim vierten Spiel von Hand einen Schiedsrichter eintragen. Die Vorschau
 * zeigt die Wahl weiter, das fertige Turnier trägt sie am selben Spiel. Ändert sich danach die Zahl der Felder, sagt
 * die App, dass neu eingeteilt werden muss. Am Handy (390) und am Laptop (1440).
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Nur für die Bild-Seite: Zielordner für Aufnahmen. */
const BILDER = process.env.SR_BILDER;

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

async function zurVorschau(page: Page): Promise<void> {
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });
}

async function oeffneVorschau(page: Page): Promise<void> {
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('09:00');
  await weiter(page, 2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(page, 3);
  await stelle(page, 'Anzahl Teams', 6);
  await stelle(page, 'Anzahl Felder', 2);
  await page.getByRole('button', { name: /Schiedsrichter/ }).and(page.locator('[aria-expanded]')).click();
  await page.getByLabel('Schiedsrichter-Modus').selectOption('organizer');
  await stelle(page, 'Anzahl Schiedsrichter', 4);
  await weiter(page, 4);
  await weiter(page, 5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await weiter(page, 6);
  await zurVorschau(page);
}

const editorSpiele = (page: Page) => page.locator('[data-testid^="referee-select-"]');

async function oeffneEditor(page: Page): Promise<void> {
  if ((await editorSpiele(page).count()) === 0) {
    await page.getByRole('heading', { name: /Manuelle Schiedsrichter-Zuweisung/ }).click();
  }
}

/** Gespeicherter Schiedsrichter des vierten Spiels im fertigen Turnier (dieses Gerät, ohne Konto). */
const gespeichert = (page: Page): Promise<number | null> =>
  page.evaluate(() => new Promise<number | null>((resolve) => {
    const open = indexedDB.open('hallenfussball');
    open.onsuccess = () => {
      const get = open.result.transaction('cache', 'readonly').objectStore('cache').get('tournaments');
      get.onsuccess = () => {
        const list = ((get.result as { value?: unknown } | undefined)?.value ?? []) as Array<{ status?: string; matches?: Array<{ matchNumber?: number; referee?: number }> }>;
        resolve(list.find((t) => t.status === 'published')?.matches?.find((m) => m.matchNumber === 4)?.referee ?? null);
        open.result.close();
      };
    };
  }));

/** Der gespeicherte Entwurf (dieses Gerät, ohne Konto). */
const entwurf = (page: Page): Promise<{ id: string; numberOfFields: number } | undefined> =>
  page.evaluate(() => new Promise<{ id: string; numberOfFields: number } | undefined>((resolve) => {
    const open = indexedDB.open('hallenfussball');
    open.onsuccess = () => {
      const get = open.result.transaction('cache', 'readonly').objectStore('cache').get('tournaments');
      get.onsuccess = () => {
        const list = ((get.result as { value?: unknown } | undefined)?.value ?? []) as Array<{ id: string; numberOfFields: number; status?: string }>;
        resolve(list.find((t) => t.status === 'draft'));
        open.result.close();
      };
    };
  }));

const bild = async (page: Page, name: string, breite: number): Promise<void> => {
  if (!BILDER) { return; }
  await expect(page.getByText('Gespeichert', { exact: true })).toHaveCount(0, { timeout: 15000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${BILDER}/${name}-${String(breite)}.png`, fullPage: true, animations: 'disabled' });
};

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`@W3-036 Hand-Zuteilung bleibt in der Vorschau und im Turnier (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffneVorschau(page);
    await oeffneEditor(page);
    const spiel4 = editorSpiele(page).nth(3);
    const vorher = await spiel4.inputValue();
    const wahl = vorher === '4' ? '3' : '4';

    await spiel4.selectOption(wahl);
    const trotzdem = page.getByRole('button', { name: 'Trotzdem zuweisen' });
    if (await trotzdem.isVisible()) { await trotzdem.click(); }
    await expect.soft(editorSpiele(page).nth(3)).toHaveValue(wahl);

    await page.locator('[data-testid="preview-publish"]').click();
    await expect(page).toHaveURL(/\/tournament\/(?!new)[^/?]+/, { timeout: 15000 });
    await expect.poll(() => gespeichert(page), { timeout: 15000 }).toBe(Number(wahl));
  });

  test(`@W3-036 nach geänderten Feldern sagt die Vorschau, dass neu eingeteilt werden muss (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffneVorschau(page);
    await oeffneEditor(page);
    const spiel4 = editorSpiele(page).nth(3);
    const wahl = (await spiel4.inputValue()) === '4' ? '3' : '4';
    await spiel4.selectOption(wahl);
    const trotzdem = page.getByRole('button', { name: 'Trotzdem zuweisen' });
    if (await trotzdem.isVisible()) { await trotzdem.click(); }
    const hinweis = page.getByTestId('referee-hand-stale-hint');
    await expect(hinweis).toHaveCount(0);

    await page.locator('[data-testid="preview-edit"]').click();
    await page.getByRole('tab', { name: /Modus/ }).click();
    await stelle(page, 'Anzahl Felder', 3);
    await weiter(page, 4);
    await weiter(page, 5);
    await weiter(page, 6);
    await zurVorschau(page);
    await bild(page, 'vorschau-geaendert', breite);

    await expect(hinweis).toContainText('1 Schiedsrichter-Wahl von Hand gilt nicht mehr. Bitte teile neu ein.');
    const taste = page.getByTestId('referee-hand-stale-dismiss');
    expect((await taste.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await taste.click();
    await expect(hinweis).toHaveCount(0);
  });

  test(`@W3-036 wieder geöffneter Entwurf: „Neuplanung prüfen“ verweist auf den Spielplan (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffneVorschau(page);
    await oeffneEditor(page);
    const spiel4 = editorSpiele(page).nth(3);
    const wahl = (await spiel4.inputValue()) === '4' ? '3' : '4';
    await spiel4.selectOption(wahl);
    const trotzdem = page.getByRole('button', { name: 'Trotzdem zuweisen' });
    if (await trotzdem.isVisible()) { await trotzdem.click(); }
    await page.locator('[data-testid="preview-edit"]').click();
    await page.getByRole('tab', { name: /Modus/ }).click();
    await stelle(page, 'Anzahl Felder', 3);
    await weiter(page, 4);
    await expect.poll(async () => (await entwurf(page))?.numberOfFields, { timeout: 15000 }).toBe(3);

    await page.goto(`/#/tournament/${(await entwurf(page))!.id}/edit?step=6`);
    await page.locator('[data-testid="wizard-show-preview"]').click();
    const fenster = page.getByRole('dialog');
    await expect(fenster.getByTestId('referee-hand-stale-hint')).toContainText('Bitte teile nach dem Fertigstellen im Spielplan neu ein.');
    if (BILDER) {
      await expect(page.getByText('Gespeichert', { exact: true })).toHaveCount(0, { timeout: 15000 });
      await fenster.screenshot({ path: `${BILDER}/neuplanung-${String(breite)}.png`, animations: 'disabled' });
    }
  });
}
