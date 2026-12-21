/**
 * Statistik-Report auf der Zeichenschicht (Plan PDFKit-Umstieg, Task 16/17): Inhalt, Reihenfolge, Maße und Kartenfarben, gelesen aus dem
 * fertigen PDF. Szenarien: @ET-053 (Punkte je Karte, Gelb-Rot als eigene Spalte), @ET-054 (Fair-Play-Rangfolge, wenige Punkte zuerst),
 * @PW-001 (eine Zeichenschicht, kein autotable). Die Torschützenliste hat noch kein eigenes Szenario (Lücke Q1, Hauptsitzung nimmt es auf).
 * Ersatz für „jsPDF byte-gleich“ (der alte Export hatte Helvetica, keinen Titel, keine Sprache): gleicher Inhalt in gleicher Reihenfolge,
 * Lage der Zeilen auf 0,5 mm wie am alten Export gemessen. Der Test läuft unter beiden Adaptern (`npm run test:pdf:pdfkit`).
 */
import { describe, expect, it } from 'vitest';
import { printPage } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { readMetadata } from './pdfjsLayout';
import { pdfKartenFarben } from '../kartenFarben';
import { goal, statisticsTournament, STAT_IDS, STAT_TEAMS, yellow, yellowRed, red, timePenalty } from './statisticsFixture';
import { cellTexts, hexOf, lineRows, sameColor, statisticsPdf } from './statisticsSupport';
import { hallencupTournament } from './pdfFixture';
import { translatorFor } from './pdfText';

/** Am alten Export gemessen (jsPDF + autotable, 3 Torschützen, 8 Teams), mm. */
const OLD = { title: 20, subtitle: 28, scorersTitle: 38, scorerHeadTop: 44, headBaseline: 49.06, rowHeight: 7.99, rowBaseline: 5.06, fairPlayTitle: 85.96 } as const;
const TOL = 0.5;

describe('@ET-054 Fair-Play-Tabelle: Rangfolge und Inhalt', () => {
  it('alle acht Teams, wenige Punkte zuerst: SV Süd (0) vor FC Nord (4) vor SG Mitte (5)', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const rows = cellTexts(pages[0]);
    const start = rows.findIndex(r => r[0] === 'Fair-Play-Tabelle');
    const table = rows.slice(start + 2);
    expect(table).toHaveLength(STAT_TEAMS.length);
    const names = table.map(r => r[1]);
    expect(new Set(names)).toEqual(new Set(STAT_TEAMS.map(t => t.name)));
    expect(names.indexOf('SV Süd')).toBeLessThan(names.indexOf('FC Nord'));
    expect(names.indexOf('FC Nord')).toBeLessThan(names.indexOf('SG Mitte'));
    expect(table.map(r => r[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });

  it('der Kopf nennt keine festen Punktwerte (F3b1) und führt Gelb-Rot als eigene Spalte', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const rows = cellTexts(pages[0]);
    const head = rows.find(r => r.includes('Punkte'));
    expect(head).toEqual(['#', 'Team', 'Punkte', 'Gelb', 'Gelb-Rot', 'Zeit', 'Rot']);
    expect(head!.join(' ')).not.toMatch(/\d/);
  });
});

describe('@ET-053 Punkte je Karte in der Zeile des Teams', () => {
  const row = async (events: Parameters<typeof statisticsTournament>[0], team: string): Promise<string[]> => {
    const { pages } = await statisticsPdf(statisticsTournament(events));
    const found = cellTexts(pages[0]).find(r => r[1] === team);
    expect(found, `Zeile ${team}`).toBeDefined();
    return found!;
  };

  it('Gelb 1, Zeitstrafe 3, Rot 5 (Spalten Punkte | Gelb | Gelb-Rot | Zeit | Rot)', async () => {
    expect((await row(undefined, 'FC Nord')).slice(1)).toEqual(['FC Nord', '4', '1', '0', '1', '0']);
    expect((await row(undefined, 'SG Mitte')).slice(2)).toEqual(['5', '0', '0', '0', '1']);
    expect((await row(undefined, 'SV Süd')).slice(2)).toEqual(['0', '0', '0', '0', '0']);
  });

  it('Gelb-Rot steht in der eigenen Spalte und zählt 3 Punkte', async () => {
    expect((await row([yellowRed(STAT_IDS.west, 8)], 'TSV West')).slice(2)).toEqual(['3', '0', '1', '0', '0']);
  });

  it('Gelb und Gelb-Rot desselben Spielers zählen einmal (3), Gelb und Rot desselben Spielers 6', async () => {
    expect((await row([yellow(STAT_IDS.west, 7), yellowRed(STAT_IDS.west, 7)], 'TSV West')).slice(2, 3)).toEqual(['3']);
    expect((await row([yellow(STAT_IDS.west, 7), red(STAT_IDS.west, 7)], 'TSV West')).slice(2, 3)).toEqual(['6']);
    expect((await row([timePenalty(STAT_IDS.ost, 2)], 'SC Ost')).slice(2)).toEqual(['3', '0', '0', '1', '0']);
  });
});

describe('Torschützenliste', () => {
  it('Rang, Spieler, Team, Tore, Vorlagen in der Reihenfolge der Berechnung', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const rows = cellTexts(pages[0]);
    const head = rows.findIndex(r => r.includes('Vorlagen'));
    expect(rows[head]).toEqual(['#', 'Spieler', 'Team', 'Tore', 'Vorlagen']);
    const body = rows.slice(head + 1, head + 4);
    expect(body.map(r => r[0])).toEqual(['1', '2', '3']);
    expect(body[0]?.slice(2)).toEqual(['FC Nord', '2', '1']);
    expect(body.map(r => r[2]).sort()).toEqual(['FC Nord', 'FC Nord', 'SG Mitte']);
  });

  it('ohne Tore steht „Keine Torschützen vorhanden.“ statt der Tabelle, in Schriftfarbe Schwarz', async () => {
    const { pages } = await statisticsPdf(statisticsTournament([yellow(STAT_IDS.nord, 5)]));
    const rows = cellTexts(pages[0]);
    expect(rows.some(r => r.includes('Keine Torschützen vorhanden.'))).toBe(true);
    expect(rows.some(r => r.includes('Vorlagen'))).toBe(false);
    expect(rows.some(r => r.includes('Fair-Play-Tabelle'))).toBe(true);
    expect(pages[0].textColors.every(c => sameColor(c, '#000000') || sameColor(c, hexOf(pdfKartenFarben.textOnRed)))).toBe(true);
  });

  it('Gegenbeispiel: mit Toren erscheint die Meldung nicht', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    expect(cellTexts(pages[0]).some(r => r.includes('Keine Torschützen vorhanden.'))).toBe(false);
  });
});

describe('Lage wie am alten Export gemessen (Ersatzregel, 0,5 mm)', () => {
  it('Titel, Turniername, Abschnittstitel, Kopf und Zeilen der Tabellen', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const page = pages[0];
    const rows = lineRows(page);
    const near = (actual: number | undefined, expected: number): void => { expect(Math.abs((actual ?? Infinity) - expected)).toBeLessThanOrEqual(TOL); };
    const [title, subtitle, scorers, head, first, second] = rows;
    expect(title?.[0]?.str).toBe('Statistik-Report');
    near(title?.[0]?.y, OLD.title);
    near((title?.[0]?.x ?? 0) + (title?.[0]?.w ?? 0) / 2, page.width / 2);
    expect(subtitle?.[0]?.str).toBe('Hallencup Nord');
    near(subtitle?.[0]?.y, OLD.subtitle);
    expect(scorers?.[0]?.str).toBe('Torschützenliste');
    near(scorers?.[0]?.y, OLD.scorersTitle);
    near(head?.[0]?.y, OLD.headBaseline);
    near(first?.[0]?.y, OLD.scorerHeadTop + OLD.rowHeight + OLD.rowBaseline);
    near(second?.[0]?.y, OLD.scorerHeadTop + 2 * OLD.rowHeight + OLD.rowBaseline);
    const fair = rows.find(r => r[0]?.str === 'Fair-Play-Tabelle');
    near(fair?.[0]?.y, OLD.fairPlayTitle);
    // linker Rand 15 mm
    expect(Math.abs((scorers?.[0]?.x ?? 0) - printPage.margin.left)).toBeLessThanOrEqual(TOL);
    // Schriftgrößen 18 / 15 / 14 / 11
    expect([title?.[0]?.size, subtitle?.[0]?.size, scorers?.[0]?.size, head?.[0]?.size].map(s => Math.round(s ?? 0))).toEqual([18, 15, 14, 11]);
  });

  it('Kopf und erste Zeile als Flächen: Kopf hell, erste Zeile gestreift, Höhe 7,99 mm', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const fills = pages[0].rects.filter(r => r.fill !== undefined);
    const head = fills.find(r => Math.abs(r.y - OLD.scorerHeadTop) <= TOL && sameColor(r.fill, hexOf(printStatistics.headFill)));
    expect(head, 'Kopf-Fläche der Torschützenliste').toBeDefined();
    expect(Math.abs((head?.h ?? 0) - OLD.rowHeight)).toBeLessThanOrEqual(TOL);
    expect(fills.some(r => Math.abs(r.y - (OLD.scorerHeadTop + OLD.rowHeight)) <= TOL && sameColor(r.fill, hexOf(printStatistics.zebraFill)))).toBe(true);
  });
});

describe('Karten-Farben nur für Karten (Fair-Play-Kopf)', () => {
  it('Gelb und Gelb-Rot auf Kartengelb, Rot auf Kartenrot; Schrift Tinte auf Gelb, Papier auf Rot', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const page = pages[0];
    const yellowHex = hexOf(pdfKartenFarben.yellow);
    const redHex = hexOf(pdfKartenFarben.red);
    const headTexts = lineRows(page).find(r => r.some(t => t.str === 'Gelb-Rot'))!;
    const headY = headTexts[0].y;
    const cell = (label: string) => headTexts.find(t => t.str === label)!;
    const fillUnder = (label: string): string | undefined => page.rects.filter(r => r.fill !== undefined && r.y < headY && r.y + r.h > headY && r.x <= cell(label).x && r.x + r.w >= cell(label).x).map(r => r.fill).filter(f => sameColor(f, yellowHex) || sameColor(f, redHex)).pop();
    expect(sameColor(fillUnder('Gelb'), yellowHex)).toBe(true);
    expect(sameColor(fillUnder('Gelb-Rot'), yellowHex)).toBe(true);
    expect(sameColor(fillUnder('Rot'), redHex)).toBe(true);
    // Gegenbeispiel: Team, Punkte und Zeit tragen keine Kartenfarbe
    for (const label of ['Team', 'Punkte', 'Zeit']) {
      expect(fillUnder(label), label).toBeUndefined();
    }
    // Textfarben: Papierweiß steht nur auf Kartenrot (genau ein Textstück, „Rot“), alles andere ist Tinte (auch „Gelb“ und „Gelb-Rot“ auf Kartengelb)
    const whites = page.textColors.filter(c => sameColor(c, hexOf(pdfKartenFarben.textOnRed)));
    expect(whites).toHaveLength(1);
    expect(page.textColors.filter(c => !sameColor(c, hexOf(pdfKartenFarben.textOnRed))).every(c => sameColor(c, hexOf(pdfKartenFarben.textOnYellow)))).toBe(true);
  });

  it('Gelb-Rot trägt die rote Ecke im verbreiterten rechten Rand und links eine weiße Trennlinie', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const page = pages[0];
    const headY = lineRows(page).find(r => r.some(t => t.str === 'Gelb-Rot'))![0].y;
    const label = page.texts.find(t => t.str === 'Gelb-Rot' && Math.abs(t.y - headY) < TOL)!;
    const white = page.lines.filter(l => l.color === '#ffffff' && Math.abs(l.x1 - l.x2) < TOL && l.y1 < headY && l.y2 > headY);
    expect(white, 'weiße senkrechte Trennlinie in der Kopfzeile').toHaveLength(1);
    expect(label.x - white[0].x1).toBeCloseTo(printStatistics.cellPadding, 1);
    // die Ecke: Dreieck in Kartenrot (Umriss = Rechteck von der Breite des verbreiterten Rands), bündig an der rechten Kante der Zelle
    const corner = page.rects.filter(r => sameColor(r.fill, hexOf(pdfKartenFarben.red)) && r.y < headY && r.y + r.h > headY && Math.abs(r.w - printStatistics.cellPadding * printStatistics.cornerFactor) <= TOL);
    expect(corner, 'rote Ecke in der Kopfzelle Gelb-Rot').toHaveLength(1);
    expect(Math.abs(corner[0].x + corner[0].w - (white[0].x1 + printStatistics.fairPlayColumns[4]))).toBeLessThanOrEqual(TOL);
  });
});

describe('@ET-054 viele Teams: Tabelle über mehrere Seiten', () => {
  it('der Kopf wiederholt sich, jede Zeile steht genau einmal', async () => {
    const teams = Array.from({ length: 60 }, (_, i) => ({ id: `t-${i}`, name: `Team ${String(i + 1).padStart(2, '0')}`, group: 'A' }));
    const { pages } = await statisticsPdf(hallencupTournament({ title: 'Hallencup Nord', teams, matches: [] }));
    expect(pages.length).toBeGreaterThan(1);
    const heads = pages.filter(p => cellTexts(p).some(r => r.includes('Punkte')));
    expect(heads.length).toBeGreaterThan(1);
    const names = pages.flatMap(p => cellTexts(p)).map(r => r[1]).filter((n): n is string => n?.startsWith('Team '));
    expect(names.sort()).toEqual(teams.map(t => t.name));
    expect(pages.every(p => p.texts.every(t => t.y < p.height - 10 + TOL))).toBe(true);
  });
});

describe('Dateieigenschaften', () => {
  it('Dateiname, Titel und Sprache (de/en)', async () => {
    const de = await statisticsPdf(statisticsTournament(), 'de');
    expect(de.build.filename).toBe('Hallencup_Nord_Statistik.pdf');
    expect(await readMetadata(de.build.bytes)).toEqual({ title: 'Hallencup Nord – Statistik-Report', lang: 'de' });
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
  const LONG = 'Spielvereinigung Musterstadt-Neustadt 1904 e. V.'; // 50 Zeichen

  it('Torschützenliste: der Name steht ganz in der Teamspalte, Zeilen enden vor dem Spaltenrand', async () => {
    const teams = STAT_TEAMS.map(t => (t.id === STAT_IDS.nord ? { ...t, name: LONG } : t));
    const { pages } = await statisticsPdf(statisticsTournament(undefined, { teams }));
    const page = pages[0];
    const rows = lineRows(page);
    const from = rows.findIndex(r => r[0]?.str === 'Torschützenliste');
    const to = rows.findIndex(r => r[0]?.str === 'Fair-Play-Tabelle');
    const [rank, player, team] = printStatistics.scorerColumns;
    const teamLeft = printPage.margin.left + rank + player;
    const teamRight = teamLeft + team;
    const cells = rows.slice(from + 2, to).flatMap(r => r.filter(c => c.x >= teamLeft - TOL && c.x < teamRight));
    expect(cells.every(c => c.x + c.w <= teamRight + TOL)).toBe(true);
    // Zeilen eines Namens zusammen ergeben den Namen mit Leerzeichen genau an den Umbruchstellen (kein Wort zerrissen)
    const text = cells.map(c => c.str).join(' ');
    expect(text).toContain(LONG.split(' ').slice(0, 3).join(' ').slice(0, 10));
    const words = text.split(' ').filter(w => w !== '');
    for (const word of LONG.split(' ')) {
      expect(words, `Wort „${word}“ ganz`).toContain(word);
    }
    expect(cells.length).toBeGreaterThan(0);
  });

  it('ein langes Wort ohne Leerzeichen (40 Zeichen) steht in einer Zeile der Teamspalte, nicht mitten im Wort gebrochen', async () => {
    const token = 'Sportgemeinschaftmusterstadtneustadt1904';
    const teams = STAT_TEAMS.map(t => (t.id === STAT_IDS.nord ? { ...t, name: token } : t));
    const { pages } = await statisticsPdf(statisticsTournament(undefined, { teams }));
    const rows = lineRows(pages[0]);
    const from = rows.findIndex(r => r[0]?.str === 'Torschützenliste');
    const to = rows.findIndex(r => r[0]?.str === 'Fair-Play-Tabelle');
    expect(rows.slice(from + 2, to).flat().map(c => c.str)).toContain(token);
  });

  it('Fair-Play-Tabelle: auch der lange Name bleibt aus ganzen Wörtern', async () => {
    const teams = STAT_TEAMS.map(t => (t.id === STAT_IDS.nord ? { ...t, name: LONG } : t));
    const { pages } = await statisticsPdf(statisticsTournament(undefined, { teams }));
    const words = lineRows(pages[0]).flat().map(c => c.str);
    for (const word of LONG.split(' ')) {
      expect(words.join(' ').split(' '), `Wort „${word}“ ganz`).toContain(word);
    }
  });
});

describe.each(['de', 'en'] as const)('Spaltenköpfe stehen in einer Zeile, kein Wort mitten gebrochen (%s)', locale => {
  it('Kopfzeilen beider Tabellen sind je eine Zeile mit allen Beschriftungen', async () => {
    const { pages } = await statisticsPdf(statisticsTournament(), locale);
    const t = translatorFor(locale);
    const heads = [['player', 'team', 'goals', 'assists'], ['team', 'points', 'yellow', 'yellowRed', 'time', 'red']].map(keys => keys.map(k => t(`pdf.statistics.${k}`)));
    const rows = cellTexts(pages[0]);
    for (const head of heads) {
      expect(rows.some(r => head.every(label => r.includes(label))), head.join(' | ')).toBe(true);
    }
  });
});
