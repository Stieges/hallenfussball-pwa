/**
 * Finalrunde im Turnier-Assistenten, Schritt „Modus“ (@TM-229, Befund C-FINALRUNDE-RUNDENWAHL-HANDY-ABGESCHNITTEN):
 * In der Auswahl „Entscheidung je K.-o.-Runde“ wird von 360 bis 1024 px kein Eintrag abgeschnitten, Deutsch und
 * Englisch, und zwischen den Runden ist mehr Abstand als zwischen Rundenname und Feld.
 * Dazu @W4-046: ohne Viertelfinale im Plan kein Haken dafür.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

type Sprache = 'de' | 'en';

const texte = (sprache: Sprache, datei: 'wizard'): Record<string, unknown> =>
  JSON.parse(readFileSync(`src/i18n/locales/${sprache}/${datei}.json`, 'utf8')) as Record<string, unknown>;

/** Text zum Schlüssel, z. B. `finalsConfig.title`. */
const text = (baum: Record<string, unknown>, schluessel: string): string => {
  const wert = schluessel.split('.').reduce<unknown>((knoten, teil) => (knoten as Record<string, unknown>)[teil], baum);
  return String(wert);
};

const weiter = async (page: Page, name: string, schritt: number): Promise<void> => {
  await page.getByRole('button', { name, exact: true }).click();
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

interface Mass { links: number; rechts: number; fenster: number; breite: number; natur: number; hoehe: number; innen: number }

/** `natur` ist die Breite, die der Browser für den längsten Eintrag braucht; ist das Feld schmaler, wird gekürzt. */
const messe = (auswahl: Locator): Promise<Mass> =>
  auswahl.evaluate((element) => {
    const select = element as HTMLSelectElement;
    const box = select.getBoundingClientRect();
    const vorher = select.style.maxWidth;
    select.style.maxWidth = 'none';
    const natur = select.getBoundingClientRect().width;
    select.style.maxWidth = vorher;
    const name = select.parentElement!.firstElementChild!.getBoundingClientRect();
    return {
      links: box.left,
      rechts: box.right,
      fenster: document.documentElement.clientWidth,
      breite: box.width,
      natur,
      hoehe: box.height,
      innen: Math.max(0, box.top - name.bottom),
    };
  });

for (const sprache of ['de', 'en'] as const) {
  for (const breite of [360, 390, 480, 767, 1024] as const) {
    test(`@TM-229 Entscheidung je K.-o.-Runde ungekürzt bei ${String(breite)} px (${sprache})`, async ({ page }) => {
      const wizard = texte(sprache, 'wizard');
      const next = text(wizard, 'navigation.next');
      await page.addInitScript((language) => {
        localStorage.setItem('hallenfussball-settings', JSON.stringify({ language }));
      }, sprache);
      await page.setViewportSize({ width: breite, height: 844 });
      await page.goto('/#/tournament/new');
      await page.locator('input[type="text"]').first().fill('Hallencup Nord');
      await page.getByPlaceholder(text(wizard, 'location.placeholder')).first().fill('Sporthalle Nordheim');
      await page.locator('input[type="date"]').first().fill('2030-01-05');
      await page.locator('input[type="time"]').first().fill('10:00');
      await weiter(page, next, 2);
      await page.getByTestId('wizard-type-classic').click();
      await weiter(page, next, 3);
      await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
      await stelle(page, text(wizard, 'step2.teamCount'), 8);
      await stelle(page, text(wizard, 'step2.groupCount'), 2);
      await stelle(page, text(wizard, 'step2.fieldCount'), 2);
      const finalrunde = page.getByRole('button', { name: new RegExp(text(wizard, 'step2.finalsSection')) })
        .and(page.locator('[aria-expanded]')).last();
      if (await finalrunde.getAttribute('aria-expanded') !== 'true') { await finalrunde.click(); }
      await page.getByTestId('finals-preset-top-4').click();

      await expect(page.getByRole('checkbox', { name: text(wizard, 'finalsConfig.parallelization.semifinals') })).toBeVisible();
      await expect(page.getByRole('checkbox', { name: text(wizard, 'finalsConfig.parallelization.quarterfinals') })).toHaveCount(0);

      const zeilen: { oben: number; unten: number; innen: number }[] = [];
      for (const runde of ['semifinal', 'final', 'placement']) {
        const auswahl = page.getByTestId(`tiebreaker-round-${runde}`);
        for (const wahl of ['shootout', 'overtime-then-shootout'] as const) {
          await auswahl.selectOption(wahl);
          const mass = await messe(auswahl);
          expect(mass.links, `${runde}: links`).toBeGreaterThanOrEqual(0);
          expect(mass.rechts, `${runde}: rechts`).toBeLessThanOrEqual(mass.fenster);
          expect(mass.breite + 0.5, `${runde}: Eintrag wird gekürzt`).toBeGreaterThanOrEqual(mass.natur);
          expect(mass.hoehe, `${runde}: Tippfläche`).toBeGreaterThanOrEqual(44);
        }
        // Kein zweites Mal derselbe Text unter dem Feld
        await expect(page.getByTestId(`tiebreaker-round-${runde}-full`)).toHaveCount(0);
        const zeile = (await auswahl.locator('..').boundingBox())!;
        zeilen.push({ oben: zeile.y, unten: zeile.y + zeile.height, innen: (await messe(auswahl)).innen });
      }
      for (let i = 1; i < zeilen.length; i++) {
        const zwischen = zeilen[i].oben - zeilen[i - 1].unten;
        expect(zwischen, 'Abstand zwischen den Runden größer als zwischen Name und Feld').toBeGreaterThan(zeilen[i].innen + 1);
      }
    });
  }
}
