/**
 * @DR-071: jede Überschrift steht ganz in ihrer Spalte, in einer Zeile, zwischen den Trennlinien – auf Deutsch und Englisch,
 * bei halber Breite (zweispaltige Listen) und voller Breite. Unter beiden Zeichenschichten.
 */
import { describe, expect, it } from 'vitest';
import { nikolausturnier } from '../../../core/statistics/__tests__/nikolausturnier';
import { STATISTICS_CHAPTERS } from '../../../core/statistics/chapters';
import { DEFAULT_FAIR_PLAY_PROFILE } from '../../../core/stats/fairPlayProfiles';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import { measureStatisticsTable, statisticsContentWidth, type StatTable } from '../render/statisticsTables';
import { buildChapter } from '../statisticsChapters';
import { buildStatisticsTexts } from '../statisticsTexts';
import { openSurfaceWithFonts } from '../surface/open';
import type { PdfSurface } from '../surface/types';
import { translatorFor } from './pdfText';

const open = async (): Promise<PdfSurface> =>
  (await openSurfaceWithFonts({ orientation: 'portrait', format: 'a4', tagged: true, strictTags: true })).surface;

function expectHeadFits(surface: PdfSurface, table: StatTable, total: number): void {
  const { widths, headLines } = measureStatisticsTable(surface, table, total);
  surface.setFont(fontOf(surface), 'bold');
  surface.setFontSize(printStatistics.tablePt);
  table.columns.forEach((column, i) => {
    if (column.kind === 'name' || column.kind === 'text') { return; }
    expect(headLines[i], column.label).toEqual([column.label]);
    expect(surface.textWidth(column.label) + 2 * printStatistics.figurePadding, column.label).toBeLessThanOrEqual(widths[i] ?? 0);
  });
}

describe('@DR-071 der Kopf passt in seine Spalte', () => {
  it('@DR-071 eine zu schmale feste Breite wächst bis zur Überschrift', async () => {
    const surface = await open();
    expectHeadFits(surface, {
      columns: [{ label: 'Spielerinnen', kind: 'rank', width: 5 }, { label: 'Team', kind: 'name' }, { label: 'Goals scored', kind: 'result', width: 5 }],
      rows: [['#9', 'FC Nord', '2']],
    }, 90);
  });

  it.each(['de', 'en'] as const)('@DR-071 alle Kapitel, Sprache %s', async locale => {
    const surface = await open();
    const translate = translatorFor(locale);
    const context = {
      tournament: nikolausturnier(), events: undefined, placement: [{ place: 1, teamName: 'FC Nord' }],
      texts: buildStatisticsTexts(translate), translate, locale, fairPlayProfile: DEFAULT_FAIR_PLAY_PROFILE,
    };
    const tables = STATISTICS_CHAPTERS.flatMap(chapter => {
      const block = buildChapter(chapter, context);
      return block?.body.kind === 'table' ? [block.body.table] : [];
    });
    expect(tables).toHaveLength(6);
    for (const table of tables) {
      const full = statisticsContentWidth(surface);
      expectHeadFits(surface, table, table.twoColumn === true ? (full - printStatistics.columnGap) / 2 : full);
    }
  });
});
