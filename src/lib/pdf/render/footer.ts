/**
 * Fußzeile (B-28 C3, a3-6; @DR-044, @BM-010, @ZP-052, @BM-023, @DR-001, @W1-031/032): auf jeder Seite eine Linie und feste Plätze.
 * Links oben „Live-Ergebnisse und aktuelle Zeiten:“ mit der Adresse als Link, darunter links „{Titel} · Stand …“ (der Titel bricht in
 * seiner Spalte um, nie gekürzt), rechts unten auf der letzten Zeile „Seite x von y“, auf jeder Seite an derselben Stelle. Mit
 * Häkchen steht der Ansprechpartner in einer eigenen Zeile („Ansprechpartner: Name · Telefon · E-Mail“), er bricht um und wird nie
 * gekürzt; ohne Häkchen gibt es keine Zeile und keine Lücke. Die Zahl der Zeilen hängt nicht von der Seite ab (gleiche Höhe überall)
 * und steht vor dem Satz fest (`countFooterLines`). Alle Zeilen liegen samt Unterlänge oberhalb des unteren Rands (`pageGeometry`).
 * Nur Zeichnen. Struktur (Task 13, @DR-058, @DR-061): die Fußzeile ist ein `Sect` mit `P` für Satz und Texte und `Link` für die Adresse; nur
 * Fußlinie und „Seite x von y“ sind Artefakt.
 */
import type { PdfSurface } from '../surface/types';
import { printColors, printMetrics, printStroke, printType } from '../../../design-tokens/print';
import { printSheetHead } from '../../../design-tokens/print-sheet';
import { ascentMm, descentMm, type PageGeometry } from '../layout';
import { fontOf } from '../fonts';
import { drawLinks, drawUnderline } from './links';

/** Inhalt der Fußzeile, fertig übersetzt. */
export interface FooterContent {
  title: string;
  /** „Stand 14.11. 15:07“ (mit Netzhinweis) oder die Abschlusszeile der Fassung Endstand. */
  stand: string;
  /** Trenner zwischen Titel und Stand („ · “). */
  join: string;
  /** Zeile „Ansprechpartner: …“; `undefined` = keine Zeile. */
  contact: string | undefined;
  /** „Seite x von y“ (`pdf.pageOf`). */
  pageLabel: (page: number, total: number) => string;
  /**
   * Adresse der Zuschauer-Seite in einer eigenen ersten Zeile, davor ein Satz (@DR-038): `address` ohne „https://“ ist
   * fett, unterstrichen und antippbar; fehlt es (nicht online geteilt), gibt es weder Zeile noch Link.
   */
  link?: { prefix: string; address: string; url: string; /** Beschreibung des Links für Vorlese-Programme (@DR-061). */ description?: string };
}

function setFooterFace(surface: PdfSurface): void {
  surface.setFont(fontOf(surface), 'normal');
  surface.setFontSize(printType.foot);
  surface.setTextColor(printColors.ink);
}

/** Breite der rechten Spalte „Seite x von y“ samt Abstand: die größte erwartete Seitenzahl bestimmt sie, damit sie überall gleich ist. */
function pageColumn(surface: PdfSurface, content: FooterContent): number {
  setFooterFace(surface);
  return surface.textWidth(content.pageLabel(printMetrics.footWorstPage, printMetrics.footWorstPage)) + printMetrics.footColumnGap;
}

/** Zeilen der linken Spalte: Titel · Stand und Ansprechpartner, umbrochen, nie gekürzt (der Umbruch folgt den Wörtern). */
function leftRows(surface: PdfSurface, content: FooterContent, width: number): { main: string[]; contact: string[] } {
  setFooterFace(surface);
  const wrap = (text: string): string[] => surface.splitText(text, width);
  return {
    main: wrap(`${content.title}${content.join}${content.stand}`),
    contact: content.contact === undefined ? [] : wrap(content.contact),
  };
}

/** Zahl der Zeilen der Fußzeile: Adresse (falls geteilt), Titel · Stand, Ansprechpartner; für jede Seite gleich. */
export function countFooterLines(surface: PdfSurface, content: FooterContent, width: number): number {
  const { main, contact } = leftRows(surface, content, width - pageColumn(surface, content));
  return (content.link === undefined ? 0 : 1) + main.length + contact.length;
}

/** Adresszeile: Satz normal, Adresse fett mit einer Unterstreichung und einer Link-Fläche über genau der Adresse. */
function drawLinkRow(surface: PdfSurface, link: NonNullable<FooterContent['link']>, left: number, y: number): void {
  const family = fontOf(surface);
  surface.setFont(family, 'normal');
  surface.setFontSize(printType.foot);
  surface.tagged('P', {}, () => surface.text(link.prefix, left, y));
  const x = left + surface.textWidth(`${link.prefix} `);
  surface.setFont(family, 'bold');
  const width = surface.textWidth(link.address);
  surface.tagged('Link', {}, () => {
    surface.text(link.address, x, y);
    drawUnderline(surface, { x1: x, x2: x + width, y: y + printSheetHead.underlineDrop });
    drawLinks(surface, [{ url: link.url, x, y: y - ascentMm(printType.foot), w: width, h: ascentMm(printType.foot) + descentMm(printType.foot) }], () => link.description ?? '');
  });
  surface.setFont(family, 'normal');
}

/**
 * Zeichnet Fußlinie und Fußzeile auf die aktuelle Seite (`page` von `total`). Nach dem Inhalt der Seite und vor dem Seitenwechsel
 * aufrufen: die Reihenfolge der Aufrufe bestimmt die Lesereihenfolge (@DR-039, @DR-058).
 */
export function drawFooter(surface: PdfSurface, geo: PageGeometry, content: FooterContent, page: number, total: number): void {
  const rows = leftRows(surface, content, geo.contentWidth - pageColumn(surface, content));
  const text = [...rows.main, ...rows.contact];
  const first = content.link === undefined ? 0 : 1;
  surface.setDrawColor(printColors.ink);
  surface.setLineWidth(printStroke.foot);
  surface.line(geo.left, geo.footRuleY, geo.left + geo.contentWidth, geo.footRuleY);
  surface.tagged('Sect', {}, () => {
    if (content.link) {
      drawLinkRow(surface, content.link, geo.left, geo.footerY);
    }
    setFooterFace(surface);
    surface.tagged('P', {}, () => text.forEach((row, index) => {
      surface.text(row, geo.left, geo.footerY + (index + first) * printMetrics.footAdvance);
    }));
  });
  // „Seite x von y“ auf der letzten Zeile, rechtsbündig, auf jeder Seite an derselben Stelle (@DR-044); Zierrat, nicht im Baum
  surface.artifact(() => surface.text(content.pageLabel(page, total), geo.left + geo.contentWidth, geo.footerY + (text.length + first - 1) * printMetrics.footAdvance, { align: 'right' }));
}
