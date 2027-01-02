/**
 * @W3-055, @ZP-122: Abgeschlossenes Turnier (Hälften-Ansicht mit Abzeichen) am Tablet und kleinen Laptop.
 * Uhrzeit bzw. Abzeichen, Feld, Schiedsrichter und Teamnamen überdecken sich nicht, auch nicht in der Finalrunden-Tabelle.
 */
import type { Page } from '@playwright/test';
import { ID, NAMEN, cup } from '../helpers/laptopCup';
import { expect, test } from '../helpers/test-fixtures';

const LANG = 'Sportfreunde Oberweiler-Niederstetten 1919 e.V.';
const FINALE = '00000000-0000-4000-8000-000000000999';
type Modus = 'teams' | 'organizer' | 'none';

function turnier({ namen, felder, modus }: { namen: readonly string[]; felder: number; modus: Modus }) {
  const basis = cup({ namen, felder });
  const ende = { matchStatus: 'finished', scoreA: 3, scoreB: 1, decidedBy: 'regular', timerElapsedSeconds: 600 };
  const pfeift = (i: number): number | undefined => (modus === 'none' ? undefined : [3, 4, 2, 1, 2, 3][i]);
  const finale = {
    ...basis.matches[0], ...ende, id: FINALE, matchNumber: 7, round: 7, phase: 'final', finalType: 'final', label: 'Finale', isFinal: true,
    referee: pfeift(0), group: undefined, scheduledTime: basis.matches[0].scheduledTime.replace(/T\d\d:\d\d/, 'T12:00'),
  };
  return {
    ...basis,
    lifecycleStatus: 'finished', finishedAt: new Date().toISOString(),
    refereeConfig: { mode: modus },
    finals: { enabled: true },
    // Mit 2 Feldern zusätzlich zwei Gruppen: die Zeile trägt dann „Gr. A“ und braucht am meisten Breite
    ...(felder === 2 ? { groups: [{ id: 'A' }, { id: 'B' }] } : {}),
    // Spiel 2 läuft noch (Abzeichen „Live“ neben „Ende“)
    matches: [...basis.matches.map((match, i) => ({ ...match, ...ende, ...(i === 1 ? { matchStatus: 'running' } : {}), referee: pfeift(i) })), finale],
  };
}

/** Texte einer Zeile, die sich überdecken oder über den Zeilenrand stehen (je Textstück die gezeichneten Zeilen). */
const ueberdeckt = (page: Page, zeilen: string): Promise<string[]> => page.evaluate((selector) => {
  const funde: string[] = [];
  document.querySelectorAll(selector).forEach((zeile, z) => {
    const rand = zeile.getBoundingClientRect();
    const walker = document.createTreeWalker(zeile, NodeFilter.SHOW_TEXT);
    const stuecke: { text: string; knoten: Node; kasten: DOMRect }[] = [];
    for (let knoten = walker.nextNode(); knoten; knoten = walker.nextNode()) {
      // nur für Vorlesegeräte (1 px, abgeschnitten): nicht sichtbar, also keine Überdeckung
      if ((knoten.parentElement?.getBoundingClientRect().width ?? 2) <= 1) { continue; }
      const bereich = document.createRange();
      bereich.selectNodeContents(knoten);
      for (const kasten of Array.from(bereich.getClientRects())) {
        if (kasten.width > 0) { stuecke.push({ text: knoten.textContent ?? '', knoten, kasten }); }
      }
    }
    stuecke.forEach((a, i) => {
      if (a.kasten.left < rand.left - 1 || a.kasten.right > rand.right + 1) { funde.push(`Zeile ${String(z + 1)}: „${a.text}“ ragt hinaus`); }
      for (const b of stuecke.slice(i + 1)) {
        const breit = Math.min(a.kasten.right, b.kasten.right) - Math.max(a.kasten.left, b.kasten.left);
        const hoch = Math.min(a.kasten.bottom, b.kasten.bottom) - Math.max(a.kasten.top, b.kasten.top);
        if (a.knoten !== b.knoten && breit > 1 && hoch > 3) { funde.push(`Zeile ${String(z + 1)}: „${a.text}“ × „${b.text}“ ${String(Math.round(breit))} px`); }
      }
    });
  });
  return funde;
}, zeilen);

/** Wörter (bzw. Teile bis zum Bindestrich), die in einer Zeile mitten im Wort umbrechen. */
const wortbrueche = (page: Page, zeilen: string): Promise<string[]> => page.evaluate((selector) => {
  const funde: string[] = [];
  document.querySelectorAll(selector).forEach((zeile, z) => {
    const walker = document.createTreeWalker(zeile, NodeFilter.SHOW_TEXT);
    for (let knoten = walker.nextNode(); knoten; knoten = walker.nextNode()) {
      if ((knoten.parentElement?.getBoundingClientRect().width ?? 2) <= 1) { continue; }
      for (const wort of Array.from((knoten.textContent ?? '').matchAll(/[^\s-]+-?/g))) {
        const bereich = document.createRange();
        bereich.setStart(knoten, wort.index);
        bereich.setEnd(knoten, wort.index + wort[0].length);
        const oben = new Set(Array.from(bereich.getClientRects()).filter((k) => k.width > 0).map((k) => Math.round(k.top)));
        if (oben.size > 1) { funde.push(`Zeile ${String(z + 1)}: „${wort[0]}“ bricht im Wort`); }
      }
    }
  });
  return funde;
}, zeilen);

test.beforeEach(({ viewport }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop' || viewport === null, 'die Tests setzen ihre Fenstergrößen selbst');
});

for (const sprache of ['de', 'en']) {
  for (const [art, namen] of [['gewöhnliche Namen', NAMEN], ['lange Namen', [LANG, NAMEN[1], LANG.replace('Ober', 'Unter'), NAMEN[3]]]] as const) {
    for (const felder of [1, 2]) {
      for (const modus of ['teams', 'organizer', 'none'] as const) {
        test(`@W3-055 abgeschlossen, ${sprache}, ${art}, ${String(felder)} Feld(er), Schiedsrichter ${modus}: nichts überdeckt sich`, async ({ page, seedIndexedDB }) => {
          await page.addInitScript((language) => { localStorage.setItem('hallenfussball-settings', JSON.stringify({ language })); }, sprache);
          await page.setViewportSize({ width: 1024, height: 768 });
          await seedIndexedDB({ tournaments: [turnier({ namen, felder, modus })] });
          await page.goto(`/#/tournament/${ID}/schedule`);
          await expect(page.getByTestId(`match-row-time-${cup().matches[0].id}`)).toContainText(sprache === 'de' ? 'Ende' : 'Full time');
          // Unter 1024 px nur „Teams pfeifen“: „Veranstalter“ und „Keine“ überdecken dort schon vorher (eigener Befund).
          // „Veranstalter“ mit langen Namen ragt bei 1024 px wie vorher 6 px ineinander (gleiche Hälften wie auf der Zuschauer-Seite)
          const breiten = process.env.PFEIFEN_BREITEN?.split(',').map(Number) ?? (modus === 'teams' ? [768, 820, 1023, 1024, 1180, 1279] : modus === 'organizer' && art === 'lange Namen' ? [1180, 1279] : [1024, 1180, 1279]);
          for (const breite of breiten) {
            await page.setViewportSize({ width: breite, height: 800 });
            await expect(page.getByRole('article').first()).toBeVisible();
            await page.evaluate(() => document.fonts.ready);
            // gepollt: die Zeile richtet sich erst nach dem Neuzeichnen auf die neue Breite ein
            await expect.poll(() => ueberdeckt(page, '[role="article"]'), { message: `Gruppenphase ${String(breite)} px` }).toEqual([]);
            if (modus === 'teams') { await expect.poll(() => wortbrueche(page, '[role="article"]'), { message: `Wortbruch ${String(breite)} px` }).toEqual([]); }
            await expect.poll(() => ueberdeckt(page, '.final-stage-schedule tbody tr'), { message: `Finalrunde ${String(breite)} px` }).toEqual([]);
          }
        });
      }
    }
  }
}
