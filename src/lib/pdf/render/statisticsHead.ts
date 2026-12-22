/**
 * Köpfe des Statistik-Berichts (@DR-069, Mockup B): getöntes Kopfband mit Akzentbalken auf Seite 1 (Turniername groß,
 * Berichtsname darunter), kleiner Kopf mittig auf den Folgeseiten, Kapitelüberschrift mit kurzem Akzentbalken.
 * Flächen und Linien sind Artefakt, der Folgeseiten-Kopf als Wiederholung ganz. Maße: `printStatistics`.
 */
import { printColors, printPage, printStroke, printUnit } from '../../../design-tokens/print';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { fontOf } from '../fonts';
import { ascentMm, descentMm } from '../layout';
import { centeredBaseline } from '../model/text';
import type { PdfAccent } from '../pdfOptions';
import type { PdfSurface } from '../surface/types';
import { statisticsContentWidth } from './statisticsTables';
import { clipToWidth } from './textFit';
import { rgbOf } from './writeLine';

const lineHeight = (pt: number, em: number = printStatistics.lineEm): number => pt * em * printUnit.mmPerPt;

/** Textzeilen in Schwarz als ein Element; `y` ist die Grundlinie der ersten Zeile. */
export function drawTextBlock(
  surface: PdfSurface, type: 'H1' | 'H2' | 'P', lines: readonly string[], x: number, y: number,
  style: { pt: number; bold: boolean; em?: number },
): void {
  surface.setFont(fontOf(surface), style.bold ? 'bold' : 'normal');
  surface.setFontSize(style.pt);
  surface.setTextColor(printColors.ink);
  surface.tagged(type, {}, () => lines.forEach((line, i) => surface.text(line, x, y + i * lineHeight(style.pt, style.em))));
}

export function wrapText(surface: PdfSurface, text: string, pt: number, bold: boolean, width: number = statisticsContentWidth(surface)): string[] {
  surface.setFont(fontOf(surface), bold ? 'bold' : 'normal');
  surface.setFontSize(pt);
  return surface.splitText(text, width);
}

/** Kopfband der ersten Seite; `bottom` ist die Oberkante des ersten Kapitels. */
export function planBand(surface: PdfSurface, name: string, subtitle: string, accent: PdfAccent): { draw: () => void; bottom: number } {
  const { bandPadTop, bandPadX, bandPadBottom, bandBar, bandGap, titlePt, titleLineEm, subtitlePt, subtitleLineEm } = printStatistics;
  const width = statisticsContentWidth(surface) - 2 * bandPadX;
  const names = wrapText(surface, name, titlePt, true, width);
  const subs = wrapText(surface, subtitle, subtitlePt, false, width);
  const nameStep = lineHeight(titlePt, titleLineEm);
  const subStep = lineHeight(subtitlePt, subtitleLineEm);
  const top = printPage.margin.top;
  const left = printPage.margin.left;
  const subTop = top + bandPadTop + names.length * nameStep;
  const barTop = subTop + subs.length * subStep + bandPadBottom;
  return {
    draw: () => {
      surface.artifact(() => {
        surface.setFillColor(rgbOf(accent.tint));
        surface.rect(left, top, statisticsContentWidth(surface), barTop - top, 'F');
        surface.setFillColor(rgbOf(accent.line));
        surface.rect(left, barTop, statisticsContentWidth(surface), bandBar, 'F');
      });
      drawTextBlock(surface, 'H1', names, left + bandPadX, centeredBaseline(top + bandPadTop + nameStep / 2, titlePt), { pt: titlePt, bold: true, em: titleLineEm });
      drawTextBlock(surface, 'P', subs, left + bandPadX, centeredBaseline(subTop + subStep / 2, subtitlePt), { pt: subtitlePt, bold: false, em: subtitleLineEm });
    },
    bottom: barTop + bandBar + bandGap,
  };
}

/** Kleiner Kopf der Folgeseiten: Höhe (`bottom` = Oberkante des Inhalts) und Zeichnen, alles Artefakt. */
export function planRunHead(surface: PdfSurface, name: string, subtitle: string): { draw: () => void; bottom: number } {
  const { runNamePt, runNameLineEm, runSubPt, runPadBottom, runGap } = printStatistics;
  const nameStep = lineHeight(runNamePt, runNameLineEm);
  const subStep = lineHeight(runSubPt);
  const top = printPage.margin.top;
  const rule = top + nameStep + subStep + runPadBottom;
  return {
    draw: () => surface.artifact(() => {
      const width = statisticsContentWidth(surface);
      const center = printPage.margin.left + width / 2;
      surface.setTextColor(printColors.ink);
      surface.setFont(fontOf(surface), 'bold');
      surface.setFontSize(runNamePt);
      surface.text(clipToWidth(surface, name, width), center, centeredBaseline(top + nameStep / 2, runNamePt), { align: 'center' });
      surface.setFont(fontOf(surface), 'normal');
      surface.setFontSize(runSubPt);
      surface.text(subtitle, center, centeredBaseline(top + nameStep + subStep / 2, runSubPt), { align: 'center' });
      surface.setDrawColor(printColors.ink);
      surface.setLineWidth(printStroke.shortHead);
      surface.line(printPage.margin.left, rule, printPage.margin.left + width, rule);
    }),
    bottom: rule + runGap,
  };
}

export interface Heading {
  height: number;
  draw: (top: number) => void;
}

/** Kapitelüberschrift (H2) mit kurzem Akzentbalken darunter. */
export function planHeading(surface: PdfSurface, text: string, accent: PdfAccent): Heading {
  const { sectionPt: pt, headingBarWidth, headingBarHeight, headingBarGap, sectionToTable } = printStatistics;
  const lines = wrapText(surface, text, pt, true);
  const first = ascentMm(pt);
  const barOffset = first + (lines.length - 1) * lineHeight(pt) + descentMm(pt) + headingBarGap;
  return {
    height: barOffset + headingBarHeight + sectionToTable,
    draw: top => {
      surface.artifact(() => {
        surface.setFillColor(rgbOf(accent.line));
        surface.rect(printPage.margin.left, top + barOffset, headingBarWidth, headingBarHeight, 'F');
      });
      drawTextBlock(surface, 'H2', lines, printPage.margin.left, top + first, { pt, bold: true });
    },
  };
}
