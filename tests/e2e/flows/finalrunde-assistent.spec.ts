/**
 * Finalrunde im Turnier-Assistenten, Schritt „Modus“ (@TM-229, Befund C-FINALRUNDE-RUNDENWAHL-HANDY-ABGESCHNITTEN):
 * Im Kasten „Bei Unentschieden“ (eine Regel für alle K.-o.-Spiele, je Runde nur auf Wunsch abweichend; @W2A-007, @W2A-039)
 * wird von 360 bis 1024 px kein Eintrag abgeschnitten, Deutsch und Englisch, und zwischen den Runden ist mehr Abstand als
 * zwischen Rundenname und Feld. Bedienung per Tastatur, Rückfrage vor dem Verwerfen von Abweichungen.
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
    const { position, width } = select.style;
    select.style.position = 'absolute';
    select.style.width = 'auto';
    const natur = select.getBoundingClientRect().width;
    select.style.position = position;
    select.style.width = width;
    const name = select.closest('[data-testid$="-row"]')!.firstElementChild!.getBoundingClientRect();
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

/** Neues Turnier bis zur Finalrunde „Top 4“ (8 Teams, 2 Gruppen, 2 Felder). */
const zurFinalrunde = async (page: Page, sprache: Sprache, breite: number): Promise<Record<string, unknown>> => {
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
  return wizard;
};

for (const sprache of ['de', 'en'] as const) {
  for (const breite of [360, 390, 480, 767, 1024] as const) {
    test(`@TM-229 @W2A-039 Kasten „Bei Unentschieden“ ungekürzt bei ${String(breite)} px (${sprache})`, async ({ page }) => {
      const wizard = await zurFinalrunde(page, sprache, breite);

      await expect(page.getByRole('checkbox', { name: text(wizard, 'finalsConfig.parallelization.semifinals') })).toBeVisible();
      await expect(page.getByRole('checkbox', { name: text(wizard, 'finalsConfig.parallelization.quarterfinals') })).toHaveCount(0);

      const alle = page.getByTestId('tiebreaker-all');
      for (const wahl of ['shootout', 'goldenGoal', 'overtime-then-shootout'] as const) {
        await alle.selectOption(wahl);
        const mass = await messe(alle);
        expect(mass.rechts, 'alle: rechts').toBeLessThanOrEqual(mass.fenster);
        expect(mass.breite + 0.5, 'alle: Eintrag wird gekürzt').toBeGreaterThanOrEqual(mass.natur);
        expect(mass.hoehe, 'alle: Tippfläche').toBeGreaterThanOrEqual(44);
      }
      await page.getByTestId('tiebreaker-by-round-knopf').click();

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
        const zeile = (await page.getByTestId(`tiebreaker-round-${runde}-row`).boundingBox())!;
        zeilen.push({ oben: zeile.y, unten: zeile.y + zeile.height, innen: (await messe(auswahl)).innen });
      }
      for (let i = 1; i < zeilen.length; i++) {
        const zwischen = zeilen[i].oben - zeilen[i - 1].unten;
        expect(zwischen, 'Abstand zwischen den Runden größer als zwischen Name und Feld').toBeGreaterThan(zeilen[i].innen + 1);
      }
    });
  }
}

test('@W2A-007 eine Regel für alle, Abweichung je Runde per Tastatur, Verwerfen mit Rückfrage', async ({ page }) => {
  const wizard = await zurFinalrunde(page, 'de', 390);
  const knopf = page.getByRole('button', { name: text(wizard, 'finalsConfig.tiebreaker.perRound') });
  const alle = page.getByRole('combobox', { name: text(wizard, 'finalsConfig.tiebreaker.allKnockout') });
  const finale = page.getByRole('combobox', { name: text(wizard, 'finalsConfig.tiebreaker.byRound.final'), exact: true });

  await expect(knopf).toHaveAttribute('aria-expanded', 'false');
  await alle.selectOption('shootout');
  await knopf.press('Enter');
  await expect(finale).toHaveValue('shootout');
  await finale.selectOption('goldenGoal');

  await knopf.press('Enter');
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(finale).toHaveValue('goldenGoal');

  await knopf.press('Enter');
  await page.getByRole('button', { name: text(wizard, 'finalsConfig.tiebreaker.discard.confirm'), exact: true }).click();
  await expect(knopf).toHaveAttribute('aria-expanded', 'false');
  await expect(finale).toHaveCount(0);
});

/** Kasten aufgeklappt, mit einer Abweichung im Finale. */
const mitAbweichung = async (page: Page, breite: number): Promise<Record<string, unknown>> => {
  const wizard = await zurFinalrunde(page, 'de', breite);
  await page.getByTestId('tiebreaker-all').selectOption('shootout');
  await page.getByTestId('tiebreaker-by-round-knopf').click();
  await page.getByTestId('tiebreaker-round-final').selectOption('goldenGoal');
  return wizard;
};

test('@W2A-007 zweimal Enter auf der Aufklapp-Zeile verwirft nichts', async ({ page }) => {
  const wizard = await mitAbweichung(page, 390);
  await page.getByTestId('tiebreaker-by-round-knopf').press('Enter');
  const abbrechen = page.getByRole('button', { name: 'Abbrechen' });
  await expect(abbrechen).toBeVisible();
  // der gemeinsame Dialog setzt den Fokus teils erst nach 50 ms
  await page.waitForTimeout(200);
  await expect(abbrechen).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByTestId('tiebreaker-round-final')).toHaveValue('goldenGoal');
  await expect(page.getByRole('button', { name: text(wizard, 'finalsConfig.tiebreaker.discard.confirm'), exact: true })).toBeVisible();
});

test('@W2A-007 am Handy nutzen die Rundenfelder die volle Breite, der Pfeil lässt Tipps durch', async ({ page }) => {
  await mitAbweichung(page, 390);
  for (const testId of ['tiebreaker-all', 'tiebreaker-round-semifinal', 'tiebreaker-round-final']) {
    const feld = (await page.getByTestId(testId).boundingBox())!;
    const zeile = (await page.getByTestId(`${testId}-row`).boundingBox())!;
    expect(feld.width, `${testId}: volle Breite`).toBeGreaterThanOrEqual(zeile.width - 1);

    const pfeil = page.getByTestId(testId).locator('xpath=following-sibling::span');
    await expect(pfeil).toBeVisible();
    await pfeil.scrollIntoViewIfNeeded();
    const trifft = await pfeil.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const select = element.previousElementSibling as HTMLSelectElement;
      const ende = select.getBoundingClientRect().right - parseFloat(getComputedStyle(select).paddingRight);
      return {
        ziel: document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === select,
        textEndetDavor: ende <= box.left,
      };
    });
    expect(trifft, testId).toEqual({ ziel: true, textEndetDavor: true });
  }
});

test('@W2A-007 am PC stehen Rundenname und Feld nebeneinander', async ({ page }) => {
  await mitAbweichung(page, 1280);
  const zeile = page.getByTestId('tiebreaker-round-final-row');
  const name = (await zeile.locator('label').boundingBox())!;
  const feld = (await page.getByTestId('tiebreaker-round-final').boundingBox())!;

  expect(feld.x).toBeGreaterThan(name.x + name.width);
  expect(feld.y).toBeLessThan(name.y + name.height);
});
