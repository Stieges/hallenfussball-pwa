/**
 * Plan Schritt 3 (ohne eigene Kennung, Planinhalt zu @GS-007): die tote Bestandsregel `.tabular-nums` entfällt, und mit ihr die
 * einzige Zeile der Erlaubt-Liste des Bestandsabgleichs. Bleibt die Regel stehen, gewinnt sie als ungeschichtete Regel gegen die
 * Klasse von Tailwind; bleibt die Zeile stehen, meldet der Abgleich „Zeile kann entfallen“.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');

describe('Plan Schritt 3: tote Bestandsregel .tabular-nums und Erlaubt-Zeile', () => {
  it('global.css hat keine Regel .tabular-nums mehr', () => {
    const css = readFileSync(resolve(WURZEL, 'src/styles/global.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/\.tabular-nums\b/);
  });

  it('die Erlaubt-Liste des Bestandsabgleichs ist leer', () => {
    const liste = JSON.parse(readFileSync(resolve(WURZEL, 'scripts/tailwind/bestandsabgleich-erlaubt.json'), 'utf8')) as { erlaubt: unknown[] };
    expect(liste.erlaubt).toEqual([]);
  });
});
