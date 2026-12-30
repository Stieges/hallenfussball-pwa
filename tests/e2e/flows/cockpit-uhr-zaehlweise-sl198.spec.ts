/**
 * E2E (Gast, lokal) @SL-198 – die große Uhr im Cockpit folgt der eingestellten Zählrichtung (Befund C-COCKPIT-UHR-OHNE-ZAEHLWEISE).
 * Die Turnierleitung stellt in den Einstellungen (Admin → Match Cockpit) „Vorwärts (gespielte Zeit)“ ein und liest danach die Uhr,
 * am Handy und am PC. Spiel über 9 Minuten wie im Record; die Zeit steht über `page.clock` fest.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { cup, ID, anpfeifen, unterkante } from '../helpers/laptopCup';

const START = new Date('2026-03-14T09:30:00.000Z');
const nach = (sekunden: number): Date => new Date(START.getTime() + sekunden * 1000);

async function stelleVorwaertsEin(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/admin/match-cockpit`);
  const richtung = page.getByRole('combobox', { name: 'Zählrichtung der Uhr' });
  await expect(richtung).toBeVisible({ timeout: 15000 });
  await richtung.selectOption({ label: 'Vorwärts (gespielte Zeit)' });
  await expect(richtung).toHaveValue('elapsed');
}

for (const geraet of [
  { name: 'Handy', viewport: { width: 390, height: 844 } },
  { name: 'PC', viewport: { width: 1440, height: 900 } },
]) {
  test.describe(`@SL-198 Zählrichtung der Uhr (${geraet.name})`, () => {
    test.use({ viewport: geraet.viewport });

    test.beforeEach(async ({ browserName: _b }, testInfo) => {
      test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
    });

    test('„vorwärts“: die Uhr zählt die gespielte Zeit, darunter steht die Restzeit; der Dialog zeigt dieselbe Zeit', async ({ page, seedIndexedDB }) => {
      await page.clock.setFixedTime(START);
      await seedIndexedDB({ tournaments: [cup({ minuten: 9, perioden: 1 })] });
      await stelleVorwaertsEin(page);
      await anpfeifen(page);
      await page.clock.setFixedTime(nach(220));

      await expect(page.getByTestId('scoreboard-clock-rest')).toHaveText('3:40');
      await expect(page.getByTestId('scoreboard-clock-label')).toHaveText('Gespielt');
      await expect(page.getByTestId('scoreboard-clock-sub')).toHaveText('Restzeit 5:20');
      await expect(page.getByTestId('scoreboard')).not.toContainText('Gespielt 3:40');

      await page.getByTestId('cockpit-more-button').click();
      await page.getByTestId('mehr-uhr-korrigieren').click();
      const dialog = page.getByRole('dialog', { name: /Spielzeit|Zeit/ });
      await expect(dialog.getByTestId('time-adjust-stepper')).toContainText('3:40');
      await dialog.getByRole('button', { name: '10 Sekunden mehr' }).click();
      await dialog.getByRole('button', { name: 'Übernehmen' }).click();
      await expect(page.getByTestId('scoreboard-clock-rest')).toHaveText('3:50');
    });
  });
}

test.describe('@SL-061 @SL-198 Laptop: „vorwärts“ schiebt keine Taste aus dem Bild', () => {
  test.beforeEach(async ({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
  });

  for (const hoehe of [620, 800]) {
    test(`1280 × ${String(hoehe)}: Foul, Zeitstrafe und Karte stehen ohne Scrollen über der Leiste`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: 1280, height: hoehe });
      await seedIndexedDB({ tournaments: [cup({ einstellungen: { timerDirection: 'elapsed' } })] });
      await anpfeifen(page);
      await expect(page.getByTestId('scoreboard-clock-sub')).toContainText('Restzeit');
      const leiste = await page.getByRole('toolbar').boundingBox();
      expect(await unterkante(page, 'penalty-button-home')).toBeLessThanOrEqual(Math.round(leiste?.y ?? 0));
    });
  }
});
