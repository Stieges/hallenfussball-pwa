/**
 * Eintrittsdatei von Tailwind (`src/styles/tailwind.css`): Aufbau, Reihenfolge, Ausschlüsse.
 * Gelesen wird der Text der Datei (Plan Schritt 1, Review 2 L-a).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

describe('@GS-010 Eintrittsdatei ohne Preflight (T-1: Preflight aus)', () => {
  it('@GS-010 importiert nur Theme und Utilities, nicht den Preflight', () => {
    const css = ohneKommentare(eintritt);
    expect(css).toMatch(/@import\s+["']tailwindcss\/theme\.css["']\s+layer\(theme\)/);
    expect(css).toMatch(/@import\s+["']tailwindcss\/utilities\.css["']\s+layer\(utilities\)\s+source\(none\)/);
    expect(css).not.toMatch(/preflight/i);
    expect(css).not.toMatch(/@import\s+["']tailwindcss["']/);
  });

  it('@GS-010 deklariert die Schichtreihenfolge selbst', () => {
    expect(ohneKommentare(eintritt)).toMatch(/@layer\s+theme\s*,\s*base\s*,\s*components\s*,\s*utilities\s*;/);
  });
});

describe('@GS-013 Test-Dateien und Fixtures kommen nicht ins Stilpaket', () => {
  it('@GS-013 der Klassen-Scan schließt Tests und Fixtures aus', () => {
    const css = ohneKommentare(eintritt);
    expect(css).toMatch(/@source\s+["']\.\.\/["']/);
    for (const muster of ['../**/__tests__', '../test', '../**/*.test.*']) {
      expect(css, `@source not "${muster}"`).toContain(`@source not "${muster}"`);
    }
  });
});
