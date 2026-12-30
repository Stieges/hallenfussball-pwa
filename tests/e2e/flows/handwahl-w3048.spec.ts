/**
 * @W3-048: „Kein Schiedsrichter“ als Wahl von Hand bleibt beim Fertigstellen erhalten.
 * @W3-049: Entfallen beim Neuplanen Wahlen von Hand, sagt die App das vor dem Bestätigen.
 * @W3-046: „Schiedsrichter verteilen“ im Spielplan nennt die offenen Spiele. Am Handy (390) und am Laptop (1440).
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

async function zurVorschau(page: Page): Promise<void> {
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await expect(page.locator('[data-testid="preview-publish"]')).toBeVisible({ timeout: 15000 });
}

async function oeffneVorschau(page: Page, schiedsrichter = 4): Promise<void> {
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
  await stelle(page, 'Anzahl Schiedsrichter', schiedsrichter);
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

interface Gespeichert { id: string; status?: string; matches: Array<{ matchNumber?: number; referee?: number }> }

const veroeffentlicht = (page: Page): Promise<Gespeichert | undefined> =>
  page.evaluate(() => new Promise<Gespeichert | undefined>((resolve) => {
    const open = indexedDB.open('hallenfussball');
    open.onsuccess = () => {
      const get = open.result.transaction('cache', 'readonly').objectStore('cache').get('tournaments');
      get.onsuccess = () => {
        const list = ((get.result as { value?: unknown } | undefined)?.value ?? []) as Gespeichert[];
        resolve(list.find((t) => t.status === 'published'));
        open.result.close();
      };
    };
  }));

async function waehle(page: Page, nr: number, wert: string): Promise<void> {
  await oeffneEditor(page);
  const select = editorSpiele(page).nth(nr);
  await select.selectOption(wert);
  // Die Rückfrage bei Zeitkonflikt kommt erst nach dem Zeichnen; fertig ist die Wahl, wenn die Auswahl sie zeigt
  const trotzdem = page.getByRole('button', { name: 'Trotzdem zuweisen' });
  await expect(async () => {
    if (await trotzdem.isVisible()) { await trotzdem.click(); }
    await expect(select).toHaveValue(wert, { timeout: 500 });
    await expect(trotzdem).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 10000 });
}

async function stelleFertig(page: Page): Promise<string> {
  await page.getByTestId('preview-publish').click();
  await expect(page).toHaveURL(/\/tournament\/(?!new)[^/?]+/, { timeout: 15000 });
  await expect.poll(async () => (await veroeffentlicht(page))?.id, { timeout: 15000 }).toBeTruthy();
  return (await veroeffentlicht(page))!.id;
}

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`@W3-048 „Kein Schiedsrichter“ bleibt in der Vorschau und im Turnier (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffneVorschau(page);
    await waehle(page, 3, '');
    await expect(editorSpiele(page).nth(3)).toHaveValue('');
    const zuruecksetzen = page.getByTestId('referee-reset');
    await expect(zuruecksetzen).toBeVisible();
    // ganz im Bild, auch am Handy
    const taste = (await zuruecksetzen.boundingBox())!;
    const block = (await page.locator('.referee-assignment-editor').boundingBox())!;
    expect(taste.x + taste.width).toBeLessThanOrEqual(block.x + block.width);
    await expect(page.getByTestId('referee-open-hint')).toHaveCount(0);
    await stelleFertig(page);
    const spiel = async () => (await veroeffentlicht(page))?.matches.find((m) => m.matchNumber === 4);
    await expect.poll(async () => (await spiel())?.matchNumber, { timeout: 15000 }).toBe(4);
    expect((await spiel())?.referee).toBeUndefined();
  });

  test(`@W3-049 Neuplanen eines festgelegten Turniers nennt die entfallende Wahl (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffneVorschau(page);
    await oeffneEditor(page);
    // ein anderer als der vorgeschlagene, sonst wäre es keine Wahl
    await waehle(page, 3, (await editorSpiele(page).nth(3).inputValue()) === '4' ? '3' : '4');
    const id = await stelleFertig(page);
    await page.goto(`/#/tournament/${id}/edit?step=3`);
    await stelle(page, 'Anzahl Felder', 3);
    for (const schritt of [4, 5, 6]) {
      await page.getByRole('button', { name: 'Weiter', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`step=${String(schritt)}`));
    }
    await page.getByTestId('wizard-show-preview').click();
    const fenster = page.getByRole('dialog');
    await expect(fenster.getByTestId('referee-hand-lost-hint')).toContainText('1 Schiedsrichter-Wahl von Hand entfällt.');
    await expect(fenster.getByTestId('referee-hand-games')).toContainText('Betrifft:');
    await expect(fenster.getByTestId('replan-confirm')).toBeEnabled();
  });

  test(`@W3-046 „Schiedsrichter verteilen“ nennt die offenen Spiele (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffneVorschau(page, 1);
    const id = await stelleFertig(page);
    await page.goto(`/#/tournament/${id}/schedule`);
    await page.getByTestId('schedule-edit-start').click();
    await page.getByTestId('schedule-redistribute-sr').click();
    await expect(page.getByText(/\d+ Spiele haben noch keinen Schiedsrichter/)).toBeVisible();
  });
}
