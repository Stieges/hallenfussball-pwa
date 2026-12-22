/**
 * Hilfen der Statistik-Tests (Task 16/17): Report bauen, Seiten lesen, Zeilen aus Textstücken zusammensetzen. Nur für Tests.
 */
import { printLimits, printPage } from '../../../design-tokens/print';
import { buildStatisticsPdf, type StatisticsPdf, type StatisticsPdfOptions } from '../statisticsPdf';
import type { PdfLocale } from '../translations';
import type { Tournament } from '../../../types/tournament';
import { readLayout, type LayoutPage, type LayoutText } from './pdfjsLayout';
import { translatorFor } from './pdfText';

/** Abstand, bis zu dem zwei Grundlinien dieselbe Zeile sind (mm). */
const SAME_LINE = 0.5;

export async function statisticsPdf(
  tournament: Tournament, locale: PdfLocale = 'de', options: Pick<StatisticsPdfOptions, 'chapters' | 'placement' | 'accent' | 'fairPlayProfile'> = {},
): Promise<{ build: StatisticsPdf; pages: LayoutPage[] }> {
  const build = await buildStatisticsPdf(tournament, undefined, { ...options, locale, translate: translatorFor(locale) });
  if (build === null) {
    throw new Error('Statistik-Bericht ist leer');
  }
  return { build, pages: await readLayout(build.bytes) };
}

/** Teile eines Wortes (zerlegter Umlaut) liegen enger als diese Strecke (mm); Zellen sind weiter auseinander (Innenabstand). */
const SAME_WORD = 1;

/** Zeilen einer Seite von oben nach unten; jede Zeile ist ihre Zellen von links nach rechts (Teile eines Worts zusammengesetzt). */
export function lineRows(page: LayoutPage): LayoutText[][] {
  const rows: LayoutText[][] = [];
  for (const text of page.texts.filter(t => t.str.trim() !== '').sort((a, b) => a.y - b.y)) {
    const row = rows.find(r => Math.abs((r[0]?.y ?? Infinity) - text.y) < SAME_LINE);
    if (row) {row.push(text);} else {rows.push([text]);}
  }
  return rows.map(row => row.sort((a, b) => a.x - b.x).reduce<LayoutText[]>((cells, text) => {
    const last = cells[cells.length - 1];
    if (last && text.x - (last.x + last.w) < SAME_WORD) {
      cells[cells.length - 1] = { ...last, str: last.str + text.str, w: text.x + text.w - last.x };
    } else {
      cells.push(text);
    }
    return cells;
  }, []));
}

/** Die Zeilen als Text je Zelle. */
export const cellTexts = (page: LayoutPage): string[][] => lineRows(page).map(row => row.map(t => t.str));

export const hexOf = (rgb: readonly number[]): string => `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`;

/** Farben im PDF sind auf drei Stellen gerundet; zwei Farben gelten als gleich, wenn jeder Kanal höchstens `grayTolerance` abweicht. */
export function sameColor(a: string | undefined, b: string): boolean {
  if (a === undefined) {return false;}
  const channels = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [channels(a), channels(b)];
  return x.every((v, i) => Math.abs(v - (y[i] ?? Infinity)) <= printLimits.grayTolerance);
}

/** Kapitelüberschriften (16 pt, linksbündig; der mittige Kopf der Folgeseiten zählt nicht) in Lesereihenfolge. */
export const headings = (pages: readonly LayoutPage[]): string[] => pages.flatMap(page => page.texts
  .filter(t => Math.round(t.size) === 16 && Math.abs(t.x - printPage.margin.left) < SAME_LINE).map(t => t.str));

/** Zweispaltige Listen (@DR-071): die Zeilen des Ausschnitts, erst die linke Hälfte, dann die rechte. */
export function columnRows(page: LayoutPage, fromY = 0, toY: number = page.height): string[][] {
  const half = (right: boolean): string[][] => cellTexts({
    ...page, texts: page.texts.filter(t => t.y > fromY && t.y < toY && (t.x >= page.width / 2) === right),
  });
  return [...half(false), ...half(true)];
}
