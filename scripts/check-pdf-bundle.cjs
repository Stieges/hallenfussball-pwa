#!/usr/bin/env node

/**
 * Bundle-Check der PDF-Bibliotheken (@PW-004, Review PR #723, D1): Der Chunk `pdf-vendor` (jsPDF, PDFKit, fontkit …) lädt nur, wer
 * ein PDF erzeugt, nie beim Start. Der Quelltext-Graph (`pdfLazy.graph.test.ts`) sieht Fehler nicht, die erst beim Bündeln entstehen;
 * Vorfall: Vites Preload-Helfer lag im Chunk `pdf-vendor`, der Einstieg importierte den ganzen Block statisch und `index.html` trug ein
 * `modulepreload` darauf (308 KB gzip bei jedem Start).
 *
 * Geprüft am gebauten `dist/`:
 *  1. `index.html` nennt `pdf-vendor` nirgends (kein `modulepreload`, kein Script);
 *  2. kein Chunk außer den beiden Adaptern, `Exports` (Statistik-PDF) und `index.es` (Nachlader von jsPDF) importiert `pdf-vendor` statisch;
 *  3. genau ein Chunk `pdf-vendor`, und der Stub für brotli (WOFF2 wird nicht gelesen) steht genau einmal darin (A6).
 *
 * Läuft nach jedem `npm run build` (npm-Hook `postbuild`, bricht den Build ab) und als Vitest-Test (`bundle.build.test.ts`).
 * Der Skriptaufruf meldet auch ein fehlendes `dist/` als Fehler; nur die Funktion meldet `skipped`. Optionales Argument: Projektwurzel.
 * `index.es` entfällt mit jsPDF in Task 19 (D2).
 */
const fs = require('node:fs');
const path = require('node:path');

/** Chunks, die `pdf-vendor` statisch importieren dürfen (Namensanfang vor dem Hash). */
const ALLOWED = /^(jspdfSurface|pdfkitSurface|Exports|index\.es)-/;
const STATIC_IMPORT = /(?:\bfrom\s*|\bimport\s*)"\.\/pdf-vendor-[^"]+\.js"/;
const BROTLI_STUB = 'WOFF2 wird nicht gelesen';

/**
 * @param {string} root Projektwurzel (mit `dist/`)
 * @returns {{ skipped: boolean, problems: string[] }}
 */
function checkPdfBundle(root) {
  const index = path.join(root, 'dist', 'index.html');
  const assets = path.join(root, 'dist', 'assets');
  if (!fs.existsSync(index) || !fs.existsSync(assets)) {
    return { skipped: true, problems: [] };
  }
  const problems = [];
  if (/pdf-vendor/.test(fs.readFileSync(index, 'utf8'))) {
    problems.push('dist/index.html nennt pdf-vendor (modulepreload oder Script): die PDF-Bibliotheken würden beim Start geladen');
  }
  const chunks = fs.readdirSync(assets).filter(name => name.endsWith('.js'));
  const offenders = chunks
    .filter(name => !name.startsWith('pdf-vendor-') && !ALLOWED.test(name))
    .filter(name => STATIC_IMPORT.test(fs.readFileSync(path.join(assets, name), 'utf8')));
  for (const name of offenders) {
    problems.push(`${name} importiert pdf-vendor statisch (erlaubt nur: Adapter, Exports, index.es)`);
  }
  const vendor = chunks.filter(name => name.startsWith('pdf-vendor-'));
  if (vendor.length !== 1) {
    problems.push(`${vendor.length} Chunks pdf-vendor in dist/assets (erwartet: genau 1)`);
  } else {
    const text = fs.readFileSync(path.join(assets, vendor[0]), 'utf8');
    const stubs = text.split(BROTLI_STUB).length - 1;
    if (stubs !== 1) {
      problems.push(`Stub für brotli steht ${stubs}× im pdf-vendor (erwartet: genau 1, WOFF2 wird nicht gelesen)`);
    }
  }
  return { skipped: false, problems };
}

module.exports = { checkPdfBundle, STATIC_IMPORT, ALLOWED };

if (require.main === module) {
  const result = checkPdfBundle(path.resolve(process.argv[2] ?? path.join(__dirname, '..')));
  if (result.skipped) {
    console.error('PDF-Bundle FEHLER: dist/index.html oder dist/assets fehlt, der Bau ist nicht prüfbar.');
    process.exit(1);
  }
  if (result.problems.length > 0) {
    console.error(`PDF-Bundle FEHLER:\n- ${result.problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('PDF-Bundle ok: pdf-vendor lädt nicht beim Start.');
}
