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

interface Mass { links: number; rechts: number; fenster: number; breite: number; natur: number; hoehe: number }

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
    return {
      links: box.left,
      rechts: box.right,
      fenster: document.documentElement.clientWidth,
      breite: box.width,
      natur,
      hoehe: box.height,
    };
  });

/**
 * Lage der Rundenzeilen, alle in einem Schritt gelesen: Über dem Kasten kann nachträglich eine Zeile erscheinen
 * (Dauerschätzung), getrennte Aufrufe würden dann Lagen vor und nach dem Verschieben vergleichen.
 * `innen` ist der Abstand zwischen Rundenname und Feld.
 */
const zeilenLagen = (page: Page, runden: string[]): Promise<{ oben: number; unten: number; innen: number }[]> =>
  page.evaluate((ids) => ids.map((runde) => {
    const zeile = document.querySelector(`[data-testid="tiebreaker-round-${runde}-row"]`)!;
    const box = zeile.getBoundingClientRect();
    const name = zeile.firstElementChild!.getBoundingClientRect();
    const feld = zeile.querySelector(`[data-testid="tiebreaker-round-${runde}"]`)!.getBoundingClientRect();
    return { oben: box.top, unten: box.bottom, innen: Math.max(0, feld.top - name.bottom) };
  }), runden);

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

      const runden = ['semifinal', 'final', 'placement'];
      for (const runde of runden) {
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
      }
      const zeilen = await zeilenLagen(page, runden);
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
  // Name und Feld in einem Schritt lesen
  const lage = await page.getByTestId('tiebreaker-round-final-row').evaluate((zeile) => {
    const name = zeile.querySelector('label')!.getBoundingClientRect();
    const feld = zeile.querySelector('select')!.getBoundingClientRect();
    return { nameRechts: name.right, nameUnten: name.bottom, feldLinks: feld.left, feldOben: feld.top };
  });

  expect(lage.feldLinks).toBeGreaterThan(lage.nameRechts);
  expect(lage.feldOben).toBeLessThan(lage.nameUnten);
});

// ── @TM-004 Kasten „Finalrunde“: Ausrichtung und Luft ──────────────────────────────────────────────────────────────

for (const breite of [390, 1440] as const) {
  test(`@TM-004 bei ${String(breite)} px: Kästchen und Text auf einer Höhe, kein leeres Band unter dem Kopf`, async ({ page }) => {
    const wizard = await zurFinalrunde(page, 'de', breite);
    const zeile = page.getByTestId('finals-places').locator('label').first();
    const versatz = await zeile.evaluate((label) => {
      const kasten = label.querySelector('input')!.getBoundingClientRect();
      const bereich = document.createRange();
      bereich.selectNodeContents(label.querySelector('span span')!);
      const schrift = bereich.getClientRects()[0];
      return Math.abs((kasten.top + kasten.bottom) / 2 - (schrift.top + schrift.bottom) / 2);
    });
    expect(versatz).toBeLessThanOrEqual(1.5);

    // Die Dauerschätzung darüber rechnet verzögert und bekommt dann eine Zeile mehr (@W4-051): erst danach ruht die Seite
    await expect(page.getByTestId('duration-breakdown')).toContainText('Finalrunde: 4 Spiele');
    const kopf = page.getByRole('button', { name: new RegExp(text(wizard, 'step2.finalsSection')) })
      .and(page.locator('[aria-expanded]')).last();
    const frage = page.getByRole('heading', { name: text(wizard, 'finalsQuestion.title') });
    // beide Lagen in einem Schritt: Verschiebt sich die Seite, wandern beide gemeinsam
    const abstand = await kopf.evaluate(
      (oben, unten) => unten.getBoundingClientRect().top - oben.getBoundingClientRect().bottom,
      await frage.elementHandle(),
    );
    expect(abstand).toBeLessThanOrEqual(32);
  });
}

// ── @TM-175 Turniertag-Kette im Browser: 4 Gruppen, 8 Teams ins Viertelfinale, bis zum Finale ──────────────────────

interface GespeichertesSpiel {
  id: string; group?: string; isFinal?: boolean; phase?: string; finalType?: string; teamA?: string; teamB?: string;
  slotA?: { kind: string; teamId?: string }; slotB?: { kind: string; teamId?: string };
}
interface GespeichertesTurnier { id: string; teams: { id: string; name: string; group?: string }[]; matches: GespeichertesSpiel[] }

const gespeichert = (page: Page): Promise<GespeichertesTurnier> =>
  page.evaluate(() => new Promise<GespeichertesTurnier>((resolve, reject) => {
    const anfrage = indexedDB.open('hallenfussball', 1);
    anfrage.onerror = () => { reject(new Error('IndexedDB nicht lesbar')); };
    anfrage.onsuccess = () => {
      const lesen = anfrage.result.transaction('cache', 'readonly').objectStore('cache').get('tournaments');
      lesen.onsuccess = () => {
        anfrage.result.close();
        resolve((lesen.result as { value: GespeichertesTurnier[] }).value[0]);
      };
    };
  }));

/** Teamname einer Seite (leer, solange der Platz nicht besetzt ist). */
const seite = (t: GespeichertesTurnier, spiel: GespeichertesSpiel, s: 'A' | 'B'): string => {
  const slot = s === 'A' ? spiel.slotA : spiel.slotB;
  const id = slot?.kind === 'team' ? slot.teamId : (s === 'A' ? spiel.teamA : spiel.teamB);
  return t.teams.find((team) => team.id === id)?.name ?? '';
};
const paarung = (t: GespeichertesTurnier, spiel: GespeichertesSpiel): string => `${seite(t, spiel, 'A')} - ${seite(t, spiel, 'B')}`;
const runde = (t: GespeichertesTurnier, phase: string): GespeichertesSpiel[] => t.matches.filter((m) => m.isFinal === true && m.phase === phase);
const nummer = (name: string): number => Number(name.replace(/\D/g, ''));

/** Das Turnier liegt in der Zukunft: die App fragt je Gruppenspiel nach („noch nicht angepfiffen“, die Finalrunde nicht). */
const trotzVorAnstoss = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Ja', exact: true }).click();
};

const trageEin = async (page: Page, id: string, heim: number, gast: number): Promise<void> => {
  await page.getByTestId(`match-score-input-${id}-home`).fill(String(heim));
  await page.getByTestId(`match-score-input-${id}-away`).fill(String(gast));
  await page.getByTestId(`match-score-save-${id}`).click();
};

/** Gruppenspiele: in der Tabelle öffnet das Ergebnisfeld das Blatt „Endergebnis“ (@SL-195). */
const trageInsBlatt = async (page: Page, id: string, heim: number, gast: number): Promise<void> => {
  await page.locator(`[data-testid="match-circle-${id}"]:visible, [data-testid="match-goals-${id}"]:visible`).first().click();
  if (await page.getByTestId('match-action-enterResult').isVisible()) { await page.getByTestId('match-action-enterResult').click(); }
  await page.getByTestId('result-sheet-score-home').fill(String(heim));
  await page.getByTestId('result-sheet-score-away').fill(String(gast));
  await page.getByTestId('result-sheet-save').click();
  await trotzVorAnstoss(page);
  await expect(page.getByTestId('result-sheet')).toHaveCount(0);
};

/** Ohne Konto steht der Spielstatus nur in den Einträgen des Geräts, nicht im gespeicherten Turnier: daher an der Anzeige prüfen. */
const gruppenspielFertig = async (page: Page, id: string): Promise<void> => {
  await expect(page.getByTestId(`match-row-time-${id}`).first()).toContainText('Ende');
};
/** Finalrunden-Tabelle: ein gespeichertes Spiel hat keine Eingabefelder mehr. */
const fertig = async (page: Page, id: string): Promise<void> => {
  await expect(page.getByTestId(`match-score-input-${id}-home`)).toHaveCount(0);
};

test('@TM-175 4 Gruppen: acht Teams ins Viertelfinale, bis zum Finale (Kette im Browser)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Ergebniseingabe in der Tabelle (Desktop)');
  test.setTimeout(240_000);
  const wizard = texte('de', 'wizard');
  const next = text(wizard, 'navigation.next');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#/tournament/new');
  await page.locator('input[type="text"]').first().fill('Hallencup Nord');
  await page.getByPlaceholder(text(wizard, 'location.placeholder')).first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('10:00');
  await weiter(page, next, 2);
  await page.getByTestId('wizard-type-classic').click();
  await weiter(page, next, 3);
  await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
  await stelle(page, text(wizard, 'step2.teamCount'), 16);
  await stelle(page, text(wizard, 'step2.groupCount'), 4);
  await stelle(page, text(wizard, 'step2.fieldCount'), 2);
  const finalrunde = page.getByRole('button', { name: new RegExp(text(wizard, 'step2.finalsSection')) })
    .and(page.locator('[aria-expanded]')).last();
  if (await finalrunde.getAttribute('aria-expanded') !== 'true') { await finalrunde.click(); }
  await page.getByTestId('finals-preset-top-8').click();
  await page.getByTestId('tiebreaker-all').selectOption('shootout');
  await weiter(page, next, 4);
  await weiter(page, next, 5);
  await page.getByTestId('wizard-generate-teams').click();
  await page.getByTestId('wizard-auto-assign-groups').first().click();
  await weiter(page, next, 6);
  await page.getByTestId('wizard-show-preview').click();
  await page.getByTestId('preview-publish').click();
  await expect(page).not.toHaveURL(/\/tournament\/new/, { timeout: 45_000 });

  let turnier = await gespeichert(page);
  const gruppenSpiele = turnier.matches.filter((m) => m.isFinal !== true);
  expect(gruppenSpiele).toHaveLength(24);
  expect(runde(turnier, 'quarterfinal')).toHaveLength(4);

  // Gruppenspiele: die kleinere Teamnummer gewinnt 2:0
  await page.goto(`/#/tournament/${turnier.id}/schedule`);
  for (const spiel of gruppenSpiele) {
    const heim = nummer(seite(turnier, spiel, 'A')) < nummer(seite(turnier, spiel, 'B'));
    await trageInsBlatt(page, spiel.id, heim ? 2 : 0, heim ? 0 : 2);
    await gruppenspielFertig(page, spiel.id);
  }

  const buchstaben = ['A', 'B', 'C', 'D'];
  await page.goto(`/#/tournament/${turnier.id}/standings`);
  for (const gruppe of buchstaben) {
    await page.getByTestId(`group-close-button-${gruppe}`).click();
    await page.getByTestId('group-close-confirm').click();
    await expect(page.getByTestId('group-close-dialog')).toHaveCount(0);
  }

  turnier = await gespeichert(page);
  const platz = (rang: number, gruppe: string): string => turnier.teams
    .filter((team) => team.group === gruppe).map((team) => team.name).sort((a, b) => nummer(a) - nummer(b))[rang - 1];
  expect(runde(turnier, 'quarterfinal').map((spiel) => paarung(turnier, spiel))).toEqual([
    `${platz(1, 'A')} - ${platz(2, 'B')}`, `${platz(1, 'C')} - ${platz(2, 'D')}`,
    `${platz(1, 'B')} - ${platz(2, 'A')}`, `${platz(1, 'D')} - ${platz(2, 'C')}`,
  ]);

  await page.goto(`/#/tournament/${turnier.id}/schedule`);
  const viertel = runde(turnier, 'quarterfinal');
  const sieger: string[] = [];
  for (const [i, spiel] of viertel.entries()) {
    if (i === 0) {
      // Viertelfinale 1 mit Strafstoßschießen
      await trageEin(page, spiel.id, 1, 1);
      await page.getByTestId('result-entry-shootout-home').fill('4');
      await page.getByTestId('result-entry-shootout-away').fill('3');
      await page.getByTestId('result-entry-shootout-save').click();
    } else {
      await trageEin(page, spiel.id, 2, 1);
    }
    await fertig(page, spiel.id);
    sieger.push(seite(turnier, spiel, 'A'));
    // Nach jedem Viertelfinale steht der Sieger im Halbfinale
    await expect.poll(async () => {
      const stand = await gespeichert(page);
      return runde(stand, 'semifinal').flatMap((hf) => [seite(stand, hf, 'A'), seite(stand, hf, 'B')])[i];
    }).toBe(sieger[i]);
  }

  turnier = await gespeichert(page);
  expect(runde(turnier, 'semifinal').map((spiel) => paarung(turnier, spiel)))
    .toEqual([`${sieger[0]} - ${sieger[1]}`, `${sieger[2]} - ${sieger[3]}`]);
  for (const spiel of runde(turnier, 'semifinal')) {
    await trageEin(page, spiel.id, 2, 1);
    await fertig(page, spiel.id);
  }

  // Das Weiterkommen wird nach dem Speichern geschrieben: warten, bis beide Endspiele besetzt sind
  await expect.poll(async () => {
    const stand = await gespeichert(page);
    return ['final', 'thirdPlace'].map((art) => paarung(stand, stand.matches.find((m) => m.finalType === art)!));
  }).toEqual([`${sieger[0]} - ${sieger[2]}`, `${sieger[1]} - ${sieger[3]}`]);
  turnier = await gespeichert(page);
  const platz3 = turnier.matches.find((m) => m.finalType === 'thirdPlace')!;
  const finale = turnier.matches.find((m) => m.finalType === 'final')!;
  for (const spiel of [platz3, finale]) {
    await trageEin(page, spiel.id, 3, 1);
    await fertig(page, spiel.id);
  }

  await page.goto(`/#/tournament/${turnier.id}/standings`);
  await page.screenshot({ path: testInfo.outputPath('endstand-4-gruppen.png'), fullPage: true });
});
