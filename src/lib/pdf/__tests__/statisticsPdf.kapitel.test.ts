/**
 * Kapitel des Statistik-Berichts (@DR-065 bis @DR-067, @DR-069, @DR-070, @DR-060, @DR-062) und Fußzeilen-Hinweis (@BM-058),
 * aus dem fertigen PDF gelesen. Läuft unter beiden Zeichenschichten.
 */
import { describe, expect, it } from 'vitest';
import { printAccentDefault } from '../../../design-tokens/print-sheet';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { NIKO, NIKO_PLACEMENT, NIKO_TEAMS, nikoEvent, nikolausturnier, nikoMatch, nikoMatches } from '../../../core/statistics/__tests__/nikolausturnier';
import type { Match, RuntimeMatchEvent } from '../../../types/tournament';
import type { StatisticsChapter } from '../../../core/statistics/chapters';
import { buildStatisticsPdf } from '../statisticsPdf';
import { drawStatisticsTiles } from '../render/statisticsTiles';
import { openSurfaceWithFonts } from '../surface/open';
import { readLayout, readMetadata } from './pdfjsLayout';
import { translatorFor } from './pdfText';
import { cellTexts, columnRows, headings, hexOf, sameColor, statisticsPdf } from './statisticsSupport';

const ALL: StatisticsChapter[] = ['numbers', 'placement', 'scorers', 'fairPlay', 'records', 'cleanSheets', 'shootouts'];
const NOTICE = 'Nur für die Turnierleitung – nicht aushängen';
const KIDS = `${NOTICE} · Kinderturnier`;
const TITLES = {
  numbers: 'Turnier in Zahlen', placement: 'Endplatzierung', scorers: 'Torschützenliste', fairPlay: 'Fair-Play-Tabelle',
  records: 'Rekorde', cleanSheets: 'Zu-null-Spiele je Team', shootouts: 'Strafstoßschießen-Bilanz',
} as const;

const report = (chapters: StatisticsChapter[], overrides = {}, placement = NIKO_PLACEMENT) =>
  statisticsPdf(nikolausturnier(overrides), 'de', { chapters, placement });
const allTexts = async (chapters: StatisticsChapter[], overrides = {}, placement = NIKO_PLACEMENT): Promise<string[][]> =>
  (await report(chapters, overrides, placement)).pages.flatMap(cellTexts);

describe('@DR-065 gewählte Kapitel in fester Reihenfolge', () => {
  it.each([
    ['die Vorauswahl unverändert', ['fairPlay', 'numbers', 'scorers', 'placement'], ['numbers', 'placement', 'scorers', 'fairPlay']],
    ['zusätzlich Rekorde, ohne Endplatzierung', ['records', 'numbers', 'scorers', 'fairPlay'], ['numbers', 'scorers', 'fairPlay', 'records']],
    ['nur Fair-Play-Tabelle und Strafstoßschießen-Bilanz', ['shootouts', 'fairPlay'], ['fairPlay', 'shootouts']],
  ] as const)('@DR-065 das PDF enthält genau die Kapitel in dieser Reihenfolge: %s', async (_name, chosen, expected) => {
    const { pages } = await report([...chosen]);
    expect(headings(pages).filter(h => !h.endsWith('Fortsetzung'))).toEqual(expected.map(c => TITLES[c]));
  });

  it('@DR-065 ohne eigene Wahl: die Vorauswahl', async () => {
    const { pages } = await statisticsPdf(nikolausturnier(), 'de', { placement: NIKO_PLACEMENT });
    expect(headings(pages)).toEqual(['numbers', 'placement', 'scorers', 'fairPlay'].map(c => TITLES[c as StatisticsChapter]));
  });
});

describe('@DR-066 jedes Kapitel zeigt seinen Inhalt', () => {
  it('@DR-066 Turnier in Zahlen: 24 Spiele, 71 Tore, 2,96 Tore je Spiel, 9 Karten oben auf der ersten Seite', async () => {
    const { pages } = await report(['numbers']);
    const texts = pages[0].texts.filter(t => t.y < 90).map(t => t.str);
    expect(texts).toEqual(expect.arrayContaining(['24', 'Spiele', '71', 'Tore', '2,96', 'Tore je Spiel', '9', 'Karten']));
  });

  it('@DR-060 englisch: „2.96“', async () => {
    const { pages } = await statisticsPdf(nikolausturnier(), 'en', { chapters: ['numbers'] });
    expect(pages[0].texts.map(t => t.str)).toContain('2.96');
  });

  it('@DR-066 Endplatzierung: Platz 1 bis 8 mit Teamnamen', async () => {
    const rows = (await report(['placement'])).pages.flatMap(page => columnRows(page));
    for (const { place, teamName } of NIKO_PLACEMENT) { expect(rows).toContainEqual([String(place), teamName]); }
  });

  it('@DR-066 @ET-020 geteilter Platz: beide Teams mit derselben Platzzahl', async () => {
    const rows = (await report(['placement'], {}, [{ place: 1, teamName: 'FC Nord' }, { place: 3, teamName: 'TuS Tal' }, { place: 3, teamName: 'SG Mitte' }])).pages.flatMap(page => columnRows(page));
    expect(rows).toContainEqual(['3', 'SG Mitte']);
    expect(rows).toContainEqual(['3', 'TuS Tal']);
  });

  it('@DR-066 Rekorde: höchster Sieg „FC Nord – SV Süd 6:0“ und das torreichste Spiel mit Ergebnis', async () => {
    const rows = await allTexts(['records']);
    expect(rows).toContainEqual(['Höchster Sieg', 'FC Nord – SV Süd', '6:0']);
    expect(rows).toContainEqual(['Torreichstes Spiel', 'DJK Berg – TSV West', '5:4']);
  });

  it('@DR-066 Zu-null-Spiele je Team, absteigend', async () => {
    const rows = (await report(['cleanSheets'])).pages.flatMap(page => columnRows(page));
    const body = rows.filter(r => r.length === 3 && /^\d+$/.test(r[0]));
    expect(body).toHaveLength(8);
    expect(body[0]).toEqual(['1', 'FC Nord', '1']);
    expect(body.slice(1).every(r => r[2] === '0')).toBe(true);
  });

  it('@DR-066 Strafstoßschießen-Bilanz: Zahl der Spiele und je Spiel das Ergebnis', async () => {
    const rows = await allTexts(['shootouts']);
    expect(rows).toContainEqual(['1 Spiel durch Strafstoßschießen entschieden']);
    expect(rows).toContainEqual(['FC Nord – SG Mitte', '4:3']);
  });

  it('@DR-066 Torschützenliste: Rang, Spieler, Team, Tore', async () => {
    const rows = (await report(['scorers'])).pages.flatMap(page => columnRows(page));
    expect(rows).toContainEqual(['#', 'Spieler', 'Team', 'Tore']);
    expect(rows).toContainEqual(['1', '#9', 'FC Nord', '4']);
  });
});

describe('@DR-067 leere Kapitel fallen weg', () => {
  const withoutShootout = { matches: nikoMatches().filter(m => m.decidedBy !== 'penalty') };

  it('@DR-067 ohne Strafstoßschießen fehlt das Kapitel ganz, ohne Überschrift und ohne „keine Daten“', async () => {
    const { pages } = await report(['records', 'shootouts'], withoutShootout);
    expect(headings(pages)).toEqual(['Rekorde']);
    const text = pages.flatMap(cellTexts).flat().join(' ');
    expect(text).not.toContain('Strafstoß');
    expect(text.toLowerCase()).not.toContain('keine');
  });

  it('@DR-067 alle gewählten Kapitel leer: kein PDF', async () => {
    const built = await buildStatisticsPdf(nikolausturnier({ matches: [] }), undefined, {
      chapters: ['numbers', 'scorers', 'records', 'cleanSheets', 'shootouts'], translate: translatorFor('de'),
    });
    expect(built).toBeNull();
  });
});

describe('@DR-067 Fair-Play-Tabelle erst mit einem gewerteten Spiel oder einer Karte oder Zeitstrafe', () => {
  const anstehend = nikoMatch(1, NIKO.nord, NIKO.sued, 0, 0, { matchStatus: 'scheduled', scoreA: undefined, scoreB: undefined });
  const laufend = (events: RuntimeMatchEvent[]) => nikoMatch(1, NIKO.nord, NIKO.sued, 0, 0, { matchStatus: 'running', events });
  const build = (matches: Match[], chapters: StatisticsChapter[] = ['fairPlay']) =>
    buildStatisticsPdf(nikolausturnier({ matches }), undefined, { chapters, translate: translatorFor('de') });

  it.each([
    ['ohne Spiele', []],
    ['nur mit anstehenden Spielen', [anstehend]],
    ['mit laufendem Spiel ohne Karte', [laufend([])]],
    ['nur mit einem Nichtantritt', [nikoMatch(1, NIKO.nord, NIKO.sued, 2, 0, { decidedBy: 'forfeit', forfeitAbsent: 'B' })]],
    ['nur mit einem nicht ausgetragenen Spiel mit Stand', [nikoMatch(1, NIKO.nord, NIKO.sued, 2, 0, { matchStatus: 'skipped' })]],
  ] as Array<[string, Match[]]>)('@DR-067 %s: nur Fair-Play gewählt, kein PDF', async (_fall, matches) => {
    expect(await build(matches)).toBeNull();
  });

  it('@DR-067 davor fällt die Fair-Play-Tabelle ohne Überschrift weg, das übrige Kapitel bleibt', async () => {
    const { pages } = await statisticsPdf(nikolausturnier({ matches: [anstehend] }), 'de', {
      chapters: ['placement', 'fairPlay'], placement: NIKO_PLACEMENT,
    });
    expect(headings(pages)).toEqual(['Endplatzierung']);
  });

  it.each([
    ['ein gewertetes Spiel ohne Karte', [nikoMatch(1, NIKO.nord, NIKO.sued, 1, 0)]],
    ['eine Gelbe Karte im laufenden Spiel', [laufend([nikoEvent('YELLOW_CARD', { teamId: NIKO.nord, playerNumber: 2 })])]],
    ['ein Nichtantritt und eine Gelbe Karte in einem anderen Spiel', [
      nikoMatch(1, NIKO.nord, NIKO.sued, 2, 0, { decidedBy: 'forfeit', forfeitAbsent: 'B' }),
      nikoMatch(2, NIKO.berg, NIKO.tal, 0, 0, { matchStatus: 'running', events: [nikoEvent('YELLOW_CARD', { teamId: NIKO.berg, playerNumber: 2 })] }),
    ]],
    ['eine Zeitstrafe im laufenden Spiel', [laufend([nikoEvent('TIME_PENALTY', { teamId: NIKO.sued, playerNumber: 3 })])]],
  ] as Array<[string, Match[]]>)('@DR-067 %s: gefüllt, mit allen Teams (@ET-054)', async (_fall, matches) => {
    const { pages } = await statisticsPdf(nikolausturnier({ matches }), 'de', { chapters: ['fairPlay'] });
    expect(headings(pages)).toEqual(['Fair-Play-Tabelle']);
    const texts = pages.flatMap(cellTexts).flat();
    for (const team of NIKO_TEAMS) { expect(texts).toContain(team.name); }
  });
});

describe('@DR-069 Zahlen und Tabellen, schwarzweiß lesbar', () => {
  it('@DR-069 alle sieben Kapitel: jede Angabe ist schwarzer (oder grauer) Text, Farbe ist nur Zierde', async () => {
    const { pages } = await report(ALL);
    expect(headings(pages).filter(h => !h.endsWith('Fortsetzung'))).toEqual(ALL.map(c => TITLES[c]));
    const gray = (hex: string): boolean => hex.slice(1, 3) === hex.slice(3, 5) && hex.slice(3, 5) === hex.slice(5, 7);
    for (const page of pages) {
      expect(page.images).toEqual([]);
      expect(page.textColors.every(gray)).toBe(true);
    }
  });
});

describe('@BM-058 Hinweis in der Fußzeile jeder Seite, @DR-070 Kindermodus', () => {
  const footer = async (chapters: StatisticsChapter[], overrides = {}) => {
    const { pages } = await report(chapters, overrides);
    return { pages, notices: pages.map(p => p.texts.filter(t => t.str.startsWith(NOTICE)).map(t => t.str)) };
  };

  it('@BM-058 jede Seite trägt klein und grau links den Hinweis neben der Seitenzahl, kein Wasserzeichen', async () => {
    const { pages, notices } = await footer(ALL);
    expect(pages.length).toBeGreaterThan(1);
    expect(notices).toEqual(pages.map(() => [NOTICE]));
    pages.forEach((page, i) => {
      const notice = page.texts.find(t => t.str === NOTICE)!;
      const number = page.texts.find(t => t.str === `Seite ${i + 1} von ${pages.length}`)!;
      expect(number, 'Seitenzahl').toBeDefined();
      expect(Math.abs(notice.y - number.y)).toBeLessThan(0.5);
      expect(notice.x).toBeLessThan(number.x);
      expect(notice.size).toBeLessThanOrEqual(9.5);
      expect(notice.y).toBeLessThanOrEqual(page.height - 12);
      expect(page.textColors.some(c => sameColor(c, hexOf(printStatistics.noticeInk)))).toBe(true);
    });
  });

  it('@BM-058 der graue Hinweis hat mindestens 4,5 : 1 Kontrast gegen Weiß', () => {
    const channel = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const [r, g, b] = printStatistics.noticeInk;
    const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    expect(1.05 / (luminance + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it('@BM-058 im Kindermodus mit „· Kinderturnier“, Gegenbeispiel ohne Kindermodus ohne Zusatz', async () => {
    const kids = await footer(['fairPlay'], { hideScoresForPublic: true });
    expect(kids.notices).toEqual(kids.pages.map(() => [KIDS]));
    const adults = await footer(['fairPlay']);
    expect(adults.pages.flatMap(cellTexts).flat().join(' ')).not.toContain('Kinderturnier');
  });

  it('@BM-058 englisch', async () => {
    const { pages } = await statisticsPdf(nikolausturnier({ hideScoresForPublic: true }), 'en', { chapters: ['fairPlay'] });
    expect(pages[0].texts.map(t => t.str)).toContain('For tournament staff only – do not post · Children\'s tournament');
  });

  it('@DR-070 im Kindermodus ist die Torschützenliste nicht vorausgewählt', async () => {
    const { pages } = await statisticsPdf(nikolausturnier({ hideScoresForPublic: true }), 'de', { placement: NIKO_PLACEMENT });
    expect(headings(pages)).not.toContain('Torschützenliste');
  });

  it('@DR-070 mit gewählter Torschützenliste derselbe Hinweis, kein eigenes „nur intern“', async () => {
    const chosen = await footer(['scorers', 'fairPlay'], { hideScoresForPublic: true });
    expect(headings(chosen.pages)).toContain('Torschützenliste');
    expect(chosen.notices).toEqual(chosen.pages.map(() => [KIDS]));
    expect(chosen.pages.flatMap(cellTexts).flat().join(' ').toLowerCase()).not.toContain('nur intern');
  });

  it('@DR-070 Zu-null-Spiele nennt nur Teams, keine Kindernamen', async () => {
    const rows = await allTexts(['cleanSheets'], { hideScoresForPublic: true });
    expect(rows.flat().filter(t => /^#\d/.test(t))).toEqual([]);
  });
});

describe('@DR-060 Titel und Sprache', () => {
  it.each([['de', 'Nikolausturnier – Statistik-Bericht'], ['en', 'Nikolausturnier – Statistics report']] as const)(
    '@DR-060 Titel und Dokumentsprache %s, Teamnamen unverändert', async (locale, title) => {
      const { build, pages } = await statisticsPdf(nikolausturnier(), locale, { chapters: ['fairPlay'] });
      expect(await readMetadata(build.bytes)).toEqual({ title, lang: locale });
      expect(pages[0].texts.map(t => t.str)).toContain('SV Süd');
    });
});

describe('@DR-062 die Zahlen der Kacheln haben gleich breite Ziffern', () => {
  it('@DR-062 „11“ und „88“ sind in Kachelgröße und fett gleich breit', async () => {
    const { surface } = await openSurfaceWithFonts({ orientation: 'portrait', format: 'a4', tagged: true, strictTags: true });
    surface.setDocumentInfo({ title: 'Test', lang: 'de' });
    drawStatisticsTiles(surface, [{ value: '11', label: 'a' }, { value: '88', label: 'b' }], 30, printAccentDefault);
    const [page] = await readLayout(await surface.finish());
    const width = (str: string): number => page.texts.find(t => t.str === str)!.w;
    expect(Math.round(page.texts.find(t => t.str === '11')!.size)).toBe(26);
    expect(Math.abs(width('11') - width('88'))).toBeLessThan(0.05);
  });
});
