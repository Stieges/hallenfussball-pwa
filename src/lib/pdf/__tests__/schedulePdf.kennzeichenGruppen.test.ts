/**
 * hf-5vdj (C-PDF-KENNZEICHEN-GRUPPE-UEBERDRUCKT, C-PDF-KENNZEICHEN-AM-TRENNER): In den Gruppenspielen hat das Kennzeichen
 * „gewertet“ / „korrigiert 12:00“ eigenen Platz unter dem Ergebnis; nur diese Zeile wird höher. Gemessen am fertigen PDF
 * (pdfjs), Fall b (20 Gruppenspiele).
 * Szenario: @DR-001 (Kennzeichen unter dem Ergebnis, mindestens 7,5 pt, ohne Farbe zu unterscheiden).
 */
import { describe, expect, it } from 'vitest';
import { printMatchRow } from '../../../design-tokens/print-sheet';
import { pageGeometry } from '../layout';
import type { Match } from '../../../types/tournament';
import { FALL_B } from './fixtures/handzettelFaelle';
import { fallMatches } from './fixtures/handzettelTurnier';
import { handzettelPdf } from './handzettelPdf';
import { box, conflictsIn, MIN_STACK, TOL } from './pdfKennzeichenSupport';
import { joinedTexts, type LayoutPage, type LayoutText } from './pdfjsLayout';

type Mark = 'corrected' | 'awarded';
const MARK_TEXT: Record<Mark, RegExp> = { corrected: /^korrigiert 12:00$/, awarded: /^(gewertet|awarded)$/ };
const GROUP = Array.from({ length: 20 }, (_, i) => i + 1);

async function groupPdf(fields: number, mark: Mark, marked: readonly number[], done: (nr: number) => boolean = () => true, locale: 'de' | 'en' = 'de'): Promise<LayoutPage[]> {
  const matches = fallMatches(FALL_B).map((m): Match => {
    const nr = m.matchNumber ?? 0;
    if (nr > 20 || !done(nr)) { return m; }
    const finished: Match = { ...m, matchStatus: 'finished', scoreA: 2, scoreB: 0 };
    if (!marked.includes(nr)) { return finished; }
    return mark === 'awarded'
      ? { ...finished, decidedBy: 'forfeit', forfeitAbsent: 'B' }
      : { ...finished, correctionHistory: [{ timestamp: new Date(2026, 10, 15, 12, 0).toISOString(), previousScoreA: 3, previousScoreB: 0, newScoreA: 2, newScoreB: 0 }] };
  });
  const { pages } = await handzettelPdf(FALL_B, { locale, tournament: { matches, numberOfFields: fields }, options: { includeScores: true } });
  return pages;
}

/** Lichte Luft zwischen Hauptziffern und zweiter Zeile, an der Tinte, mm. */
const SECOND_GAP = 1.2;

/** Seiten der Gruppenspiele (Spaltenkopf mit „Gr.“) und darauf die Texte unter dem Spaltenkopf bis zur Fußzeile. */
function groupPages(pages: LayoutPage[]): Array<{ page: LayoutPage; texts: LayoutText[] }> {
  return pages.flatMap(page => {
    const texts = joinedTexts(page.texts.filter(t => t.str.trim() !== ''));
    const head = texts.find(t => /^(Gr\.|Grp)$/.test(t.str.trim()));
    return head ? [{ page, texts: texts.filter(t => t.y > head.y + 0.5 && t.y < 275) }] : [];
  });
}

const conflicts = (pages: LayoutPage[]): string[] => groupPages(pages).flatMap(p => conflictsIn(p.texts));

/** Kennzeichen und Ergebnisziffern, die näher als der Mindestabstand an einem Strich über die Seitenbreite stehen (Stundentrenner, Spaltenkopf). */
function ruleConflicts(pages: LayoutPage[]): string[] {
  return groupPages(pages).flatMap(({ page, texts }) => {
    const rules = page.lines.filter(l => Math.abs(l.y1 - l.y2) < 0.01 && Math.abs(l.x2 - l.x1) > 100);
    return texts.filter(t => t.size >= 17.9 || Object.values(MARK_TEXT).some(re => re.test(t.str.trim()))).flatMap(t => {
      const b = box(t);
      return rules.flatMap(l => {
        const gap = Math.max(l.y1 - l.width / 2 - b.y2, b.y1 - (l.y1 + l.width / 2));
        return gap < MIN_STACK - TOL ? [`${t.str} | Strich bei ${l.y1.toFixed(2)} (${gap.toFixed(2)})`] : [];
      });
    });
  });
}

const marks = (pages: LayoutPage[], mark: Mark): LayoutText[] => groupPages(pages).flatMap(p => p.texts).filter(t => MARK_TEXT[mark].test(t.str.trim()));
/** Alle Spielnummern der Gruppenspielseiten, in Druckreihenfolge. */
const numbers = (pages: LayoutPage[]): number[] => groupPages(pages).flatMap(p => p.texts).filter(t => t.x < 22 && /^\d+$/.test(t.str) && t.size < 11).map(t => Number(t.str));

async function assertClean(fields: number, mark: Mark, marked: readonly number[]): Promise<LayoutPage[]> {
  const pages = await groupPdf(fields, mark, marked);
  expect(marks(pages, mark)).toHaveLength(marked.length);
  marks(pages, mark).forEach(t => expect(t.size).toBeGreaterThanOrEqual(7.5));
  expect(conflicts(pages)).toEqual([]);
  expect(ruleConflicts(pages)).toEqual([]);
  expect(numbers(pages)).toEqual(GROUP);
  const geo = pageGeometry('a4', 'portrait');
  groupPages(pages).forEach(p => p.texts.forEach(t => expect(box(t).y2).toBeLessThanOrEqual(geo.bottom + TOL)));
  return pages;
}

describe.each([1, 2, 3])('@DR-001 Kennzeichen der Gruppenspiele überdrucken nichts (%i Feld/er)', fields => {
  describe.each(['corrected', 'awarded'] as const)('%s', mark => {
    it.each([
      ['ein Spiel', [3]],
      ['zwei Spiele direkt untereinander', [3, 4]],
      ['vor dem Stundentrenner (letztes Spiel der Stunde)', [5, 10, 15]],
      ['nach dem Stundentrenner (erstes Spiel der Stunde)', [6, 11, 16]],
      ['letzte Zeile', [20]],
      ['alle Spiele, Umbruch auf die Folgeseite', GROUP],
    ])('@DR-001 %s', async (_name, marked) => {
      await assertClean(fields, mark, marked);
    });
  });
});

describe('@DR-001 Nur die Zeile mit Kennzeichen wird höher', () => {
  /** Grundlinien der Uhrzeiten zweier Spiele hintereinander: ihr Abstand ist die Höhe dazwischen. */
  const timeY = (pages: LayoutPage[], time: string): number => groupPages(pages)[0].texts.find(t => t.str === time)!.y;

  it('@DR-001 nur die Zeile mit Kennzeichen wird höher, die anderen wachsen nicht mit', async () => {
    const without = await groupPdf(1, 'corrected', []);
    const one = await groupPdf(1, 'corrected', [3]);
    const step = (pages: LayoutPage[], a: string, b: string): number => timeY(pages, b) - timeY(pages, a);

    // Ohne Kennzeichen verteilt die Seite freien Platz auf alle Zeilen; die höhere Zeile nimmt davon, keine andere wird größer
    for (const [a, b] of [['10:00', '10:12'], ['10:36', '10:48']] as const) {
      // Beendete Zeilen ohne Kennzeichen dürfen für die Seite abgeben, bis zu Ziffern (4,6 mm) mit 0,8 mm Luft
      expect(step(one, a, b)).toBeGreaterThanOrEqual(4.6 + 2 * 0.8 - TOL);
      expect(step(one, a, b)).toBeLessThanOrEqual(step(without, a, b) + TOL);
    }
    expect(step(one, '10:24', '10:36')).toBeGreaterThan(step(without, '10:24', '10:36') + 1);
  });

  it.each([1, 2])('@DR-001 %i Feld/er: offene Spiele stehen wie auf main', async fields => {
    const pages = await groupPdf(fields, 'corrected', [], () => false);
    const ys = groupPages(pages).flatMap(p => p.texts).filter(t => /^\d\d:\d\d$/.test(t.str)).map(t => Number(t.y.toFixed(2)));

    expect(ys).toEqual(MAIN_TIME_Y);
  });
});

/** Grundlinien der 20 Uhrzeiten, mm: vor hf-5vdj (origin/main 70349747) gemessen, mit 1 und 2 Feldern gleich. */
const MAIN_TIME_Y: number[] = [111.71, 120.07, 128.43, 136.79, 145.15, 153.99, 162.84, 171.2, 179.56, 187.92, 196.77, 205.62, 213.98, 222.34, 230.7, 239.55, 248.4, 256.76, 265.12, 273.47];

interface RowAir { nr: number; above: number; below: number; toBaseline: number; offMiddle: number }

/** Luft um den Ergebnisblock der Zeilen mit Zebra-Fläche (jede zweite): oben ab Trenner bzw. Kante, unten bis zur Tinte bzw. Grundlinie. */
function rowAir(pages: LayoutPage[], wanted: readonly number[]): RowAir[] {
  return groupPages(pages).flatMap(({ page, texts }) => page.rects.filter(r => r.w > 150 && r.h < 30).flatMap(r => {
    const inside = texts.filter(t => t.y > r.y && t.y < r.y + r.h);
    const nr = inside.find(t => t.x < 22 && t.size < 11 && wanted.includes(Number(t.str)));
    if (!nr) { return []; }
    const isMark = (t: LayoutText): boolean => Object.values(MARK_TEXT).some(re => re.test(t.str.trim()));
    const content = inside.filter(t => t.size >= 17.9 || isMark(t) || /^(ausgefallen|cancelled)$/.test(t.str.trim()));
    const rules = page.lines.filter(l => Math.abs(l.x2 - l.x1) > 100 && l.y1 > r.y - 0.1 && l.y1 < r.y + r.h / 2);
    const top = Math.max(r.y, ...rules.map(l => l.y1 + l.width / 2));
    const first = Math.min(...content.map(t => box(t).y1));
    const time = inside.find(t => /^\d\d:\d\d$/.test(t.str))!;
    const digit = content[0];
    const middle = (t: LayoutText): number => (box(t).y1 + box(t).y2) / 2;
    return [{
      nr: Number(nr.str),
      above: first - top,
      below: r.y + r.h - Math.max(...content.map(t => box(t).y2)),
      toBaseline: r.y + r.h - Math.max(...content.map(t => t.y)),
      offMiddle: digit.size >= 17.9 ? Math.abs(middle(time) - middle(digit)) : 0,
    }];
  }));
}

describe.each([1, 2])('@DR-074 beendete Gruppenspiele ohne Kennzeichen stehen mittig (%i Feld/er)', fields => {
  // Gerade Spiele tragen die Zebra-Fläche; 6 und 16 folgen auf einen Stundentrenner
  const even = [2, 4, 6, 8, 10, 12, 14, 16];

  it('@DR-074 oben und unten gleich viel Luft, Zeit auf Höhe der Ziffern', async () => {
    const measured = rowAir(await groupPdf(fields, 'corrected', []), even);
    expect(measured.map(m => m.nr)).toEqual(even);
    for (const m of measured) {
      expect(Math.abs(m.above - m.below), `Spiel ${m.nr}: oben ${m.above.toFixed(2)} unten ${m.below.toFixed(2)}`).toBeLessThanOrEqual(0.3);
      expect(m.above).toBeGreaterThanOrEqual(0.8);
      expect(m.offMiddle, `Spiel ${m.nr}: Zeit`).toBeLessThanOrEqual(0.3);
    }
  });

  it('@DR-074 ausgefallen steht mittig', async () => {
    const skipped = (m: Match): Match => ((m.matchNumber ?? 0) <= 20 ? { ...m, matchStatus: 'skipped' } : m);
    const { pages } = await handzettelPdf(FALL_B, { tournament: { matches: fallMatches(FALL_B).map(skipped), numberOfFields: fields }, options: { includeScores: true } });
    const measured = rowAir(pages, even);
    expect(measured.map(m => m.nr)).toEqual(even);
    measured.forEach(m => expect(Math.abs(m.above - m.below), `Spiel ${m.nr}`).toBeLessThanOrEqual(0.4));
  });

  it('@DR-074 Übergang zu offenen Spielen: nichts überdruckt, offene Zeilen wie auf main', async () => {
    const pages = await groupPdf(fields, 'corrected', [], nr => nr <= 9);
    expect(conflicts(pages)).toEqual([]);
    expect(ruleConflicts(pages)).toEqual([]);
    const times = groupPages(pages)[0].texts.filter(t => /^\d\d:\d\d$/.test(t.str)).map(t => Number(t.y.toFixed(2)));
    expect(times.slice(9)).toEqual(MAIN_TIME_Y.slice(9));
  });
});

describe.each([1, 2])('@DR-001 Gruppenspiele mit Kennzeichen: Ergebnisblock ausgewogen (%i Feld/er)', fields => {
  it.each(['corrected', 'awarded'] as const)('@DR-001 %s: oben so viel Luft wie bis zur Grundlinie, unten nichts an der Kante', async mark => {
    const marked = [2, 6, 8, 14];
    const measured = rowAir(await groupPdf(fields, mark, marked), marked);
    expect(measured.map(m => m.nr)).toEqual(marked);
    for (const m of measured) {
      expect(m.above, `Spiel ${m.nr}: Luft oben`).toBeGreaterThanOrEqual(1.1);
      expect(m.below, `Spiel ${m.nr}: Luft unten`).toBeGreaterThanOrEqual(0.8 - TOL);
      expect(Math.abs(m.above - m.toBaseline), `Spiel ${m.nr}: oben ${m.above.toFixed(2)} bis Grundlinie ${m.toBaseline.toFixed(2)}`).toBeLessThanOrEqual(0.4);
    }
  });

  it('@DR-001 Englisch „awarded“ ohne Unterlänge: oben so viel Luft wie unter der Grundlinie', async () => {
    const marked = [2, 6];
    const measured = rowAir(await groupPdf(fields, 'awarded', marked, () => true, 'en'), marked);
    expect(measured.map(m => m.nr)).toEqual(marked);
    for (const m of measured) {
      expect(Math.abs(m.above - m.toBaseline), `Spiel ${m.nr}: oben ${m.above.toFixed(2)} unten ${m.toBaseline.toFixed(2)}`).toBeLessThanOrEqual(0.4);
    }
  });

  it.each(['corrected', 'awarded'] as const)('@DR-001 %s: Abstand Ziffern → Kennzeichen an der Tinte wie beim Strafstoßschießen', async mark => {
    const pages = await groupPdf(fields, mark, [2, 6]);
    for (const t of marks(pages, mark)) {
      const digits = groupPages(pages).flatMap(p => p.texts).filter(d => d.size >= 17.9 && d.y < t.y);
      const gap = box(t).y1 - Math.max(...digits.map(d => d.y));
      expect(gap).toBeCloseTo(SECOND_GAP, 1);
    }
  });
});

/** Fall b: zweizeiliger Turniername, 20 Gruppenspiele füllen Seite 1. Ohne Kennzeichen hat das Dokument 3 Seiten. */
describe.each([1, 2])('@DR-001 Wenige Kennzeichen kosten keine Seite (%i Feld/er)', fields => {
  const PAGES = 3;

  it.each([[[3]], [[2, 6, 8]], [[1, 5, 6, 11, 20]]])('@DR-001 Kennzeichen an %j: gleiche Seitenzahl, Ziffern mit 0,8 mm Luft', async marked => {
    const pages = await assertClean(fields, 'corrected', marked);
    expect(pages).toHaveLength(PAGES);
    // Die abgebenden Zeilen ohne Kennzeichen bleiben mittig und halten die Mindestluft
    const even = [4, 10, 12, 14, 16, 18].filter(nr => !marked.includes(nr));
    const measured = rowAir(pages, even);
    expect(measured.map(m => m.nr)).toEqual(even);
    for (const m of measured) {
      expect(m.above, `Spiel ${m.nr}: oben`).toBeGreaterThanOrEqual(0.8 - TOL);
      expect(m.below, `Spiel ${m.nr}: unten`).toBeGreaterThanOrEqual(0.8 - TOL);
      expect(Math.abs(m.above - m.below), `Spiel ${m.nr}`).toBeLessThanOrEqual(0.3);
    }
    groupPages(pages)[0].texts.filter(t => /^\d\d:\d\d$/.test(t.str)).forEach(t => expect(t.size).toBeCloseTo(14, 1));
  });

  it('@DR-001 viele Kennzeichen: lieber eine Seite mehr als weniger als 0,8 mm Luft', async () => {
    for (const count of [7, 9, 11, 13]) {
      const marked = GROUP.slice(0, count);
      const pages = await groupPdf(fields, 'corrected', marked);
      for (const m of rowAir(pages, [14, 16, 18])) {
        expect(Math.min(m.above, m.below), `${count} Kennzeichen, Spiel ${m.nr}`).toBeGreaterThanOrEqual(0.8 - TOL);
      }
    }
  });

  it('@DR-034 offene Zeilen geben keine Höhe ab', async () => {
    const pages = await groupPdf(fields, 'corrected', [2, 3], nr => nr <= 9);
    const times = groupPages(pages)[0].texts.filter(t => /^\d\d:\d\d$/.test(t.str)).map(t => t.y);
    const steps = times.slice(10).map((y, i) => y - times[9 + i]);
    steps.forEach(step => expect(step).toBeGreaterThanOrEqual(printMatchRow.minHeight - TOL));
  });
});
