/**
 * Tabellen des Statistik-Berichts (@DR-071: Zahlen zuordenbar; @DR-059: Kürzel vorgelesen; @DR-062: gleich breite Ziffern;
 * @DR-017: schwarzweiß). Gemessen am fertigen PDF, unter beiden Zeichenschichten.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawStatisticsTableSlice, measureStatisticsTable, type StatTable } from '../render/statisticsTables';
import { openSurfaceWithFonts } from '../surface/open';
import { readLayout, type LayoutPage, type LayoutText } from './pdfjsLayout';
import { findAll, readStruct, unmarkedOps } from './pdfjsStruct';
import { lineRows } from './statisticsSupport';

const TOL = 0.5;
const top = 30;

const fairPlay = (names: string[] = ['FC Nord', 'SV Süd']): StatTable => ({
  columns: [
    { label: '#', kind: 'rank', spoken: 'Rang' }, { label: 'Team', kind: 'name' }, { label: 'Gelb', kind: 'number' },
    { label: 'G-R', kind: 'number', spoken: 'Gelb-Rot' }, { label: 'Zeit', kind: 'number', spoken: 'Zeitstrafe' },
    { label: 'Rot', kind: 'number' }, { label: 'Punkte', kind: 'result' },
  ],
  rows: names.map((name, i) => [String(i + 1), name, '2', '0', '1', '0', i === 0 ? '0' : '5']),
  legend: 'G-R = Gelb-Rot, Zeit = Zeitstrafe',
});

async function render(table: StatTable): Promise<{ bytes: Uint8Array; page: LayoutPage }> {
  const { surface } = await openSurfaceWithFonts({ orientation: 'portrait', format: 'a4', tagged: true, strictTags: true });
  surface.setDocumentInfo({ title: 'Test', lang: 'de' });
  const measured = measureStatisticsTable(surface, table);
  drawStatisticsTableSlice(surface, table, measured, { from: 0, to: table.rows.length }, top, { legend: true });
  const bytes = await surface.finish();
  const [page] = await readLayout(bytes);
  return { bytes, page: page };
}

/** Grenzen der Spalten: linker Rand, senkrechte Linien, rechter Rand (aus der waagrechten Kopflinie). */
function edges(page: LayoutPage): number[] {
  const horizontal = page.lines.filter(l => Math.abs(l.y1 - l.y2) < 0.05);
  const vertical = page.lines.filter(l => Math.abs(l.x1 - l.x2) < 0.05);
  const xs = [horizontal[0].x1, ...vertical.map(l => l.x1), horizontal[0].x2].sort((a, b) => a - b);
  return xs.filter((x, i) => i === 0 || x - (xs[i - 1]) > 0.05);
}

const textOf = (page: LayoutPage, str: string): LayoutText => {
  const found = page.texts.find(t => t.str === str);
  expect(found, str).toBeDefined();
  return found!;
};

describe('@DR-071 jede Zahl lässt sich ihrer Überschrift zuordnen', () => {
  it('@DR-071 die Zahlenspalten sind schmal, gleich breit und stehen direkt neben „Team“', async () => {
    const { page } = await render(fairPlay());
    const x = edges(page);
    expect(x).toHaveLength(8);
    const widths = x.slice(1).map((v, i) => v - (x[i]));
    const numbers = widths.slice(2);
    for (const width of numbers) { expect(Math.abs(width - (numbers[0]))).toBeLessThan(0.05); }
    expect(numbers[0]).toBeLessThan(25);
    // „Gelb“ beginnt in der Spalte direkt nach „Team“
    const gelb = textOf(page, 'Gelb');
    expect(gelb.x).toBeGreaterThanOrEqual((x[2]) - TOL);
    expect(gelb.x + gelb.w).toBeLessThanOrEqual((x[3]) + TOL);
    // die Tabelle muss nicht die volle Breite (180 mm) füllen
    expect((x.at(-1)!) - (x[0])).toBeLessThan(180);
  });

  it('@DR-071 jede Zahl steht mittig unter ihrer Überschrift, mit senkrechten Trennlinien', async () => {
    const { page } = await render(fairPlay());
    const x = edges(page);
    const rows = lineRows(page);
    const head = rows[0];
    const first = rows[1];
    for (const column of [0, 2, 3, 4, 5, 6]) {
      const middle = ((x[column]) + (x[column + 1])) / 2;
      expect(Math.abs((head[column].x + head[column].w / 2) - middle)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((first[column].x + first[column].w / 2) - middle)).toBeLessThanOrEqual(TOL);
    }
  });

  it('@DR-071 „Punkte“ steht zuletzt und fett', async () => {
    const { page } = await render(fairPlay());
    const rows = lineRows(page);
    expect(rows[0].map(t => t.str)).toEqual(['#', 'Team', 'Gelb', 'G-R', 'Zeit', 'Rot', 'Punkte']);
    const [, , ...cells] = rows[2]; // Zeile von SV Süd: Punkte 5
    const punkte = cells.at(-1)!;
    expect(punkte.str).toBe('5');
    expect(punkte.font).toBe(textOf(page, 'Punkte').font); // Schnitt des Kopfes (fett)
    expect(punkte.font).not.toBe(textOf(page, 'SV Süd').font);
  });

  it('@DR-071 eine Null steht als „–“, nur in der Ergebnisspalte als „0“', async () => {
    const { page } = await render(fairPlay());
    expect(lineRows(page)[1].map(t => t.str)).toEqual(['1', 'FC Nord', '2', '–', '1', '–', '0']);
  });

  it('@DR-071 die Legende steht direkt unter der Tabelle', async () => {
    const { page } = await render(fairPlay());
    const legend = textOf(page, 'G-R = Gelb-Rot, Zeit = Zeitstrafe');
    const last = textOf(page, 'SV Süd');
    expect(legend.y).toBeGreaterThan(last.y);
    expect(legend.y - last.y).toBeLessThan(12);
  });

  it('@DR-071 Zu-null: die Zahl steht direkt neben „Team“', async () => {
    const { page } = await render({ columns: [{ label: '#', kind: 'rank' }, { label: 'Team', kind: 'name' }, { label: 'Spiele', kind: 'result' }], rows: [['1', 'FC Nord', '3']] });
    const x = edges(page);
    expect(x).toHaveLength(4);
    expect((x[3]) - (x[2])).toBeLessThan(25);
    expect(textOf(page, '3').x).toBeGreaterThan(x[2]);
    expect(textOf(page, '3').x).toBeLessThan(x[3]);
  });
});

describe('@DR-062 gleich lange Zahlen sind gleich breit', () => {
  it.each(['number', 'result'] as const)('@DR-062 „11“ und „88“ in der Spalte %s', async kind => {
    const { page } = await render({ columns: [{ label: 'Team', kind: 'name' }, { label: 'Zahl', kind }], rows: [['FC Nord', '11'], ['SV Süd', '88']] });
    expect(Math.abs(textOf(page, '11').w - textOf(page, '88').w)).toBeLessThan(0.05);
  });
});

describe('@DR-017 Linien und Streifen', () => {
  it('@DR-017 Linien und Streifen sind grau oder schwarz, kein Text in Farbe', async () => {
    const { page } = await render(fairPlay());
    const gray = (hex: string): boolean => hex.slice(1, 3) === hex.slice(3, 5) && hex.slice(3, 5) === hex.slice(5, 7);
    expect(page.lines.every(l => gray(l.color))).toBe(true);
    expect(page.rects.every(r => r.fill === undefined || gray(r.fill))).toBe(true);
    expect(page.textColors.every(c => c === '#000000')).toBe(true);
  });
});

describe('lange Teamnamen brechen nur zwischen Wörtern', () => {
  const LONG = 'Spielvereinigung Musterstadt-Neustadt 1904 e. V. Nachwuchsabteilung Hallenfussball';
  it('jedes Wort steht ganz da', async () => {
    const { page } = await render(fairPlay([LONG, 'SV Süd']));
    const words = page.texts.flatMap(t => t.str.split(' '));
    for (const word of LONG.split(' ')) { expect(words, word).toContain(word); }
  });
  it('ein 40-Zeichen-Wort steht in der Torschützenliste in einer Zeile', async () => {
    const token = 'Sportgemeinschaftmusterstadtneustadt1904';
    const { page } = await render({
      columns: [{ label: '#', kind: 'rank' }, { label: 'Spieler', kind: 'text' }, { label: 'Team', kind: 'name' }, { label: 'Tore', kind: 'result' }],
      rows: [['1', '#9', token, '2']],
    });
    expect(page.texts.map(t => t.str)).toContain(token);
  });
});

describe('@DR-059 Kürzel werden ausgeschrieben vorgelesen (Strukturbaum, PDFKit)', () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it('@DR-059 „#“, „G-R“ und „Zeit“ tragen den ausgeschriebenen Text an der TH-Zelle, auf dem Papier bleibt das Kürzel', async () => {
    vi.stubEnv('PDF_SURFACE', 'pdfkit');
    const { bytes, page } = await render(fairPlay());
    const root = await readStruct(bytes);
    const head = findAll(root, 'TH');
    expect(head).toHaveLength(7);
    expect(head.map(cell => cell.alt ?? cell.text?.trim())).toEqual(['Rang', 'Team', 'Gelb', 'Gelb-Rot', 'Zeitstrafe', 'Rot', 'Punkte']);
    expect(page.texts.map(t => t.str)).toEqual(expect.arrayContaining(['#', 'G-R', 'Zeit']));
    expect(await unmarkedOps(bytes)).toEqual([]);
  });
});
