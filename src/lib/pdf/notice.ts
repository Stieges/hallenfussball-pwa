/**
 * Aushang A4 hoch mit Zuschauer-QR (B-28 C7/C8, @BM-001, @BM-006, @BM-007, @BM-008, @BM-043, @ZM-060, @DR-010, @DR-022):
 * oben die Grafiken (nur wenn es welche gibt, eigene Zeile, G56), der Turniername (vollständig, höchstens zwei Zeilen,
 * bei Bedarf kleinere Schrift), direkt darunter der Aufruf, dann der Zuschauer-QR als Vektor (Kante mindestens 120 mm),
 * darunter die Schritte zum Scannen und zuletzt „Oder im Browser eintippen:“ mit der Adresse ohne `https://` in
 * mindestens 20 pt (G54, G55). Die Sprache ist allein `PdfInput.locale` (@DR-022, einsprachig). Nur Schwarz auf Papier,
 * kein Sponsor-Text, kein Stand. Nicht geteilt: kein Aushang, sondern die Fehlerart `notShared`.
 * Titel und Sprache der Datei wie beim Spielplan (@DR-039), der QR ist ein Link zur Zuschauer-Seite (@DR-038; T9, C-PDF-AUSHANG-METADATEN).
 * Struktur (Task 14, @DR-058, @DR-061): Grafiken und QR sind `Figure` mit Ersatztext, der Turniername `H1`, Aufruf, Schritte und Adresse je ein `P`;
 * der Link des QR trägt eine Beschreibung. Linien sind Artefakt.
 */
import { printColors, printUnit } from '../../design-tokens/print';
import { printNotice } from '../../design-tokens/print-notice';
import { qrModules, shortViewerAddress, viewerUrl } from '../qr/publicQr';
import { withViewChannel } from '../../utils/shareUtils';
import { noticePdfFilename } from './filename';
import { buildHints, hintNotes, type PdfHints } from './notes';
import { ascentMm, descentMm, pageGeometry } from './layout';
import { buildNoticeTexts, noticeShowsResults, type NoticeTexts } from './noticeTexts';
import { openDocument, renderContext, type PdfInput, type RenderContext } from './pdfInput';
import { drawLogo, usableLogo } from './render/headerGraphics';
import type { StructType } from './surface/types';
import { drawLinks } from './render/links';
import { drawQrSymbol, qrSide } from './render/qrCode';
import { documentTitle } from './model/scheduleModel';
import { drawStroke, rgbOf } from './render/writeLine';

/** Ergebnis: das fertige Dokument oder die Fehlerart. Nicht geteilt: kein Aushang (Hinweis im Dialog, C8). */
export type NoticeBuild =
  | { ok: true; bytes: Uint8Array; notes: string[]; hints: PdfHints; filename: string }
  | { ok: false; reason: 'notShared' };

/** Zeilenabstand einer Schrift in mm, `lineEm` als Vielfaches der Schrift. */
const advanceOf = (pt: number, lineEm: number = printNotice.lineEm): number => pt * lineEm * printUnit.mmPerPt;

/** Schreibt umbrochene Zeilen mittig um `cx`, Oberkante des Blocks bei `top`. Rückgabe: Unterkante der letzten Zeile. */
function centered(ctx: RenderContext, text: string, cx: number, width: number, top: number, pt: number, style: 'normal' | 'bold', type: StructType = 'P'): number {
  const { surface } = ctx;
  surface.setFont(ctx.font, style);
  surface.setFontSize(pt);
  const lines = surface.splitText(text, width);
  surface.tagged(type, {}, () => lines.forEach((line, i) => surface.text(line, cx, top + ascentMm(pt) + i * advanceOf(pt), { align: 'center' })));
  return top + ascentMm(pt) + (lines.length - 1) * advanceOf(pt) + descentMm(pt);
}

/** Turniername: größte Schrift, bei der er in höchstens zwei Zeilen passt; nie gekürzt (bleibt er darüber, gilt die kleinste). */
function titleFit(ctx: RenderContext, title: string, width: number): { lines: string[]; pt: number } {
  ctx.surface.setFont(ctx.font, 'bold');
  for (let pt: number = printNotice.titlePt; ; pt -= printNotice.titleStepPt) {
    ctx.surface.setFontSize(pt);
    const lines = ctx.surface.splitText(title, width);
    if (lines.length <= printNotice.titleMaxLines || pt - printNotice.titleStepPt < printNotice.titleMinPt) {
      return { lines, pt };
    }
  }
}

/**
 * Adresse zum Abtippen in `addressPt` (mindestens 20 pt, nie kleiner, G55). Was nicht in eine Zeile passt, bricht nach
 * einem „/“ oder „.“ um; jede Zeile bleibt in der Schrift und im Satzspiegel.
 */
function addressLines(ctx: RenderContext, address: string, width: number): string[] {
  ctx.surface.setFont(ctx.font, 'bold');
  ctx.surface.setFontSize(printNotice.addressPt);
  const parts = address.match(/[^/.]+[/.]?|[/.]/g) ?? [address];
  const lines: string[] = [];
  let line = '';
  for (const part of parts) {
    if (line !== '' && ctx.surface.textWidth(line + part) > width) {
      lines.push(line);
      line = part;
    } else {
      line += part;
    }
  }
  return line === '' ? lines : [...lines, line];
}

/** Die Schritte zum Scannen, mittig in der Breite. Rückgabe: Unterkante. */
function stepsBlock(ctx: RenderContext, texts: NoticeTexts, cx: number, width: number, top: number): number {
  let y = top;
  for (const step of texts.steps) {
    y = centered(ctx, step, cx, width, y, printNotice.stepPt, 'normal') + printNotice.stepGap;
  }
  return y;
}

/** Baut den Aushang, ohne ihn zu speichern. */
export async function buildNoticePdf(input: PdfInput): Promise<NoticeBuild> {
  const url = viewerUrl(input.tournament, input.viewerBaseUrl);
  if (url === null) {
    return { ok: false, reason: 'notShared' };
  }
  const title = input.schedule.tournament.title;
  const opened = await openDocument({ ...input, orientation: 'portrait' }, 'a4', { tagged: true });
  const ctx = renderContext(opened, pageGeometry('a4', 'portrait'));
  const { surface, geo, t } = ctx;
  const center = geo.left + geo.contentWidth / 2;
  const right = geo.left + geo.contentWidth;
  surface.setTextColor(printColors.ink);
  surface.setDrawColor(printColors.ink);

  // Hinweise vor dem Speichern: Grafik unbrauchbar, Zeichen, die als „?“ erscheinen (@DR-012, @DR-023)
  const logoLeft = await usableLogo(input.graphics.left);
  const logoRight = await usableLogo(input.graphics.right);
  const hints = buildHints({
    fields: [[t.tournamentTitle, title]],
    teamNames: [],
    mode: opened.mode,
    logoFailures: [...(input.graphics.left && !logoLeft ? (['left'] as const) : []), ...(input.graphics.right && !logoRight ? (['right'] as const) : [])],
  });
  const notes = hintNotes(hints, t);

  // Grafiken: eine Zeile oben, nur wenn es eine gibt (keine Lücke); links und rechts bündig
  let y = geo.top;
  if (logoLeft || logoRight) {
    const logoAlt = t.a11y.logoAlt(title);
    if (logoLeft) {
      const at = y;
      surface.tagged('Figure', { alt: logoAlt }, () => drawLogo(surface, logoLeft, geo.left, at));
    }
    if (logoRight) {
      const at = y;
      surface.tagged('Figure', { alt: logoAlt }, () => drawLogo(surface, logoRight, right - logoRight.w, at));
    }
    y += Math.max(logoLeft?.h ?? 0, logoRight?.h ?? 0) + printNotice.blockGap;
  }

  // Turniername, mittig, ganze Breite
  const fit = titleFit(ctx, title, geo.contentWidth);
  surface.setFont(ctx.font, 'bold');
  surface.setFontSize(fit.pt);
  const titleTop = y;
  surface.tagged('H1', {}, () => fit.lines.forEach((line, i) => surface.text(line, center, titleTop + ascentMm(fit.pt) + i * advanceOf(fit.pt, printNotice.titleLineEm), { align: 'center' })));
  y += ascentMm(fit.pt) + (fit.lines.length - 1) * advanceOf(fit.pt, printNotice.titleLineEm) + descentMm(fit.pt);

  // Akzentlinie unter dem Titel (@DR-041, @DR-017): nur die Linie trägt die Farbe, der Text bleibt schwarz
  const ruleY = y + printNotice.accentRule.gapAbove;
  drawStroke(surface, { x1: geo.left, x2: right, y: ruleY }, printNotice.accentRule.strokePt * printUnit.mmPerPt, rgbOf(input.accent.line));
  surface.setDrawColor(printColors.ink);
  y = ruleY;

  // Aufruf direkt unter dem Titel (G54), in der Sprache des Eingangs (@DR-022); Titel der Datei wie beim Spielplan (@DR-039)
  const notice = buildNoticeTexts(input.translate, noticeShowsResults(input.tournament));
  surface.setDocumentInfo({ title: documentTitle(title, notice.titleSuffix), lang: input.locale });
  y = centered(ctx, notice.call, center, geo.contentWidth, y + printNotice.callGap, printNotice.callPt, 'bold');

  // QR: Vektor, mittig; die Ruhezone ist Teil der Fläche und der Abstand zu Aufruf und Schritten
  // Der QR trägt den Kanal-Zusatz (@RZ-029); die Adresse zum Abtippen und der antippbare Link bleiben ohne
  const modules = qrModules(withViewChannel(url, 'q'));
  const side = qrSide(modules.length, printNotice.qrEdge);
  const qrTop = y;
  surface.tagged('Figure', { alt: t.a11y.qrAlt }, () => drawQrSymbol(surface, modules, printNotice.qrEdge, center - side / 2, qrTop));
  // Der QR ist antippbar und führt zur Zuschauer-Seite, wie beim Spielplan (@DR-038)
  drawLinks(surface, [{ url, x: center - side / 2, y, w: side, h: side }], () => t.a11y.linkDescription(shortViewerAddress(url)));
  y += side;

  // Schritte zum Scannen, zuletzt „Oder im Browser eintippen:“ mit der Adresse (führt zur selben Adresse wie der QR)
  y = stepsBlock(ctx, notice, center, geo.contentWidth, y) + printNotice.stepsToAddress;
  y = centered(ctx, notice.addressLabel, center, geo.contentWidth, y, printNotice.addressLabelPt, 'normal');
  // Die Adresse ist ein Absatz, auch wenn sie in mehreren Zeilen steht
  y = surface.tagged('P', {}, () => {
    let bottom = y;
    for (const line of addressLines(ctx, shortViewerAddress(url), geo.contentWidth)) {
      bottom = centered(ctx, line, center, geo.contentWidth, bottom, printNotice.addressPt, 'bold', 'Span');
    }
    return bottom;
  });

  return { ok: true, bytes: await surface.finish(), notes, hints, filename: noticePdfFilename(title, notice.titleSuffix) };
}
