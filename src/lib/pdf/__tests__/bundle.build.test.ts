/**
 * @PW-004 Bundle-Beleg am gebauten Stand: die PDF-Bibliotheken (`pdf-vendor`) laden nur, wer ein PDF erzeugt, nie beim Start.
 *
 * Vorfall (Review PR #723): Vites Preload-Helfer lag im Chunk `pdf-vendor`. Dadurch importierte der Einstieg `index-*.js` den
 * ganzen PDF-Block statisch und `index.html` trug ein `modulepreload` darauf: jedes Gerät lud beim Start 308 KB gzip.
 * Der Quelltext-Graph (`pdfLazy.graph.test.ts`) sieht das nicht, es entsteht erst beim Bündeln.
 *
 * Drei Teile: (1) der Prüfer (`scripts/check-pdf-bundle.cjs`) an einem Mini-`dist` mit dem Vorfall als Gegenbeispiel, läuft immer;
 * (2) der echte `dist/` – übersprungen ohne frischen Bau (Stand nach `vite.config.ts`); (3) der Prüfer hängt im `postbuild`, damit er in der CI
 * und bei jedem Bau hart greift (D1): dort bricht er den Bau ab, nicht erst ein Test nach dem Bau.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkPdfBundle, STATIC_IMPORT } from '../../../../scripts/check-pdf-bundle.cjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const INDEX = join(ROOT, 'dist', 'index.html');
const fresh = existsSync(INDEX) && existsSync(join(ROOT, 'dist', 'assets')) && statSync(INDEX).mtimeMs > statSync(join(ROOT, 'vite.config.ts')).mtimeMs;
const temporaer: string[] = [];

/** Mini-`dist` wie ein guter Bau: Einstieg ohne pdf-vendor, ein Adapter importiert ihn statisch, pdf-vendor mit dem Stub genau einmal. */
function miniDist(change: (files: Record<string, string>) => void = () => undefined): string {
  const root = mkdtempSync(join(tmpdir(), 'pdfbundle-'));
  temporaer.push(root);
  const files: Record<string, string> = {
    'index.html': '<html><script type="module" src="/assets/index-AAAA.js"></script></html>',
    'assets/index-AAAA.js': 'const m=()=>import("./pdfkitSurface-BBBB.js");export{m}',
    'assets/pdfkitSurface-BBBB.js': 'import{c as P}from"./pdf-vendor-CCCC.js";export{P}',
    'assets/pdf-vendor-CCCC.js': 'const a="WOFF2 wird nicht gelesen";export{a as c}',
  };
  change(files);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, 'dist', name.includes('/') ? 'assets' : ''), { recursive: true });
    writeFileSync(join(root, 'dist', name), text);
  }
  return root;
}

afterEach(() => {
  while (temporaer.length > 0) {
    rmSync(temporaer.pop() ?? '', { recursive: true, force: true });
  }
});

describe('@PW-004 Prüfer für den PDF-Teil im Bau (Mini-dist, mit Vorfall als Gegenbeispiel)', () => {
  it('guter Bau → keine Probleme', () => {
    expect(checkPdfBundle(miniDist())).toEqual({ skipped: false, problems: [] });
  });

  it('Vorfall PR #723: modulepreload auf pdf-vendor in index.html und der Einstieg importiert pdf-vendor statisch → zwei Probleme', () => {
    const root = miniDist(files => {
      files['index.html'] = '<html><link rel="modulepreload" href="/assets/pdf-vendor-CCCC.js"><script type="module" src="/assets/index-AAAA.js"></script></html>';
      files['assets/index-AAAA.js'] = 'import{c as P}from"./pdf-vendor-CCCC.js";export{P}';
    });
    const { problems } = checkPdfBundle(root);

    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('index.html');
    expect(problems.join('\n')).toContain('index-AAAA.js');
  });

  it('Gegenbeispiel: ein anderer Chunk (nicht Adapter, nicht Exports) importiert pdf-vendor statisch → Problem mit Dateiname', () => {
    const root = miniDist(files => { files['assets/Dashboard-DDDD.js'] = 'import"./pdf-vendor-CCCC.js";x'; });

    expect(checkPdfBundle(root).problems).toEqual([expect.stringContaining('Dashboard-DDDD.js')]);
  });

  it('dynamischer Import von pdf-vendor ist erlaubt; der Muster-Prüfer unterscheidet statisch und dynamisch', () => {
    expect(checkPdfBundle(miniDist(files => { files['assets/Dashboard-DDDD.js'] = 'const m=await import("./pdf-vendor-CCCC.js")'; })).problems).toEqual([]);
    expect(STATIC_IMPORT.test('import{c as P}from"./pdf-vendor-Dps9A5mm.js";x')).toBe(true);
    expect(STATIC_IMPORT.test('import"./pdf-vendor-Dps9A5mm.js";x')).toBe(true);
    expect(STATIC_IMPORT.test('const m=await import("./pdf-vendor-Dps9A5mm.js")')).toBe(false);
  });

  it('A6: der Stub für brotli (WOFF2 wird nicht gelesen) fehlt oder steht doppelt → Problem', () => {
    expect(checkPdfBundle(miniDist(files => { files['assets/pdf-vendor-CCCC.js'] = 'export{}'; })).problems).toEqual([expect.stringContaining('0×')]);
    expect(checkPdfBundle(miniDist(files => { files['assets/pdf-vendor-CCCC.js'] = '"WOFF2 wird nicht gelesen";"WOFF2 wird nicht gelesen"'; })).problems).toEqual([expect.stringContaining('2×')]);
  });

  it('ohne dist → übersprungen (Funktion), Skriptaufruf bricht ab (Exit 1) statt still zu bestehen', () => {
    const leer = mkdtempSync(join(tmpdir(), 'pdfbundle-leer-'));
    temporaer.push(leer);

    expect(checkPdfBundle(leer)).toEqual({ skipped: true, problems: [] });
    expect(spawnSync('node', [join(ROOT, 'scripts', 'check-pdf-bundle.cjs'), leer], { encoding: 'utf8' }).status).toBe(1);
  });
});

describe('@PW-004 D1 der Prüfer läuft im postbuild und bricht den Bau ab', () => {
  it('Skriptaufruf: guter Bau → Exit 0, Vorfall → Exit 1 mit Meldung', () => {
    const gut = spawnSync('node', [join(ROOT, 'scripts', 'check-pdf-bundle.cjs'), miniDist()], { encoding: 'utf8' });
    const schlecht = spawnSync('node', [join(ROOT, 'scripts', 'check-pdf-bundle.cjs'), miniDist(files => { files['assets/index-AAAA.js'] = 'import"./pdf-vendor-CCCC.js";x'; })], { encoding: 'utf8' });

    expect(gut.status).toBe(0);
    expect(schlecht.status).toBe(1);
    expect(schlecht.stderr).toContain('PDF-Bundle FEHLER');
  });

  it('package.json: postbuild ruft node scripts/check-pdf-bundle.cjs auf', () => {
    const paket = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: { postbuild: string } };

    expect(paket.scripts.postbuild.split('&&').map(schritt => schritt.trim())).toContain('node scripts/check-pdf-bundle.cjs');
  });
});

describe.skipIf(!fresh)('@PW-004 pdf-vendor lädt nicht beim Start (gebauter Stand)', () => {
  it('der echte dist besteht den Prüfer', () => {
    expect(checkPdfBundle(ROOT)).toEqual({ skipped: false, problems: [] });
  });
});
