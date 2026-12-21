/**
 * @DR-058 @DR-039 Kein Text geht beim Zeichnen verloren (hf-709): die Zeile wird in Zellen zerlegt; die Zellen zusammen sind genau die
 * Textstücke der Zeile (`rowRuns`), nichts fehlt, nichts steht doppelt. Im Test wirft das Zeichnen, sonst fiele ein Modellfehler nicht auf.
 * In Produktion bricht es den Export nicht ab: fehlende Stücke werden in die letzte Zelle gezeichnet, das Papier bleibt vollständig.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ColumnModel, MatchHeadModel, MatchRowModel, RuleLine, TextRun } from '../model/types';
import { reconcileParts } from '../render/partition';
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

describe('@DR-058 reconcileParts im Test: wirft', () => {
  const a = run('a', 1);
  const b = run('b', 2);

  it('die Teile sind genau das Ganze: kein Fehler, in beliebiger Reihenfolge, Teile unverändert', () => {
    expect(reconcileParts([[b], [a]], [a, b], 'Zeile', true)).toEqual([[b], [a]]);
  });

  it('ein Stück fehlt in den Teilen: Fehler mit Text und Ort', () => {
    expect(() => reconcileParts([[a]], [a, b], 'Zeile 3', true)).toThrow(/Zeile 3.*„b“.*fehlt/);
  });

  it('ein Stück steht doppelt: Fehler', () => {
    expect(() => reconcileParts([[a, b], [b]], [a, b], 'Zeile', true)).toThrow(/„b“.*doppelt/);
  });

  it('ein fremdes Stück in den Teilen: Fehler', () => {
    expect(() => reconcileParts([[a, b, run('c', 3)]], [a, b], 'Zeile', true)).toThrow(/„c“.*gehört nicht zur Zeile/);
  });

  it('gleicher Text an gleicher Stelle, aber ein anderes Stück, zählt als fremd (Vergleich nach Identität)', () => {
    expect(() => reconcileParts([[{ ...a }, b]], [a, b], 'Zeile', true)).toThrow();
  });

  it('ohne Angabe gilt im Testlauf „streng“ (MODE test)', () => {
    expect(() => reconcileParts([[a]], [a, b], 'Zeile')).toThrow();
  });
});

describe('@DR-058 reconcileParts in Produktion: bricht nicht ab, zeichnet vollständig', () => {
  const a = run('a', 1);
  const b = run('b', 2);
  const c = run('c', 3);

  it('fehlende Stücke kommen in die letzte Zelle, die übrigen Teile bleiben', () => {
    expect(reconcileParts([[a], [], []], [a, b, c], 'Zeile', false)).toEqual([[a], [], [b, c]]);
  });

  it('doppelte Stücke werden nur einmal gezeichnet (das erste gilt)', () => {
    expect(reconcileParts([[a, b], [b]], [a, b], 'Zeile', false)).toEqual([[a, b], []]);
  });

  it('fremde Stücke werden nicht gezeichnet', () => {
    expect(reconcileParts([[a, b, c]], [a, b], 'Zeile', false)).toEqual([[a, b]]);
  });

  it('ohne Teile (keine Spalten) gibt es nichts zu ergänzen und keinen Fehler', () => {
    expect(reconcileParts([], [a], 'Zeile', false)).toEqual([]);
  });

  it('ohne Fehler bleibt alles, wie es ist', () => {
    expect(reconcileParts([[a], [b]], [a, b], 'Zeile', false)).toEqual([[a], [b]]);
  });
});

describe('@DR-058 drawRow / drawHead: Test wirft, Produktion zeichnet alle Stücke', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** Eine echte Zeichenschicht, deren `text`-Aufrufe mitgeschrieben werden. */
  async function open(): Promise<{ surface: PdfSurface; drawn: string[] }> {
    const drawn: string[] = [];
    const { surface } = await openSurface({ orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false });
    const spied = new Proxy(surface, {
      get(target, key, receiver) {
        const value: unknown = Reflect.get(target, key, receiver);
        if (key !== 'text' || typeof value !== 'function') {
          return value;
        }
        return (text: string | string[], ...rest: unknown[]): unknown => {
          drawn.push(...(typeof text === 'string' ? [text] : text));
          return (value as (...a: unknown[]) => unknown).call(target, text, ...rest);
        };
      },
    });
    return { surface: spied, drawn };
  }

  it('Gegenprobe: eine Zeile, deren Teile aufgehen, wird gezeichnet', async () => {
    const model = row([run('1', 85, 'center'), run(':', 85, 'center')]);
    const { surface, drawn } = await open();

    expect(rowRuns(model)).toHaveLength(6);
    expect(() => drawRow(surface, model, ACCENT, COLUMNS)).not.toThrow();
    expect(drawn).toEqual(['1', '09:00', 'A', '1', ':', 'B']);
  });

  it('Test: der Tabelle fehlt die Ergebnisspalte, das Zeichnen wirft', async () => {
    const model = row([run('1', 85, 'center')]);
    const { surface } = await open();

    expect(() => drawRow(surface, model, ACCENT, COLUMNS.filter(column => column.key !== 'result'))).toThrow(/„1“.*fehlt/);
  });

  it('Produktion: der Tabelle fehlt die Ergebnisspalte, das Ergebnis steht trotzdem im Papier (letzte Zelle)', async () => {
    vi.stubEnv('MODE', 'production');
    const model = row([run('1', 85, 'center')]);
    const { surface, drawn } = await open();

    expect(() => drawRow(surface, model, ACCENT, COLUMNS.filter(column => column.key !== 'result'))).not.toThrow();
    expect([...drawn].sort()).toEqual(['09:00', '1', '1', 'A', 'B'].sort());
  });

  it('Test: eine Zeile mit Schiedsrichter, aber ohne Spalte dafür, wirft', async () => {
    const model = { ...row([run('1', 85, 'center')]), referee: [run('SR 4', 141)] };
    const { surface } = await open();

    expect(() => drawRow(surface, model, ACCENT, COLUMNS)).toThrow(/„SR 4“.*fehlt/);
  });

  it('Produktion: der Schiedsrichter ohne Spalte wird trotzdem gezeichnet', async () => {
    vi.stubEnv('MODE', 'production');
    const model = { ...row([run('1', 85, 'center')]), referee: [run('SR 4', 141)] };
    const { surface, drawn } = await open();

    drawRow(surface, model, ACCENT, COLUMNS);

    expect(drawn).toContain('SR 4');
  });

  it('Gegenprobe Kopf: alle Kopfwörter in Spalten wird gezeichnet', async () => {
    const head: MatchHeadModel = { columns: COLUMNS, labels: [run('Nr.', 11), run('Zeit', 21)], rule: RULE };
    const { surface, drawn } = await open();

    expect(() => drawHead(surface, head, ACCENT, A11Y)).not.toThrow();
    expect(drawn).toEqual(['Nr.', 'Zeit']);
  });

  it('Test: ein Kopfwort außerhalb aller Spalten wirft', async () => {
    const head: MatchHeadModel = { columns: COLUMNS, labels: [run('Nr.', 11), run('Weit weg', 400)], rule: RULE };
    const { surface } = await open();

    expect(() => drawHead(surface, head, ACCENT, A11Y)).toThrow(/„Weit weg“.*fehlt/);
  });

  it('Produktion: ein Kopfwort außerhalb aller Spalten wird trotzdem gezeichnet', async () => {
    vi.stubEnv('MODE', 'production');
    const head: MatchHeadModel = { columns: COLUMNS, labels: [run('Nr.', 11), run('Weit weg', 400)], rule: RULE };
    const { surface, drawn } = await open();

    drawHead(surface, head, ACCENT, A11Y);

    expect(drawn).toEqual(['Nr.', 'Weit weg']);
  });
});
