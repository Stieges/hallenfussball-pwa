/**
 * `openSurface` (@PW-002, @PW-004): ohne `PDF_SURFACE` gilt jsPDF; der Schalter wird bei jedem Aufruf gelesen; die Adapter-Module
 * sind nur per `import()` erreichbar (kein statischer Import, sonst zöge schon das Öffnen der App die PDF-Bibliothek mit).
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { printable } from '../../printable';
import { extractPdfText } from '../../__tests__/pdfjsText';
import { fontModeOf, loadPdfFonts } from '../../fonts';
import { openSurface } from '../open';
import { createJspdfSurface } from '../jspdfSurface';

const base = { orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false } as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Der Erzeuger im fertigen PDF: jsPDF schreibt „/Producer (jsPDF …)“, PDFKit „PDFKit“ – so erkennt der Test den Adapter an der Datei. */
async function producerOf(surface: { text: (t: string, x: number, y: number) => void; finish: () => Promise<Uint8Array> }): Promise<string> {
  surface.text('x', 10, 10);
  return new TextDecoder('latin1').decode(await surface.finish());
}

describe('openSurface (@PW-002, @PW-004)', () => {
  it('ohne PDF_SURFACE gilt jsPDF (Erzeuger in der Datei), Schrift im Rückfall ohne Schriftdaten', async () => {
    // „ohne Schalter“ auch dann, wenn der Lauf selbst mit PDF_SURFACE=pdfkit gestartet wurde (`npm run test:pdf:pdfkit`)
    vi.stubEnv('PDF_SURFACE', '');
    const { surface, mode } = await openSurface(base);

    expect(await producerOf(surface)).toContain('/Producer (jsPDF');
    expect(mode.fallback).toBe(true);
  });

  it('PDF_SURFACE=jspdf gilt wie ohne Angabe', async () => {
    vi.stubEnv('PDF_SURFACE', 'jspdf');

    expect(await producerOf((await openSurface(base)).surface)).toContain('/Producer (jsPDF');
  });

  it('PDF_SURFACE=pdfkit wählt den PDFKit-Adapter (@DR-060): die Datei trägt PDFKit als Erzeuger, nicht jsPDF', async () => {
    vi.stubEnv('PDF_SURFACE', 'pdfkit');
    const text = await producerOf((await openSurface(base)).surface);

    expect(text).not.toContain('jsPDF');
    expect(text).toContain('PDFKit');
  });

  it('der Schalter wird bei jedem Aufruf gelesen, nicht beim Laden des Moduls', async () => {
    await openSurface(base);
    vi.stubEnv('PDF_SURFACE', 'unbekannt');

    await expect(openSurface(base)).rejects.toThrow('PDF_SURFACE=unbekannt');
  });

  it('Gegenbeispiel: open.ts importiert keinen Adapter statisch, nur per import()', () => {
    const source = readFileSync(new URL('../open.ts', import.meta.url), 'utf8');

    expect(source).not.toMatch(/^import[^\n]*['"]\.\/(jspdfSurface|pdfkitSurface)['"]/m);
    expect(source).toMatch(/import\(['"]\.\/jspdfSurface['"]\)/);
    expect(source).toMatch(/import\(['"]\.\/pdfkitSurface['"]\)/);
  });
});

describe.each(['jspdf', 'pdfkit'] as const)('@DR-012 nicht druckbare Zeichen werden zu „?“ (%s)', kind => {
  it('der arabische Teamname „الأهلي“ steht als „??????“ im fertigen PDF (Rückfallschrift und eingebettete Schrift)', async () => {
    vi.stubEnv('PDF_SURFACE', kind);
    for (const fonts of [undefined, await loadPdfFonts()]) {
      const { surface } = await openSurface({ ...base, fonts });
      surface.setFont(fonts === undefined ? 'helvetica' : 'pdfSans', 'normal');
      surface.setFontSize(12);
      surface.text('الأهلي', 10, 10);
      const { pages } = await extractPdfText(await surface.finish());

      expect(pages[0]?.join('')).toBe('??????');
    }
  });

  it('Gegenprobe: ohne sanitize erscheint das „?“ nicht (der Test misst den Ersatz, nicht die Schrift)', async () => {
    vi.stubEnv('PDF_SURFACE', kind);
    const surface = kind === 'jspdf'
      ? await createJspdfSurface({ ...base, sanitize: undefined })
      : await (await import('../pdfkitSurface')).createPdfkitSurface({ ...base, sanitize: undefined });
    surface.setFont('helvetica', 'normal');
    surface.setFontSize(12);
    surface.text('الأهلي', 10, 10);
    const { pages } = await extractPdfText(await surface.finish());

    expect(pages[0]?.join('')).not.toBe('??????');
    expect(printable('الأهلي', fontModeOf(undefined).covers)).toBe('??????');
  });
});
