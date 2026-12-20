/**
 * Grundbausteine der Zeichenschicht (T7a): Textstücke, Flächen und Gruppenzeichen des Seitenmodells 1:1 in jsPDF-Aufrufe
 * umsetzen. Nichts davon rechnet eine Position; alle Maße kommen aus `model/*`. Text ist immer schwarz (@DR-001), Akzent
 * und heller Ton stehen nur auf Linien und Flächen.
 */
import type { PdfSurface, StructAttrs, StructType } from '../surface/types';
import { printColors } from '../../../design-tokens/print';
import { printGroupMark, printZebra } from '../../../design-tokens/print-sheet';
import { fontOf } from '../fonts';
import type { Fill, GroupMark, TextRun } from '../model/types';
import type { PdfAccent } from '../pdfOptions';
import { drawUnderline } from './links';
import { rgbOf } from './writeLine';

/**
 * Zeichnet Textstücke in der Reihenfolge der Liste (Lesereihenfolge, @DR-039); schwarz und aufrecht. `decorative` nennt Stücke, die
 * nur Zierrat sind (Doppelpunkt der Schreiblinien): sie stehen als Artefakt, nicht im Strukturbaum (@DR-058, @DR-059).
 */
export function drawRuns(surface: PdfSurface, runs: readonly TextRun[], decorative?: (run: TextRun) => boolean): void {
  const family = fontOf(surface);
  surface.setTextColor(printColors.ink);
  for (const run of runs) {
    const draw = (): void => {
      surface.setFont(family, run.weight);
      surface.setFontSize(run.pt);
      const options = { ...(run.align === 'left' ? {} : { align: run.align }), ...(run.charSpace === undefined ? {} : { charSpace: run.charSpace }) };
      surface.text(run.text, run.x, run.y, Object.keys(options).length === 0 ? undefined : options);
      if (run.underline) {
        drawUnderline(surface, run.underline);
      }
    };
    if (decorative?.(run)) {
      surface.artifact(draw);
    } else {
      draw();
    }
  }
}

/** Textstücke als ein Strukturelement (Überschrift, Absatz, Zelle); ohne Stücke entsteht kein leeres Element. */
export function drawTagged(surface: PdfSurface, type: StructType, runs: readonly TextRun[], attrs: StructAttrs = {}, decorative?: (run: TextRun) => boolean): void {
  if (runs.length === 0) {
    return;
  }
  surface.tagged(type, attrs, () => drawRuns(surface, runs, decorative));
}

/** Eine Tabellenzelle: das Element steht auch ohne Textstücke, damit jede Zeile gleich viele Zellen hat (@DR-059). */
export function drawCell(surface: PdfSurface, type: 'TH' | 'TD', runs: readonly TextRun[], attrs: StructAttrs = {}, decorative?: (run: TextRun) => boolean): void {
  surface.tagged(type, attrs, () => drawRuns(surface, runs, decorative));
}

/** Ein Doppelpunkt allein ist Zierrat zwischen Schreiblinien (kein Ergebnis). */
export const isColon = (run: TextRun): boolean => run.text === ':';

/** Helle Fläche im Ton des Akzents; die Eckdaten mit gerundeten Ecken (@DR-031). */
export function drawFill(surface: PdfSurface, fill: Fill, accent: PdfAccent): void {
  surface.setFillColor(rgbOf(accent.tint));
  if (fill.kind === 'facts') {
    surface.roundedRect(fill.x, fill.y, fill.w, fill.h, printZebra.factsRadius, 'F');
  } else {
    surface.rect(fill.x, fill.y, fill.w, fill.h, 'F');
  }
}

/** Rahmen des Gruppenzeichens: Gruppe A eckig, B rund, in Akzent; den Buchstaben (schwarz, @DR-001) zeichnet die Zeile mit ihren Texten. */
export function drawGroupMark(surface: PdfSurface, mark: GroupMark, accent: PdfAccent): void {
  surface.setDrawColor(rgbOf(accent.line));
  surface.setLineWidth(printGroupMark.stroke);
  const { x, y, w, h } = mark.frame;
  if (mark.shape === 'circle') {
    surface.circle(x + w / 2, y + h / 2, w / 2, 'S');
  } else {
    surface.rect(x, y, w, h, 'S');
  }
}
