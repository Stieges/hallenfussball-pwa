/**
 * @TM-070 / @TM-071 Zeile 3 und @TM-165: Die Marke „neu besetzt“ steht beim neu besetzten Finale bis zum Anpfiff, nur bei Turnierleitung und Helfern.
 *  - Spielplan der Leitung (Laptop 1440 px und Handy 390 px): das Finale trägt „neu besetzt“, die Halbfinals tragen sie nicht (@EK-017 Gegenbeispiel)
 *  - Cockpit (geöffnetes Spiel): die Marke steht vor dem Anpfiff und ist nach dem Anpfiff weg
 *  - Zuschauer-Seite: zeigt die Marke nie, auch wenn die Daten des Geräts `reassignedAt` tragen
 * Offline (lokaler Speicher, keine Produktion). Bilder nach TM165_BILDER (sonst in den Ausgabeordner). Läuft nur im Projekt `desktop` (setzt die Fenstergröße selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { CODE, FINALE, HF1, HF2, ID, PLATZ3, neuBesetztTurnier } from './helpers/neuBesetztTurnier';

/** Die Geräteuhr steht vor dem ersten Anstoß nach den Halbfinals (Spiel um Platz 3, 10:20 Ortszeit): nie „überfällig“ im Bild. */
const JETZT = new Date('2026-03-14T09:15:00.000Z');
const turnier = (): Record<string, unknown> => neuBesetztTurnier();

const GERAETE = [{ name: 'laptop', width: 1440, height: 900 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'handy', width: 390, height: 844 }] as const;

async function oeffne(page: Page, seed: (d: Record<string, unknown>) => Promise<void>, ziel: string, breite: number, hoehe: number, thema: 'light' | 'dark' = 'light'): Promise<void> {
  await page.setViewportSize({ width: breite, height: hoehe });
  await page.clock.setFixedTime(JETZT);
  await page.emulateMedia({ colorScheme: thema });
  await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
  await seed({ tournaments: [turnier()] });
  await page.goto(ziel);
}

async function bild(page: Page, outputDir: string, name: string): Promise<void> {
  const ordner = process.env.TM165_BILDER ?? outputDir;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: join(ordner, `${name}.png`) }); // Fensterausschnitt (die feste Leiste liegt am unteren Rand, nicht mitten im Bild)
}

const markeAmFinale = (page: Page) => page.locator(`[data-testid="match-neu-besetzt-${FINALE}"]:visible`);

test.describe('@TM-165 Marke „neu besetzt“', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const g of GERAETE) {
    for (const thema of ['light', 'dark'] as const) {
      test(`@TM-070 Zeile 3 · Spielplan der Leitung · ${g.name} · ${thema}: das neu besetzte Finale trägt „neu besetzt“, die Halbfinals nicht`, async ({ page, seedIndexedDB }, testInfo) => {
        await oeffne(page, seedIndexedDB, `/#/tournament/${ID}/schedule`, g.width, g.height, thema);
        await expect(markeAmFinale(page).first()).toBeVisible({ timeout: 15000 });
        await expect(markeAmFinale(page).first()).toHaveText(/neu besetzt/);
        await expect(page.locator(`[data-testid="match-neu-besetzt-${PLATZ3}"]:visible`).first()).toBeVisible();
        await bild(page, testInfo.outputDir, `spielplan-oben-${g.name}-${thema}`); // Karte „Nächstes Spiel · Spiel um Platz 3“ mit Marke
        await expect(page.locator(`[data-testid="match-neu-besetzt-${PLATZ3}"]:visible`)).toHaveCount(2); // Karte oben und Finalrunde
        await expect(markeAmFinale(page)).toHaveCount(1);
        for (const hf of [HF1, HF2]) {
          await expect(page.locator(`[data-testid="match-neu-besetzt-${hf}"]`)).toHaveCount(0);
        }
        await markeAmFinale(page).last().scrollIntoViewIfNeeded();
        await bild(page, testInfo.outputDir, `spielplan-finalrunde-${g.name}-${thema}`);
      });
    }

    test(`@TM-165 · Cockpit · ${g.name}: die Marke steht vor dem Anpfiff und ist nach dem Anpfiff weg`, async ({ page, seedIndexedDB }, testInfo) => {
      await oeffne(page, seedIndexedDB, `/#/tournament/${ID}/live?f=1`, g.width, g.height);
      await expect(page.getByTestId('match-start-button')).toBeEnabled({ timeout: 20000 });
      await expect(page.getByTestId('cockpit-neu-besetzt')).toBeVisible();
      await expect(page.getByTestId('cockpit-neu-besetzt')).toHaveText(/neu besetzt/);
      if (await page.getByTestId('cockpit-naechstes').isVisible()) {
        await expect(page.getByTestId('cockpit-naechstes-neu-besetzt')).toBeVisible(); // Zeile „Nächstes“: Finale
        await page.getByTestId('cockpit-naechstes').screenshot({ path: join(process.env.TM165_BILDER ?? testInfo.outputDir, `cockpit-naechstes-${g.name}.png`) });
      }
      await bild(page, testInfo.outputDir, `cockpit-vor-anpfiff-${g.name}`);
      await page.getByTestId('match-start-button').click();
      await expect(page.getByTestId('match-start-button')).toHaveCount(0);
      await expect(page.getByTestId('cockpit-neu-besetzt')).toHaveCount(0);
      await bild(page, testInfo.outputDir, `cockpit-nach-anpfiff-${g.name}`);
    });
  }

  test('@TM-165 · Zuschauer-Seite: nie „neu besetzt“, auch wenn die Daten reassignedAt tragen', async ({ page, seedIndexedDB }, testInfo) => {
    await oeffne(page, seedIndexedDB, `/#/live/${CODE}`, 1440, 900);
    await expect(page.getByText('Hallencup Nord').first()).toBeVisible({ timeout: 25000 });
    await expect(page.getByText('Finale').first()).toBeVisible();
    await expect(page.locator('[data-neu-besetzt]')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toMatch(/neu besetzt/i);
    await bild(page, testInfo.outputDir, 'zuschauer-laptop');
  });
});
