/**
 * Plan Schritt 3 (ohne eigene Kennung, Planinhalt zu @GS-005 und @GS-007): die Prüfseite hat eine eigene Tailwind-Eintrittsdatei.
 * Die Haupt-Eintrittsdatei schließt `src/dev` aus dem Klassen-Scan aus, damit das Produktions-CSS keine Klassen der Seite enthält;
 * die eigene Datei hat dieselbe Reihenfolge (`--*: initial` vor der Namensliste), dieselben Breakpoints und scannt nur ihren Ordner.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..', '..');
const ohneKommentare = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');
const haupt = ohneKommentare(readFileSync(resolve(WURZEL, 'src/styles/tailwind.css'), 'utf8'));
const seite = ohneKommentare(readFileSync(resolve(WURZEL, 'src/dev/gestaltung/pruefseite.css'), 'utf8'));
const breakpoints = (css: string): string[] => [...css.matchAll(/--breakpoint-[a-z0-9-]+\s*:\s*[^;]+;/g)].map((m) => m[0].replace(/\s+/g, ' '));

describe('Prüfseite Gestaltung: eigene Eintrittsdatei', () => {
  it('die Haupt-Eintrittsdatei schließt src/dev aus dem Klassen-Scan aus', () => {
    expect(haupt).toMatch(/@source not "\.\.\/dev";/);
  });

  it('pruefseite.css scannt nur den eigenen Ordner und bindet die Namensliste nach `--*: initial` ein', () => {
    expect(seite).toMatch(/@source "\.\/";/);
    expect(seite).not.toMatch(/@source "\.\.\//);
    expect(seite.indexOf('--*: initial')).toBeGreaterThan(-1);
    expect(seite.indexOf('--*: initial')).toBeLessThan(seite.indexOf('tailwind-names.generated.css'));
    expect(seite).toMatch(/@layer theme, base, components, utilities;/);
  });

  it('pruefseite.css hat dieselben Breakpoints und Themen-Varianten wie die Haupt-Eintrittsdatei (keine zweite Tabelle mit anderen Werten)', () => {
    expect(breakpoints(seite)).toEqual(breakpoints(haupt));
    expect(breakpoints(seite)).toHaveLength(8);
    for (const v of ['theme-light', 'theme-dark', 'theme-hc']) {
      expect(seite).toContain(`@custom-variant ${v}`);
    }
  });
});
