/**
 * hf-5vdj: Beendete und ausgefallene Spiele der Finalrunde mit feststehenden Teams stehen mittig in ihrer Zeile.
 * Gemessen am fertigen PDF (pdfjs), Fall b: Zeilenkanten aus den Zebra-Flächen bzw. Nachbarzeilen, Tintenkästen der Texte.
 * Szenario: „Ergebnisse der Finalrunde stehen mittig in ihrer Zeile“ (2026-10-15_drucken, @DR-074).
 */
import { describe, expect, it } from 'vitest';
import { TeamIdSchema } from '../../../core/models/schemas/MatchSlotSchema';
import type { Match, Tournament } from '../../../types/tournament';
import { FALL_B } from './fixtures/handzettelFaelle';
import { fallMatches, fallTournament } from './fixtures/handzettelTurnier';
import { handzettelPdf } from './handzettelPdf';
import { box, conflictsIn } from './pdfKennzeichenSupport';
import { joinedTexts, type LayoutPage, type LayoutText } from './pdfjsLayout';

/** Luft oben und unten darf höchstens so weit auseinanderliegen, mm. */
const SYMMETRY = 0.3;
/** Mindestluft zur Zeilenkante, mm. */
const AIR = 0.8;
const FINALS = [21, 22, 23, 24, 25, 26, 27, 28];

type Case = Partial<Match>;
const corrected: Case = { correctionHistory: [{ timestamp: new Date(2026, 10, 15, 12, 0).toISOString(), previousScoreA: 3, previousScoreB: 0, newScoreA: 2, newScoreB: 0 }] };
const CASES: Record<string, Case> = {
  'ohne Zusatz': { scoreA: 2, scoreB: 0 },
  'Strafstoßschießen': { scoreA: 1, scoreB: 1, penaltyScoreA: 4, penaltyScoreB: 3, decidedBy: 'penalty' },
  'Verlängerung': { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' },
  'korrigiert': { scoreA: 2, scoreB: 0, ...corrected },
  'Strafstoßschießen korrigiert': { scoreA: 1, scoreB: 1, penaltyScoreA: 4, penaltyScoreB: 3, decidedBy: 'penalty', ...corrected },
  'gewertet': { scoreA: 2, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'B' },
  'ausgefallen': { matchStatus: 'skipped' },
};

interface Setup { fields: number; change: (nr: number) => Case | undefined; longName?: boolean; referee?: boolean; locale?: 'de' | 'en' }

async function pdf({ fields, change, longName = false, referee = false, locale = 'de' }: Setup): Promise<LayoutPage[]> {
  const base = fallTournament(FALL_B).teams;
  const teams = longName ? base.map((t, i) => (i === 0 ? { ...t, name: 'SG Grabenstätt/Chieming/Übersee-Feldwies' } : t)) : base;
  const team = (i: number) => ({ kind: 'team' as const, teamId: TeamIdSchema.parse(teams[i % teams.length]?.id) });
  const matches = fallMatches(FALL_B).map((m): Match => {
    const nr = m.matchNumber ?? 0;
    const extra = FINALS.includes(nr) ? change(nr) : undefined;
    if (!extra) { return m; }
    return { ...m, slotA: team(longName ? 0 : nr), slotB: team(nr + 3), matchStatus: 'finished', ...(referee ? { referee: 3 } : {}), ...extra };
  });
  const tournament: Partial<Tournament> = { teams, matches, numberOfFields: fields, ...(referee ? { refereeConfig: { mode: 'organizer', numberOfReferees: 3 } } : {}) };
  return (await handzettelPdf(FALL_B, { locale, tournament, options: { includeScores: true } })).pages;
}

interface Row { nr: number; top: number; bottom: number; texts: LayoutText[] }

/**
 * Zeilen der Finalrunde: Die Zebra-Flächen geben die Kanten jeder zweiten Zeile, die übrigen liegen zwischen ihrer Vorgängerfläche
 * (oder dem Rundennamen) und der nächsten. Geprüft werden deshalb die Zeilen mit eigener Fläche (gerade Zählung).
 */
function zebraRows(pages: LayoutPage[]): Row[] {
  return pages.flatMap(page => {
    const texts = joinedTexts(page.texts.filter(t => t.str.trim() !== ''));
    return page.rects.filter(r => r.w > 150 && r.h < 30).flatMap(r => {
      const inside = texts.filter(t => t.y > r.y && t.y < r.y + r.h);
      const nr = inside.find(t => t.x < 22 && FINALS.includes(Number(t.str)));
      return nr ? [{ nr: Number(nr.str), top: r.y, bottom: r.y + r.h, texts: inside }] : [];
    });
  });
}

/** Ergebnisinhalt einer Zeile: alles zwischen dem rechten Rand der Heim- und dem linken Rand der Gastnamen. */
const RESULT_CONTENT = /^(\d|:|\d : \d|Strafstoßschießen|Penalty shoot-out|nach Verlängerung|after extra time|korrigiert 12:00|corrected .*|gewertet|awarded|ausgefallen|cancelled|skipped)$/;
/** Mitte der Ergebnisspalte: die des großen Doppelpunkts bzw. der als Ganzes gesetzten Ziffern oder des Worts. */
function inResultColumn(row: Row, content: LayoutText[]): LayoutText[] {
  const main = row.texts.find(t => t.size >= 17 && t.x > 60) ?? row.texts.find(t => /^(ausgefallen|cancelled|skipped)$/.test(t.str.trim()))!;
  const digits = row.texts.filter(t => t.size >= 17 && t.x > 60);
  const middle = digits.length > 0 ? (Math.min(...digits.map(t => t.x)) + Math.max(...digits.map(t => t.x + t.w))) / 2 : main.x + main.w / 2;
  return content.filter(t => Math.abs(t.x + t.w / 2 - middle) < 8);
}

function resultBox(row: Row): { top: number; bottom: number } {
  // Nur die Spalte „Ergebnis“: mittig unter dem Doppelpunkt bzw. dem Wort; die Nachbarspalte mit Strafstoß zählt nicht mit
  const content = inResultColumn(row, row.texts.filter(t => RESULT_CONTENT.test(t.str.trim()) && t.x > 60));
  expect(content.length, `Inhalt Spiel ${row.nr}`).toBeGreaterThan(0);
  return { top: Math.min(...content.map(t => box(t).y1)), bottom: Math.max(...content.map(t => box(t).y2)) };
}

function assertCentered(pages: LayoutPage[], label: string): void {
  const rows = zebraRows(pages);
  expect(rows.length, label).toBeGreaterThanOrEqual(3);
  for (const row of rows) {
    const b = resultBox(row);
    const above = b.top - row.top;
    const below = row.bottom - b.bottom;
    expect(above, `${label}, Spiel ${row.nr}: Luft oben`).toBeGreaterThanOrEqual(AIR - 0.02);
    expect(below, `${label}, Spiel ${row.nr}: Luft unten`).toBeGreaterThanOrEqual(AIR - 0.02);
    expect(Math.abs(above - below), `${label}, Spiel ${row.nr}: oben ${above.toFixed(2)} unten ${below.toFixed(2)}`).toBeLessThanOrEqual(SYMMETRY);
    // Auch was neben dem Ergebnis steht (Strafstoß, Verlängerung), hält die Mindestluft zur Zeilenkante
    for (const t of row.texts.filter(x => RESULT_CONTENT.test(x.str.trim()) && x.x > 60)) {
      expect(box(t).y1 - row.top, `${label}, Spiel ${row.nr}: ${t.str} oben`).toBeGreaterThanOrEqual(AIR - 0.02);
      expect(row.bottom - box(t).y2, `${label}, Spiel ${row.nr}: ${t.str} unten`).toBeGreaterThanOrEqual(AIR - 0.02);
    }
    // Die zwei Zeilen eines umbrochenen Namens stehen im gewollten Zeilenabstand 1,15 (@DR-033), nicht im Abstand des Kennzeichens
    const overlaps = conflictsIn(row.texts).filter(pair => !pair.startsWith('SG Grabenstätt/Chieming/ | Übersee'));
    expect(overlaps, `${label}, Spiel ${row.nr}`).toEqual([]);
  }
}

describe.each([1, 2])('Ergebnisse der Finalrunde stehen mittig in ihrer Zeile (%i Feld/er)', fields => {
  it.each(Object.keys(CASES))('@DR-074 %s: oben und unten gleich viel Luft', async name => {
    assertCentered(await pdf({ fields, change: () => CASES[name] }), name);
  });

  it('@DR-074 Schiedsrichter-Spalte, Englisch, Strafstoßschießen und Verlängerung im Wechsel', async () => {
    const change = (nr: number): Case => CASES[nr % 4 < 2 ? 'Strafstoßschießen korrigiert' : 'Verlängerung'];
    assertCentered(await pdf({ fields, referee: true, locale: 'en', change }), 'SR/EN');
  });

  it('@DR-074 zweizeiliger Teamname: Block mittig, Zeit und Namen auf Höhe der Hauptziffern', async () => {
    const pages = await pdf({ fields, longName: true, change: () => CASES['ohne Zusatz'] });
    assertCentered(pages, 'langer Name');
  });

  it('@DR-074 zwei Kennzeichen hintereinander, Spiele davor und danach ohne Zusatz', async () => {
    const change = (nr: number): Case => CASES[nr === 22 || nr === 23 ? 'korrigiert' : 'ohne Zusatz'];
    assertCentered(await pdf({ fields, change }), 'zwei Kennzeichen');
  });

  it('@DR-074 Nummer, Zeit, Teams und Ergebnis teilen eine Mitte', async () => {
    for (const name of ['ohne Zusatz', 'Strafstoßschießen korrigiert']) {
      for (const row of zebraRows(await pdf({ fields, change: () => CASES[name] }))) {
        const mid = (t: LayoutText): number => (box(t).y1 + box(t).y2) / 2;
        const digit = row.texts.find(t => t.size > 17 && /^\d$/.test(t.str))!;
        const time = row.texts.find(t => /^\d\d:\d\d$/.test(t.str))!;
        const number = row.texts.find(t => t.x < 22 && t.str === String(row.nr))!;
        expect(Math.abs(mid(time) - mid(digit)), `${name} Zeit ${row.nr}`).toBeLessThanOrEqual(SYMMETRY);
        expect(Math.abs(mid(number) - mid(digit)), `${name} Nummer ${row.nr}`).toBeLessThanOrEqual(SYMMETRY);
      }
    }
  });
});

describe('Gegenfall: offene Zeilen und gemischte Runden', () => {
  /** Grundlinien der Spielnummern der Finalrunde ohne ein Ergebnis, mm: auf origin/main 70349747 gemessen. */
  const MAIN_OPEN: Record<number, number[]> = {
    1: [70.99, 80.79, 90.6, 100.4, 115.8, 125.61, 141.01, 156.41],
    2: [70.99, 85.79, 100.6, 115.4, 135.8, 150.61, 171.01, 191.41],
  };
  const numberY = (pages: LayoutPage[]): number[] => {
    const texts = pages.flatMap(p => p.texts);
    return FINALS.map(nr => Number((texts.find(t => t.str === String(nr) && t.x < 20)?.y ?? 0).toFixed(2)));
  };

  it.each([1, 2])('@DR-074 %i Feld/er: ohne Ergebnis stehen alle Zeilen wie auf main', async fields => {
    expect(numberY(await pdf({ fields, change: () => undefined }))).toEqual(MAIN_OPEN[fields]);
  });

  it.each([1, 2])('@DR-074 %i Feld/er: in der gemischten Runde überdruckt nichts, das fertige Spiel ist mittig', async fields => {
    const pages = await pdf({ fields, change: nr => (nr % 2 === 0 ? CASES['ohne Zusatz'] : undefined) });
    const rows = zebraRows(pages).filter(r => r.nr % 2 === 0);
    for (const row of rows) {
      const b = resultBox(row);
      expect(Math.abs((b.top - row.top) - (row.bottom - b.bottom))).toBeLessThanOrEqual(SYMMETRY);
    }
    for (const page of pages) {
      expect(conflictsIn(joinedTexts(page.texts.filter(t => t.str.trim() !== '' && t.y > 55 && t.y < 270)))).toEqual([]);
    }
  });
});

describe.each([1, 2])('@DR-074 zweite Zeile mit gleichem Abstand zu den Hauptziffern (%i Feld/er)', fields => {
  const SECOND = /^(\d : \d|nach Verlängerung|korrigiert 12:00|gewertet)$/;

  it.each(['Strafstoßschießen', 'Verlängerung', 'korrigiert', 'gewertet'])('@DR-074 %s: 1,2 mm an der Tinte', async name => {
    const rows = zebraRows(await pdf({ fields, change: () => CASES[name] }));
    const gaps = rows.flatMap(row => {
      const digits = row.texts.filter(t => t.size >= 17.9);
      const baseline = Math.max(...digits.map(t => t.y));
      const under = row.texts.filter(t => SECOND.test(t.str.trim()) && box(t).y1 > baseline && t.x < Math.max(...digits.map(d => d.x + d.w)));
      return under.length > 0 ? [Math.min(...under.map(t => box(t).y1)) - baseline] : [];
    });
    // Mit Spalte neben dem Ergebnis (1 Feld) stehen Strafstoß und Verlängerung daneben, dann gibt es hier nichts zu messen
    if (gaps.length === 0) { expect(['Strafstoßschießen', 'Verlängerung']).toContain(name); }
    gaps.forEach(gap => expect(gap).toBeCloseTo(1.2, 1));
  });
});
