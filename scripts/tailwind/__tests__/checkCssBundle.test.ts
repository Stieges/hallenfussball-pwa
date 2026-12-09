/**
 * @GS-010 Paketprüfung `scripts/check-css-bundle.mjs`: das ausgelieferte Stilpaket enthält keine Technik der
 * Sperrliste für Chrome 109. Jeder Test arbeitet mit einem kleinen, selbst gebauten `dist`-Ordner (Fixture) und
 * wird bei falscher Umsetzung rot; dazu eine Gegenprobe mit der benannten Bestands-Ausnahme.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { compile } from '@tailwindcss/node';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { SPERRLISTE, findeImCss, findeNeueFunktionen, pruefeDist, chunkName } from '../../check-css-bundle.mjs';

interface Grenzen { ausnahmen: { merkmal: string; wert?: string; anzahl: number; grund: string; datei: string }[]; baseline: Record<string, Record<string, number>> }
interface Ergebnis { fehler: string[] }
const pruefe = pruefeDist as (dist: string, grenzen: Grenzen) => Ergebnis;
const finde = findeImCss as (css: string, merkmal: { id: string; muster: RegExp | null }) => unknown[];
const sperrliste = SPERRLISTE as { id: string; muster: RegExp | null }[];
const neueFunktionen = findeNeueFunktionen as (text: string) => { funktion: string }[];
const chunk = chunkName as (datei: string) => string;

const WURZEL = resolve(__dirname, '..', '..', '..');
const grenzenDatei = JSON.parse(readFileSync(join(WURZEL, 'scripts', 'css-bundle-grenzen.json'), 'utf8')) as Grenzen;
const KEINE: Grenzen = { ausnahmen: [], baseline: {} };
const aufraeumen: string[] = [];
afterAll(() => aufraeumen.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Baut ein dist mit CSS- und JS-Dateien. */
function dist(dateien: Record<string, string>): string {
  const ordner = mkdtempSync(join(tmpdir(), 'css-bundle-'));
  aufraeumen.push(ordner);
  mkdirSync(join(ordner, 'assets'));
  for (const [name, inhalt] of Object.entries(dateien)) writeFileSync(join(ordner, 'assets', name), inhalt);
  return ordner;
}
const css = (inhalt: string, grenzen: Grenzen = KEINE): Ergebnis => pruefe(dist({ 'a-abc123.css': inhalt }), grenzen);

describe('@GS-010 Sperrliste: jedes Merkmal lässt die Prüfung anschlagen', () => {
  const faelle: [string, string, string][] = [
    ['color-mix(', '.a{color:color-mix(in srgb,red 50%,blue)}', 'color-mix'],
    ['oklch(', '.a{color:oklch(60% .2 250)}', 'oklch-oklab-lab-lch'],
    ['oklab(', '.a{color:oklab(.6 .1 .1)}', 'oklch-oklab-lab-lch'],
    ['lab(', '.a{color:lab(50% 40 59)}', 'oklch-oklab-lab-lch'],
    ['lch(', '.a{color:lch(50% 40 59)}', 'oklch-oklab-lab-lch'],
    ['relative Farbsyntax', '.a{color:rgb(from red r g b)}', 'relative-farbsyntax'],
    ['Verlauf mit Farbraum', '.a{background-image:linear-gradient(in oklab,red,blue)}', 'verlauf-farbraum'],
    ['light-dark(', '.a{color:light-dark(#fff,#000)}', 'light-dark'],
    ['@scope', '@scope (.card){img{border:0}}', 'scope'],
    ['verschachtelte Regel', '.a{color:red;&:hover{color:blue}}', 'verschachtelung'],
    ['@media in einem Regelblock (ohne &)', '.a{color:red;@media (min-width:600px){color:blue}}', 'verschachtelung'],
    ['@supports in einem Regelblock (ohne &)', '.a{color:red;@supports (display:grid){display:grid}}', 'verschachtelung'],
    ['@container in einem Regelblock (ohne &)', '.a{color:red;@container (min-width:300px){color:blue}}', 'verschachtelung'],
    ['@layer in einem Regelblock (ohne &)', '.a{color:red;@layer x{color:blue}}', 'verschachtelung'],
    ['field-sizing', '.a{field-sizing:content}', 'field-sizing'],
    ['@starting-style', '.a{opacity:1;@starting-style{opacity:0}}', 'starting-style'],
    ['text-wrap', '.a{text-wrap:balance}', 'text-wrap'],
    ['allow-discrete (transition-behavior)', '.a{transition-behavior:allow-discrete}', 'transition-behavior'],
    [':user-valid', 'input:user-valid{border-color:green}', 'user-valid'],
    [':user-invalid', 'input:user-invalid{border-color:red}', 'user-valid'],
    ['scripting: none', '@media (scripting:none){.a{display:none}}', 'scripting-none'],
  ];
  for (const [name, eingabe, id] of faelle) {
    it(`@GS-010 Zeile 1 [Paket]: ${name} aus der Sperrliste lässt die Prüfung anschlagen`, () => {
      const r = css(eingabe);
      expect(r.fehler.length).toBeGreaterThan(0);
      expect(r.fehler[0]).toContain('a-abc123.css:1:');
      expect(r.fehler[0]).toContain(id);
    });
  }

  it('@GS-010 Zeile 2 [Paket]: ein Treffer scheitert mit Datei und Fundstelle, auch wenn Tailwind einen @supports-Rückfall mitliefert (bewusst streng)', () => {
    const r = css('.a{color:red}@supports (color:color-mix(in lab,red,red)){.a{color:color-mix(in oklab,red 50%,transparent)}}');
    expect(r.fehler.length).toBeGreaterThan(0);
    expect(r.fehler[0]).toContain('a-abc123.css:1:');
  });

  it('@GS-010 @media und @layer neben Regeln (nicht in einem Regelblock) sind keine Verschachtelung', () => {
    expect(css('@media (min-width:600px){.a{color:red}}@layer base{.b{color:blue}}@supports (display:grid){@media (min-width:1px){.c{display:grid}}}').fehler).toEqual([]);
  });

  it('@GS-010 ein Zeichen & in einer Zeichenkette oder einem Kommentar ist keine Verschachtelung', () => {
    expect(css('/* a & b */.a::after{content:"R&D"}').fehler).toEqual([]);
  });

  it('@GS-010 saubere Stile ohne Sperrmerkmale bleiben grün, auch @layer, @property und :where', () => {
    const sauber = '@layer theme,base,components,utilities;@layer utilities{.flex{display:flex}}@property --tw-x{syntax:"*";inherits:false}:where(.b){margin:0}@media (width>=48rem){.c{gap:1rem}}';
    expect(css(sauber).fehler).toEqual([]);
  });

  it('@GS-010 Muster [Paket]: :has( und @container im CSS-Text lassen die Prüfung nicht anschlagen (Chrome 105, am Hallen-PC gemessen)', () => {
    expect(css('body:has(.x){overflow:hidden}@container (min-width:20rem){.a{width:50cqw}}').fehler).toEqual([]);
  });

  it('@GS-010 das Wort from in @keyframes ist keine relative Farbsyntax (Mustertest)', () => {
    expect(css('@keyframes pulse{from{opacity:1}to{opacity:.5}}.a{animation:pulse 1s}').fehler).toEqual([]);
  });
});

describe('@GS-010 Probe-Baustein: Klassen aus den Gruppen der Sperrliste lassen die Prüfung anschlagen', () => {
  // Typische Ausgabe von Tailwind 4 für die Klassen der Gruppen (Beispielcode der Tailwind-Dokumentation)
  const probe: [string, string][] = [
    ['Deckkraft (bg-primary/50)', '.bg-primary\\/50{background-color:color-mix(in oklab,var(--color-primary) 50%,transparent)}'],
    ['Schatten mit Deckkraft', '.shadow-black\\/20{--tw-shadow-color:color-mix(in oklab,#000 20%,transparent)}'],
    ['Verlauf (bg-linear-to-r in oklch)', '.bg-linear-to-r\\/oklch{--tw-gradient-position:to right in oklch;background-image:linear-gradient(var(--tw-gradient-stops))}'],
    ['field-sizing-content', '.field-sizing-content{field-sizing:content}'],
    ['text-balance', '.text-balance{text-wrap:balance}'],
    ['transition-discrete', '.transition-discrete{transition-behavior:allow-discrete}'],
    ['user-valid:', '.user-valid\\:border-green:user-valid{border-color:green}'],
    ['noscript:', '@media (scripting:none){.noscript\\:hidden{display:none}}'],
  ];
  for (const [name, regel] of probe) {
    it(`@GS-010 Muster [Paket]: Beispielausgabe der Probeklasse ${name} schlägt an`, () => {
      expect(css(regel).fehler.length).toBeGreaterThan(0);
    });
  }
});

describe('@GS-010 benannte Bestands-Ausnahme: text-wrap in ScoreboardDesktop.module.css (Regel .name)', () => {
  const ausnahme = grenzenDatei.ausnahmen.find((a) => a.merkmal === 'text-wrap');

  it('@GS-010 Zeile 5 [Paket]: die benannte Bestands-Ausnahme text-wrap in ScoreboardDesktop (Regel .name) darf mit Datei und Grund in der Ausnahmeliste stehen', () => {
    expect(ausnahme?.datei).toBe('src/components/ui/molecules/ScoreboardDesktop.module.css');
    expect(ausnahme?.anzahl).toBe(1);
    expect(ausnahme?.grund.length).toBeGreaterThan(20);
    expect(grenzenDatei.ausnahmen.map((a) => a.merkmal)).toEqual(['text-wrap', 'relative-farbsyntax']);
  });

  it('@GS-010 Zeile 6 [Paket]: die bekannte Bestands-Ausnahme lässt die Prüfung nicht anschlagen, ein zweites Vorkommen von text-wrap (andere Datei, zweite Stelle, anderer Wert) schlägt an, neue Vorkommen bleiben gesperrt', () => {
    expect(css('._name_x1y2z{text-wrap:balance;overflow:hidden}', grenzenDatei).fehler).toEqual([]);
    const d = dist({ 'a-abc123.css': '._name_x1y2z{text-wrap:balance}', 'b-def456.css': '.titel{text-wrap:balance}' });
    expect(pruefe(d, grenzenDatei).fehler).toHaveLength(1);
    expect(css('._name_x{text-wrap:balance}._andere_y{text-wrap:balance}', grenzenDatei).fehler).toHaveLength(1);
    expect(css('._name_x{text-wrap:pretty}', grenzenDatei).fehler).toHaveLength(1);
    expect(css('.a{text-wrap:nowrap}', grenzenDatei).fehler).toHaveLength(1);
  });
});

describe('@GS-010 Ausnahmen und Baseline sind festgenagelt', () => {
  it('@GS-010 jede Ausnahme hat einen Wert, und eine Ausnahme ohne Wert gibt nichts frei', () => {
    for (const a of grenzenDatei.ausnahmen) expect(a.wert, a.merkmal).toBeTruthy();
    const ohneWert: Grenzen = { ausnahmen: [{ merkmal: 'text-wrap', anzahl: 5, grund: 'x', datei: 'y' }], baseline: {} };
    expect(css('.a{text-wrap:balance}', ohneWert).fehler).toHaveLength(1);
  });

  it('@GS-010 die Datei der text-wrap-Ausnahme enthält die Zeile genau so oft wie erlaubt', () => {
    const ausnahme = grenzenDatei.ausnahmen.find((a) => a.merkmal === 'text-wrap');
    const quelle = readFileSync(join(WURZEL, ausnahme?.datei ?? 'fehlt'), 'utf8').replace(/\s/g, '');
    expect(quelle.split('text-wrap:balance').length - 1).toBe(ausnahme?.anzahl);
  });

  it('@GS-010 die Baseline der Mischfarben steht fest (Erhöhung nur mit Review): monitor-display 10, design-tokens 1, sonst nichts', () => {
    expect(grenzenDatei.baseline).toEqual({ 'design-tokens': { 'color-mix': 1 }, 'monitor-display': { 'color-mix': 10 } });
  });

  it('@GS-010 die Paketprüfung läuft im postbuild jedes Baus', () => {
    const paket = JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(paket.scripts.postbuild).toContain('node scripts/check-css-bundle.mjs dist');
  });
});

describe('@GS-010 benannte Ausnahme: Merkmalsabfrage im Rückfall @layer properties von Tailwind', () => {
  const rueckfall = '@layer properties{@supports (((-webkit-hyphens:none)) and (not (margin-trim:block))) or ((-moz-orient:inline) and (not (color:rgb(from red r g b)))){*,:before,:after,::backdrop{--tw-shadow:0 0 #0000}}}';

  it('@GS-010 Zeile 7 [Paket]: die zweite benannte Ausnahme, die Merkmalsabfrage des Tailwind-Rückfalls (nur eine Abfrage, Anfangswerte), lässt die Prüfung nicht anschlagen', () => {
    expect(css(rueckfall, grenzenDatei).fehler).toEqual([]);
    // ohne die Ausnahme würde sie anschlagen: die Ausnahme ist also wirksam und nötig
    expect(css(rueckfall).fehler).toHaveLength(1);
  });

  it('@GS-010 ein echter Einsatz relativer Farbsyntax schlägt trotz der Ausnahme an', () => {
    expect(css('.a{color:rgb(from red r g b)}', grenzenDatei).fehler).toHaveLength(1);
    expect(css(`${rueckfall}.a{color:hsl(from red h s l)}`, grenzenDatei).fehler).toHaveLength(1);
  });

  it('@GS-010 ein zweites Vorkommen der Abfrage schlägt an', () => {
    expect(css(`${rueckfall}${rueckfall}`, grenzenDatei).fehler).toHaveLength(1);
  });
});

describe('@GS-010 Bestand: im Quell-CSS steht nur die benannte Ausnahme (Messschritt 26)', () => {
  function* cssDateien(ordner: string): Generator<string> {
    for (const eintrag of readdirSync(ordner, { withFileTypes: true })) {
      const pfad = join(ordner, eintrag.name);
      if (eintrag.isDirectory()) yield* cssDateien(pfad);
      else if (eintrag.name.endsWith('.css')) yield pfad;
    }
  }

  // Die Quelldateien von Tailwind (Eintrittsdatei, Namensliste, die Eintrittsdatei der Prüfseite unter src/dev) enthalten Direktiven (`@custom-variant … (&:where(…))`, `@theme`),
  // die der Bau übersetzt; ausgeliefert wird nur die Ausgabe, und die prüft `check-css-bundle` auf dist (siehe Gegenprobe unten).
  const TAILWIND_QUELLE = /(^|[\\/])(tailwind[^\\/]*|pruefseite)\.css$/;

  it('@GS-010 alle Stilbögen unter src haben außer text-wrap in ScoreboardDesktop keinen Treffer der Sperrliste', () => {
    const treffer: string[] = [];
    for (const datei of cssDateien(join(WURZEL, 'src'))) {
      if (TAILWIND_QUELLE.test(datei)) continue;
      const text = readFileSync(datei, 'utf8');
      for (const m of sperrliste) {
        for (const _t of finde(text, m)) treffer.push(`${datei.slice(WURZEL.length + 1)}: ${m.id}`);
      }
    }
    expect(treffer).toEqual(['src/components/ui/molecules/ScoreboardDesktop.module.css: text-wrap']);
  }, 60000);
});

describe('@GS-010 Tailwind-Ausgabe aus der echten Eintrittsdatei (Namensliste, Breakpoints, Themen-Varianten, Schatten)', () => {
  it('@GS-010 das gebaute CSS mit Token-Klassen, Breakpoint-Varianten, Themen-Varianten und Schatten hat keinen Treffer der Sperrliste außer der benannten Ausnahme', async () => {
    const pfad = join(WURZEL, 'src', 'styles', 'tailwind.css');
    const kompiliert = await compile(readFileSync(pfad, 'utf8'), { base: dirname(pfad), onDependency: () => undefined });
    const ausgabe = kompiliert.build([
      'bg-primary', 'text-text-primary', 'border-primary', 'p-md', 'gap-lg', 'w-md', 'min-h-(--touch-target-minimum)', 'text-md', 'rounded-lg', 'font-bold',
      'shadow-md', 'shadow-ring-focus', 'border-w-medium', 'outline-w-thin', 'tablet:flex', 'desktop:hidden', 'ultrawide:block', 'narrow-phone:p-sm',
      'theme-light:hidden', 'theme-dark:hidden', 'theme-hc:hidden', '@container',
    ]);
    expect(ausgabe).toContain('theme-light');
    expect(ausgabe).toContain('@media (width >= 768px)');
    const r = css(ausgabe, grenzenDatei);
    expect(r.fehler, r.fehler.join('\n')).toEqual([]);
  });
});

describe('@GS-010 Zählwächter für JS-Chunks (Review 3, M6)', () => {
  const basis: Grenzen = { ausnahmen: [], baseline: { LiveMatchDisplay: { 'color-mix': 2 } } };
  const kopf = 'const s=".x{color:color-mix(in srgb,red,blue)}";';

  it('@GS-010 gleiche Zahl wie in der Baseline bleibt grün', () => {
    expect(pruefe(dist({ 'LiveMatchDisplay-Ab12Cd34.js': `${kopf}${kopf}` }), basis).fehler).toEqual([]);
  });

  it('@GS-010 ein Chunk mit einer zusätzlichen color-mix( macht den Wächter rot', () => {
    const r = pruefe(dist({ 'LiveMatchDisplay-Ab12Cd34.js': `${kopf}${kopf}${kopf}` }), basis);
    expect(r.fehler).toHaveLength(1);
    expect(r.fehler[0]).toContain('LiveMatchDisplay');
  });

  it('@GS-010 ein Chunk ohne Eintrag in der Baseline darf kein Sperrmerkmal tragen', () => {
    expect(pruefe(dist({ 'Neu-Ab12Cd34.js': kopf }), basis).fehler).toHaveLength(1);
    expect(pruefe(dist({ 'Neu-Ab12Cd34.js': 'const a=1;' }), basis).fehler).toEqual([]);
  });

  it('@GS-010 weniger als die Baseline ist erlaubt', () => {
    expect(pruefe(dist({ 'LiveMatchDisplay-Ab12Cd34.js': kopf }), basis).fehler).toEqual([]);
  });

  it('@GS-010 der Chunk-Name ist der Dateiname ohne Hash', () => {
    expect(chunk('index-DkZ3x9Ab.js')).toBe('index');
    expect(chunk('react-vendor-Ab12Cd34.js')).toBe('react-vendor');
  });
});

describe('E-11 (Plan, ohne Szenario) neuere Laufzeit-Funktionen: build.target ergänzt keine Funktionen', () => {
  it('E-11 (Plan, ohne Szenario) der Wächter findet toSorted, Object.groupBy und Promise.withResolvers', () => {
    const treffer = neueFunktionen('a.toSorted(); Object.groupBy(x,f); Promise.withResolvers(); b.toReversed()').map((t) => t.funktion);
    expect(treffer).toEqual(expect.arrayContaining(['toSorted', 'Object.groupBy', 'Promise.withResolvers', 'toReversed']));
  });

  it('E-11 (Plan, ohne Szenario) Stand main: kein Treffer in den Programmdateien unter src', () => {
    const treffer: string[] = [];
    const geh = (ordner: string): void => {
      for (const eintrag of readdirSync(ordner, { withFileTypes: true })) {
        const name = eintrag.name;
        const pfad = join(ordner, name);
        if (eintrag.isDirectory()) {
          if (name !== '__tests__' && name !== 'test') geh(pfad);
        } else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name)) {
          for (const t of neueFunktionen(readFileSync(pfad, 'utf8'))) treffer.push(`${pfad.slice(WURZEL.length + 1)}: ${t.funktion}`);
        }
      }
    };
    geh(join(WURZEL, 'src'));
    expect(treffer).toEqual([]);
  }, 60000);
});

describe('@GS-010 Klasse container: verschachtelte Medienabfragen der Tailwind-Ausgabe', () => {
  const kompiliere = async (): Promise<string> => {
    const pfad = join(WURZEL, 'src', 'styles', 'tailwind.css');
    const kompiliert = await compile(readFileSync(pfad, 'utf8'), { base: dirname(pfad), onDependency: () => undefined });
    return kompiliert.build(['container']);
  };

  it('@GS-010 die rohe Ausgabe der Klasse container verschachtelt @media im Regelblock und lässt die Prüfung anschlagen (Chrome 112)', async () => {
    const r = css(await kompiliere());
    expect(r.fehler.some((f) => f.includes('verschachtelung'))).toBe(true);
  });

  it('@GS-010 mit dem Bauziel (Chrome 109) übersetzt hat die Klasse container keine Verschachtelung mehr', async () => {
    const { transform } = await import('lightningcss');
    const chrome109 = 109 << 16;
    const unten = transform({ filename: 'container.css', code: Buffer.from(await kompiliere()), targets: { chrome: chrome109 } }).code.toString();
    expect(css(unten, grenzenDatei).fehler, unten).toEqual([]);
  });
});
