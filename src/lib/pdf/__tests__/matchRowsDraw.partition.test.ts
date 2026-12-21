/**
 * @DR-058 @DR-039 Kein Text geht beim Zeichnen verloren (hf-709): die Zeile wird in Zellen zerlegt; die Zellen zusammen sind genau die
 * Textstücke der Zeile (`rowRuns`), nichts fehlt, nichts steht doppelt. Sonst wirft das Zeichnen, statt still Text wegzulassen (@DR-013:
 * lieber keine Datei als eine mit fehlendem Wort).
 */
import { describe, expect, it } from 'vitest';
import type { ColumnModel, MatchHeadModel, MatchRowModel, RuleLine, TextRun } from '../model/types';
import { assertPartition } from '../render/partition';
import { drawHead, drawRow, rowRuns } from '../render/matchRowsDraw';
import { openSurface } from '../surface/open';
import type { PdfA11yTexts } from '../a11yTexts';
import type { PdfSurface } from '../surface/types';

const run = (text: string, x: number, align: TextRun['align'] = 'left'): TextRun => ({ text, x, y: 20, pt: 10, weight: 'normal', align });
const COLUMNS: ColumnModel[] = [
  { key: 'nr', x: 10, w: 10 }, { key: 'time', x: 20, w: 10 }, { key: 'home', x: 30, w: 40 }, { key: 'result', x: 70, w: 30 }, { key: 'away', x: 100, w: 40 },
];
const RULE: RuleLine = { kind: 'tableHead', x1: 10, x2: 140, y: 25 };
const ACCENT = { line: '#047857', tint: '#d1fae5' };
const A11Y: PdfA11yTexts = {
  logoAlt: name => name, qrAlt: 'QR', linkDescription: address => address, refereeColumn: 'Schiedsrichter', refereeShort: 'SR', afterExtraTime: 'nach Verlängerung', afterShootout: 'nach Elfmeterschießen',
};
const row = (cellRuns: TextRun[]): MatchRowModel => ({
  matchId: 'm1', number: 1, box: { x: 10, y: 15, w: 130, h: 10 }, zebra: false,
  nr: run('1', 11), time: run('09:00', 21), home: { name: ['A'], runs: [run('A', 31)] },
  cell: { kind: 'score', a: '1', b: '2', marks: [], runs: cellRuns }, away: { name: ['B'], runs: [run('B', 101)] }, lines: [],
});

describe('@DR-058 assertPartition', () => {
  const a = run('a', 1);
  const b = run('b', 2);

  it('die Teile sind genau das Ganze: kein Fehler, in beliebiger Reihenfolge', () => {
    expect(() => assertPartition([[b], [a]], [a, b], 'Zeile')).not.toThrow();
  });

  it('ein Stück fehlt in den Teilen: Fehler mit Text und Ort', () => {
    expect(() => assertPartition([[a]], [a, b], 'Zeile 3')).toThrow(/Zeile 3.*„b“.*fehlt/);
  });

  it('ein Stück steht doppelt: Fehler', () => {
    expect(() => assertPartition([[a, b], [b]], [a, b], 'Zeile')).toThrow(/„b“.*doppelt/);
  });

  it('ein fremdes Stück in den Teilen: Fehler', () => {
    expect(() => assertPartition([[a, b, run('c', 3)]], [a, b], 'Zeile')).toThrow(/„c“.*gehört nicht zur Zeile/);
  });

  it('gleicher Text an gleicher Stelle, aber ein anderes Stück, zählt als fremd (Vergleich nach Identität)', () => {
    expect(() => assertPartition([[{ ...a }, b]], [a, b], 'Zeile')).toThrow();
  });
});

describe('@DR-058 drawRow / drawHead werfen, wenn ein Stück in keiner Zelle landet', () => {
  const open = async (): Promise<PdfSurface> => (await openSurface({ orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false })).surface;

  it('Gegenprobe: eine Zeile, deren Teile aufgehen, wird gezeichnet', async () => {
    const model = row([run('1', 85, 'center'), run(':', 85, 'center')]);
    const surface = await open();

    expect(rowRuns(model)).toHaveLength(6);
    expect(() => drawRow(surface, model, ACCENT, COLUMNS)).not.toThrow();
  });

  it('der Tabelle fehlt die Ergebnisspalte: die Ergebnisstücke gingen verloren, das Zeichnen wirft', async () => {
    const model = row([run('1', 85, 'center')]);
    const surface = await open();

    expect(() => drawRow(surface, model, ACCENT, COLUMNS.filter(column => column.key !== 'result'))).toThrow(/„1“.*fehlt/);
  });

  it('eine Zeile mit Schiedsrichter, aber ohne Spalte dafür, wirft', async () => {
    const model = { ...row([run('1', 85, 'center')]), referee: [run('SR 4', 141)] };
    const surface = await open();

    expect(() => drawRow(surface, model, ACCENT, COLUMNS)).toThrow(/„SR 4“.*fehlt/);
  });

  it('Gegenprobe Kopf: alle Kopfwörter in Spalten wird gezeichnet', async () => {
    const head: MatchHeadModel = { columns: COLUMNS, labels: [run('Nr.', 11), run('Zeit', 21)], rule: RULE };
    const surface = await open();

    expect(() => drawHead(surface, head, ACCENT, A11Y)).not.toThrow();
  });

  it('ein Kopfwort außerhalb aller Spalten wirft', async () => {
    const head: MatchHeadModel = { columns: COLUMNS, labels: [run('Nr.', 11), run('Weit weg', 400)], rule: RULE };
    const surface = await open();

    expect(() => drawHead(surface, head, ACCENT, A11Y)).toThrow(/„Weit weg“.*fehlt/);
  });
});
