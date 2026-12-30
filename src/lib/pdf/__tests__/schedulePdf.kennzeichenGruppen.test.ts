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
const MARK_TEXT: Record<Mark, RegExp> = { corrected: /^korrigiert 12:00$/, awarded: /^gewertet$/ };
const GROUP = Array.from({ length: 20 }, (_, i) => i + 1);

async function groupPdf(fields: number, mark: Mark, marked: readonly number[]): Promise<LayoutPage[]> {
  const matches = fallMatches(FALL_B).map((m): Match => {
    const nr = m.matchNumber ?? 0;
    if (nr > 20) { return m; }
    const done: Match = { ...m, matchStatus: 'finished', scoreA: 2, scoreB: 0 };
    if (!marked.includes(nr)) { return done; }
    return mark === 'awarded'
      ? { ...done, decidedBy: 'forfeit', forfeitAbsent: 'B' }
      : { ...done, correctionHistory: [{ timestamp: new Date(2026, 10, 15, 12, 0).toISOString(), previousScoreA: 3, previousScoreB: 0, newScoreA: 2, newScoreB: 0 }] };
  });
  const { pages } = await handzettelPdf(FALL_B, { tournament: { matches, numberOfFields: fields }, options: { includeScores: true } });
  return pages;
}

/** Seiten der Gruppenspiele (Spaltenkopf mit „Gr.“) und darauf die Texte unter dem Spaltenkopf bis zur Fußzeile. */
function groupPages(pages: LayoutPage[]): Array<{ page: LayoutPage; texts: LayoutText[] }> {
  return pages.flatMap(page => {
    const texts = joinedTexts(page.texts.filter(t => t.str.trim() !== ''));
    const head = texts.find(t => t.str.trim() === 'Gr.');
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
      expect(step(one, a, b)).toBeGreaterThanOrEqual(printMatchRow.minHeight - TOL);
      expect(step(one, a, b)).toBeLessThanOrEqual(step(without, a, b) + TOL);
    }
    expect(step(one, '10:24', '10:36')).toBeGreaterThan(step(without, '10:24', '10:36') + 1);
  });

  it.each([1, 2])('@DR-001 %i Feld/er: ohne Kennzeichen stehen die Zeilen wie auf main', async fields => {
    const pages = await groupPdf(fields, 'corrected', []);
    const ys = groupPages(pages).flatMap(p => p.texts).filter(t => /^\d\d:\d\d$/.test(t.str)).map(t => Number(t.y.toFixed(2)));

    expect(ys).toEqual(MAIN_TIME_Y);
  });
});

/** Grundlinien der 20 Uhrzeiten, mm: vor hf-5vdj (origin/main 70349747) gemessen, mit 1 und 2 Feldern gleich. */
const MAIN_TIME_Y: number[] = [111.71, 120.07, 128.43, 136.79, 145.15, 153.99, 162.84, 171.2, 179.56, 187.92, 196.77, 205.62, 213.98, 222.34, 230.7, 239.55, 248.4, 256.76, 265.12, 273.47];

describe.each([1, 2])('@DR-001 Gruppenspiele mit Kennzeichen: Ergebnisblock mittig (%i Feld/er)', fields => {
  it.each(['corrected', 'awarded'] as const)('@DR-001 %s: oben und unten gleich viel Luft', async mark => {
    // Gerade Spiele tragen die Zebra-Fläche und damit messbare Zeilenkanten; 6 folgt auf einen Stundentrenner
    const marked = [2, 6, 8, 14];
    const pages = await groupPdf(fields, mark, marked);
    const measured = groupPages(pages).flatMap(({ page, texts }) => page.rects.filter(r => r.w > 150 && r.h < 30).flatMap(r => {
      const inside = texts.filter(t => t.y > r.y && t.y < r.y + r.h);
      const nr = inside.find(t => t.x < 22 && t.size < 11 && marked.includes(Number(t.str)));
      if (!nr) { return []; }
      const content = inside.filter(t => t.size >= 17.9 || MARK_TEXT[mark].test(t.str.trim()));
      const rules = page.lines.filter(l => Math.abs(l.x2 - l.x1) > 100 && l.y1 > r.y - 0.1 && l.y1 < r.y + r.h / 2);
      const top = Math.max(r.y, ...rules.map(l => l.y1 + l.width / 2));
      const above = Math.min(...content.map(t => box(t).y1)) - top;
      const below = r.y + r.h - Math.max(...content.map(t => box(t).y2));
      return [{ nr: Number(nr.str), above, below }];
    }));

    expect(measured.map(m => m.nr)).toEqual(marked);
    for (const m of measured) {
      expect(m.above, `Spiel ${m.nr}: Luft oben`).toBeGreaterThanOrEqual(0.8 - TOL);
      expect(m.below, `Spiel ${m.nr}: Luft unten`).toBeGreaterThanOrEqual(0.8 - TOL);
      expect(Math.abs(m.above - m.below), `Spiel ${m.nr}: oben ${m.above.toFixed(2)} unten ${m.below.toFixed(2)}`).toBeLessThanOrEqual(0.3);
    }
  });
});
