/**
 * @W2A-084 „Punkte“ lässt sich bei den Platzierungsregeln nicht ausschalten – im Assistenten am Handy (360 px) und am PC:
 * kein Schalter, Hinweis „immer an“, Tastaturweg ohne Lücke, Zeile ohne Sprung gegenüber den übrigen Zeilen.
 * Läuft gegen den lokalen Dev-Server ohne Supabase; nie gegen die Produktion.
 */
import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';

const SIZES = [{ name: 'PC', width: 1440, height: 900 }, { name: 'Handy', width: 360, height: 740 }] as const;

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
});

async function openRules(page: Page): Promise<Locator> {
  await page.goto('/#/tournament/new?step=3');
  await page.getByRole('button', { name: /Tabellenregeln/ }).click();
  const list = page.getByRole('list', { name: 'Platzierungskriterien, sortierbar' });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  return list;
}

const box = async (locator: Locator) => {
  const result = await locator.boundingBox();
  if (result === null) { throw new Error('Element ohne Fläche'); }
  return result;
};

for (const size of SIZES) {
  test(`@W2A-084 ${size.name}: alles Abschaltbare aus – „Punkte“ bleibt an, ohne Schalter, Zeile springt nicht`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const list = await openRules(page);
    const points = list.getByRole('listitem', { name: /^Punkte,/ });
    const goals = list.getByRole('listitem', { name: /^Erzielte Tore,/ });

    const off = list.getByRole('button', { name: /Kriterium deaktivieren/ });
    await expect(off).toHaveCount(3);
    for (let left = 3; left > 0; left -= 1) {
      await off.first().click();
      await expect(off).toHaveCount(left - 1);
    }

    await expect(points).toHaveAccessibleName('Punkte, Position 1 von 4, immer an');
    await expect(points.getByRole('button', { name: /Kriterium/ })).toHaveCount(0);
    const hint = points.getByTestId('placement-always-on');
    await expect(hint).toHaveText('immer an');

    // Kein Sprung: die Pfeile sitzen wie in einer Zeile mit Schalter (gleiche Kante links, gleicher Abstand nach unten);
    // der Hinweis steht ganz sichtbar in der Zeile
    const pointsBox = await box(points);
    const goalsBox = await box(goals);
    const pointsDown = await box(points.getByRole('button', { name: 'Nach unten verschieben' }));
    const goalsDown = await box(goals.getByRole('button', { name: 'Nach unten verschieben' }));
    expect(Math.abs(pointsDown.x - goalsDown.x)).toBeLessThanOrEqual(1);
    const below = (row: { y: number; height: number }, button: { y: number; height: number }) => row.y + row.height - (button.y + button.height);
    expect(Math.abs(below(pointsBox, pointsDown) - below(goalsBox, goalsDown))).toBeLessThanOrEqual(1);
    const hintBox = await box(hint);
    const overflow = await hint.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(pointsBox.x + pointsBox.width);
    expect(hintBox.y + hintBox.height).toBeLessThanOrEqual(pointsBox.y + pointsBox.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);

    // Reihenfolge weiter änderbar, mit der Tastatur; nach den Pfeilen folgt der Griff der nächsten Zeile, kein Schalter
    const down = points.getByRole('button', { name: 'Nach unten verschieben' });
    await down.focus();
    await page.keyboard.press('Tab');
    await expect(list.getByRole('listitem').nth(1).getByRole('button', { name: 'Ziehen zum Neuordnen' })).toBeFocused();
    await down.focus();
    await page.keyboard.press('Enter');
    await expect(list.getByRole('listitem').nth(1)).toHaveAccessibleName('Punkte, Position 2 von 4, immer an');
  });
}
