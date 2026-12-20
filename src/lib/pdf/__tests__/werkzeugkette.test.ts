/**
 * @PW-001 Werkzeugkette der PDF-Erzeugung: PDFKit steht in genau einer Version in `package.json` (ohne `^` und `~`), die
 * Typen dazu ebenfalls; ein Update ist nie Teil eines Sammel-Updates. Die Prüfung, dass `jspdf` verschwunden ist, folgt mit
 * Task 19 (Plan PDFKit-Umstieg).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const EXACT = /^\d+\.\d+\.\d+$/;

describe('@PW-001 PDFKit in fester Version', () => {
  it('`dependencies.pdfkit` ist eine genaue Version (kein ^, kein ~, kein Bereich)', () => {
    expect(manifest.dependencies['pdfkit']).toMatch(EXACT);
  });

  it('die Typen `@types/pdfkit` stehen ebenfalls genau in den devDependencies', () => {
    expect(manifest.devDependencies['@types/pdfkit']).toMatch(EXACT);
  });

  it('Gegenprobe: der Prüfer erkennt Bereiche', () => {
    for (const range of ['^0.21.0', '~0.21.0', '0.21', '>=0.21.0', 'latest']) {
      expect(range).not.toMatch(EXACT);
    }
  });

  // Task 19: it('jspdf und jspdf-autotable sind nicht mehr in den dependencies', …)
});
