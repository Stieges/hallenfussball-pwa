/**
 * Statistik-Report (Plan PDFKit-Umstieg, Task 16/17; @ET-053 Punkte je Karte, @ET-054 Fair-Play-Rangfolge, @PW-001 eine Zeichenschicht,
 * @DR-058-Muster Struktur): Torschützenliste und Fair-Play-Tabelle auf der Zeichenschicht, ohne autotable. Aufbau wie vorher (Titel,
 * Turniername, zwei Abschnitte), Schrift Inter, Text schwarz. Die Datei trägt Titel und Sprache; Struktur: `H1` Titel, `P` Turniername,
 * je Abschnitt `H2` und `Table` (oder `P` bei leerer Liste). Der Export bleibt deutsch wie bisher; die Sprache ist ein Parameter (englische Beispiele).
 */
import { printColors, printPage, printUnit } from '../../design-tokens/print';
import { printStatistics } from '../../design-tokens/print-statistics';
import type { Tournament } from '../../types/tournament';
import { calculateFairPlay, calculateScorers, type EngineEventsById } from '../../utils/calculations';
import i18next from 'i18next';
import { appTranslator } from './appTranslator';
import { fontOf } from './fonts';
import { drawStatisticsTable, type StatColumn } from './render/statisticsTables';
import { buildStatisticsTexts } from './statisticsTexts';
import { savePdf } from './savePdf';
import { openSurfaceWithFonts } from './surface/open';
import type { PdfSurface } from './surface/types';
import { resolvePdfLocale, type PdfLocale, type PdfTranslator } from './translations';

export interface StatisticsPdfOptions {
  /** Sprache der Texte; Vorgabe: Deutsch (der Export war immer deutsch). */
  locale?: PdfLocale;
  /** Übersetzer; Vorgabe: die App (i18next). Tests reichen die echte Ressource durch. */
  translate?: PdfTranslator;
}

export interface StatisticsPdf {
  bytes: Uint8Array;
  filename: string;
}

const lineStep = (pt: number): number => pt * printStatistics.lineEm * printUnit.mmPerPt;

function columnsOf(labels: string[], widths: readonly number[], cards: ReadonlyArray<StatColumn['card']>): StatColumn[] {
  return labels.map((label, i) => ({ label, width: widths[i] ?? 0, ...(cards[i] ? { card: cards[i] } : {}) }));
}

/** Eine Zeile Text (oder mehrere, wenn sie nicht passt) als ein Element; Rückgabe: Grundlinie der letzten Zeile. */
function drawLines(surface: PdfSurface, type: 'H1' | 'H2' | 'P', text: string, x: number, y: number, width: number, pt: number, weight: 'normal' | 'bold', align: 'left' | 'center'): number {
  surface.setFont(fontOf(surface), weight);
  surface.setFontSize(pt);
  surface.setTextColor(printColors.ink);
  const lines = surface.splitText(text, width);
  surface.tagged(type, {}, () => lines.forEach((line, i) => surface.text(line, x, y + i * lineStep(pt), align === 'left' ? undefined : { align })));
  return y + (lines.length - 1) * lineStep(pt);
}

/** Baut den Report, ohne ihn zu speichern. */
export async function buildStatisticsPdf(tournament: Tournament, engineEventsById?: EngineEventsById, options: StatisticsPdfOptions = {}): Promise<StatisticsPdf> {
  const locale = options.locale ?? 'de';
  const t = buildStatisticsTexts(options.translate ?? appTranslator(locale));
  const { surface } = await openSurfaceWithFonts({ orientation: 'portrait', format: 'a4', tagged: true, strictTags: import.meta.env.MODE === 'test' });
  const { width } = surface.pageSize();
  const left = printPage.margin.left;
  const content = width - left - printPage.margin.right;
  surface.setDrawColor(printColors.ink);
  surface.setDocumentInfo({ title: `${tournament.title} – ${t.title}`, lang: locale });

  let y = drawLines(surface, 'H1', t.title, width / 2, printStatistics.titleBaseline, content, printStatistics.titlePt, 'bold', 'center') + printStatistics.subtitleStep;
  y = drawLines(surface, 'P', tournament.title, width / 2, y, content, printStatistics.subtitlePt, 'normal', 'center') + printStatistics.sectionGap;

  // 1. Torschützenliste
  const scorers = calculateScorers(tournament, engineEventsById);
  y = drawLines(surface, 'H2', t.scorersTitle, left, y, content, printStatistics.sectionPt, 'bold', 'left') + printStatistics.sectionToTable;
  if (scorers.length > 0) {
    const columns = columnsOf(t.scorerHead, printStatistics.scorerColumns, []);
    y = drawStatisticsTable(surface, { columns, rows: scorers.map((s, i) => [String(i + 1), s.playerName, s.teamName, String(s.goals), String(s.assists)]) }, y) + printStatistics.sectionGap;
  } else {
    y = drawLines(surface, 'P', t.scorersEmpty, left, y, content, printStatistics.tablePt, 'normal', 'left') + printStatistics.emptyAfter;
  }

  // 2. Fair-Play-Tabelle (F3b1: keine festen Punktwerte im Kopf, sie hängen vom Profil ab)
  if (y > printStatistics.sectionBreakY) {
    surface.addPage();
    y = printStatistics.titleBaseline;
  }
  y = drawLines(surface, 'H2', t.fairPlayTitle, left, y, content, printStatistics.sectionPt, 'bold', 'left') + printStatistics.sectionToTable;
  const fairPlay = calculateFairPlay(tournament, engineEventsById);
  drawStatisticsTable(surface, {
    columns: columnsOf(t.fairPlayHead, printStatistics.fairPlayColumns, [undefined, undefined, undefined, 'yellow', 'yellowRed', undefined, 'red']),
    rows: fairPlay.map((f, i) => [String(i + 1), f.teamName, String(f.points), String(f.yellowCards), String(f.yellowRedCards), String(f.timePenalties), String(f.redCards)]),
  }, y);

  return { bytes: await surface.finish(), filename: `${tournament.title.replace(/\s+/g, '_')}_${t.fileSuffix}.pdf` };
}

/** Erzeugt den Report in der Sprache der App (@DR-022, Vorgabe: `i18next.language`) und speichert ihn als Datei. */
export async function exportStatisticsToPDF(tournament: Tournament, engineEventsById?: EngineEventsById, language: string | undefined = i18next.language): Promise<void> {
  const { bytes, filename } = await buildStatisticsPdf(tournament, engineEventsById, { locale: resolvePdfLocale(language) });
  savePdf(bytes, filename);
}
