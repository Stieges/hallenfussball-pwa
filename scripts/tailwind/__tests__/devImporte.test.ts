/**
 * Plan Schritt 4 (ohne eigene Kennung, Planinhalt zu @GS-007, Review PR 610 B1): `src/dev` ist vom Bestandsabgleich und vom Klassen-Scan
 * ausgenommen. Damit das nicht umgangen werden kann, darf außerhalb von `src/dev` nur `src/App.tsx` daraus importieren, und nur im
 * Entwicklungs-Zweig (`import.meta.env.DEV ? … : …`).
 */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { devImporte, pruefeDevImporte, sammleQuellenFuerDevImporte } from '../dev-importe.mjs';

interface Quelle { datei: string; text: string }
const pruefe = pruefeDevImporte as (q: Quelle[]) => string[];
const zaehle = devImporte as (q: Quelle[]) => { datei: string; ziel: string }[];
const sammle = sammleQuellenFuerDevImporte as (wurzel: string) => Quelle[];
const WURZEL = resolve(__dirname, '..', '..', '..');

/** Zeitgrenze für Tests, die den ganzen Quellbaum lesen: unter Rechnerlast (Commit-Hook neben anderen Läufen) dauert das länger als die üblichen 5 s; geprüft wird ein Zustand, keine Zeit. */
const ZEITGRENZE_UNTER_LAST_MS = 30_000;

const DEV_ZWEIG = "const P = import.meta.env.DEV\n  ? lazyWithRetry(\n    () => import('./dev/gestaltung/GestaltungPruefseite').then(m => ({ default: m.X })),\n    'X'\n  )\n  : null;\n";

describe('src/dev wird nur im Entwicklungs-Zweig von App.tsx importiert (Review PR 610, B1)', () => {
  it('ein statischer Import aus src/dev in einer Seite wird gemeldet', () => {
    const b = pruefe([{ datei: 'src/screens/X.tsx', text: "import { P } from '../dev/gestaltung/GestaltungPruefseite';\n" }]);
    expect(b).toHaveLength(1);
    expect(b[0]).toContain('src/screens/X.tsx');
  });

  it('ein dynamischer Import aus src/dev in einem Feature wird gemeldet', () => {
    expect(pruefe([{ datei: 'src/features/a/X.tsx', text: "const L = () => import('../../dev/gestaltung/GestaltungPruefseite');\n" }])).toHaveLength(1);
  });

  it('der Import in App.tsx im DEV-Zweig bleibt grün (Gegenprobe)', () => {
    expect(pruefe([{ datei: 'src/App.tsx', text: DEV_ZWEIG }])).toEqual([]);
  });

  it('der Import in App.tsx ohne DEV-Zweig wird gemeldet', () => {
    const b = pruefe([{ datei: 'src/App.tsx', text: "const P = lazy(() => import('./dev/gestaltung/GestaltungPruefseite'));\n" }]);
    expect(b).toHaveLength(1);
    expect(b[0]).toContain('DEV');
  });

  it('Importe innerhalb von src/dev und Tests sind erlaubt', () => {
    expect(pruefe([{ datei: 'src/dev/gestaltung/A.tsx', text: "import { T } from './tokenKlassen.generated';\nimport x from '../andere/B';\n" }])).toEqual([]);
  });

  it('ein Ordner mit dem Namen dev an anderer Stelle (src/core/dev) ist kein Treffer', () => {
    expect(pruefe([{ datei: 'src/screens/X.tsx', text: "import { y } from '../core/dev/helfer';\n" }])).toEqual([]);
  });

  it('beim Sammeln werden Tests und src/dev schon ausgelassen (Review PR 611, H7)', () => {
    const quellen = sammle(WURZEL);
    expect(quellen.length).toBeGreaterThan(100);
    expect(quellen.filter((q) => /__tests__|\.test\.|^src\/dev\//.test(q.datei)).map((q) => q.datei)).toEqual([]);
  }, ZEITGRENZE_UNTER_LAST_MS);

  it('Positiv-Kontrolle: im echten Bestand importiert genau src/App.tsx aus src/dev (genau einmal)', () => {
    expect(zaehle(sammle(WURZEL)).map((x) => x.datei)).toEqual(['src/App.tsx']);
  }, ZEITGRENZE_UNTER_LAST_MS);

  it('am echten Bestand importiert außerhalb von src/dev nur der DEV-Zweig in App.tsx', () => {
    expect(pruefe(sammle(WURZEL))).toEqual([]);
  }, ZEITGRENZE_UNTER_LAST_MS);
});
