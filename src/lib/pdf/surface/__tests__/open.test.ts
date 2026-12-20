/**
 * `openSurface` (@PW-002, @PW-004): ohne `PDF_SURFACE` gilt jsPDF; der Schalter wird bei jedem Aufruf gelesen; die Adapter-Module
 * sind nur per `import()` erreichbar (kein statischer Import, sonst zöge schon das Öffnen der App die PDF-Bibliothek mit).
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jspdfDocOf } from '../types';
import { openSurface } from '../open';

const base = { orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false } as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('openSurface (@PW-002, @PW-004)', () => {
  it('ohne PDF_SURFACE gilt jsPDF, Schrift im Rückfall ohne Schriftdaten', async () => {
    const { surface, mode } = await openSurface(base);

    expect(jspdfDocOf(surface)).toBeDefined();
    expect(mode.fallback).toBe(true);
  });

  it('PDF_SURFACE=jspdf gilt wie ohne Angabe', async () => {
    vi.stubEnv('PDF_SURFACE', 'jspdf');

    expect(jspdfDocOf((await openSurface(base)).surface)).toBeDefined();
  });

  it('der Schalter wird bei jedem Aufruf gelesen, nicht beim Laden des Moduls', async () => {
    await openSurface(base);
    vi.stubEnv('PDF_SURFACE', 'unbekannt');

    await expect(openSurface(base)).rejects.toThrow('PDF_SURFACE=unbekannt');
  });

  it('PDF_SURFACE=pdfkit ist bis zum PDFKit-Adapter ein Fehler mit klarer Meldung', async () => {
    vi.stubEnv('PDF_SURFACE', 'pdfkit');

    await expect(openSurface(base)).rejects.toThrow('PDFKit-Adapter');
  });

  it('Gegenbeispiel: open.ts importiert keinen Adapter statisch, nur per import()', () => {
    const source = readFileSync(new URL('../open.ts', import.meta.url), 'utf8');

    expect(source).not.toMatch(/^import[^\n]*['"]\.\/(jspdfSurface|pdfkitSurface)['"]/m);
    expect(source).toMatch(/import\(['"]\.\/jspdfSurface['"]\)/);
  });
});
