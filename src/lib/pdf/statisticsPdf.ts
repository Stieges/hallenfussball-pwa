/**
 * Statistik-Bericht (@DR-065 bis @DR-072; @ET-053, @ET-054, @BM-058; Struktur @DR-058): die gewählten Kapitel in fester
 * Reihenfolge auf der Zeichenschicht, ohne autotable. Schrift Inter, Text schwarz (@DR-017), nur der Fußzeilen-Hinweis grau,
 * die Turnierfarbe als Akzent (@DR-069).
 * Die Datei trägt Titel und Sprache (@DR-060); Struktur: `H1` Turniername, `P` Berichtsname, je Kapitel `H2` und Inhalt.
 */
import { printColors } from '../../design-tokens/print';
import { printAccentDefault } from '../../design-tokens/print-sheet';
import type { FairPlayProfile } from '../../core/stats/fairPlayProfiles';
import { DEFAULT_FAIR_PLAY_PROFILE } from '../../core/stats/fairPlayProfiles';
import { defaultChapters, orderedChapters, type StatisticsChapter } from '../../core/statistics/chapters';
import type { PlacementRow } from '../../core/statistics/rankings';
import type { ScorerRow } from '../../core/standings/finalStandings/types';
import type { Tournament } from '../../types/tournament';
import type { EngineEventsById } from '../../utils/calculations';
import i18next from 'i18next';
import { appTranslator } from './appTranslator';
import { drawStatisticsPages, planStatisticsPages } from './render/statisticsFlow';
import { planBand, planRunHead } from './render/statisticsHead';
import type { PdfAccent } from './pdfOptions';
import { savePdf } from './savePdf';
import { buildChapter, type ChapterBlock } from './statisticsChapters';
import { buildStatisticsTexts, pageNotice } from './statisticsTexts';
import { openSurfaceWithFonts } from './surface/open';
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
  /** Turnierfarbe aus dem Logo (@DR-069); Vorgabe: das Grün der App. */
  accent?: PdfAccent;
  /** Fair-Play-Profil des Turniers: Punkte und Legende (@DR-071); Vorgabe: DFBnet. */
  fairPlayProfile?: FairPlayProfile;
  /** Gespeicherte Torschützenliste eines abgeschlossenen Turniers (@ET-045). */
  scorers?: ReadonlyArray<ScorerRow>;
}

export interface StatisticsPdf {
  bytes: Uint8Array;
  filename: string;
}

/** Baut den Bericht, ohne ihn zu speichern; `null`, wenn kein gewähltes Kapitel Inhalt hat (@DR-067). */
export async function buildStatisticsPdf(
  tournament: Tournament, engineEventsById?: EngineEventsById, options: StatisticsPdfOptions = {},
): Promise<StatisticsPdf | null> {
  const locale = options.locale ?? 'de';
  const translate = options.translate ?? appTranslator(locale);
  const texts = buildStatisticsTexts(translate);
  const kidsMode = tournament.hideScoresForPublic;
  const context = { tournament, events: engineEventsById, placement: options.placement ?? [], scorers: options.scorers, texts, translate, locale,
    fairPlayProfile: options.fairPlayProfile ?? DEFAULT_FAIR_PLAY_PROFILE };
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
  const accent = options.accent ?? printAccentDefault;
  const band = planBand(surface, tournament.title, texts.title, accent);
  const runHead = planRunHead(surface, tournament.title, texts.title);
  const [first = [], ...rest] = planStatisticsPages(surface, blocks, { top: band.bottom, continueTop: runHead.bottom, accent });
  drawStatisticsPages(surface, [[band.draw, ...first], ...rest], pageNotice(translate, kidsMode), texts.pageLabel, runHead.draw);
  return { bytes: await surface.finish(), filename: `${tournament.title.replace(/\s+/g, '_')}_${texts.fileSuffix}.pdf` };
}

/** Erzeugt den Bericht in der Sprache der App (@DR-022) und speichert ihn; `empty`, wenn es nichts zu zeigen gibt. */
export async function exportStatisticsToPDF(
  tournament: Tournament, engineEventsById?: EngineEventsById, language: string | undefined = i18next.language,
  options: Pick<StatisticsPdfOptions, 'chapters' | 'placement' | 'scorers' | 'accent' | 'fairPlayProfile'> = {},
): Promise<'saved' | 'empty'> {
  const pdf = await buildStatisticsPdf(tournament, engineEventsById, { ...options, locale: resolvePdfLocale(language) });
  if (pdf === null) {
    return 'empty';
  }
  savePdf(pdf.bytes, pdf.filename);
  return 'saved';
}
