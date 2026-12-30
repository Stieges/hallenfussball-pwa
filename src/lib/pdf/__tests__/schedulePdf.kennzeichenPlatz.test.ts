/**
 * hf-5vdj (C-PDF-KENNZEICHEN-UEBERDRUCKT): Das Kennzeichen „gewertet“ / „korrigiert 12:00“ der Finalrunde hat eigenen Platz unter
 * Ergebnis, „nach Verlängerung“ bzw. Strafstoß-Ergebnis. Gemessen am fertigen PDF (pdfjs), Fall b.
 * Szenario: @DR-001 („beendet, ausgefallen, gewertet und korrigiert sind ohne Farbe voneinander zu unterscheiden“; Kennzeichen
 * unter dem Ergebnis mindestens 7,5 pt).
 */
import { describe, expect, it } from 'vitest';
import { TeamIdSchema } from '../../../core/models/schemas/MatchSlotSchema';
import { printUnit } from '../../../design-tokens/print';
import type { Match, Tournament } from '../../../types/tournament';
import type { PdfLocale } from '../translations';
import { FALL_B } from './fixtures/handzettelFaelle';
import { fallMatches, fallTournament } from './fixtures/handzettelTurnier';
import { handzettelPdf } from './handzettelPdf';
import { joinedTexts, type LayoutPage, type LayoutText } from './pdfjsLayout';

/** Lichter Abstand zweier Texte übereinander, mm (Auftrag hf-5vdj). */
const MIN_STACK = 0.8;
/** Texte nebeneinander dürfen sich nicht berühren, mm. */
const MIN_SIDE = 0.3;
const TOL = 0.02;
/** Tintenhöhe in em (Inter): Ziffern und Versalien 0,7275, Oberlängen wie „k“ und „ß“ 0,76; Unterlängen nur bei Zeichen, die eine haben. */
const CAP_EM = 0.7275;
const ASCENDER_EM = 0.76;
const ASCENDER = /[bdfhklß]/;
const DESCENT_EM = 0.21;
const DESCENDER = /[gjpqy(),;/]/;

type Kind = 'regular' | 'overtime' | 'shootout' | 'overtimeShootout';
type Mark = 'corrected' | 'awarded' | 'none';

const KINDS: Record<Kind, Partial<Match>> = {
  regular: { scoreA: 2, scoreB: 0 },
  overtime: { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' },
  shootout: { scoreA: 1, scoreB: 1, penaltyScoreA: 4, penaltyScoreB: 3, decidedBy: 'penalty' },
  overtimeShootout: { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 1, penaltyScoreA: 5, penaltyScoreB: 4, decidedBy: 'penalty' },
};
const FINALS = [21, 22, 23, 24, 25, 26, 27, 28];

interface Variante {
  fields: number;
  kind: Kind;
  mark: Mark;
  referee?: boolean;
  locale?: PdfLocale;
  /** Spiele mit Kennzeichen; ohne Angabe alle acht Finalspiele (direkt hintereinander, über alle Rundenwechsel). */
  marked?: readonly number[];
}

async function finalsPdf({ fields, kind, mark, referee = false, locale = 'de', marked = FINALS }: Variante): Promise<LayoutPage[]> {
  const matches = fallMatches(FALL_B).map((m): Match => {
    if (!FINALS.includes(m.matchNumber ?? 0)) { return m; }
    const teams = fallTournament(FALL_B).teams;
    const team = (index: number) => ({ kind: 'team' as const, teamId: TeamIdSchema.parse(teams[index % teams.length]?.id) });
    const nr = m.matchNumber ?? 0;
    // Ein beendetes Finalspiel hat feste Teams: Namen statt Herkunft, auch in den Zeilen darüber und darunter
    const base: Match = { ...m, slotA: team(nr), slotB: team(nr + 3), matchStatus: 'finished', ...KINDS[kind], ...(referee ? { referee: 3 } : {}) };
    if (!marked.includes(m.matchNumber ?? 0) || mark === 'none') { return base; }
    return mark === 'awarded'
      ? { ...base, decidedBy: 'forfeit', forfeitAbsent: 'B' }
      : { ...base, correctionHistory: [{ timestamp: new Date(2026, 10, 15, 12, 0).toISOString(), previousScoreA: 3, previousScoreB: 0, newScoreA: 2, newScoreB: 0 }] };
  });
  const tournament: Partial<Tournament> = { matches, numberOfFields: fields, ...(referee ? { refereeConfig: { mode: 'organizer', numberOfReferees: 3 } } : {}) };
  const { pages } = await handzettelPdf(FALL_B, { locale, tournament, options: { includeScores: true } });
  return pages;
}

/** Texte der Finalrunde je Seite: ab dem ersten Rundennamen bis vor die Überschrift der Platzierung bzw. die Fußzeile. */
function finalsTexts(pages: LayoutPage[]): LayoutText[][] {
  return pages.flatMap(page => {
    const texts = joinedTexts(page.texts.filter(t => t.str.trim() !== ''));
    const titles = texts.filter(t => /^(VIERTELFINALE|HALBFINALE|SPIEL UM PLATZ 3|FINALE|QUARTER-FINALS|SEMI-FINALS|THIRD PLACE.*|FINAL)$/.test(t.str.trim()));
    if (titles.length === 0) { return []; }
    const top = Math.min(...titles.map(t => t.y)) - 1;
    const after = texts.find(t => /^(Platzierung|Placements?|Ranking|Final ranking)$/.test(t.str.trim()) && t.y > top);
    const bottom = after ? after.y - 4 : 270;
    return [texts.filter(t => t.y > top && t.y < bottom)];
  });
}

function box(t: LayoutText): { x1: number; x2: number; y1: number; y2: number } {
  const em = t.size * printUnit.mmPerPt;
  return { x1: t.x, x2: t.x + t.w, y1: t.y - (ASCENDER.test(t.str) ? ASCENDER_EM : CAP_EM) * em, y2: t.y + (DESCENDER.test(t.str) ? DESCENT_EM * em : 0) };
}

/** Paare, die sich überdrucken, zu nah übereinander stehen oder sich seitlich berühren. */
function conflicts(pages: LayoutPage[]): string[] {
  return finalsTexts(pages).flatMap(texts => texts.flatMap((a, i) => texts.slice(i + 1).flatMap(b => {
    const A = box(a);
    const B = box(b);
    const side = Math.max(A.x1, B.x1) - Math.min(A.x2, B.x2);
    const stack = Math.max(A.y1, B.y1) - Math.min(A.y2, B.y2);
    const bad = (side < 0 && stack < MIN_STACK - TOL) || (stack < 0 && side < MIN_SIDE);
    return bad ? [`${a.str} | ${b.str} (seitlich ${side.toFixed(2)}, übereinander ${stack.toFixed(2)})`] : [];
  })));
}

const MARK_TEXT: Record<PdfLocale, Record<'corrected' | 'awarded', RegExp>> = {
  de: { corrected: /^korrigiert 12:00$/, awarded: /^gewertet$/ },
  en: { corrected: /^corrected /, awarded: /^awarded$/ },
};
const marksOf = (pages: LayoutPage[], re: RegExp): LayoutText[] => finalsTexts(pages).flat().filter(t => re.test(t.str.trim()));

const KIND_NAMES = Object.keys(KINDS) as Kind[];

describe.each([1, 2, 3])('@DR-001 Kennzeichen der Finalrunde überdrucken nichts (%i Feld/er)', fields => {
  describe.each(['corrected', 'awarded'] as const)('%s', mark => {
    it.each(KIND_NAMES)('%s: acht Spiele hintereinander, alle Texte mit Abstand, DE und EN, mit und ohne SR', async kind => {
      for (const referee of [false, true]) {
        for (const locale of ['de', 'en'] as const) {
          const pages = await finalsPdf({ fields, kind, mark, referee, locale });
          const marks = marksOf(pages, MARK_TEXT[locale][mark]);

          expect(marks, `${locale} SR ${String(referee)}`).toHaveLength(FINALS.length);
          marks.forEach(t => expect(t.size).toBeGreaterThanOrEqual(7.5));
          expect(conflicts(pages), `${locale} SR ${String(referee)}`).toEqual([]);
        }
      }
    }, 60_000);
  });
});

describe('@DR-001 Kennzeichen bei zwei und drei Spielen hintereinander, auch über den Rundenwechsel', () => {
  it.each([
    ['zwei im Viertelfinale', [21, 22]],
    ['drei im Viertelfinale', [21, 22, 23]],
    ['Viertelfinale → Halbfinale', [24, 25]],
    ['Halbfinale → Platz 3 → Finale', [26, 27, 28]],
  ])('@DR-001 %s', async (_name, marked) => {
    for (const fields of [1, 2]) {
      const pages = await finalsPdf({ fields, kind: 'shootout', mark: 'corrected', marked });

      expect(marksOf(pages, MARK_TEXT.de.corrected)).toHaveLength(marked.length);
      expect(conflicts(pages)).toEqual([]);
    }
  });
});

describe('@DR-001 Reihenfolge: Ergebnis, Strafstoßschießen, Kennzeichen', () => {
  it.each([1, 2])('@DR-001 %i Feld/er: das Kennzeichen steht unter Strafstoß-Ergebnis und Beschriftung', async fields => {
    const pages = await finalsPdf({ fields, kind: 'shootout', mark: 'corrected' });
    const texts = finalsTexts(pages).flat();
    const all = (re: RegExp): number[] => texts.filter(t => re.test(t.str.trim())).map(t => t.y);
    const values = all(/^4 : 3$/);
    const labels = all(/^Strafstoßschießen$/);
    const marks = all(/^korrigiert 12:00$/);

    expect([values.length, labels.length, marks.length]).toEqual([8, 8, 8]);
    marks.forEach((y, i) => {
      expect(labels[i], 'Beschriftung unter dem Stand').toBeGreaterThan(values[i]);
      expect(y, 'Kennzeichen unter der Beschriftung').toBeGreaterThan(labels[i]);
    });
  });
});

describe('@DR-001 Gegenfall: Zeilen ohne Kennzeichen bleiben, wie sie waren', () => {
  /** Grundlinien der Spielnummern 21–28, mm: am Stand vor hf-5vdj (origin/main e1809111) gemessen. */
  const MAIN: ReadonlyArray<readonly [number, Kind, readonly number[]]> = [
    [1, 'regular', [70.99, 80.79, 90.6, 100.4, 115.8, 125.61, 141.01, 156.41]],
    [1, 'overtime', [70.99, 80.79, 90.6, 100.4, 115.8, 125.61, 141.01, 156.41]],
    [1, 'shootout', [70.99, 80.79, 90.6, 100.4, 115.8, 125.61, 141.01, 156.41]],
    [1, 'overtimeShootout', [70.99, 80.79, 90.6, 100.4, 115.8, 125.61, 141.01, 156.41]],
    [2, 'regular', [70.99, 80.79, 90.6, 100.4, 115.8, 125.61, 141.01, 156.41]],
    [2, 'overtime', [70.99, 85.79, 100.6, 115.4, 135.8, 150.61, 171.01, 191.41]],
    [2, 'shootout', [70.99, 85.79, 100.6, 115.4, 135.8, 150.61, 171.01, 191.41]],
    [2, 'overtimeShootout', [70.99, 85.79, 100.6, 115.4, 135.8, 150.61, 171.01, 191.41]],
    [3, 'regular', [70.99, 80.79, 90.6, 100.4, 115.8, 125.61, 141.01, 156.41]],
    [3, 'overtime', [70.99, 85.79, 100.6, 115.4, 135.8, 150.61, 171.01, 191.41]],
    [3, 'shootout', [70.99, 85.79, 100.6, 115.4, 135.8, 150.61, 171.01, 191.41]],
    [3, 'overtimeShootout', [70.99, 85.79, 100.6, 115.4, 135.8, 150.61, 171.01, 191.41]],
  ];
  const numbers = (pages: LayoutPage[]): number[] => {
    const texts = finalsTexts(pages).flat();
    return FINALS.map(nr => Number((texts.find(t => t.str === String(nr) && t.x < 20)?.y ?? 0).toFixed(2)));
  };

  it.each(MAIN)('@DR-001 %i Feld/er, %s ohne Kennzeichen', async (fields, kind, expected) => {
    expect(numbers(await finalsPdf({ fields, kind, mark: 'none' }))).toEqual(expected);
  });

  it('@DR-001 vor dem ersten Kennzeichen bleibt jede Zeile an ihrem Platz, die Zeile danach rückt nur nach unten', async () => {
    const without = numbers(await finalsPdf({ fields: 1, kind: 'regular', mark: 'none' }));
    const one = numbers(await finalsPdf({ fields: 1, kind: 'regular', mark: 'corrected', marked: [23] }));
    const shift = one[3] - without[3];

    expect(one.slice(0, 3)).toEqual(without.slice(0, 3));
    expect(shift).toBeGreaterThan(0);
    one.slice(3).forEach((y, i) => expect(y - without[3 + i]).toBeCloseTo(shift, 1));
  });
});

describe('@DR-001 Kennzeichen der Gruppenspiele (offener Befund, noch ohne Eintrag in der Befundliste)', () => {
  // In der niedrigsten Zeile (8,3 mm) liegt das Kennzeichen auf den eigenen Ziffern, auf main gleich. Die Behebung braucht eine
  // Entscheidung (Zeilenhöhe oder Schriftgröße) und gehört nicht zu hf-5vdj. Sobald behoben, wird aus `it.fails` wieder `it`.
  it.fails('@DR-001 Gruppenspiel mit Kennzeichen: Ziffern und Kennzeichen überdrucken sich nicht', async () => {
    const matches = fallMatches(FALL_B).map((m): Match => (m.matchNumber === 3
      ? { ...m, matchStatus: 'finished', scoreA: 1, scoreB: 1, correctionHistory: [{ timestamp: new Date(2026, 10, 15, 12, 0).toISOString(), previousScoreA: 3, previousScoreB: 0, newScoreA: 1, newScoreB: 1 }] }
      : m));
    const { pages } = await handzettelPdf(FALL_B, { tournament: { matches }, options: { includeScores: true } });
    const texts = joinedTexts(pages[0].texts.filter(t => t.str.trim() !== ''));
    const mark = texts.find(t => t.str.trim() === 'korrigiert 12:00');
    const digits = texts.filter(t => t.str === '1' && mark !== undefined && Math.abs(t.y - mark.y) < 3);

    expect(mark).toBeDefined();
    expect(digits).toHaveLength(2);
    digits.forEach(d => expect(box(mark!).y1 - box(d).y2).toBeGreaterThanOrEqual(0));
  });
});
