/**
 * Vertragstests der Zeichenschicht (Plan PDFKit-Umstieg, Task 3; @PW-002, @DR-064): dieselben Fälle laufen für jeden Adapter
 * (jsPDF jetzt, PDFKit ab Task 11). Alle Erwartungen stehen als Zahl im Test (mm, 0,01 genau) und werden am fertigen PDF
 * über pdfjs gemessen, nicht am Aufruf der Bibliothek.
 */
import { describe, expect, it } from 'vitest';
import { fontOf } from '../../fonts';
import { surfaceMeasure } from '../../model/measure';
import { readLayout, readMetadata } from '../../__tests__/pdfjsLayout';
import type { PdfSurface } from '../types';

const TOL = 0.01;

const URL = 'https://example.org/live/K7M2QX';
/** Umgebendes Rechteck der Formen: 12 × 8 mm bei (20, 30). */
const BOX = { x: 20, y: 30, w: 12, h: 8 };

/** `create` liefert je Test ein frisches Dokument im Format A4 hoch, Standardschrift. */
export function runSurfaceContract(name: string, create: () => Promise<PdfSurface>): void {
  describe(`Zeichenschicht-Vertrag (${name}) @PW-002`, () => {
    it('text an (10, 20) mm steht laut pdfjs auf dieser Grundlinie, auf 0,01 mm genau', async () => {
      const surface = await create();
      surface.setFont('helvetica', 'normal');
      surface.setFontSize(12);
      surface.text('Mini', 10, 20);
      const [page] = await readLayout(await surface.finish());
      const text = page?.texts.find(t => t.str === 'Mini');

      expect(text, 'Text gefunden').toBeDefined();
      expect(Math.abs((text?.x ?? 0) - 10)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((text?.y ?? 0) - 20)).toBeLessThanOrEqual(TOL);
      expect(text?.size).toBeCloseTo(12, 2);
    });

    it('charSpace ist mm je Zeichen: der Text wird um n · charSpace breiter (n − 1 Lücken), die Ausrichtung rechnet ohne die Sperrung (wie bisher, @DR-064)', async () => {
      const surface = await create();
      surface.setFont('helvetica', 'normal');
      surface.setFontSize(10);
      surface.text('Hallencup', 20, 20);
      surface.text('Hallencup', 20, 30, { charSpace: 0.5 });
      surface.text('Hallencup', 100, 40, { align: 'right', charSpace: 0.5 });
      const [page] = await readLayout(await surface.finish());
      const [plain, spaced, right] = page?.texts ?? [];

      expect((spaced?.w ?? 0) - (plain?.w ?? 0)).toBeCloseTo(8 * 0.5, 1);
      // Ausrichtung am Punkt: Breite des Textes ohne Sperrung (Verhalten von jsPDF, das Layout der Kopfzeilen hängt daran)
      expect(Math.abs((right?.x ?? 0) - (100 - surface.textWidth('Hallencup')))).toBeLessThanOrEqual(TOL);
    });

    it('textWidth ist positiv und wächst mit der Schriftgröße', async () => {
      const surface = await create();
      surface.setFont('helvetica', 'normal');
      surface.setFontSize(10);
      const small = surface.textWidth('Hallencup');
      surface.setFontSize(20);
      const big = surface.textWidth('Hallencup');

      expect(small).toBeGreaterThan(0);
      expect(big).toBeCloseTo(small * 2, 3);
      expect(surface.textWidth('')).toBe(0);
    });

    it('splitText bricht keine Zeile über die Breite und verliert keinen Text', async () => {
      const surface = await create();
      surface.setFont('helvetica', 'normal');
      surface.setFontSize(12);
      const text = 'Dies ist ein langer Satz der in mehrere Zeilen umbrochen werden muss';
      const lines = surface.splitText(text, 40);

      expect(lines.length).toBeGreaterThan(1);
      for (const line of lines) {
        expect(surface.textWidth(line)).toBeLessThanOrEqual(40 + TOL);
      }
      expect(lines.join(' ')).toBe(text);
    });

    it.each([
      ['rect', (s: PdfSurface) => s.rect(20, 30, 12, 8, 'F'), BOX],
      ['roundedRect', (s: PdfSurface) => s.roundedRect(20, 30, 12, 8, 2, 'F'), BOX],
      ['circle', (s: PdfSurface) => s.circle(26, 34, 4, 'F'), { x: 22, y: 30, w: 8, h: 8 }],
      ['triangle', (s: PdfSurface) => s.triangle(20, 38, 32, 38, 26, 30, 'F'), BOX],
    ] as const)('%s mit „F“ erzeugt eine gefüllte Fläche in der Füllfarbe', async (_form, draw, box) => {
      const surface = await create();
      surface.setFillColor([255, 0, 0]);
      draw(surface);
      const [page] = await readLayout(await surface.finish());
      const filled = page?.rects.filter(r => r.fill?.toLowerCase() === '#ff0000') ?? [];

      expect(filled).toHaveLength(1);
      expect(Math.abs((filled[0]?.x ?? 0) - box.x)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((filled[0]?.y ?? 0) - box.y)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((filled[0]?.w ?? 0) - box.w)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((filled[0]?.h ?? 0) - box.h)).toBeLessThanOrEqual(TOL);
    });

    it('line zeichnet einen Strich der Linienbreite in der Strichfarbe', async () => {
      const surface = await create();
      surface.setDrawColor([0, 0, 255]);
      surface.setLineWidth(0.5);
      surface.line(10, 50, 60, 50);
      const [page] = await readLayout(await surface.finish());
      const [line] = page?.lines ?? [];

      expect(page?.lines).toHaveLength(1);
      expect(line?.color.toLowerCase()).toBe('#0000ff');
      expect(Math.abs((line?.width ?? 0) - 0.5)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((line?.x2 ?? 0) - (line?.x1 ?? 0) - 50)).toBeLessThanOrEqual(TOL);
    });

    it('link erzeugt eine Annotation mit Adresse auf der Fläche', async () => {
      const surface = await create();
      surface.text('x', 20, 20);
      surface.link(150, 30, 37.6, 37.8, URL, 'Zuschauer-Seite');
      const [page] = await readLayout(await surface.finish());
      const [link] = page?.links ?? [];

      expect(page?.links).toHaveLength(1);
      expect(link?.url).toBe(URL);
      expect(Math.abs((link?.x ?? 0) - 150)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((link?.y ?? 0) - 30)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((link?.w ?? 0) - 37.6)).toBeLessThanOrEqual(TOL);
      expect(Math.abs((link?.h ?? 0) - 37.8)).toBeLessThanOrEqual(TOL);
    });

    it('Seiten: addPage, pageCount, currentPage; Inhalt landet auf der Seite, die gerade offen ist', async () => {
      const surface = await create();
      expect(surface.pageCount()).toBe(1);
      expect(surface.currentPage()).toBe(1);
      surface.text('eins', 10, 10);
      surface.addPage();
      expect(surface.pageCount()).toBe(2);
      expect(surface.currentPage()).toBe(2);
      surface.text('zwei', 10, 10);
      const pages = await readLayout(await surface.finish());

      expect(pages.map(p => p.texts.map(t => t.str))).toEqual([['eins'], ['zwei']]);
    });

    it('Fußzeile je Seite: Inhalt, Fußzeile nahe der Unterkante, dann addPage – keine zusätzliche Seite, Fußzeile auf der eigenen Seite (@DR-039)', async () => {
      const surface = await create();
      surface.setFont('helvetica', 'normal');
      surface.setFontSize(9);
      for (const nr of [1, 2, 3]) {
        surface.text(`Inhalt ${nr}`, 10, 20);
        surface.text(`Seite ${nr} von 3`, 105, 290, { align: 'center' });
        if (nr < 3) {surface.addPage();}
      }
      const pages = await readLayout(await surface.finish());

      expect(pages.map(p => p.texts.map(t => t.str))).toEqual([['Inhalt 1', 'Seite 1 von 3'], ['Inhalt 2', 'Seite 2 von 3'], ['Inhalt 3', 'Seite 3 von 3']]);
    });

    it('pageSize liefert A4 hoch in mm', async () => {
      const { width, height } = (await create()).pageSize();

      expect(width).toBeCloseTo(210, 1);
      expect(height).toBeCloseTo(297, 1);
    });

    it('withState stellt Schrift, Größe, Farben und Linienbreite wieder her und gibt das Ergebnis zurück', async () => {
      const surface = await create();
      surface.setFont('helvetica', 'normal');
      surface.setFontSize(10);
      surface.setTextColor([10, 20, 30]);
      surface.setDrawColor([40, 50, 60]);
      surface.setFillColor([70, 80, 90]);
      surface.setLineWidth(0.3);
      const before = surface.textWidth('Hallencup');

      const result = surface.withState(() => {
        surface.setFont('helvetica', 'bold');
        surface.setFontSize(30);
        surface.setTextColor([255, 0, 0]);
        surface.setDrawColor([255, 0, 0]);
        surface.setFillColor([255, 0, 0]);
        surface.setLineWidth(2);
        return 42;
      });
      expect(result).toBe(42);
      expect(surface.textWidth('Hallencup')).toBeCloseTo(before, 6);

      // Farben und Linienbreite sind wieder die alten: jedes Zeichnen nach `withState` gleicht dem Zeichnen mit frisch gesetzter Farbe
      surface.rect(10, 10, 10, 10, 'F');
      surface.line(10, 30, 50, 30);
      surface.text('Hallencup', 10, 50);
      surface.setFillColor([70, 80, 90]);
      surface.setDrawColor([40, 50, 60]);
      surface.setTextColor([10, 20, 30]);
      surface.setLineWidth(0.3);
      surface.rect(30, 10, 10, 10, 'F');
      surface.line(10, 40, 50, 40);
      surface.text('Hallencup', 10, 60);
      const [page] = await readLayout(await surface.finish());

      expect(page?.rects[0]?.fill).toBe(page?.rects[1]?.fill);
      expect(page?.rects[0]?.fill?.toLowerCase()).not.toBe('#ff0000');
      expect(page?.lines[0]?.color).toBe(page?.lines[1]?.color);
      expect(page?.lines[0]?.color.toLowerCase()).not.toBe('#ff0000');
      expect(Math.abs((page?.lines[0]?.width ?? 0) - (page?.lines[1]?.width ?? 9))).toBeLessThanOrEqual(TOL);
      expect(Math.abs((page?.lines[0]?.width ?? 0) - 0.3)).toBeLessThanOrEqual(TOL);
      expect(page?.textColors[0]).toBe(page?.textColors[1]);
      expect(page?.textColors[0]?.toLowerCase()).not.toBe('#ff0000');
    });

    it('Messen (surfaceMeasure) erzeugt keine Befehle in der Seite: Datei gleich groß wie ohne Messen', async () => {
      const draw = async (measure: boolean): Promise<number> => {
        const surface = await create();
        surface.setFont('helvetica', 'normal');
        surface.setFontSize(12);
        if (measure) {
          const measurer = surfaceMeasure(surface, fontOf(surface));
          measurer.width('Hallencup', 14, 'bold');
          measurer.width('Live-Ergebnisse', 9, 'normal');
        }
        surface.text('Hallencup', 10, 20);
        return (await surface.finish()).length;
      };

      expect(await draw(true)).toBe(await draw(false));
    });

    it('withState stellt auch nach einem Fehler in `fn` wieder her', async () => {
      const surface = await create();
      surface.setFontSize(10);
      const before = surface.textWidth('Hallencup');
      expect(() => surface.withState(() => { surface.setFontSize(40); throw new Error('boom'); })).toThrow('boom');

      expect(surface.textWidth('Hallencup')).toBeCloseTo(before, 6);
    });

    it('tagged und artifact rufen `draw` genau einmal auf und geben dessen Ergebnis zurück', async () => {
      const surface = await create();
      let calls = 0;
      const tagged = surface.tagged('P', { lang: 'de' }, () => { calls += 1; return 'a'; });
      const artifact = surface.artifact(() => { calls += 1; return 'b'; });

      expect([tagged, artifact, calls]).toEqual(['a', 'b', 2]);
    });

    it('setDocumentInfo: Titel und Sprache stehen in der Datei', async () => {
      const surface = await create();
      surface.text('x', 10, 10);
      surface.setDocumentInfo({ title: 'Hallencup Nord – Schedule', lang: 'en' });
      const meta = await readMetadata(await surface.finish());

      expect(meta).toEqual({ title: 'Hallencup Nord – Schedule', lang: 'en' });
    });

    it('finish beginnt mit %PDF- und lässt sich mit pdfjs öffnen', async () => {
      const surface = await create();
      surface.text('x', 10, 10);
      const bytes = await surface.finish();

      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
      expect(await readLayout(bytes)).toHaveLength(1);
    });
  });
}
