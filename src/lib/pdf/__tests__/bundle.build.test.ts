/**
 * @PW-004 Bundle-Beleg am gebauten Stand: die PDF-Bibliotheken (`pdf-vendor`) laden nur, wer ein PDF erzeugt, nie beim Start.
 *
 * Vorfall (Review PR #723): Vites Preload-Helfer lag im Chunk `pdf-vendor`. Dadurch importierte der Einstieg `index-*.js` den
 * ganzen PDF-Block statisch und `index.html` trug ein `modulepreload` darauf: jedes Gerät lud beim Start 308 KB gzip.
 * Der Quelltext-Graph (`pdfLazy.graph.test.ts`) sieht das nicht, es entsteht erst beim Bündeln.
 *
 * Übersprungen ohne frischen `dist/` (Stand nach `vite.config.ts`); im Betrieb läuft er nach jedem `npm run build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const ASSETS = join(ROOT, 'dist', 'assets');
const INDEX = join(ROOT, 'dist', 'index.html');
const fresh = existsSync(INDEX) && existsSync(ASSETS) && statSync(INDEX).mtimeMs > statSync(join(ROOT, 'vite.config.ts')).mtimeMs;

/**
 * Chunks, die `pdf-vendor` statisch importieren dürfen: die beiden Adapter (laden selbst nur per `import()`), die bekannte
 * Ausnahme `Exports` (Statistik-PDF mit jsPDF) und `index.es` (Nachlader von jsPDF, nur von `pdf-vendor` selbst per `import()`
 * erreicht; entfällt mit jsPDF in Task 19).
 */
const ALLOWED = /^(jspdfSurface|pdfkitSurface|Exports|index\.es)-/;
const STATIC_IMPORT = /(?:\bfrom\s*|\bimport\s*)"\.\/pdf-vendor-[^"]+\.js"/;

const chunks = (): string[] => (fresh ? readdirSync(ASSETS).filter(name => name.endsWith('.js')) : []);

describe.skipIf(!fresh)('@PW-004 pdf-vendor lädt nicht beim Start (gebauter Stand)', () => {
  it('index.html hat kein modulepreload auf pdf-vendor', () => {
    expect(readFileSync(INDEX, 'utf8')).not.toMatch(/pdf-vendor/);
  });

  it('kein Chunk außer den Adaptern und Exports importiert statisch aus pdf-vendor (der Einstieg nie)', () => {
    const offenders = chunks()
      .filter(name => !name.startsWith('pdf-vendor-') && !ALLOWED.test(name))
      .filter(name => STATIC_IMPORT.test(readFileSync(join(ASSETS, name), 'utf8')));

    expect(offenders).toEqual([]);
  });

  it('Gegenprobe: der Prüfer erkennt einen statischen Import und lässt dynamische zu', () => {
    expect(STATIC_IMPORT.test('import{c as P}from"./pdf-vendor-Dps9A5mm.js";x')).toBe(true);
    expect(STATIC_IMPORT.test('import"./pdf-vendor-Dps9A5mm.js";x')).toBe(true);
    expect(STATIC_IMPORT.test('const m=await import("./pdf-vendor-Dps9A5mm.js")')).toBe(false);
  });

  it('A6: der Stub für brotli steht im pdf-vendor (WOFF2 wird nicht gelesen), genau einmal', () => {
    const vendor = chunks().filter(name => name.startsWith('pdf-vendor-'));

    expect(vendor).toHaveLength(1);
    const text = readFileSync(join(ASSETS, vendor[0] ?? ''), 'utf8');
    expect(text.split('WOFF2 wird nicht gelesen')).toHaveLength(2);
  });
});
