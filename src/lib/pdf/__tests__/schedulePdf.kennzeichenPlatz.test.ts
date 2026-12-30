/**
 * hf-5vdj (C-PDF-KENNZEICHEN-UEBERDRUCKT): Das Kennzeichen „gewertet“ / „korrigiert 12:00“ der Finalrunde hat eigenen Platz unter
 * Ergebnis, „nach Verlängerung“ bzw. Strafstoß-Ergebnis. Gemessen am fertigen PDF (pdfjs), Fall b.
 * Szenario: @DR-001 („beendet, ausgefallen, gewertet und korrigiert sind ohne Farbe voneinander zu unterscheiden“; Kennzeichen
 * unter dem Ergebnis mindestens 7,5 pt).
 */
import { describe, expect, it } from 'vitest';
import { TeamIdSchema } from '../../../core/models/schemas/MatchSlotSchema';
import type { Match, Tournament } from '../../../types/tournament';
import type { PdfLocale } from '../translations';
import { FALL_B } from './fixtures/handzettelFaelle';
import { fallMatches, fallTournament } from './fixtures/handzettelTurnier';
import { handzettelPdf } from './handzettelPdf';
import { conflictsIn } from './pdfKennzeichenSupport';
import { joinedTexts, type LayoutPage, type LayoutText } from './pdfjsLayout';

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

/** Paare, die sich überdrucken, zu nah übereinander stehen oder sich seitlich berühren. */
const conflicts = (pages: LayoutPage[]): string[] => finalsTexts(pages).flatMap(conflictsIn);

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

describe('@DR-001 Gegenfall: ein Kennzeichen verschiebt nur, was darunter steht', () => {
  // Die Lage offener Zeilen und die mittige Lage beendeter Zeilen prüft `schedulePdf.finalrundeMittig.test.ts` (@DR-074)
  const numbers = (pages: LayoutPage[]): number[] => {
    const texts = finalsTexts(pages).flat();
    return FINALS.map(nr => Number((texts.find(t => t.str === String(nr) && t.x < 20)?.y ?? 0).toFixed(2)));
  };

  it('@DR-001 vor dem Kennzeichen bleibt jede Zeile an ihrem Platz, die Zeilen danach rücken gemeinsam nach unten', async () => {
    const without = numbers(await finalsPdf({ fields: 1, kind: 'regular', mark: 'none' }));
    const one = numbers(await finalsPdf({ fields: 1, kind: 'regular', mark: 'corrected', marked: [23] }));
    const shift = one[3] - without[3];

    expect(one.slice(0, 2)).toEqual(without.slice(0, 2));
    expect(shift).toBeGreaterThan(0);
    one.slice(3).forEach((y, i) => expect(y - without[3 + i]).toBeCloseTo(shift, 1));
  });
});
