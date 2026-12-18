/**
 * Verhaltenstests vor dem Wechsel der PDF-Bibliothek (Plan PDFKit-Umstieg, Task 1, @DR-064: Gleichstand aller Szenarien).
 * Jede Erwartung stammt aus dem Szenario, nicht aus dem Verhalten von jsPDF; gelesen wird das fertige PDF über pdfjs.
 * Sie halten Eigenheiten fest, die heute nur zufällig stimmen und mit einer anderen Bibliothek kippen könnten:
 *  - @DR-033: kein Teamname wird gekürzt (auch nicht stumm, wie PDFKit überlaufende Zeilen weglässt) und der Zeilenabstand
 *    mehrzeiliger Namen bleibt ≥ 1,15 der Schriftgröße;
 *  - @DR-039: Wörter stehen im Lesetext mit Zwischenraum; Spiel für Spiel Nummer, Uhrzeit, Heim, Gast, Schiedsrichter;
 *  - @DR-058 / @DR-039: je Seite Kopf zuerst, Fußzeile zuletzt.
 * Grenze: Die Lesereihenfolge (@DR-058) ist hier nur über den Seitenstrom und den Lesetext geprüft; den Strukturbaum prüft Task 13.
 * „Keine Uhrzeit bricht um“ (@DR-001) steht schon in `schedulePdf.uhrzeitEineZeile.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { pageGeometry } from '../layout';
import { fallBLang, FALL_A, FALL_B, FALL_B_SR, type HandzettelFall } from './fixtures/handzettelFaelle';
import { handzettelPdf } from './handzettelPdf';
import { dreissigSchedule, layoutOf } from './pdfFixtureLayout';
import type { LayoutPage, LayoutText } from './pdfjsLayout';
import { leseTexte, squash } from './pdfjsText';

const MM_PER_PT = 25.4 / 72;
const TOL = 0.05;
/** @DR-033: Zeilenabstand mehrzeiliger Namen nie unter dem 1,15-Fachen der Schriftgröße (Wert aus dem Szenario). */
const MIN_ZEILENABSTAND = 1.15;

/** Die Lesetexte der Spielzeilen: je Spiel der Abschnitt ab „ Nr Uhrzeit “ bis zum Beginn des nächsten Spiels. */
function spielzeilen(lesetext: string, fall: HandzettelFall): Array<{ spiel: HandzettelFall['spiele'][number]; zeile: string }> {
  const anker = (nr: number, zeit: string): string => ` ${nr} ${zeit} `;
  let cursor = 0;
  const starts = fall.spiele.map(spiel => {
    const index = lesetext.indexOf(anker(spiel.nr, spiel.zeit), cursor);
    expect(index, `Spiel ${spiel.nr} ${spiel.zeit} steht im Lesetext (in Spielreihenfolge)`).toBeGreaterThanOrEqual(0);
    cursor = index + 1;
    return index;
  });
  return fall.spiele.map((spiel, i) => ({ spiel, zeile: lesetext.slice(starts[i], starts[i + 1] ?? starts[i] + 200) }));
}

describe('@DR-033 Teamnamen werden nie gekürzt und stehen mit Zeilenabstand ≥ 1,15', () => {
  it.each([
    ['ein langer Name', fallBLang(1)],
    ['zwei lange Namen', fallBLang(2)],
    ['Mockup b', FALL_B],
  ] as const)('%s: in jeder Spielzeile stehen Heim und Gast vollständig, nirgends „…“', async (_name, fall) => {
    const { bytes, pages } = await handzettelPdf(fall);
    const lesetext = ` ${(await leseTexte(bytes)).join(' ')}`;

    expect(pages.flatMap(p => p.texts.map(t => t.str)).some(s => s.includes('…'))).toBe(false);
    const zeilen = spielzeilen(lesetext, fall);
    expect(zeilen.length).toBeGreaterThan(0);
    for (const { spiel, zeile } of zeilen) {
      const flach = squash(zeile);
      const heim = flach.indexOf(squash(spiel.heim));
      expect(heim, `Spiel ${spiel.nr}: Heim „${spiel.heim}“ vollständig`).toBeGreaterThanOrEqual(0);
      expect(flach.indexOf(squash(spiel.gast), heim + squash(spiel.heim).length), `Spiel ${spiel.nr}: Gast „${spiel.gast}“ vollständig, nach dem Heimteam`).toBeGreaterThanOrEqual(0);
    }
  });

  it('umgebrochene Namen: der Grundlinienabstand ist mindestens das 1,15-Fache der Schriftgröße, gleich wo der Umbruch fällt', async () => {
    let paare = 0;
    for (const fall of [fallBLang(1), fallBLang(2)]) {
      const namen = fall.teams.map(t => squash(t.name)).filter(n => n.length > 20);
      const { pages } = await handzettelPdf(fall);
      for (const page of pages) {
        const texte = page.texts.filter(t => t.str.trim() !== '');
        for (let i = 0; i < texte.length; i++) {
          for (const stuecke of [2, 3]) {
            const gruppe = texte.slice(i, i + stuecke);
            if (gruppe.length < stuecke || !namen.includes(squash(gruppe.map(t => t.str).join('')))) { continue; }
            gruppe.slice(1).forEach((t, k) => {
              const abstand = t.y - gruppe[k].y;
              expect(abstand, `${gruppe.map(g => g.str).join(' | ')}`).toBeGreaterThanOrEqual(MIN_ZEILENABSTAND * t.size * MM_PER_PT - TOL);
              expect(t.size, 'die Schrift wird für den Umbruch nicht kleiner').toBeGreaterThanOrEqual(12);
              paare++;
            });
          }
        }
      }
    }
    expect(paare).toBeGreaterThan(4);
  });
});

/** Mini-PDF ohne Bibliothek: „FC“ und „Nord“ als zwei einzeln gesetzte Stücke (Helvetica 12 pt, „FC“ = 1333/1000 em) mit der Lücke `luecke` in pt. */
function miniPdf(luecke: number): Uint8Array {
  const x2 = 56.7 + (1333 / 1000) * 12 + luecke;
  const inhalt = `BT /F1 12 Tf 56.7 760 Td (FC) Tj ET\nBT /F1 12 Tf ${x2.toFixed(3)} 760 Td (Nord) Tj ET`;
  const objekte = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objekte.map((objekt, i) => { const o = pdf.length; pdf += `${i + 1} 0 obj\n${objekt}\nendobj\n`; return o; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objekte.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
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

  it.each([
    ['ohne Schiedsrichter', FALL_A],
    ['mit langen Namen', fallBLang(2)],
    ['mit Schiedsrichter', FALL_B_SR],
  ] as const)('Spiel für Spiel (%s): in jeder Zeile stehen Nummer, Uhrzeit, Heim, Gast und, wenn vorhanden, Schiedsrichter in dieser Reihenfolge', async (_name, fall) => {
    const { bytes } = await handzettelPdf(fall);
    const lesetext = ` ${(await leseTexte(bytes)).join(' ')}`;

    for (const { spiel, zeile } of spielzeilen(lesetext, fall)) {
      const flach = squash(zeile);
      const heim = flach.indexOf(squash(spiel.heim));
      const gast = flach.indexOf(squash(spiel.gast), heim + squash(spiel.heim).length);
      expect(heim, `Spiel ${spiel.nr}: Heim`).toBeGreaterThanOrEqual(0);
      expect(gast, `Spiel ${spiel.nr}: Gast nach Heim`).toBeGreaterThanOrEqual(0);
      if (spiel.sr !== undefined) {
        const rest = zeile.slice(zeile.indexOf(spiel.gast) + spiel.gast.length);
        expect(rest, `Spiel ${spiel.nr}: Schiedsrichter ${spiel.sr} nach dem Gast`).toMatch(new RegExp(`(^| )${spiel.sr}( |$)`));
      }
    }
  });

  it('Gegenbeispiel (Prüfer greift, ohne Bibliothek): lückenlos gesetzte Stücke „FC“ und „Nord“ lesen sich „FCNord“, mit Lücke „FC Nord“', async () => {
    expect((await leseTexte(miniPdf(0)))[0]).toBe('FCNord');
    expect((await leseTexte(miniPdf((2 / 25.4) * 72)))[0]).toBe('FC Nord');
  });
});

/**
 * Fußbereich einer Seite aus den Maßen der Druck-Tokens (`pageGeometry`), nicht aus der Zeichnung: die oberste Fußzeile ist die
 * Adresse der Zuschauer-Seite; ihre Grundlinie muss zwischen der Fußlinie der höchsten (4 Zeilen) und der niedrigsten Fußzeile liegen.
 */
function fussbereich(page: LayoutPage, hoch: boolean): { start: number; inhalt: LayoutText[]; fuss: LayoutText[] } {
  const geo1 = pageGeometry('a4', hoch ? 'portrait' : 'landscape', 1, 1);
  const geo4 = pageGeometry('a4', hoch ? 'portrait' : 'landscape', 1, 4);
  const adresse = page.texts.find(t => t.str.startsWith('Live-Ergebnisse und aktuelle Zeiten:') && t.y > geo4.footRuleY);
  expect(adresse, 'Fußzeile (Adresse) liegt im Fußbereich laut Druck-Tokens').toBeDefined();
  expect(adresse!.y).toBeLessThanOrEqual(geo1.footerY + TOL);
  const start = adresse!.y - 1;
  // Die Fußlinie steht über dem Fuß: als Linie oder als dünne Fläche, je nach Bibliothek
  const linie = page.lines.some(l => Math.abs(l.y1 - l.y2) < TOL && Math.abs(l.x2 - l.x1) > 150 && l.y1 > geo4.footRuleY - TOL && l.y1 < start)
    || page.rects.some(r => r.h < 1 && r.w > 150 && r.y > geo4.footRuleY - TOL && r.y < start);
  expect(linie, 'Fußlinie gezeichnet').toBe(true);
  return { start, inhalt: page.texts.filter(t => t.y <= start), fuss: page.texts.filter(t => t.y > start) };
}

function pruefeReihenfolge(pages: LayoutPage[]): void {
  pages.forEach((page, n) => {
    const { start, inhalt, fuss } = fussbereich(page, true);
    const ersteFuss = page.texts.findIndex(t => t.y > start);

    expect(inhalt.length, `Seite ${n + 1}: Inhalt vorhanden`).toBeGreaterThan(0);
    expect(fuss.length, `Seite ${n + 1}: Fußzeile vorhanden`).toBeGreaterThan(0);
    expect(ersteFuss, `Seite ${n + 1}: Fußzeile beginnt nach dem letzten Inhalt`).toBe(inhalt.length);
    expect(page.texts[page.texts.length - 1].str, `Seite ${n + 1}: „Seite x von y“ ist das Letzte`).toMatch(/^Seite \d+ von \d+$/);
    expect(page.texts[0].y, `Seite ${n + 1}: das Erste im Strom ist das Oberste (Kopf)`).toBeLessThanOrEqual(Math.min(...inhalt.map(t => t.y)) + 1);
  });
}

describe('@DR-058 @DR-039 je Seite: Kopf zuerst, Inhalt, Fußzeile zuletzt (im Seitenstrom; Strukturbaum: Task 13)', () => {
  it('Spielplan über mehrere Seiten: auf jeder Seite stehen die Fußzeilen-Stücke am Ende des Seitenstroms, der Kopf am Anfang', async () => {
    const { pages } = await layoutOf({}, dreissigSchedule());

    expect(pages.length).toBeGreaterThanOrEqual(3);
    pruefeReihenfolge(pages);
  });

  it('Handzettel mit Finalrunde: dieselbe Ordnung je Seite, auch auf den Folgeseiten', async () => {
    const { pages } = await handzettelPdf(FALL_B);

    expect(pages.length).toBeGreaterThanOrEqual(2);
    pruefeReihenfolge(pages);
  });
});
