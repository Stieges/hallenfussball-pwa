/**
 * Wächter für Tailwind-Klassen (Plan Schritt 4, @GS-003, @GS-004, @GS-006, @GS-008, @GS-016).
 * Eigener Scan, unabhängig vom ESLint-Plugin: liest `.tsx` (className-Attribute und Konstanten mit Suffix `Klassen`) und `*.module.css`
 * (`.ts` bewusst nicht, E-10). Die Fixtures setzen verbotene Klassen aus Teilen zusammen, damit Tailwinds Scanner sie nicht als echte Klassen findet.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { AUSNAHMEN, findeKlassenAusdruecke, zerlegeAusdruck, ladeKontext, machErzeugtFuer, sammleQuellen, scanneQuellen, veralteteAusnahmen } from '../../../scripts/tailwind/waechter-scan.mjs';

interface Quelle { datei: string; text: string }
interface Befund { datei: string; zeile: number; klasse: string; grund: string }
type Ctx = unknown;
const WURZEL = resolve(__dirname, '..', '..', '..');
const lade = ladeKontext as (wurzel: string) => Promise<Ctx>;
const scanne = scanneQuellen as (q: Quelle[], ctx: Ctx, ausnahmen?: unknown[]) => Promise<Befund[]>;
const sammle = sammleQuellen as (wurzel: string) => Quelle[];
interface Ausnahme { datei: string; klasse: string; grund: string }
const ausnahmen = AUSNAHMEN as Ausnahme[];
const veraltete = veralteteAusnahmen as (q: Quelle[], ctx: Ctx, a: Ausnahme[]) => Promise<Ausnahme[]>;
const finde = findeKlassenAusdruecke as (text: string) => { zeile: number; quelle: string; ausdruck: string }[];
const zerlege = zerlegeAusdruck as (ausdruck: string, module: unknown) => { tokens: string[] };
const erzeugtMit = machErzeugtFuer as (build: (t: string) => string, start: number) => (t: string) => boolean;

let ctx: Ctx;
beforeAll(async () => { ctx = await lade(WURZEL); }, 120000);

/** Zusammengesetzte Zeichenkette, damit der Scanner von Tailwind sie im Quelltext nicht als Klasse findet. */
const k = (...teile: string[]): string => teile.join('');
const BAUSTEIN = 'src/components/ui/atoms/Fixture.tsx';
const tsx = (klassen: string): Quelle[] => [{ datei: BAUSTEIN, text: `export const A = () => <div className="${klassen}">x</div>;\n` }];
const befunde = (klassen: string): Promise<Befund[]> => scanne(tsx(klassen), ctx, []);

describe('@GS-003 Eine Klasse mit freiem Wert lässt den Wächter rot werden', () => {
  const FAELLE: [string, string][] = [
    [k('p-', '[13px]'), 'freier Wert'],
    [k('text-', '[#fff]'), 'freier Wert'],
    [k('w-1', '/2'), 'Bruch'],
    [k('border-', '2'), 'nackte Zahl'],
    [k('z-', '10'), 'nackte Zahl'],
    [k('bg-primary', '/50'), 'Deckkraft'],
    [k('bg-red-', '500'), 'Standardpalette'],
    [k('m', 'd:hidden'), 'Breakpoint-Name'],
  ];
  for (const [klasse, stichwort] of FAELLE) {
    it(`@GS-003 ${klasse} macht den Wächter rot und nennt Datei, Klasse und Grund`, async () => {
      const b = await befunde(klasse);
      expect(b.length).toBeGreaterThan(0);
      expect(b[0].datei).toBe(BAUSTEIN);
      expect(b[0].klasse).toBe(klasse);
      expect(b[0].grund.toLowerCase()).toContain(stichwort.toLowerCase());
    });
  }

  it('@GS-003 @apply in einem Stilbogen wird rot', async () => {
    const b = await scanne([{ datei: 'src/components/ui/atoms/Fixture.module.css', text: `.a {\n  ${k('@', 'apply')} p-md;\n}\n` }], ctx, []);
    expect(b).toHaveLength(1);
    expect(b[0].grund).toContain('@apply');
    expect(b[0].zeile).toBe(2);
  });

  it('@GS-003 die Klasse p-md bleibt erlaubt', async () => {
    expect(await befunde('p-md')).toEqual([]);
  });

  it('@GS-003 min-w-10 ist verboten (nackte Zahl, nur die Null ist ausgenommen)', async () => {
    expect((await befunde(k('min-w-', '10'))).map((x) => x.klasse)).toEqual([k('min-w-', '10')]);
  });

  it('@GS-003 p-px ist verboten', async () => {
    expect((await befunde(k('p-', 'px'))).map((x) => x.klasse)).toEqual([k('p-', 'px')]);
  });

  it('@GS-003 outline-offset-2 ist verboten (nackte Zahl, erlaubt ist nur outline-offset-thin aus dem Token)', async () => {
    expect((await befunde(k('outline-offset-', '2'))).map((x) => x.klasse)).toEqual([k('outline-offset-', '2')]);
    expect(await befunde('outline-offset-thin')).toEqual([]);
  });

  it('@AP-018 @GS-003 der Wächter sieht die Rahmen-Klassen der angehaltenen Uhr an beiden Stellen (Konstante und className) und findet nichts Verbotenes', async () => {
    const soll = ['rounded-md', 'outline-dashed', 'outline-w-medium', 'outline-border-control', 'outline-offset-thin'];
    const konstante = finde(readFileSync(resolve(WURZEL, 'src/components/ui/molecules/scoreboardRahmen.tsx'), 'utf8')).filter((a) => a.quelle === 'rahmenAngehaltenKlassen');
    expect(konstante).toHaveLength(1);
    expect(zerlege(konstante[0].ausdruck, []).tokens).toEqual(soll);
    for (const datei of ['Scoreboard.tsx', 'ScoreboardDesktop.tsx']) {
      const text = readFileSync(resolve(WURZEL, 'src/components/ui/molecules', datei), 'utf8');
      expect(text, `${datei} nutzt die Konstante`).toContain('rahmenAngehaltenKlassen');
    }
    const ziel = sammle(WURZEL).filter((q) => q.datei.endsWith('molecules/scoreboardRahmen.tsx') || /molecules\/Scoreboard(Desktop)?\.tsx$/.test(q.datei));
    expect(ziel).toHaveLength(3);
    expect(await scanne(ziel, ctx, [])).toEqual([]);
  });

  it('@AP-018 @GS-003 Gegenprobe: ein verbotener Wert in der Konstante rahmenAngehaltenKlassen macht den Wächter rot', async () => {
    const text = `export const rahmenAngehaltenKlassen = 'rounded-md ${k('outline-offset-', '2')}';\n`;
    const b = await scanne([{ datei: 'src/components/ui/molecules/scoreboardRahmen.tsx', text }], ctx, []);
    expect(b.map((x) => x.klasse)).toEqual([k('outline-offset-', '2')]);
  });

  it('@GS-003 ein Präfix tw: ist verboten', async () => {
    expect((await befunde(k('tw', ':flex'))).map((x) => x.klasse)).toEqual([k('tw', ':flex')]);
  });

  it('@GS-003 eine dynamisch zusammengesetzte Klasse ist verboten', async () => {
    const q: Quelle[] = [{ datei: BAUSTEIN, text: 'export const A = ({ x }: { x: string }) => <div className={`p-${x}`}>x</div>;\n' }];
    const b = await scanne(q, ctx, []);
    expect(b).toHaveLength(1);
    expect(b[0].grund).toContain('dynamisch');
  });

  it('@GS-003 ein Datum oder eine Kennung in einer .ts-Datei löst nichts aus', async () => {
    const q: Quelle[] = [{ datei: 'src/core/util/datum.ts', text: "export const D = '2026-12-04'; export const ID = 'ab-12'; export const className = 'p-[13px] w-1/2';\n" }];
    expect(await scanne(q, ctx, [])).toEqual([]);
  });

  it('@GS-003 ein Bestandsname mit Ziffer, den Tailwind nicht kennt (icon-24), löst nichts aus', async () => {
    expect(await befunde('icon-24 karte-2')).toEqual([]);
  });

  it('@GS-003 eine Ausnahme aus der Liste unterdrückt genau diesen Befund, mit Begründung', async () => {
    const q = tsx(k('z-', '10'));
    const klasse = (await scanne(q, ctx, []))[0].klasse;
    expect(await scanne(q, ctx, [{ datei: BAUSTEIN, klasse, grund: 'Test' }])).toEqual([]);
    expect(await scanne(q, ctx, [{ datei: 'src/andere.tsx', klasse, grund: 'Test' }])).toHaveLength(1);
  });
});

describe('@GS-004 Eine Klasse auf einer vorhandenen Token-Variable bleibt erlaubt', () => {
  it('@GS-004 min-h-(--touch-target-minimum) bleibt grün, die Variable steht in global.css', async () => {
    expect(await befunde('min-h-(--touch-target-minimum)')).toEqual([]);
  });

  it('@GS-004 min-h-(--gibt-es-nicht) wird rot, die Variable steht nicht in global.css', async () => {
    const b = await befunde('min-h-(--gibt-es-nicht)');
    expect(b).toHaveLength(1);
    expect(b[0].grund).toContain('--gibt-es-nicht');
  });

  it('@GS-004 min-w-0 und inset-0 sind erlaubt (die Null ohne Einheit, E-7)', async () => {
    expect(await befunde('min-w-0 inset-0 top-0 m-0 gap-0 border-0')).toEqual([]);
  });
});

describe('@GS-006 Themen-Variante und Farbe', () => {
  it('@GS-006 die Variante dark: wird abgelehnt', async () => {
    const b = await befunde(k('dar', 'k:bg-surface'));
    expect(b.some((x) => x.grund.includes('dark:'))).toBe(true);
  });

  it('@GS-006 eine Themen-Variante zusammen mit einer Farb-Klasse im selben Klassentext wird rot', async () => {
    const b = await befunde('theme-hc:bg-primary bg-surface');
    expect(b.some((x) => x.grund.includes('Themen-Variante zusammen mit einer Farb-Klasse'))).toBe(true);
  });

  it('@GS-006 eine Themen-Variante ohne Farb-Klasse (theme-hc:flex-col) bleibt grün', async () => {
    expect(await befunde('theme-hc:flex-col')).toEqual([]);
  });
});

describe('@GS-008 Doppelweg: Stilbogen-Regel und Klasse für dieselbe Eigenschaft', () => {
  const MODUL = { datei: 'src/components/ui/atoms/Fixture.module.css', text: '.kasten {\n  padding: var(--spacing-xs);\n  color: var(--color-text-primary);\n}\n.nur-farbe {\n  color: var(--color-text-primary);\n}\n' };
  const tsxMit = (klassen: string): Quelle => ({
    datei: BAUSTEIN,
    text: `import styles from './Fixture.module.css';\nexport const A = () => <div className={\`${klassen}\`}>x</div>;\n`,
  });

  it('@GS-008 ein Baustein mit Modul-Klasse und einer Klasse für dieselbe Eigenschaft wird als Doppelweg gemeldet', async () => {
    const b = await scanne([MODUL, tsxMit('p-md ${styles.kasten}')], ctx, []);
    expect(b).toHaveLength(1);
    expect(b[0].grund).toContain('Doppelweg');
    expect(b[0].grund).toContain('padding');
  });

  it('@GS-008 ein Baustein, der nur den Stilbogen nutzt, wird nicht gemeldet', async () => {
    expect(await scanne([MODUL, tsxMit('${styles.kasten}')], ctx, [])).toEqual([]);
  });

  it('@GS-008 ein Baustein, der nur Klassen nutzt, wird nicht gemeldet', async () => {
    expect(await scanne([MODUL, tsxMit('p-md gap-sm')], ctx, [])).toEqual([]);
  });

  it('@GS-008 Modul-Klasse und Klasse für verschiedene Eigenschaften werden nicht gemeldet', async () => {
    expect(await scanne([MODUL, tsxMit('p-md ${styles["nur-farbe"]}')], ctx, [])).toEqual([]);
  });
});

describe('@GS-016 Klassen stehen nur in Bausteinen', () => {
  const seite = (pfad: string): Quelle[] => [{ datei: pfad, text: 'export const A = () => <div className="p-md">x</div>;\n' }];

  it('@GS-016 eine Seite außerhalb von ui/atoms, ui/molecules, layout und dev, die eine Klasse trägt, wird rot', async () => {
    for (const pfad of ['src/screens/Fixture.tsx', 'src/features/tournament-creation/Fixture.tsx', 'src/components/ui/Fixture.tsx']) {
      const b = await scanne(seite(pfad), ctx, []);
      expect(b, pfad).toHaveLength(1);
      expect(b[0].grund).toContain('E-3');
    }
  });

  it('@GS-016 derselbe Klassentext in einem Baustein unter ui/atoms oder ui/molecules bleibt grün', async () => {
    for (const pfad of ['src/components/ui/atoms/Fixture.tsx', 'src/components/ui/molecules/Fixture.tsx']) {
      expect(await scanne(seite(pfad), ctx, []), pfad).toEqual([]);
    }
  });

  it('@GS-016 layout und dev sind erlaubte Orte', async () => {
    for (const pfad of ['src/components/layout/Fixture.tsx', 'src/dev/gestaltung/Fixture.tsx']) {
      expect(await scanne(seite(pfad), ctx, []), pfad).toEqual([]);
    }
  });

  it('@GS-016 ein Ordner namens layout oder dev an anderer Stelle als src/components/layout und src/dev ist kein erlaubter Ort', async () => {
    for (const pfad of ['src/features/x/layout/Fixture.tsx', 'src/features/x/dev/Fixture.tsx', 'src/screens/ui/atoms/Fixture.tsx', 'src/components/x/ui/molecules/Fixture.tsx', 'src/components/dev/Fixture.tsx']) {
      const b = await scanne(seite(pfad), ctx, []);
      expect(b, pfad).toHaveLength(1);
      expect(b[0].grund).toContain('E-3');
    }
  });

  it('@GS-016 eine Seite mit nur Bestandsklassen (keine Tailwind-Klasse) bleibt grün', async () => {
    expect(await scanne([{ datei: 'src/screens/Fixture.tsx', text: 'export const A = () => <div className="karte karte--aktiv">x</div>;\n' }], ctx, [])).toEqual([]);
  });
});

describe('Ausnahmen sind eng (Review PR 611, W2)', () => {
  const kasten = k('p-', 'md');
  const quelle = (): Quelle[] => [{ datei: 'src/screens/Fixture.tsx', text: `export const A = () => <div className="${kasten}">x</div>;\n` }];

  it('eine Ausnahme unterdrückt nur den Befund mit exakt dieser Klasse in dieser Datei', async () => {
    const roh = await scanne(quelle(), ctx, []);
    expect(roh).toHaveLength(1);
    const klasse = roh[0].klasse;
    expect(await scanne(quelle(), ctx, [{ datei: 'src/screens/Fixture.tsx', klasse, grund: 'Test' }])).toEqual([]);
    expect(await scanne(quelle(), ctx, [{ datei: 'src/screens/Fixture.tsx', klasse: klasse.slice(0, 1), grund: 'Test' }])).toHaveLength(1);
    expect(await scanne(quelle(), ctx, [{ datei: 'src/screens/Andere.tsx', klasse, grund: 'Test' }])).toHaveLength(1);
  });

  it('eine Ausnahme ohne Begründung unterdrückt nichts', async () => {
    const roh = await scanne(quelle(), ctx, []);
    expect(await scanne(quelle(), ctx, [{ datei: 'src/screens/Fixture.tsx', klasse: roh[0].klasse, grund: '' }])).toHaveLength(1);
  });

  it('eine veraltete Ausnahme (ohne Treffer) wird gefunden, eine wirksame nicht', async () => {
    const roh = await scanne(quelle(), ctx, []);
    const wirksam = { datei: 'src/screens/Fixture.tsx', klasse: roh[0].klasse, grund: 'Test' };
    const veraltet = { datei: 'src/screens/Fixture.tsx', klasse: 'gibt-es-nicht', grund: 'Test' };
    expect(await veraltete(quelle(), ctx, [wirksam, veraltet])).toEqual([veraltet]);
  });
});

describe('Längenmessung des Übersetzers (Review PR 611, H2)', () => {
  it('ein Fehler beim Übersetzen verfälscht die Messung des nächsten Tokens nicht', () => {
    let css = 'a';
    const build = (t: string): string => {
      if (t === 'kaputt') {throw new Error('Übersetzer');}
      if (t === 'wirkt') {css += 'b';}
      return css;
    };
    const erzeugt = erzeugtMit(build, css.length);
    expect(erzeugt('kaputt')).toBe(false);
    expect(erzeugt('wirkungslos')).toBe(false);
    expect(erzeugt('wirkt')).toBe(true);
    expect(erzeugt('wirkt')).toBe(true);
  });
});

describe('Wächter am echten Bestand (@GS-003, @GS-016)', () => {
  it('die Ausnahmen sind genau eine, mit Datei, exakter Klasse und Begründung, und jede wirkt am Bestand', async () => {
    expect(ausnahmen).toHaveLength(1);
    for (const a of ausnahmen) { expect(a.datei.length).toBeGreaterThan(0); expect(a.klasse.length).toBeGreaterThan(0); expect(a.grund.length).toBeGreaterThan(10); }
    expect(await veraltete(sammle(WURZEL), ctx, ausnahmen)).toEqual([]);
  }, 120000);

  it('@GS-003 kein Befund unter src außer den benannten Ausnahmen', async () => {
    const quellen = sammle(WURZEL);
    expect(quellen.length).toBeGreaterThan(100);
    const b = await scanne(quellen, ctx);
    expect(b.map((x) => `${x.datei}:${x.zeile} ${x.klasse} (${x.grund})`)).toEqual([]);
  }, 120000);
});
