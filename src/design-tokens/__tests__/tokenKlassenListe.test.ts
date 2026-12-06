/**
 * @GS-005 Die erzeugte Klassenliste der Prüfseite deckt jede Namensliste ab (Plan Schritt 3).
 * Liest `global.css` und `tokenKlassen.generated.ts` unabhängig vom Erzeuger: jede Farb-, Abstands-, Radius-, Schatten-,
 * Schriftgrößen- und Rahmenbreiten-Variable muss als ganze Klasse in der Liste stehen, und jede Klasse der Liste muss zu
 * einer Variable gehören. Ohne ganze Zeichenketten fände der Klassen-Scan von Tailwind sie nicht.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const globalCss = readFileSync(resolve(WURZEL, 'src/styles/global.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const wurzel = globalCss.slice(globalCss.indexOf(':root'), globalCss.indexOf('[data-theme', globalCss.indexOf(':root')));
const liste = readFileSync(resolve(WURZEL, 'src/dev/gestaltung/tokenKlassen.generated.ts'), 'utf8');

const variablen = (prefix: string): string[] => [...new Set([...wurzel.matchAll(new RegExp(`(--${prefix}-[a-z0-9-]+)\\s*:`, 'g'))].map((m) => m[1].slice(prefix.length + 3)))];
const klassenDerListe = new Set([...liste.matchAll(/'([a-z0-9:-]+)'/g)].map((m) => m[1]));

const ERWARTUNG: [string, string, (n: string) => string][] = [
  ['color', 'Farben', (n) => `bg-${n}`],
  ['spacing', 'Abstände', (n) => `p-${n}`],
  ['font-size', 'Schriftgrößen', (n) => `text-${n}`],
  ['font-weight', 'Schriftgewichte', (n) => `font-${n}`],
  ['border-radius', 'Radien', (n) => `rounded-${n}`],
  ['shadow', 'Schatten', (n) => `shadow-${n === 'focus' ? 'ring-focus' : n === 'focus-error' ? 'ring-focus-error' : n}`],
  ['border-width', 'Rahmenbreiten', (n) => `border-w-${n}`],
];

describe('@GS-005 tokenKlassen.generated.ts deckt jede Namensliste ab', () => {
  for (const [prefix, titel, klasse] of ERWARTUNG) {
    it(`@GS-005 ${titel}: jede Variable --${prefix}-* steht als ganze Klasse in der Liste`, () => {
      const namen = variablen(prefix);
      expect(namen.length).toBeGreaterThan(0);
      for (const n of namen) { expect(klassenDerListe, `${klasse(n)} fehlt`).toContain(klasse(n)); }
    });
  }

  it('@GS-005 jede Klasse der Liste gehört zu einer Variable (keine Klasse ohne Token)', () => {
    const soll = new Set(ERWARTUNG.flatMap(([prefix, , klasse]) => variablen(prefix).map(klasse)));
    for (const k of klassenDerListe) { expect(soll, `${k} hat keine Variable`).toContain(k); }
  });
});
