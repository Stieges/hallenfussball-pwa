/**
 * Statistik-Bericht auf der Zeichenschicht (Plan PDFKit-Umstieg, Task 16/17): Inhalt, Reihenfolge, Maße und Kartenfarben, gelesen aus dem
 * fertigen PDF. Szenarien: @ET-053 (Punkte je Karte, Gelb-Rot als eigene Spalte), @ET-054 (Fair-Play-Rangfolge, wenige Punkte zuerst),
 * @PW-001 (eine Zeichenschicht, kein autotable). Die Torschützenliste hat noch kein eigenes Szenario (Lücke Q1, Hauptsitzung nimmt es auf).
 * Aufbau seit dem Kapitel-Bericht: @DR-066 (Inhalt), @DR-071 (Spalten), @DR-072 (geteilter Rang), @DR-067 (leere Kapitel).
 * Der Test läuft unter beiden Adaptern (`npm run test:pdf:pdfkit`).
 */
import { describe, expect, it } from 'vitest';
import { printPage } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { readMetadata, type LayoutPage } from './pdfjsLayout';
import { goal, statisticsTournament, STAT_IDS, STAT_TEAMS, yellow, yellowRed, red, timePenalty } from './statisticsFixture';
import { cellTexts, hexOf, lineRows, sameColor, statisticsPdf } from './statisticsSupport';
import { hallencupTournament } from './pdfFixture';
import { translatorFor } from './pdfText';

const TOL = 0.5;

/** Die acht Zeilen der Fair-Play-Tabelle (nach Überschrift und Kopf). */
function fairPlayRows(page: LayoutPage, teams: number = STAT_TEAMS.length): string[][] {
  const rows = cellTexts(page);
  const start = rows.findIndex(r => r[0] === 'Fair-Play-Tabelle');
  return rows.slice(start + 2, start + 2 + teams);
}

describe('@ET-054 Fair-Play-Tabelle: Rangfolge und Inhalt', () => {
  it('alle acht Teams, wenige Punkte zuerst: SV Süd (0) vor FC Nord (4) vor SG Mitte (5); gleiche Punkte teilen den Rang (@DR-072)', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const table = fairPlayRows(pages[0]);
    expect(table).toHaveLength(STAT_TEAMS.length);
    const names = table.map(r => r[1]);
    expect(new Set(names)).toEqual(new Set(STAT_TEAMS.map(t => t.name)));
    expect(names.indexOf('SV Süd')).toBeLessThan(names.indexOf('FC Nord'));
    expect(names.indexOf('FC Nord')).toBeLessThan(names.indexOf('SG Mitte'));
    expect(table.map(r => r[0])).toEqual(['1', '1', '1', '1', '1', '1', '7', '8']);
  });

  it('@DR-071 der Kopf nennt keine festen Punktwerte, führt Gelb-Rot als eigene Spalte und „Punkte“ zuletzt', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const head = cellTexts(pages[0]).find(r => r.includes('Punkte'));
    expect(head).toEqual(['#', 'Team', 'Gelb', 'G-R', 'Zeit', 'Rot', 'Punkte']);
    expect(head!.join(' ')).not.toMatch(/\d/);
  });
});

describe('@ET-053 Punkte je Karte in der Zeile des Teams', () => {
  const row = async (events: Parameters<typeof statisticsTournament>[0], team: string): Promise<string[]> => {
    const { pages } = await statisticsPdf(statisticsTournament(events));
    const found = fairPlayRows(pages[0]).find(r => r[1] === team);
    expect(found, `Zeile ${team}`).toBeDefined();
    return found!.slice(2);
  };

  it('Gelb 1, Zeitstrafe 3, Rot 5 (Spalten Gelb | G-R | Zeit | Rot | Punkte, Null als „–“, Punkte als „0“)', async () => {
    expect(await row(undefined, 'FC Nord')).toEqual(['1', '–', '1', '–', '4']);
    expect(await row(undefined, 'SG Mitte')).toEqual(['–', '–', '–', '1', '5']);
    expect(await row(undefined, 'SV Süd')).toEqual(['–', '–', '–', '–', '0']);
  });

  it('Gelb-Rot steht in der eigenen Spalte und zählt 3 Punkte', async () => {
    expect(await row([yellowRed(STAT_IDS.west, 8)], 'TSV West')).toEqual(['–', '1', '–', '–', '3']);
  });

  it('Gelb und Gelb-Rot desselben Spielers zählen einmal (3), Gelb und Rot desselben Spielers 6', async () => {
    expect((await row([yellow(STAT_IDS.west, 7), yellowRed(STAT_IDS.west, 7)], 'TSV West')).at(-1)).toBe('3');
    expect((await row([yellow(STAT_IDS.west, 7), red(STAT_IDS.west, 7)], 'TSV West')).at(-1)).toBe('6');
    expect(await row([timePenalty(STAT_IDS.ost, 2)], 'SC Ost')).toEqual(['–', '–', '1', '–', '3']);
  });
});

describe('Torschützenliste', () => {
  it('@DR-066 Rang, Spieler, Team, Tore in der Reihenfolge der Berechnung, keine Spalte „Vorlagen“', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const rows = cellTexts(pages[0]);
    const head = rows.findIndex(r => r.includes('Spieler'));
    expect(rows[head]).toEqual(['#', 'Spieler', 'Team', 'Tore']);
    expect(rows.flat()).not.toContain('Vorlagen');
    const body = rows.slice(head + 1, head + 4);
    expect(body.map(r => r[0])).toEqual(['1', '2', '2']); // geteilter Rang wie in der App-Liste (@ET-039)
    expect(body[0]?.slice(2)).toEqual(['FC Nord', '2']);
    expect(body.map(r => r[2]).sort()).toEqual(['FC Nord', 'FC Nord', 'SG Mitte']);
  });

  it('@DR-067 ohne Tore fehlt die Torschützenliste ganz, ohne Überschrift und ohne „keine Daten“', async () => {
    const { pages } = await statisticsPdf(statisticsTournament([yellow(STAT_IDS.nord, 5)]));
    const texts = cellTexts(pages[0]).flat();
    expect(texts).not.toContain('Torschützenliste');
    expect(texts.join(' ')).not.toContain('Keine');
    expect(texts).not.toContain('Spieler');
    expect(texts).toContain('Fair-Play-Tabelle');
  });
});

describe('Kopf, Schriftgrößen und Flächen (@DR-071: Zeile 8 mm, Kapitel 16 pt)', () => {
  it('Titel, Turniername, Kapitelüberschrift, Ränder', async () => {
    const { pages } = await statisticsPdf(statisticsTournament(), 'de', { chapters: ['scorers', 'fairPlay'] });
    const page = pages[0];
    const rows = lineRows(page);
    const near = (actual: number | undefined, expected: number): void => { expect(Math.abs((actual ?? Infinity) - expected)).toBeLessThanOrEqual(TOL); };
    const [title, subtitle, scorers, head, first, second] = rows;
    expect(title?.[0]?.str).toBe('Statistik-Bericht');
    near(title?.[0]?.y, printStatistics.titleBaseline);
    near((title?.[0]?.x ?? 0) + (title?.[0]?.w ?? 0) / 2, page.width / 2);
    expect(subtitle?.[0]?.str).toBe('Hallencup Nord');
    expect(scorers?.[0]?.str).toBe('Torschützenliste');
    near(scorers?.[0]?.x, printPage.margin.left);
    near((second?.[0]?.y ?? 0) - (first?.[0]?.y ?? 0), 8);
    expect([title?.[0]?.size, subtitle?.[0]?.size, scorers?.[0]?.size, head?.[0]?.size].map(s => Math.round(s ?? 0))).toEqual([18, 15, 16, 11]);
  });

  it('Kopf und erste Zeile als Flächen: Kopf grau, erste Zeile gestreift, Höhe 8 mm', async () => {
    const { pages } = await statisticsPdf(statisticsTournament(), 'de', { chapters: ['scorers'] });
    const fills = pages[0].rects.filter(r => r.fill !== undefined);
    const head = fills.find(r => sameColor(r.fill, hexOf(printStatistics.headFill)));
    expect(head, 'Kopf-Fläche der Torschützenliste').toBeDefined();
    expect(Math.abs((head?.h ?? 0) - 8)).toBeLessThanOrEqual(TOL);
    expect(fills.some(r => Math.abs(r.y - ((head?.y ?? 0) + (head?.h ?? 0))) <= TOL && sameColor(r.fill, hexOf(printStatistics.zebraFill)))).toBe(true);
  });
});

// Kopf mit Kartenzeichen statt Farbfläche (@DR-017): statisticsPdf.dr017.test.ts
describe('@ET-054 viele Teams: Tabelle über mehrere Seiten', () => {
  it('der Kopf wiederholt sich, jede Zeile steht genau einmal', async () => {
    const teams = Array.from({ length: 60 }, (_, i) => ({ id: `t-${i}`, name: `Team ${String(i + 1).padStart(2, '0')}`, group: 'A' }));
    const { pages } = await statisticsPdf(hallencupTournament({ title: 'Hallencup Nord', teams, matches: [] }));
    expect(pages.length).toBeGreaterThan(1);
    const heads = pages.filter(p => cellTexts(p).some(r => r.includes('Punkte')));
    expect(heads.length).toBeGreaterThan(1);
    const names = pages.flatMap(p => cellTexts(p)).map(r => r[1]).filter((n): n is string => n?.startsWith('Team '));
    expect(names.sort()).toEqual(teams.map(t => t.name));
    expect(pages.every(p => p.texts.every(t => t.y < p.height - printPage.margin.bottom + TOL))).toBe(true);
  });
});

describe('Dateieigenschaften', () => {
  it('Dateiname, Titel und Sprache (de/en)', async () => {
    const de = await statisticsPdf(statisticsTournament(), 'de');
    expect(de.build.filename).toBe('Hallencup_Nord_Statistik.pdf');
    expect(await readMetadata(de.build.bytes)).toEqual({ title: 'Hallencup Nord – Statistik-Bericht', lang: 'de' });
    const en = await statisticsPdf(statisticsTournament(), 'en');
    expect(en.build.filename).toBe('Hallencup_Nord_Statistics.pdf');
    expect(await readMetadata(en.build.bytes)).toEqual({ title: 'Hallencup Nord – Statistics report', lang: 'en' });
    expect(cellTexts(en.pages[0]).some(r => r.includes('Fair play table'))).toBe(true);
  });

  it('@PW-001 Torschützen mit Namen, Tor und Vorlage landen in der Liste', async () => {
    const { pages } = await statisticsPdf(statisticsTournament([goal(STAT_IDS.west, 11, [3])]));
    const rows = cellTexts(pages[0]);
    expect(rows.some(r => r.includes('TSV West') && r.includes('1'))).toBe(true);
  });
});

describe('lange Teamnamen brechen nur zwischen Wörtern (VISUAL-DESIGN Regel 2)', () => {
  const LONG = 'Spielvereinigung Musterstadt-Neustadt 1904 e. V.';

  it.each([['scorers'], ['fairPlay']] as const)('jedes Wort steht ganz da (%s)', async chapter => {
    const teams = STAT_TEAMS.map(t => (t.id === STAT_IDS.nord ? { ...t, name: LONG } : t));
    const { pages } = await statisticsPdf(statisticsTournament(undefined, { teams }), 'de', { chapters: [chapter] });
    const words = lineRows(pages[0]).flat().flatMap(c => c.str.split(' '));
    for (const word of LONG.split(' ')) {
      expect(words, `Wort „${word}“ ganz`).toContain(word);
    }
  });
});

describe.each(['de', 'en'] as const)('Spaltenköpfe stehen in einer Zeile (%s)', locale => {
  it('Kopfzeilen beider Tabellen sind je eine Zeile mit allen Beschriftungen', async () => {
    const { pages } = await statisticsPdf(statisticsTournament(), locale);
    const t = translatorFor(locale);
    const heads = [['player', 'team', 'goals'], ['team', 'yellow', 'yellowRed', 'time', 'red', 'points']].map(keys => keys.map(k => t(`pdf.statistics.columns.${k}`)));
    const rows = cellTexts(pages[0]);
    for (const head of heads) {
      expect(rows.some(r => head.every(label => r.includes(label))), head.join(' | ')).toBe(true);
    }
  });
});
