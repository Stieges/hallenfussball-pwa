/**
 * Tailwind-Theme aus den Design-Tokens (Plan Schritt 2, @GS-003 bis @GS-006): Namensliste, Breakpoints, Themen-Varianten.
 * Die Tests sind aus dem Gherkin des Records `docs/anforderungen/plattform/2026-12-04_gestaltungstechnik-tailwind.md` geschrieben:
 * Sie lesen `global.css`, `breakpoints.ts`, `spacing.ts` und `useTheme.tsx` unabhängig vom Erzeuger und bauen das CSS mit dem
 * echten Tailwind-Compiler aus der echten Eintrittsdatei (Klassen werden vorgegeben, nicht gescannt).
 * Die Messungen im Browser (Farbe folgt dem Token, Schatten je Thema) stehen in `scripts/tailwind/browser/tokenKlassen.test.ts`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { compile } from '@tailwindcss/node';
import { describe, expect, it } from 'vitest';
import { erzeugeNamen, gleichlaufFehler } from '../../../scripts/generate-tailwind-names.cjs';
import { breakpoints } from '../breakpoints';
import { spacing } from '../spacing';

const WURZEL = resolve(__dirname, '..', '..', '..');
const lies = (pfad: string): string => readFileSync(resolve(WURZEL, pfad), 'utf8');
const globalCss = lies('src/styles/global.css');
const eintritt = lies('src/styles/tailwind.css');
const namen = lies('src/styles/tailwind-names.generated.css');
const ohneKommentare = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '');

/** Baut das CSS der echten Eintrittsdatei für genau diese Klassen (Tailwind-Compiler, keine Dateisuche). */
async function bau(klassen: string[]): Promise<string> {
  const pfad = resolve(WURZEL, 'src/styles/tailwind.css');
  const kompiliert = await compile(eintritt, { base: dirname(pfad), onDependency: () => undefined });
  return kompiliert.build(klassen);
}

/** Variablen, die der erste `:root`-Block der globalen Stildatei mit dem Präfix definiert (eigene, vom Erzeuger unabhängige Lesart). */
function wurzel(praefix: string): Map<string, string> {
  const start = globalCss.indexOf(':root');
  const ende = globalCss.indexOf('\n}', start);
  const block = ohneKommentare(globalCss.slice(start, ende));
  const karte = new Map<string, string>();
  for (const m of block.matchAll(new RegExp(`^\\s*(${praefix}[a-z0-9-]*)\\s*:\\s*([^;]+);`, 'gm'))) { karte.set(m[1], m[2].trim()); }
  return karte;
}
/** `--a: var(--b);`-Zeilen der Namensliste als Karte Name → Verweis. */
const verweise = (text: string): Map<string, string> => new Map([...ohneKommentare(text).matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*var\((--[a-z0-9-]+)\);/gm)].map((m) => [m[1], m[2]]));
const kebab = (s: string): string => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();

describe('@GS-005 Namensliste und globale Stildatei laufen zusammen', () => {
  it('@GS-005 jede --color-*, --spacing-*, --font-weight-*-Variable im :root hat in der Namensliste einen Selbstverweis', () => {
    const liste = verweise(namen);
    let gezaehlt = 0;
    for (const praefix of ['--color-', '--spacing-', '--font-weight-']) {
      for (const name of wurzel(praefix).keys()) {
        gezaehlt++;
        expect(liste.get(name), `${name} fehlt in der Namensliste oder verweist nicht auf sich selbst`).toBe(name);
      }
    }
    expect(gezaehlt).toBeGreaterThan(190);
  });

  it('@GS-005 die Namensliste enthält keinen Namen, den die globale Stildatei nicht hat (Selbstverweise und Namensraum-Abbildungen)', () => {
    const imWurzel = new Set([...wurzel('--').keys()]);
    for (const [name, ziel] of verweise(namen)) {
      expect(imWurzel.has(ziel), `${name} verweist auf ${ziel}, das im :root fehlt`).toBe(true);
      if (name !== ziel) { expect(name).toMatch(/^--(text|radius)-/); }
    }
  });

  it('@GS-005 Schriftgrößen und Rundungen: --font-size-* heißt --text-*, --border-radius-* heißt --radius-*, immer als Verweis', () => {
    const liste = verweise(namen);
    for (const name of wurzel('--font-size-').keys()) { expect(liste.get(`--text-${name.slice('--font-size-'.length)}`)).toBe(name); }
    for (const name of wurzel('--border-radius-').keys()) { expect(liste.get(`--radius-${name.slice('--border-radius-'.length)}`)).toBe(name); }
  });

  it('@GS-005 keine Wertezeile in der Namensdatei: jede Deklaration ist ein Verweis var(--…) (keine zweite Wertetabelle)', () => {
    const deklarationen = [...ohneKommentare(namen).matchAll(/^\s*(--[a-z0-9-]+|[a-z-]+)\s*:\s*([^;]+);/gm)];
    expect(deklarationen.length).toBeGreaterThan(200);
    for (const [zeile, , wert] of deklarationen) { expect(wert.trim(), zeile.trim()).toMatch(/^var\(--[a-z0-9-]+\)$/); }
  });

  it('@GS-005 die Namensliste ist erneuert (Gleichlauf-Test grün) und der Erzeuger liefert genau den eingecheckten Text', () => {
    expect(gleichlaufFehler(globalCss, namen)).toEqual([]);
    expect(erzeugeNamen(globalCss)).toBe(namen);
  });

  it('@GS-005 kommt in global.css eine Variable hinzu und die Namensliste wurde nicht erneuert, wird der Gleichlauf-Test rot', () => {
    const mehr = globalCss.replace(':root {', ':root {\n  --color-neu-im-test: #123456;');
    const fehler = gleichlaufFehler(mehr, namen);
    expect(fehler).toHaveLength(1);
    expect(fehler[0]).toContain('--color-neu-im-test');
  });

  it('@GS-005 fällt in global.css eine Variable weg und die Namensliste wurde nicht erneuert, wird der Gleichlauf-Test rot', () => {
    const weniger = globalCss.replace(/^\s*--color-primary-glow:[^;]*;\n/m, '');
    expect(weniger).not.toBe(globalCss);
    const fehler = gleichlaufFehler(weniger, namen);
    expect(fehler).toHaveLength(1);
    expect(fehler[0]).toContain('--color-primary-glow');
  });

  it('@GS-005 benannte Abstände: die Namensliste kennt genau xs bis xxl aus spacing.ts, und die Werte im :root sind dieselben', () => {
    const liste = verweise(namen);
    const imNamen = [...liste.keys()].filter((n) => n.startsWith('--spacing-')).map((n) => n.slice('--spacing-'.length)).sort();
    expect(imNamen).toEqual(Object.keys(spacing).sort());
    for (const [schluessel, wert] of Object.entries(spacing)) { expect(wurzel('--spacing-').get(`--spacing-${schluessel}`)).toBe(wert); }
  });
});

describe('@GS-005 npm run tokens:check prüft die Namensliste mit', () => {
  it('@GS-005 tokens:check ist grün, wenn die Namensliste erneuert ist, und package.json hat tokens:generate', () => {
    const paket = JSON.parse(lies('package.json')) as { scripts: Record<string, string> };
    expect(paket.scripts['tokens:generate']).toBe('node scripts/generate-tailwind-names.cjs');
    const lauf = spawnSync('node', ['scripts/check-design-token-sync.cjs'], { cwd: WURZEL, encoding: 'utf8' });
    expect(lauf.status, lauf.stdout.slice(-600)).toBe(0);
    expect(lauf.stdout).toContain('tailwind-names.generated.css');
  });
});

describe('@GS-005 die Eintrittsdatei bindet Namensliste und Breakpoints in der richtigen Reihenfolge ein', () => {
  it('@GS-005 die Namensliste ist eingebunden, nach der Zeile @theme { --*: initial; } (initial setzt sonst alles zurück)', () => {
    const css = ohneKommentare(eintritt);
    const initial = css.search(/@theme\s*\{\s*--\*\s*:\s*initial\s*;?\s*\}/);
    const eingebunden = css.search(/@import\s+["']\.\/tailwind-names\.generated\.css["']/);
    expect(initial).toBeGreaterThanOrEqual(0);
    expect(eingebunden).toBeGreaterThan(initial);
  });

  it('@GS-005 die Namensliste erzeugt keine eigene Zeile --color-primary: im ausgelieferten CSS (Selbstverweis, keine Ausgabe)', async () => {
    const css = await bau(['bg-primary', 'text-primary', 'border-primary', 'p-md', 'shadow-md', 'text-md', 'rounded-md', 'font-bold']);
    expect(css).toContain('var(--color-primary)');
    expect(css).not.toMatch(/--color-primary\s*:/);
    expect(css).not.toMatch(/--spacing-md\s*:/);
    expect(css).not.toMatch(/--font-weight-bold\s*:/);
  });
});

describe('@GS-005 Klassen auf Token-Namen (Plan Schritt 2, Messschritt 1: benannte Abstände ohne --spacing-Basis)', () => {
  it('@GS-005 p-md, gap-md, w-md, min-h-md und -mt-md verweisen auf var(--spacing-md)', async () => {
    const css = await bau(['p-md', 'gap-md', 'w-md', 'min-h-md', '-mt-md']);
    expect(css).toMatch(/\.p-md\s*\{\s*padding:\s*var\(--spacing-md\)/);
    expect(css).toMatch(/\.gap-md\s*\{\s*gap:\s*var\(--spacing-md\)/);
    expect(css).toMatch(/\.w-md\s*\{\s*width:\s*var\(--spacing-md\)/);
    expect(css).toMatch(/\.min-h-md\s*\{\s*min-height:\s*var\(--spacing-md\)/);
    expect(css).toMatch(/\.-mt-md\s*\{\s*margin-top:\s*calc\(var\(--spacing-md\)\s*\*\s*-1\)/);
  });

  it('@GS-003 p-md bleibt erlaubt (erzeugt Innenabstand aus dem Token), nackte Zahlen wie p-4 erzeugen nichts', async () => {
    expect(await bau(['p-md'])).toContain('var(--spacing-md)');
    expect(await bau(['p-4', 'gap-3', 'w-5', 'm-2'])).not.toMatch(/\.(p-4|gap-3|w-5|m-2)\b/);
  });

  it('@GS-004 min-h-(--touch-target-minimum) erzeugt min-height aus der vorhandenen Token-Variable', async () => {
    expect(await bau(['min-h-(--touch-target-minimum)'])).toMatch(/min-height:\s*var\(--touch-target-minimum\)/);
  });

  it('@GS-005 Farben, Schriftgrößen, Rundungen und Schriftgewichte verweisen auf die Variablen der globalen Stildatei', async () => {
    const css = await bau(['bg-primary', 'text-text-primary', 'text-md', 'rounded-md', 'font-bold', 'border-primary']);
    expect(css).toMatch(/background-color:\s*var\(--color-primary\)/);
    expect(css).toMatch(/color:\s*var\(--color-text-primary\)/);
    expect(css).toMatch(/font-size:\s*var\(--font-size-md\)/);
    expect(css).toMatch(/border-radius:\s*var\(--border-radius-md\)/);
    expect(css).toMatch(/font-weight:\s*var\(--font-weight-bold\)/);
    expect(css).toMatch(/border-color:\s*var\(--color-primary\)/);
  });

  it('@GS-005 outline-w-<name> gibt outline-width aus var(--border-width-<name>) aus, border-w-<name> entsprechend die Rahmenbreite', async () => {
    const css = await bau(['outline-w-thin', 'outline-w-medium', 'outline-w-strong', 'border-w-thin', 'border-w-medium', 'border-w-strong']);
    for (const name of ['thin', 'medium', 'strong']) {
      expect(css).toMatch(new RegExp(`\\.outline-w-${name}\\s*\\{\\s*outline-width:\\s*var\\(--border-width-${name}\\)`));
      expect(css).toMatch(new RegExp(`\\.border-w-${name}\\s*\\{\\s*border-width:\\s*var\\(--border-width-${name}\\)`));
    }
  });
});

describe('@GS-006 Themen: Schatten und Varianten (Quelltext-Seite; Messung im Browser siehe tokenKlassen.test.ts)', () => {
  /** Token `--shadow-<token>` → Klasse `shadow-<klasse>`; die Fokus-Schatten heißen `ring-focus…`, weil `shadow-focus` mit der Schattenfarbe aus `--color-focus` zusammenfiele. */
  const SCHATTEN: [string, string][] = [['sm', 'sm'], ['md', 'md'], ['lg', 'lg'], ['xl', 'xl'], ['focus', 'ring-focus'], ['focus-error', 'ring-focus-error']];

  it('@GS-006 shadow-<name> gibt box-shadow aus var(--shadow-<token>) aus: der Wert wird nicht eingebacken', async () => {
    const css = await bau(SCHATTEN.map(([, klasse]) => `shadow-${klasse}`));
    for (const [token, klasse] of SCHATTEN) {
      expect(css).toMatch(new RegExp(`\\.shadow-${klasse}\\s*\\{\\s*box-shadow:\\s*var\\(--shadow-${token}\\)\\s*;?\\s*\\}`));
    }
    const regeln = [...css.matchAll(/\.shadow-[a-z-]+\s*\{[^}]*\}/g)].map((m) => m[0]).join('\n');
    expect(regeln).not.toMatch(/rgba?\(|#[0-9a-f]{3,8}\b|\dpx/i);
    expect(regeln).not.toContain('--tw-shadow');
    expect(css).not.toContain('color-mix');
  });

  it('@GS-006 jeder Schatten im :root hat eine Klasse, und kein Klassenname fällt mit einem Farbnamen zusammen (sonst entstünde Schattenfarbe mit color-mix)', () => {
    const tokens = [...wurzel('--shadow-').keys()].map((n) => n.slice('--shadow-'.length)).sort();
    expect(SCHATTEN.map(([t]) => t).sort()).toEqual(tokens);
    const klassen = [...ohneKommentare(namen).matchAll(/@utility shadow-([a-z-]+)\s*\{/g)].map((m) => m[1]).sort();
    expect(klassen).toEqual(SCHATTEN.map(([, k]) => k).sort());
    const farben = new Set([...wurzel('--color-').keys()].map((n) => n.slice('--color-'.length)));
    for (const k of klassen) { expect(farben.has(k), `shadow-${k} fällt mit der Farbe --color-${k} zusammen`).toBe(false); }
  });

  it('@GS-006 jede Themen-Variante zeigt auf ein Attribut, das useTheme setzt (und nicht auf die Klasse dark)', () => {
    const css = ohneKommentare(eintritt);
    const varianten = [...css.matchAll(/@custom-variant\s+(theme-[a-z]+)\s*\(([^;]+)\);/g)];
    expect(varianten.map((v) => v[1]).sort()).toEqual(['theme-dark', 'theme-hc', 'theme-light']);
    const hook = lies('src/hooks/useTheme.tsx');
    const setztWerte = [...hook.matchAll(/resolvedTheme:\s*((?:'[a-z-]+'\s*\|?\s*)+)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1]));
    expect([...new Set(setztWerte)].sort()).toEqual(['dark', 'high-contrast', 'light']);
    expect(hook).toContain("root.setAttribute('data-theme', resolvedTheme)");
    const erwartet: Record<string, string> = { 'theme-light': 'light', 'theme-dark': 'dark', 'theme-hc': 'high-contrast' };
    for (const [, name, selektor] of varianten) {
      expect(selektor, name).toContain(`[data-theme="${erwartet[name]}"]`);
      expect(selektor, name).not.toMatch(/\.dark|\.light|\.high-contrast/);
    }
  });

  it('@GS-006 es gibt keine eigene Variante dark: mit Klassen-Selektor (zweite Wahrheit neben data-theme, E-6)', () => {
    expect(ohneKommentare(eintritt)).not.toMatch(/@custom-variant\s+dark\b/);
  });
});

describe('@GS-003 Breakpoint-Namen und Gleichlauf mit breakpoints.ts (E-5)', () => {
  const imEintritt = (): Map<string, string> => new Map([...ohneKommentare(eintritt).matchAll(/--breakpoint-([a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

  it('@GS-005 Breakpoints gleich breakpoints.ts: gleiche Namen (kebab) und gleiche Werte in Bildpunkten', () => {
    const soll = new Map(Object.entries(breakpoints).map(([name, wert]) => [kebab(name), wert]));
    expect(Object.fromEntries(imEintritt())).toEqual(Object.fromEntries(soll));
  });

  it('@GS-003 Breakpoint-Namen sind nicht sm, md, lg, xl, 2xl', async () => {
    for (const verboten of ['sm', 'md', 'lg', 'xl', '2xl']) { expect([...imEintritt().keys()], verboten).not.toContain(verboten); }
    const css = await bau(['sm:flex', 'md:flex', 'lg:flex', 'xl:flex', '2xl:flex', 'md:hidden']);
    expect(css).not.toMatch(/@media/);
    expect(css).not.toMatch(/\.(sm|md|lg|xl|2xl)\\:/);
  });

  it('@GS-005 jeder Breakpoint wird als Mindestbreite in Bildpunkten ausgegeben und nach Größe sortiert', async () => {
    const namenListe = [...imEintritt().keys()];
    const css = await bau(namenListe.map((n) => `${n}:flex`));
    const breiten = [...css.matchAll(/@media \(width >= (\d+)px\)/g)].map((m) => Number(m[1]));
    expect(breiten).toEqual(Object.values(breakpoints).map((w) => parseInt(w, 10)).sort((a, b) => a - b));
  });
});
