/**
 * Plan Schritt 4 (ohne eigene Kennung, Planinhalt zu @GS-007, Review PR 610 B2): der Produktions-Bau (`dist`) enthält nichts von der Prüfseite
 * „Gestaltung“. Das Werkzeug `scripts/check-dist-ohne-pruefseite.mjs` läuft im postbuild jedes Baus; jede Fundstelle macht den Bau rot (Exit 1).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const SKRIPT = join(WURZEL, 'scripts', 'check-dist-ohne-pruefseite.mjs');
const aufraeumen: string[] = [];
afterAll(() => aufraeumen.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Baut ein kleines dist aus Dateien und ruft das Werkzeug wie der Bau auf. */
function lauf(dateien: Record<string, string>): { exit: number | null; fehler: string } {
  const ordner = mkdtempSync(join(tmpdir(), 'dist-pruefseite-'));
  aufraeumen.push(ordner);
  for (const [name, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, 'dist', name)), { recursive: true });
    writeFileSync(join(ordner, 'dist', name), inhalt);
  }
  mkdirSync(join(ordner, 'dist'), { recursive: true });
  const r = spawnSync('node', [SKRIPT, join(ordner, 'dist')], { encoding: 'utf8' });
  return { exit: r.status, fehler: r.stderr };
}

const k = (...teile: string[]): string => teile.join('');

describe('Prüfseite „Gestaltung“ ist nicht im Produktions-Bau (Review PR 610, B2)', () => {
  it('ein dist ohne Prüfseite bleibt grün (Exit 0)', () => {
    expect(lauf({ 'assets/index-abc123.js': 'const a=1;/* Gestaltung der Tafel */', 'assets/index-abc123.css': '.a{color:red}', 'index.html': '<html></html>' }).exit).toBe(0);
  });

  it('eine Zeichenkette der Seite im Skript macht den Bau rot und nennt Datei und Marke', () => {
    for (const marke of [k('gestaltung', '-pruefseite'), k('kasten', '-bp-'), k('TOKEN', '_KLASSEN'), k('/entwicklung', '/gestaltung')]) {
      const r = lauf({ 'assets/index-abc123.js': `const x="${marke}";` });
      expect(r.exit, marke).toBe(1);
      expect(r.fehler).toContain('index-abc123.js');
      expect(r.fehler).toContain(marke);
    }
  });

  it('ein Dateiname der Seite (Chunk) macht den Bau rot', () => {
    const r = lauf({ [k('assets/Gestaltung', 'Pruefseite-abc123.js')]: 'const a=1;' });
    expect(r.exit).toBe(1);
    expect(r.fehler).toContain('Pruefseite');
  });

  it('der Dienstarbeiter (sw.js) mit dem Namen der Seite im Vorab-Speicher macht den Bau rot', () => {
    expect(lauf({ 'sw.js': `precache([{url:"assets/${k('Gestaltung', 'Pruefseite')}-abc.js"}])` }).exit).toBe(1);
  });

  it('ein Stilbogen mit einer Klasse der Seite macht den Bau rot', () => {
    expect(lauf({ 'assets/index-abc123.css': `.${k('kasten', '-bp-tablet')}{display:block}` }).exit).toBe(1);
  });

  it('eine Source-Map, die den Namen der Seite nur im Quelltext von App.tsx nennt (sourcesContent), bleibt grün', () => {
    const karte = JSON.stringify({ version: 3, sources: ['../../src/App.tsx'], sourcesContent: [`import('./dev/gestaltung/${k('Gestaltung', 'Pruefseite')}')`] });
    expect(lauf({ 'assets/index-abc123.js.map': karte }).exit).toBe(0);
  });

  it('eine Source-Map, deren Quellen (sources) die Seite enthalten, macht den Bau rot', () => {
    const karte = JSON.stringify({ version: 3, sources: [`../../src/dev/gestaltung/${k('Gestaltung', 'Pruefseite')}.tsx`], sourcesContent: ['x'] });
    const r = lauf({ 'assets/index-abc123.js.map': karte });
    expect(r.exit).toBe(1);
    expect(r.fehler).toContain('index-abc123.js.map');
  });

  it('die Bündel-Auswertung stats.html (rollup-plugin-visualizer) nennt den verworfenen Chunk und wird nicht geprüft', () => {
    expect(lauf({ 'stats.html': `{"name":"assets/${k('Gestaltung', 'Pruefseite')}-abc.js"}`, 'assets/index-abc123.js': 'const a=1;' }).exit).toBe(0);
  });

  it('der Bau (postbuild) führt die Prüfung aus', () => {
    const paket = JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(paket.scripts.postbuild).toContain('node scripts/check-dist-ohne-pruefseite.mjs dist');
  });
});
