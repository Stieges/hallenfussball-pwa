/**
 * Eintrittsdatei von Tailwind (`src/styles/tailwind.css`): Aufbau, Reihenfolge, Ausschlüsse.
 * Gelesen wird der Text der Datei (Plan Schritt 1, Review 2 L-a).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const eintritt = readFileSync(resolve(WURZEL, 'src/styles/tailwind.css'), 'utf8');
// Entfernt Kommentare; Zeichenketten bleiben unberührt (ein Glob wie "../**/__tests__" enthält die Zeichenfolge Stern-Stern-Schrägstrich).
const ohneKommentare = (text: string): string =>
  text.replace(/("(?:\\.|[^"\\])*")|\/\*[\s\S]*?\*\//g, (_m, zeichenkette: string | undefined) => zeichenkette ?? '');

/** Fehler der Reihenfolge: `@theme { --*: initial; }` muss vor jedem Import der Namensliste stehen. */
function reihenfolgeFehler(text: string): string[] {
  const css = ohneKommentare(text);
  const initial = /@theme\s*\{\s*--\*\s*:\s*initial\s*;?\s*\}/.exec(css);
  if (!initial) {return ['@theme { --*: initial; } fehlt'];}
  const namen = /@import\s+["'][^"']*names[^"']*["']/.exec(css);
  if (namen && namen.index < initial.index) {return ['die Namensliste wird vor "initial" eingebunden (initial setzt sie zurück)'];}
  return [];
}

describe('@GS-005 Reihenfolge in tailwind.css', () => {
  it('@GS-005 initial steht vor der Namensliste', () => {
    expect(reihenfolgeFehler(eintritt)).toEqual([]);
  });

  it('@GS-005 die umgekehrte Reihenfolge wird rot', () => {
    const umgekehrt = `@import "./tailwind-names.generated.css";\n@theme { --*: initial; }\n`;
    expect(reihenfolgeFehler(umgekehrt)).toHaveLength(1);
    const richtig = `@theme { --*: initial; }\n@import "./tailwind-names.generated.css";\n`;
    expect(reihenfolgeFehler(richtig)).toEqual([]);
    expect(reihenfolgeFehler('@import "./tailwind-names.generated.css";')).toHaveLength(1);
  });
});

describe('Plan Schritt 1, T-1 (ohne Kennung, Planinhalt): Eintrittsdatei ohne Preflight', () => {
  it('T-1 importiert nur Theme und Utilities, nicht den Preflight', () => {
    const css = ohneKommentare(eintritt);
    expect(css).toMatch(/@import\s+["']tailwindcss\/theme\.css["']\s+layer\(theme\)/);
    expect(css).toMatch(/@import\s+["']tailwindcss\/utilities\.css["']\s+layer\(utilities\)\s+source\(none\)/);
    expect(css).not.toMatch(/preflight/i);
    expect(css).not.toMatch(/@import\s+["']tailwindcss["']/);
  });

  it('T-1 deklariert die Schichtreihenfolge selbst', () => {
    expect(ohneKommentare(eintritt)).toMatch(/@layer\s+theme\s*,\s*base\s*,\s*components\s*,\s*utilities\s*;/);
  });
});

describe('@GS-013 Test-Dateien und Fixtures kommen nicht ins Stilpaket', () => {
  it('@GS-013 der Klassen-Scan schließt Tests und Fixtures aus (Text der Eintrittsdatei)', () => {
    const css = ohneKommentare(eintritt);
    expect(css).toMatch(/@source\s+["']\.\.\/["']/);
    for (const muster of ['../**/__tests__', '../test', '../**/*.test.*', '../**/__fixtures__']) {
      expect(css, `@source not "${muster}"`).toContain(`@source not "${muster}"`);
    }
  });

  /** Baut ein Wegwerf-Abbild von src (Eintrittsdatei + Dateien mit Klammer-Beispielen) und gibt die gescannten Kandidaten zurück. */
  async function kandidaten(eintrittText: string): Promise<string[]> {
    const wurzel = mkdtempSync(join(tmpdir(), 'gs013-'));
    try {
      symlinkSync(resolve(WURZEL, 'node_modules'), join(wurzel, 'node_modules'));
      const datei = (pfad: string, inhalt: string): void => {
        mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
        writeFileSync(join(wurzel, pfad), inhalt);
      };
      datei('src/styles/tailwind.css', eintrittText);
      // die Eintrittsdatei bindet die erzeugte Namensliste ein (Schritt 2); das Wegwerf-Abbild braucht sie ebenfalls
      datei('src/styles/tailwind-names.generated.css', readFileSync(resolve(WURZEL, 'src/styles/tailwind-names.generated.css'), 'utf8'));
      // Verstoß-Beispiele als zusammengesetzte Zeichenkette in Tests und Fixtures, ein Treffer in einer echten Programmdatei
      datei('src/a/__tests__/x.ts', "const a = 'p-[' + '13px]'; const b = 'p-[13px]';");
      datei('src/test/y.ts', "const a = 'mt-[11px]';");
      datei('src/core/match/__fixtures__/f.ts', "const a = 'mb-[12px]';");
      datei('src/comp/k.test.tsx', "const a = 'ml-[14px]';");
      datei('src/comp/echt.tsx', "const a = 'pt-[15px]';");
      const basis = join(wurzel, 'src/styles');
      const kompiliert = await compile(eintrittText, { base: basis, onDependency: () => undefined });
      return new Scanner({ sources: kompiliert.sources }).scan().filter((k) => k.includes('['));
    } finally {
      rmSync(wurzel, { recursive: true, force: true });
    }
  }

  it('@GS-013 beim Bau mit der echten Eintrittsdatei erzeugen Tests und Fixtures keinen Selektor (nur die echte Programmdatei)', async () => {
    expect(await kandidaten(eintritt)).toEqual(['pt-[15px]']);
  }, 30000);

  it('@GS-013 Gegenprobe: ohne die @source-not-Zeilen tauchen Test- und Fixture-Klassen auf', async () => {
    const ohne = eintritt.replace(/@source not [^\n]*\n/g, '');
    const gefunden = await kandidaten(ohne);
    expect(gefunden).toEqual(expect.arrayContaining(['mt-[11px]', 'mb-[12px]', 'ml-[14px]', 'p-[13px]', 'pt-[15px]']));
  }, 30000);
});
