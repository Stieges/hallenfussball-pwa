/**
 * Finalrunde im Turnier-Assistenten, Schritt „Modus“ (@TM-229, Befund C-FINALRUNDE-RUNDENWAHL-HANDY-ABGESCHNITTEN):
 * Am Handy (360 und 390 px) ist die Auswahl „Entscheidung je K.-o.-Runde“ vollständig sichtbar, auch mit dem längsten
 * Eintrag. Dazu @W4-046: ohne Viertelfinale im Plan kein Haken dafür.
 */
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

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

/** Liegt ganz im Fenster, und der gewählte Eintrag passt ohne Abschneiden hinein (Breite des Textes gemessen). */
const messe = (auswahl: Locator): Promise<{ links: number; rechts: number; fenster: number; frei: number; text: number; hoehe: number }> =>
  auswahl.evaluate((element) => {
    const select = element as HTMLSelectElement;
    const box = select.getBoundingClientRect();
    const stil = getComputedStyle(select);
    const messer = document.createElement('canvas').getContext('2d')!;
    messer.font = `${stil.fontWeight} ${stil.fontSize} ${stil.fontFamily}`;
    const pfeil = 20; // Platz für den Pfeil der Auswahl
    return {
      links: box.left,
      rechts: box.right,
      fenster: document.documentElement.clientWidth,
      frei: select.clientWidth - parseFloat(stil.paddingLeft) - parseFloat(stil.paddingRight) - pfeil,
      text: messer.measureText(select.options[select.selectedIndex].text).width,
      hoehe: box.height,
    };
  });

for (const breite of [360, 390] as const) {
  test(`@TM-229 Entscheidung je K.-o.-Runde bei ${String(breite)} px vollständig sichtbar`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: 844 });
    await page.goto('/#/tournament/new');
    await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
    await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
    await page.locator('input[type="date"]').first().fill('2030-01-05');
    await page.locator('input[type="time"]').first().fill('10:00');
    await weiter(page, 2);
    await page.getByTestId('wizard-type-classic').click();
    await weiter(page, 3);
    await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
    await stelle(page, 'Anzahl Teams', 8);
    await stelle(page, 'Anzahl Gruppen', 2);
    await stelle(page, 'Anzahl Felder', 2);
    const finalrunde = page.getByRole('button', { name: /Finalrunde/ }).and(page.locator('[aria-expanded]')).last();
    if (await finalrunde.getAttribute('aria-expanded') !== 'true') { await finalrunde.click(); }
    await page.getByTestId('finals-preset-top-4').click();

    await expect(page.getByRole('checkbox', { name: /Halbfinal/ })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Viertelfinal/ })).toHaveCount(0);

    for (const runde of ['semifinal', 'final', 'placement']) {
      const auswahl = page.getByTestId(`tiebreaker-round-${runde}`);
      await auswahl.selectOption('overtime-then-shootout');
      const mass = await messe(auswahl);
      expect(mass.links, `${runde}: links`).toBeGreaterThanOrEqual(0);
      expect(mass.rechts, `${runde}: rechts`).toBeLessThanOrEqual(mass.fenster);
      // Der längste Eintrag passt nicht ins schmale Feld: dann steht er ausgeschrieben darunter
      if (mass.text > mass.frei) {
        await expect(page.getByTestId(`tiebreaker-round-${runde}-full`)).toHaveText('Verlängerung, dann Strafstoßschießen');
        await expect(page.getByTestId(`tiebreaker-round-${runde}-full`)).toBeVisible();
      }
      await auswahl.selectOption('shootout');
      const kurz = await messe(auswahl);
      expect(kurz.text, `${runde}: Vorgabe passt ins Feld`).toBeLessThanOrEqual(kurz.frei);
      expect(mass.hoehe, `${runde}: Tippfläche`).toBeGreaterThanOrEqual(44);
    }
  });
}
