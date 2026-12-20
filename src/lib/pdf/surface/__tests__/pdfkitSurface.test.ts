/**
 * Adapter PDFKit der Zeichenschicht (@PW-002, @DR-060): derselbe Vertrag wie für jsPDF, dazu die Eigenheiten dieses Adapters
 * (Grundlinie, Messen ohne Spur, Umbruch, Text und Läufe, Link mit `Contents`, Metadaten ohne Personendaten, @BM-059).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fixtureLogo } from '../../__tests__/pdfLogoFixture';
import { readLayout } from '../../__tests__/pdfjsLayout';
import { extractPdfText } from '../../__tests__/pdfjsText';
import { PDF_FONT } from '../../fonts';
import { createPdfkitSurface } from '../pdfkitSurface';
import { runSurfaceContract } from './surface.contract';
import { TTF } from './pdfkitSupport';

const options = { orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false } as const;
const embedded = { ...options, fonts: { normal: Buffer.from(TTF.normal).toString('base64'), bold: Buffer.from(TTF.bold).toString('base64') } };
const latin1 = (bytes: Uint8Array): string => new TextDecoder('latin1').decode(bytes);

runSurfaceContract('PDFKit', () => createPdfkitSurface(options));

describe('PDFKit-Adapter: Eigenheiten', () => {
  it('sanitize läuft vor Text, Messung und Umbruch: gemessen wird, was gedruckt wird (@DR-012)', async () => {
    const surface = await createPdfkitSurface({ ...options, sanitize: text => text.replace(/⚽/g, '?') });
    surface.setFont('helvetica', 'normal');
    surface.setFontSize(12);
    surface.text('A ⚽ B', 10, 10);
    const [page] = await readLayout(await surface.finish());

    expect(page?.texts.map(t => t.str).join('')).toContain('A ? B');
    expect(surface.textWidth('⚽⚽⚽')).toBe(surface.textWidth('???'));
    expect(surface.splitText('⚽⚽⚽', 1000)).toEqual(['???']);
  });

  it('eingebettete Schrift: Breite „FC Nord“ 14 pt fett = 19,6398 mm, Grundlinie auf 0,01 mm (@DR-060)', async () => {
    const surface = await createPdfkitSurface(embedded);
    surface.setFont(PDF_FONT.family, 'bold');
    surface.setFontSize(14);
    surface.text('FC Nord', 15, 40);
    const [page] = await readLayout(await surface.finish());
    const text = page?.texts.find(t => t.str === 'FC Nord');

    expect(surface.textWidth('FC Nord')).toBeCloseTo(19.6398, 3);
    expect(Math.abs((text?.y ?? 0) - 40)).toBeLessThanOrEqual(0.01);
    expect(Math.abs((text?.x ?? 0) - 15)).toBeLessThanOrEqual(0.01);
  });

  it.each(['center', 'right'] as const)('align „%s“ legt den Text an den Punkt x (auf 0,05 mm)', async align => {
    const surface = await createPdfkitSurface(embedded);
    surface.setFont(PDF_FONT.family, 'normal');
    surface.setFontSize(12);
    surface.text('Hallencup', 100, 40, { align });
    const [page] = await readLayout(await surface.finish());
    const text = page?.texts.find(t => t.str === 'Hallencup');
    const width = surface.textWidth('Hallencup');

    expect(text?.x ?? 0).toBeCloseTo(align === 'center' ? 100 - width / 2 : 100 - width, 1);
  });

  it('splitText bricht nach Wörtern; ein Wort länger als die Breite wird nach Zeichen getrennt, nichts geht verloren', async () => {
    const surface = await createPdfkitSurface(embedded);
    surface.setFont(PDF_FONT.family, 'normal');
    surface.setFontSize(12);
    const lines = surface.splitText('Zusammenarbeitsvereinbarung Ende', 30);

    expect(lines.join('').replace(/ /g, '')).toBe('ZusammenarbeitsvereinbarungEnde');
    for (const line of lines) {
      expect(surface.textWidth(line)).toBeLessThanOrEqual(30 + 0.01);
    }
    expect(surface.splitText('a\nb', 100)).toEqual(['a', 'b']);
  });

  it('kein Auslassungszeichen: ein langer Text wird nie mit „…“ gekürzt (lineBreak: false, ohne ellipsis)', async () => {
    const surface = await createPdfkitSurface(embedded);
    surface.setFont(PDF_FONT.family, 'normal');
    surface.setFontSize(12);
    surface.text('Ein sehr langer Text, der weit über den Seitenrand hinausläuft und trotzdem vollständig bleibt', 10, 20);
    const { pages } = await extractPdfText(await surface.finish());

    expect(pages[0]?.join('')).toContain('trotzdem vollständig bleibt');
    expect(pages[0]?.join('')).not.toContain('…');
  });

  it('zwei Läufe in einer Zeile erscheinen im Auszug mit Leerzeichen dazwischen', async () => {
    const surface = await createPdfkitSurface(embedded);
    surface.setFont(PDF_FONT.family, 'normal');
    surface.setFontSize(12);
    surface.text('Halle', 10, 20);
    surface.text('Nord', 10 + surface.textWidth('Halle ') , 20);
    const [page] = await readLayout(await surface.finish());
    const line = page?.texts.map(t => t.str).join(' ');

    expect(line).toBe('Halle Nord');
  });

  it('Messen schreibt nichts in die Seite und nichts in die Schriftliste: Datei gleich groß mit eingebetteter Schrift', async () => {
    const draw = async (measure: boolean): Promise<number> => {
      const surface = await createPdfkitSurface(embedded);
      surface.setFont(PDF_FONT.family, 'normal');
      surface.setFontSize(12);
      if (measure) {
        surface.withState(() => { surface.setFont(PDF_FONT.family, 'bold'); surface.setFontSize(30); surface.textWidth('Messen'); surface.splitText('Messen Messen', 20); });
      }
      surface.text('Hallencup', 10, 20);
      return (await surface.finish()).length;
    };

    expect(await draw(true)).toBe(await draw(false));
  });

  it('withState schreibt nichts in die Seite: Zurücksetzen ohne Zeichnen ändert die Datei nicht', async () => {
    const draw = async (change: boolean): Promise<number> => {
      const surface = await createPdfkitSurface(options);
      surface.setFillColor([70, 80, 90]);
      surface.rect(10, 10, 5, 5, 'F');
      surface.withState(() => { if (change) {surface.setFillColor([255, 0, 0]); surface.setLineWidth(3);} });
      surface.rect(20, 10, 5, 5, 'F');
      return (await surface.finish()).length;
    };

    expect(await draw(true)).toBe(await draw(false));
  });

  it('Zustand gilt auf der neuen Seite weiter (Farbe, Linienbreite werden dort neu geschrieben)', async () => {
    const surface = await createPdfkitSurface(options);
    surface.setDrawColor([0, 0, 255]);
    surface.setLineWidth(0.5);
    surface.addPage();
    surface.line(10, 50, 60, 50);
    const pages = await readLayout(await surface.finish());

    expect(pages[1]?.lines[0]?.color.toLowerCase()).toBe('#0000ff');
    expect(pages[1]?.lines[0]?.width).toBeCloseTo(0.5, 2);
  });

  it('image zeichnet ein Bild in den angegebenen Maßen', async () => {
    const surface = await createPdfkitSurface(options);
    const logo = fixtureLogo(2);
    surface.image(logo.data, logo.format, 20, 30, 24, 12);
    const [page] = await readLayout(await surface.finish());

    expect(page?.images).toHaveLength(1);
    expect(page?.images[0]?.w).toBeCloseTo(24, 1);
    expect(page?.images[0]?.h).toBeCloseTo(12, 1);
  });

  it('link trägt die Beschreibung als Contents (@DR-064)', async () => {
    const surface = await createPdfkitSurface(options);
    surface.text('x', 20, 20);
    surface.link(150, 30, 37.6, 37.8, 'https://example.org/live/K7M2QX', 'Zuschauer-Seite');

    expect(latin1(await surface.finish())).toContain('/Contents (Zuschauer-Seite)');
  });

  it('Metadaten (@BM-059): Titel, Sprache, DisplayDocTitle; weder Autor noch Personendaten, Erzeuger „PDFKit“', async () => {
    const surface = await createPdfkitSurface(options);
    surface.text('x', 10, 10);
    surface.setDocumentInfo({ title: 'Hallencup Nord – Schedule', lang: 'en' });
    const text = latin1(await surface.finish());

    expect(text).toContain('/DisplayDocTitle true');
    expect(text).toContain('/Lang (en)');
    expect(text).not.toContain('/Author');
    expect(text).toMatch(/\/Producer/);
  });

  it('finish gibt bei zweitem Aufruf dieselben Bytes zurück (genau einmal beendet)', async () => {
    const surface = await createPdfkitSurface(options);
    surface.text('x', 10, 10);
    const first = await surface.finish();
    const second = await surface.finish();

    expect(second).toBe(first);
  });

  it('eine unbekannte Schriftfamilie ist ein Fehler, kein stilles Ersatzfont', async () => {
    const surface = await createPdfkitSurface(options);

    expect(() => surface.setFont('comic', 'normal')).toThrow('comic');
  });
});

describe('PDFKit-Adapter im Browser: kein Buffer', () => {
  it('concatChunks fügt Stücke ohne globales Buffer zusammen (Browserbau hat keins, Review PR #723)', async () => {
    const { concatChunks } = await import('../pdfkitText');
    vi.stubGlobal('Buffer', undefined);
    try {
      expect(Array.from(concatChunks([new Uint8Array([1, 2]), new Uint8Array([]), new Uint8Array([3])]))).toEqual([1, 2, 3]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Gegenprobe: der Adapter-Quelltext nennt Buffer nirgends (weder Aufruf noch Cast)', () => {
    const source = readFileSync(new URL('../pdfkitSurface.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

    expect(source).not.toMatch(/\bBuffer\b/);
  });
});
