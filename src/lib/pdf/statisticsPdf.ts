/**
 * Statistik-Bericht (@DR-065 bis @DR-072; @ET-053, @ET-054, @BM-058; Struktur @DR-058): die gewählten Kapitel in fester
 * Reihenfolge auf der Zeichenschicht, ohne autotable. Schrift Inter, Text schwarz (@DR-017), nur der Fußzeilen-Hinweis grau.
 * Die Datei trägt Titel und Sprache (@DR-060); Struktur: `H1` Titel, `P` Turniername, je Kapitel `H2` und Inhalt.
 */
import { printColors, printPage } from '../../design-tokens/print';
import { printStatistics } from '../../design-tokens/print-statistics';
import { defaultChapters, orderedChapters, type StatisticsChapter } from '../../core/statistics/chapters';
import type { PlacementRow } from '../../core/statistics/rankings';
import type { Tournament } from '../../types/tournament';
import type { EngineEventsById } from '../../utils/calculations';
import i18next from 'i18next';
import { appTranslator } from './appTranslator';
import { drawStatisticsPages, drawTextBlock, planStatisticsPages, wrapText } from './render/statisticsFlow';
import { savePdf } from './savePdf';
import { buildChapter, type ChapterBlock } from './statisticsChapters';
import { buildStatisticsTexts, pageNotice } from './statisticsTexts';
import { openSurfaceWithFonts } from './surface/open';
import type { PdfSurface } from './surface/types';
import { resolvePdfLocale, type PdfLocale, type PdfTranslator } from './translations';

export { chapterHasContent } from './statisticsChapters';

export interface StatisticsPdfOptions {
  /** Sprache der Texte; Vorgabe: Deutsch. */
  locale?: PdfLocale;
  /** Übersetzer; Vorgabe: die App (i18next). Tests reichen die echte Ressource durch. */
  translate?: PdfTranslator;
  /** Gewählte Kapitel; Vorgabe: `defaultChapters`. */
  chapters?: readonly StatisticsChapter[];
  /** Gespeicherter Endstand; ohne ihn entfällt das Kapitel „Endplatzierung“. */
  placement?: ReadonlyArray<PlacementRow>;
}

export interface StatisticsPdf {
  bytes: Uint8Array;
  filename: string;
}

/** Titel und Turniername; Rückgabe: Oberkante des ersten Kapitels. */
function planHeader(surface: PdfSurface, title: string, name: string): { draw: () => void; top: number } {
  const center = surface.pageSize().width / 2;
  const titleLines = wrapText(surface, title, printStatistics.titlePt, true);
  const nameLines = wrapText(surface, name, printStatistics.subtitlePt, false);
  const nameBaseline = printStatistics.titleBaseline + titleLines.length * printStatistics.subtitleStep;
  return {
    draw: () => {
      drawTextBlock(surface, 'H1', titleLines, center, printStatistics.titleBaseline, { pt: printStatistics.titlePt, bold: true, center: true });
      drawTextBlock(surface, 'P', nameLines, center, nameBaseline, { pt: printStatistics.subtitlePt, bold: false, center: true });
    },
    top: nameBaseline + nameLines.length * printStatistics.subtitleGap,
  };
}

/** Baut den Bericht, ohne ihn zu speichern; `null`, wenn kein gewähltes Kapitel Inhalt hat (@DR-067). */
export async function buildStatisticsPdf(
  tournament: Tournament, engineEventsById?: EngineEventsById, options: StatisticsPdfOptions = {},
): Promise<StatisticsPdf | null> {
  const locale = options.locale ?? 'de';
  const translate = options.translate ?? appTranslator(locale);
  const texts = buildStatisticsTexts(translate);
  const kidsMode = tournament.hideScoresForPublic;
  const context = { tournament, events: engineEventsById, placement: options.placement ?? [], texts, translate, locale };
  const blocks = orderedChapters(options.chapters ?? defaultChapters(kidsMode))
    .map(chapter => buildChapter(chapter, context))
    .filter((block): block is ChapterBlock => block !== null);
  if (blocks.length === 0) {
    return null;
  }
  const { surface } = await openSurfaceWithFonts({ orientation: 'portrait', format: 'a4', tagged: true, strictTags: import.meta.env.MODE === 'test' });
  surface.setDrawColor(printColors.ink);
  surface.setTextColor(printColors.ink);
  surface.setDocumentInfo({ title: `${tournament.title} – ${texts.title}`, lang: locale });
  const header = planHeader(surface, texts.title, tournament.title);
  const [first = [], ...rest] = planStatisticsPages(surface, blocks, Math.max(header.top, printPage.margin.top));
  drawStatisticsPages(surface, [[header.draw, ...first], ...rest], pageNotice(translate, kidsMode), texts.pageLabel);
  return { bytes: await surface.finish(), filename: `${tournament.title.replace(/\s+/g, '_')}_${texts.fileSuffix}.pdf` };
}

/** Erzeugt den Bericht in der Sprache der App (@DR-022) und speichert ihn; `empty`, wenn es nichts zu zeigen gibt. */
export async function exportStatisticsToPDF(
  tournament: Tournament, engineEventsById?: EngineEventsById, language: string | undefined = i18next.language,
  options: Pick<StatisticsPdfOptions, 'chapters' | 'placement'> = {},
): Promise<'saved' | 'empty'> {
  const pdf = await buildStatisticsPdf(tournament, engineEventsById, { ...options, locale: resolvePdfLocale(language) });
  if (pdf === null) {
    return 'empty';
  }
  savePdf(pdf.bytes, pdf.filename);
  return 'saved';
}
