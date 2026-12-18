/**
 * Verhaltenstests vor dem Wechsel der PDF-Bibliothek (Plan PDFKit-Umstieg, Task 1, @DR-064: Gleichstand aller Szenarien).
 * Jede Erwartung stammt aus dem Szenario, nicht aus dem Verhalten von jsPDF; gelesen wird das fertige PDF über pdfjs.
 * Sie halten Eigenheiten fest, die heute nur zufällig stimmen und mit einer anderen Bibliothek kippen könnten:
 *  - @DR-033: kein Teamname wird gekürzt, der Zeilenabstand mehrzeiliger Namen bleibt ≥ 1,15 der Schriftgröße;
 *  - @DR-039: Wörter stehen im Text-Auszug mit Zwischenraum (ein Vorlese-Programm liest „FC Nord“, nicht „FCNord“);
 *  - @DR-058 / @DR-039: je Seite Kopf zuerst, Inhalt, Fußzeile zuletzt (Reihenfolge im Seitenstrom).
 * „Keine Uhrzeit bricht um“ (@DR-001) steht schon in `schedulePdf.uhrzeitEineZeile.test.ts`.
 */
import { fileURLToPath } from 'node:url';
import { jsPDF } from 'jspdf';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { fallBLang, FALL_A, FALL_B } from './fixtures/handzettelFaelle';
import { handzettelPdf } from './handzettelPdf';
import { dreissigSchedule, layoutOf } from './pdfFixtureLayout';
import { squash } from './pdfjsText';
import type { LayoutPage } from './pdfjsLayout';

const MM_PER_PT = 25.4 / 72;
/** Standardschriften von pdfjs (nur für das Mini-PDF des Gegenbeispiels nötig). */
const STANDARD_FONTS = fileURLToPath(new URL('../../../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));
/** @DR-033: Zeilenabstand mehrzeiliger Namen nie unter dem 1,15-Fachen der Schriftgröße (Wert aus dem Szenario). */
const MIN_ZEILENABSTAND = 1.15;
const TOL = 0.05;

describe('@DR-033 Teamnamen werden nie gekürzt und stehen mit Zeilenabstand ≥ 1,15', () => {
  it.each([1, 2] as const)('%i lange(r) Name(n): jeder Name steht vollständig im PDF, nirgends „…“', async (anzahl) => {
    const fall = fallBLang(anzahl);
    const { pages } = await handzettelPdf(fall);
    const alles = pages.flatMap(p => p.texts.map(t => t.str));
    const text = squash(alles.join(''));

    expect(alles.some(s => s.includes('…'))).toBe(false);
    for (const team of fall.teams) {
      const vorkommen = fall.spiele.filter(s => s.heim === team.name || s.gast === team.name).length;
      expect(vorkommen, `${team.name} spielt mindestens einmal`).toBeGreaterThan(0);
      expect(text.split(squash(team.name)).length - 1, `${team.name} steht in jedem seiner Gruppenspiele vollständig`).toBeGreaterThanOrEqual(vorkommen);
    }
  });

  it('zwei Zeilen eines langen Namens: Grundlinienabstand mindestens das 1,15-Fache der Schriftgröße (nie 1,05 wie im Mockup)', async () => {
    let paare = 0;
    for (const fall of [fallBLang(1), fallBLang(2)]) {
      const { pages } = await handzettelPdf(fall);
      for (const page of pages) {
        page.texts.forEach((zweite, i) => {
          if (!/^(Übersee|Truchtlaching)$/.test(zweite.str.trim())) { return; }
          const erste = page.texts[i - 1];
          expect(erste.str.trim(), 'die erste Zeile desselben Namens steht davor').toMatch(/^SG (Grabenstätt\/Chieming|Alztal-Trauntal)\/$/);
          const abstand = zweite.y - erste.y;
          const mindest = MIN_ZEILENABSTAND * zweite.size * MM_PER_PT;
          expect(abstand, `${erste.str} / ${zweite.str}`).toBeGreaterThanOrEqual(mindest - TOL);
          expect(zweite.size, 'die Schrift wird für den Umbruch nicht kleiner').toBeGreaterThanOrEqual(12);
          paare++;
        });
      }
    }
    expect(paare).toBeGreaterThan(4);
  });
});

/**
 * Lesetext einer Seite, wie ein Programm ihn aus der Datei zieht (pdfjs `getTextContent`): Stücke in Seitenstrom-Reihenfolge,
 * Zeilenende als Leerraum, alles Leere zu einem Leerzeichen zusammengezogen. Klebt eine Bibliothek zwei einzeln gesetzte Wörter
 * ohne Zwischenraum zusammen, steht dort „FCNord“ statt „FC Nord“.
 */
async function leseTexte(bytes: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS }).promise;
  const seiten: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items;
    seiten.push(items.map(i => ('str' in i ? i.str + (i.hasEOL ? ' ' : '') : '')).join('').replace(/\s+/g, ' ').trim());
  }
  return seiten;
}

describe('@DR-039 Wörter stehen im Lesetext mit Zwischenraum (einzeln gesetzte Stücke kleben nicht)', () => {
  it('Spielplan DE: Kopfangabe, Teamnamen mit Leerzeichen, Fußzeile und Seitenzahl lesen sich als Wörter', async () => {
    const { bytes, pages } = await handzettelPdf(FALL_A);
    const seiten = await leseTexte(bytes);

    expect(seiten).toHaveLength(pages.length);
    expect(seiten[0]).toContain(`Beginn ${FALL_A.beginn} · Ende ca.`);
    expect(seiten[0]).toMatch(/· Stand \d{2}\.\d{2}\. \d{2}:\d{2} Seite 1 von \d+$/);
    const alle = seiten.join(' ');
    for (const team of FALL_A.teams) {
      expect(alle, `Teamname „${team.name}“ mit seinen Leerzeichen`).toContain(team.name);
    }
  });

  it('Spielplan EN: „Page 1 of n“ und „As of“ lesen sich als Wörter', async () => {
    const { bytes } = await handzettelPdf(FALL_A, { locale: 'en' });
    const seiten = await leseTexte(bytes);

    expect(seiten[0]).toMatch(/Page 1 of \d+$/);
    expect(seiten.join(' ')).toContain('As of');
  });

  it('Spielzeile: Nummer, Uhrzeit und beide Teams stehen in dieser Reihenfolge als getrennte Wörter (@DR-039 „Spiel für Spiel“)', async () => {
    const { bytes } = await handzettelPdf(FALL_A);
    const alle = (await leseTexte(bytes)).join(' ');
    const spiel = FALL_A.spiele[0];
    const muster = new RegExp(`(^| )${spiel.nr} ${spiel.zeit} .*${spiel.heim} .*${spiel.gast}`);

    expect(alle).toMatch(muster);
  });

  it('Gegenbeispiel (Prüfer greift): lückenlos gesetzte Stücke „FC“ und „Nord“ lesen sich „FCNord“, mit Lücke „FC Nord“', async () => {
    const mini = (lueckeMm: number): Uint8Array => {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      doc.setFontSize(12);
      doc.text('FC', 20, 30);
      doc.text('Nord', 20 + doc.getTextWidth('FC') + lueckeMm, 30);
      return new Uint8Array(doc.output('arraybuffer'));
    };

    expect((await leseTexte(mini(0)))[0]).toBe('FCNord');
    expect((await leseTexte(mini(2)))[0]).toBe('FC Nord');
  });
});

/** Fußbereich einer Seite: alles unterhalb der untersten langen waagerechten Linie (Fußlinie). */
function fussStart(page: LayoutPage): number {
  const lange = page.lines.filter(l => Math.abs(l.y1 - l.y2) < TOL && Math.abs(l.x2 - l.x1) > 150);
  return Math.max(...lange.map(l => l.y1));
}

describe('@DR-058 @DR-039 je Seite: Kopf zuerst, Inhalt, Fußzeile zuletzt', () => {
  it('Spielplan über mehrere Seiten: auf jeder Seite stehen die Fußzeilen-Stücke am Ende des Seitenstroms, der Kopf am Anfang', async () => {
    const { pages } = await layoutOf({}, dreissigSchedule());

    expect(pages.length).toBeGreaterThanOrEqual(3);
    pages.forEach((page, n) => {
      const grenze = fussStart(page);
      const index = page.texts.map((t, i) => (t.y > grenze ? i : -1)).filter(i => i >= 0);
      const inhalt = page.texts.filter(t => t.y <= grenze);

      expect(index.length, `Seite ${n + 1}: Fußzeile vorhanden`).toBeGreaterThan(0);
      expect(Math.min(...index), `Seite ${n + 1}: Fußzeile beginnt nach dem letzten Inhalt`).toBe(page.texts.length - index.length);
      expect(page.texts[page.texts.length - 1].str, `Seite ${n + 1}: „Seite x von y“ ist das Letzte`).toMatch(/^Seite \d+ von \d+$/);
      expect(page.texts[0].y, `Seite ${n + 1}: das Erste im Strom ist das Oberste (Kopf)`).toBeLessThanOrEqual(Math.min(...inhalt.map(t => t.y)) + 1);
    });
  });

  it('Handzettel mit Finalrunde: dieselbe Ordnung je Seite, auch auf den Folgeseiten', async () => {
    const { pages } = await handzettelPdf(FALL_B);

    expect(pages.length).toBeGreaterThanOrEqual(2);
    pages.forEach((page, n) => {
      const grenze = fussStart(page);
      const ersteFuss = page.texts.findIndex(t => t.y > grenze);
      expect(ersteFuss, `Seite ${n + 1}: Fußzeile vorhanden`).toBeGreaterThan(0);
      expect(page.texts.slice(ersteFuss).every(t => t.y > grenze), `Seite ${n + 1}: nach der Fußzeile kommt kein Inhalt mehr`).toBe(true);
      expect(page.texts[0].y, `Seite ${n + 1}: Kopf zuerst`).toBeLessThanOrEqual(Math.min(...page.texts.slice(0, ersteFuss).map(t => t.y)) + 1);
    });
  });
});
