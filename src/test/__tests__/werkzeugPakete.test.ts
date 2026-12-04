/**
 * @GS-001 Werkzeugkette: Pakete, die Tests und Skripte unmittelbar importieren, stehen exakt festgenagelt in `package.json`.
 * Ohne eigenen Eintrag hängt ein unmittelbarer Import an der Hochziehung (Hoisting) von npm und die Version wandert nicht
 * gemeinsam mit `tailwindcss` (Nachreview PR 605, Auflage 3). Gelesen werden Texte, es wird nichts ausgeführt.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const paket = JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf8')) as { devDependencies: Record<string, string>; dependencies?: Record<string, string> };

/** Namen der `@tailwindcss/*`-Pakete und von `tailwindcss`, die ein Text unmittelbar importiert (import … from, import(), require()). */
function importierteTailwindPakete(text: string): string[] {
  const treffer = text.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"]((?:@tailwindcss\/[a-z0-9-]+|tailwindcss))(?:\/[^'"]*)?['"]/g);
  return [...new Set([...treffer].map((m) => m[1] ?? ''))].sort();
}

/** Alle Test- und Skriptdateien, die Tailwind-Pakete einbinden könnten (Tests unter src/test und scripts/tailwind). */
function dateien(ordner: string): string[] {
  return readdirSync(ordner, { withFileTypes: true }).flatMap((e) => {
    const pfad = join(ordner, e.name);
    if (e.isDirectory()) { return e.name === 'fixtures' ? [] : dateien(pfad); }
    return /\.(ts|tsx|mjs|cjs|js)$/.test(e.name) ? [pfad] : [];
  });
}

// diese Datei selbst ausgenommen: ihre Gegenprobe enthält erfundene Importzeilen als Text
const quellen = [...dateien(join(WURZEL, 'src', 'test')), ...dateien(join(WURZEL, 'scripts', 'tailwind')), join(WURZEL, 'scripts', 'check-css-bundle.mjs')].filter((d) => !d.endsWith('werkzeugPakete.test.ts'));

describe('@GS-001 Werkzeugpakete in package.json', () => {
  it('@GS-001 jedes in Tests unmittelbar importierte @tailwindcss-Paket steht exakt in package.json', () => {
    const genutzt = new Set(quellen.flatMap((d) => importierteTailwindPakete(readFileSync(d, 'utf8'))));
    // die Prüfung findet etwas: tailwindEintritt.test.ts importiert beide Pakete
    expect(genutzt.has('@tailwindcss/node')).toBe(true);
    expect(genutzt.has('@tailwindcss/oxide')).toBe(true);
    for (const name of genutzt) {
      expect(paket.devDependencies[name] ?? paket.dependencies?.[name], `${name} fehlt in package.json`).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it('@GS-001 @tailwindcss/node, @tailwindcss/oxide und @tailwindcss/vite tragen dieselbe Version wie tailwindcss', () => {
    const soll = paket.devDependencies['tailwindcss'];
    expect(soll).toMatch(/^\d+\.\d+\.\d+$/);
    for (const name of ['@tailwindcss/node', '@tailwindcss/oxide', '@tailwindcss/vite']) {
      expect(paket.devDependencies[name], name).toBe(soll);
    }
  });

  it('@GS-001 ein nicht eingetragener Import wird erkannt (Gegenprobe der Suche)', () => {
    const text = "import { a } from '@tailwindcss/node';\nconst b = await import('@tailwindcss/postcss');\nimport x from 'tailwindcss/plugin';\nimport y from './nicht-tailwindcss';";
    expect(importierteTailwindPakete(text)).toEqual(['@tailwindcss/node', '@tailwindcss/postcss', 'tailwindcss']);
    expect(paket.devDependencies['@tailwindcss/postcss']).toBeUndefined();
  });
});
