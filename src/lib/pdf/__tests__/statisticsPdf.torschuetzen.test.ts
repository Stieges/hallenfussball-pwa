/**
 * Torschützenliste im Statistik-PDF = Regeln der App-Liste (`computeScorers`), Tests aus dem Gherkin des Records
 * `2026-10-01_endstand-und-torschuetzen` (@ET-034 bis @ET-040), Befund C-STATISTIK-TORSCHUETZEN-ALTREGELN. Gelesen wird die Zeile im fertigen PDF.
 */
import { describe, expect, it } from 'vitest';
import type { Match, RuntimeMatchEvent, Team } from '../../../types/tournament';
import { looseVs } from '../../../test/matchSlotFixtures';
import { hallencupTournament } from './pdfFixture';
import { cellTexts, columnRows, headings, statisticsPdf } from './statisticsSupport';
import type { PdfLocale } from '../translations';

const ID = {
  nord: '00000000-0000-4000-8000-000000000b01', mitte: '00000000-0000-4000-8000-000000000b02', sued: '00000000-0000-4000-8000-000000000b03',
  berg: '00000000-0000-4000-8000-000000000b04', pfalz: '00000000-0000-4000-8000-000000000b05', oehringen: '00000000-0000-4000-8000-000000000b06',
};
const TEAMS: Team[] = [
  { id: ID.nord, name: 'FC Nord' }, { id: ID.mitte, name: 'SG Mitte' }, { id: ID.sued, name: 'SV Süd' },
  { id: ID.berg, name: 'DJK Berg' }, { id: ID.pfalz, name: 'FC Pfalz' }, { id: ID.oehringen, name: 'FC Öhringen' },
];

let seq = 0;
type Tor = { team: string; nr?: number; eigentor?: boolean; typ?: string; vorlagen?: number[] };
const event = (tor: Tor): RuntimeMatchEvent => {
  seq += 1;
  return {
    id: `e${seq}`, timestampSeconds: seq, type: (tor.typ ?? 'GOAL') as RuntimeMatchEvent['type'],
    payload: { teamId: tor.team, playerNumber: tor.nr, ownGoal: tor.eigentor, ...(tor.vorlagen ? { assists: tor.vorlagen } : {}) },
    scoreAfter: { home: 0, away: 0 },
  };
};
const spiel = (tore: Tor[], extra: Partial<Match> = {}): Match => {
  seq += 1;
  return { id: `m${seq}`, round: 1, field: 1, ...looseVs(ID.nord, ID.mitte), events: tore.map(event), matchStatus: 'finished', scoreA: 0, scoreB: 0, ...extra };
};
const mal = (n: number, tor: Tor): Tor[] => Array.from({ length: n }, () => tor);

/**
 * Zeilen der zweispaltigen Torschützentabelle als Zellen (ohne Köpfe), erst links, dann rechts; nur die ersten vier. Leere
 * Zellen (Rang und Spieler der Sammelzeilen) erzeugen im PDF keinen Text und fehlen. Ohne Überschrift: leer.
 */
async function liste(matches: Match[], locale: PdfLocale = 'de'): Promise<string[][]> {
  const { pages } = await statisticsPdf(hallencupTournament({ title: 'Hallencup Nord', teams: TEAMS, matches }), locale, { chapters: ['scorers', 'fairPlay'] });
  const y = (str: string): number | undefined => pages[0].texts.find(t => t.str === str)?.y;
  const from = y(locale === 'de' ? 'Torschützenliste' : 'Top scorers');
  const to = y(locale === 'de' ? 'Fair-Play-Tabelle' : 'Fair play table');
  const head = locale === 'de' ? 'Spieler' : 'Player';
  return from === undefined ? [] : columnRows(pages[0], from, to).filter(r => !r.includes(head)).map(r => r.slice(0, 4));
}

describe('@ET-034 welche Tore zählen (PDF wie App)', () => {
  const grund = (): Match => spiel(mal(2, { team: ID.berg, nr: 9 }));
  it.each([
    ['Tor in der regulären Spielzeit des Spiels um Platz 3', [{ team: ID.berg, nr: 9 }], {}, '3'],
    ['verwandelter Strafstoß im Schießen', [{ team: ID.berg, nr: 9, typ: 'SHOOTOUT_KICK' }], {}, '2'],
    ['Tor in einem annullierten Spiel', [{ team: ID.berg, nr: 9 }], { matchStatus: 'skipped' as const }, '2'],
  ])('%s', async (_name, tore, extra, erwartet) => {
    expect(await liste([grund(), spiel(tore, extra)])).toEqual([['1', '#9', 'DJK Berg', erwartet]]);
  });
});

describe('@ET-035 Wertung', () => {
  it('Tore einer Wertung erscheinen nicht, auch keine Zeile „ohne Nummer“: die Liste samt Überschrift fehlt', async () => {
    const wertung = spiel([{ team: ID.mitte, nr: 8 }, { team: ID.mitte }], { scoreA: 0, scoreB: 2, decidedBy: 'forfeit', forfeitAbsent: 'A' });
    const { pages } = await statisticsPdf(hallencupTournament({ title: 'Hallencup Nord', teams: TEAMS, matches: [wertung, spiel([])] }), 'de', { chapters: ['scorers', 'fairPlay'] });
    expect(headings(pages)).toEqual(['Fair-Play-Tabelle']);
    expect(pages.flatMap(cellTexts).flat().join(' ')).not.toContain('ohne Nummer');
  });
});

describe('@ET-036 Eigentore', () => {
  it('stehen beim begünstigten Team, ohne Rang am Ende, nie beim Schützen', async () => {
    const rows = await liste([spiel([{ team: ID.nord, nr: 4, eigentor: true }, { team: ID.mitte, nr: 4 }])]);
    expect(rows).toEqual([['1', '#4', 'SG Mitte', '1'], ['Eigentore für FC Nord', '1']]);
  });
  it('englisch: „Own goals for …“', async () => {
    const rows = await liste([spiel([{ team: ID.nord, nr: 4, eigentor: true }])], 'en');
    expect(rows).toEqual([['Own goals for FC Nord', '1']]);
  });
});

describe('@ET-037 Tore ohne Rückennummer', () => {
  it('gesammelt je Team „ohne Nummer – FC Nord“, ohne Rang, Gegenbeispiel: kein Eintrag „Unbekannt“', async () => {
    const rows = await liste([spiel([{ team: ID.nord }, { team: ID.nord }])]);
    expect(rows).toEqual([['ohne Nummer – FC Nord', '2']]);
    expect(rows.flat().join(' ')).not.toContain('Unbekannt');
  });
});

describe('@ET-038 Zeilen ohne Rang stehen hinten', () => {
  it('„#7 FC Nord – 1 Tor“ steht vor „ohne Nummer – FC Nord – 2 Tore“ (mehr Tore)', async () => {
    const rows = await liste([spiel([{ team: ID.nord, nr: 7 }, { team: ID.nord }, { team: ID.nord }])]);
    expect(rows).toEqual([['1', '#7', 'FC Nord', '1'], ['ohne Nummer – FC Nord', '2']]);
  });
});

describe('@ET-039 Reihenfolge und gleicher Rang', () => {
  it('1, 2, 2, 2, 2; bei Gleichstand Team, dann Nummer', async () => {
    const rows = await liste([spiel([
      ...mal(5, { team: ID.nord, nr: 7 }), ...mal(3, { team: ID.mitte, nr: 10 }), ...mal(3, { team: ID.sued, nr: 7 }),
      ...mal(3, { team: ID.sued, nr: 3 }), ...mal(3, { team: ID.nord, nr: 11 }),
    ])]);
    expect(rows).toEqual([
      ['1', '#7', 'FC Nord', '5'], ['2', '#11', 'FC Nord', '3'], ['2', '#10', 'SG Mitte', '3'], ['2', '#3', 'SV Süd', '3'], ['2', '#7', 'SV Süd', '3'],
    ]);
  });
});

describe('@ET-040 deutsche Sortierung der Teamnamen', () => {
  it('FC Öhringen steht nicht hinter FC Pfalz', async () => {
    const rows = await liste([spiel([...mal(3, { team: ID.pfalz, nr: 9 }), ...mal(3, { team: ID.oehringen, nr: 5 }), ...mal(3, { team: ID.nord, nr: 2 })])]);
    expect(rows.map(r => r.slice(0, 3))).toEqual([['1', '#2', 'FC Nord'], ['1', '#5', 'FC Öhringen'], ['1', '#9', 'FC Pfalz']]);
  });
});

describe('@DR-066 keine Spalte „Vorlagen“ (Vorlagen werden im Cockpit nicht erfasst)', () => {
  it('auch mit Vorlagen in den Ereignissen stehen nur Rang, Spieler, Team, Tore', async () => {
    const { pages } = await statisticsPdf(hallencupTournament({ title: 'Hallencup Nord', teams: TEAMS, matches: [
      spiel([{ team: ID.nord, nr: 9, vorlagen: [7] }, { team: ID.nord, nr: 7 }]),
    ] }));
    const rows = columnRows(pages[0]);
    expect(rows.flat()).not.toContain('Vorlagen');
    expect(rows.find(r => r[1] === '#9')).toEqual(['1', '#9', 'FC Nord', '1']);
  });
});
