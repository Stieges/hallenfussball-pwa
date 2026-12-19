/**
 * @GS-002 Bestandsabgleich als harte Sperre: Erzeugt Tailwind eine Klasse, die der Bestand schon verwendet oder für die der
 * Bestand eine Regel hat (auch als CSS-Text im Programmcode), scheitert der Bau, außer die Klasse steht mit Begründung auf der
 * Erlaubt-Liste. Jeder Test ruft das Werkzeug wie der Bau auf (Prozess, Exit-Code) mit einem kleinen selbst gebauten
 * `dist`- und `src`-Ordner. Gegenproben: ohne Überschneidung Exit 0, Erlaubt-Liste gilt nur für ihre Klasse.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { klassenImStilblatt, ladeErlaubt } from '../bestandsabgleich.mjs';

const WURZEL = resolve(__dirname, '..', '..', '..');
const SKRIPT = join(WURZEL, 'scripts', 'tailwind', 'bestandsabgleich.mjs');
const stilblatt = klassenImStilblatt as (css: string) => Set<string>;
const lade = ladeErlaubt as (datei?: string) => { klasse: string; grund: string }[];
const aufraeumen: string[] = [];
afterAll(() => aufraeumen.forEach((d) => rmSync(d, { recursive: true, force: true })));

interface Ergebnis { exit: number | null; aus: string; fehler: string }
/** Baut dist (CSS mit `@layer utilities`), src (Dateien) und optional eine Erlaubt-Liste und ruft das Werkzeug auf. */
function lauf(utilities: string, src: Record<string, string>, erlaubt?: unknown, srcWurzel?: string): Ergebnis {
  const ordner = mkdtempSync(join(tmpdir(), 'bestandsabgleich-'));
  aufraeumen.push(ordner);
  mkdirSync(join(ordner, 'dist', 'assets'), { recursive: true });
  writeFileSync(join(ordner, 'dist', 'assets', 'a-abc123.css'), `@layer base{.basis{x:1}}@layer utilities{${utilities}}`);
  for (const [name, inhalt] of Object.entries(src)) {
    mkdirSync(dirname(join(ordner, 'src', name)), { recursive: true });
    writeFileSync(join(ordner, 'src', name), inhalt);
  }
  mkdirSync(join(ordner, 'src'), { recursive: true });
  const liste = join(ordner, 'erlaubt.json');
  writeFileSync(liste, JSON.stringify(erlaubt ?? { erlaubt: [] }));
  const r = spawnSync('node', [SKRIPT, join(ordner, 'dist'), srcWurzel ?? join(ordner, 'src'), '--erlaubt', liste], { encoding: 'utf8' });
  return { exit: r.status, aus: r.stdout, fehler: r.stderr };
}

const FLEX = '.flex{display:flex}';
const MD_HIDDEN = '.md\\:hidden{display:none}';
/** Name der Klasse nach der Umbenennung 2.0e (kein Tailwind-Breakpoint-Name mehr, E-5). */
const KOPF_NUR_MOBIL = '.schedule-kopf-nur-mobil{display:none}';

describe('@GS-002 Bestandsabgleich als Sperre (Bau scheitert bei Überschneidung)', () => {
  it('@GS-002 eine Bestandsklasse gleich einer Tailwind-Klasse macht den Abgleich rot (Exit 1)', () => {
    const r = lauf(FLEX, { 'A.tsx': 'export const A = () => <div className="flex karte">x</div>;' });
    expect(r.exit).toBe(1);
    expect(r.fehler).toContain('.flex');
    expect(r.fehler).toContain('A.tsx');
  });

  it('@GS-002 Klassen der Prüfseite unter src/dev zählen nicht zum Bestand: dieselbe Klasse in src/dev bleibt grün (Exit 0), außerhalb rot (Plan Schritt 3)', () => {
    const quelle = 'export const A = () => <div className="flex karte">x</div>;';
    expect(lauf(FLEX, { 'dev/gestaltung/A.tsx': quelle }).exit).toBe(0);
    expect(lauf(FLEX, { 'dev/gestaltung/A.tsx': quelle, 'B.tsx': quelle }).exit).toBe(1);
  });

  it('@GS-002 @GS-016 Tailwind-Orte: Klasse nur in ui/molecules verwendet bleibt grün (Exit 0); dieselbe Klasse zusätzlich in einer Bestandsdatei ist rot (Exit 1)', () => {
    const quelle = 'export const A = () => <div className="flex karte">x</div>;';
    expect(lauf(FLEX, { 'components/ui/molecules/A.tsx': quelle }).exit).toBe(0);
    expect(lauf(FLEX, { 'components/ui/atoms/A.tsx': quelle, 'components/layout/B.tsx': quelle }).exit).toBe(0);
    expect(lauf(FLEX, { 'components/ui/molecules/A.tsx': quelle, 'features/x/B.tsx': quelle }).exit).toBe(1);
  });

  it('@GS-002 @GS-016 eine Regel `.flex{}` in einem globalen Stilblatt bleibt auch neben einem Tailwind-Ort rot (Exit 1)', () => {
    const quelle = 'export const A = () => <div className="flex karte">x</div>;';
    expect(lauf(FLEX, { 'components/ui/molecules/A.tsx': quelle, 'styles/global.css': '.flex { display: flex; }' }).exit).toBe(1);
  });

  it('@GS-002 eine Regel im Programmcode, deren Klasse Tailwind erzeugt, macht den Abgleich rot (Exit 1)', () => {
    const r = lauf(MD_HIDDEN, { 'Stile.tsx': 'export const S = () => <style>{`\n  @media (min-width: 769px) {\n    .md\\\\:hidden {\n      display: none !important;\n    }\n  }\n`}</style>;' });
    expect(r.exit).toBe(1);
    expect(r.fehler).toContain('.md:hidden');
    expect(r.fehler).toContain('Regel im Programmcode');
  });

  // Beide Tests lesen den echten src-Ordner (rund 4000 Dateien, kalt über 5 s wegen Dateizugriffen unter Last, warm unter 1 s).
  // Das Werkzeug läuft deshalb einmal für beide Klassen; jeder Test prüft seine Klasse im selben Ergebnis. Das Zeitlimit gilt nur hier.
  const ECHTER_BESTAND_LIMIT_MS = 30_000;
  let echterBestand: Ergebnis | undefined;
  const laufEchterBestand = (): Ergebnis => (echterBestand ??= lauf(`${KOPF_NUR_MOBIL}${MD_HIDDEN}`, {}, undefined, join(WURZEL, 'src')));

  it('@GS-002 dieselbe Regel in der echten ScheduleDisplayStyles.tsx macht den Abgleich rot, sobald Tailwind die Klasse erzeugen würde (Fall K1 des Reviews PR 605, Klasse seit 2.0e umbenannt)', () => {
    const r = laufEchterBestand();
    expect(r.exit).toBe(1);
    expect(r.fehler).toContain('.schedule-kopf-nur-mobil');
    expect(r.fehler).toContain('ScheduleDisplayStyles.tsx');
  }, ECHTER_BESTAND_LIMIT_MS);

  it('@GS-002 die alte Klasse md:hidden hat im Bestand keine Regel und keine Verwendung mehr (Breakpoint-Name frei, E-5)', () => {
    // Im gemeinsamen Lauf ist nur die umbenannte Klasse eine Überschneidung; md:hidden darf nicht gemeldet werden.
    const r = laufEchterBestand();
    expect(r.fehler).not.toContain('.md:hidden');
  }, ECHTER_BESTAND_LIMIT_MS);

  it('@GS-002 eine Regel in einem globalen Stilblatt, deren Klasse Tailwind erzeugt, macht den Abgleich rot (Exit 1)', () => {
    const r = lauf('.tabular-nums{font-variant-numeric:tabular-nums}', { 'styles/global.css': '.tabular-nums {\n  font-variant-numeric: tabular-nums;\n}\n' });
    expect(r.exit).toBe(1);
    expect(r.fehler).toContain('Regel im Stilblatt');
  });

  it('@GS-002 eine Klasse auf der Erlaubt-Liste bleibt grün und wird ausgegeben', () => {
    const erlaubt = { erlaubt: [{ klasse: 'flex', grund: 'gleiche Eigenschaft und gleicher Wert wie die Bestandsregel' }] };
    const r = lauf(FLEX, { 'A.tsx': 'export const A = () => <div className="flex">x</div>;' }, erlaubt);
    expect(r.exit).toBe(0);
    expect(r.aus).toContain('erlaubt: .flex');
  });

  it('@GS-002 die Erlaubt-Liste gilt nur für ihre Klasse: eine zweite Überschneidung macht den Abgleich weiter rot', () => {
    const erlaubt = { erlaubt: [{ klasse: 'flex', grund: 'gleiche Eigenschaft und gleicher Wert wie die Bestandsregel' }] };
    const r = lauf(`${FLEX}.block{display:block}`, { 'A.tsx': 'export const A = () => <div className="flex block">x</div>;' }, erlaubt);
    expect(r.exit).toBe(1);
    expect(r.fehler).toContain('.block');
    expect(r.fehler).not.toContain('.flex:');
  });

  it('@GS-002 ohne Überschneidung Exit 0 (Gegenprobe: CSS-Modul-Regeln und Klassen ohne Tailwind-Gegenstück zählen nicht)', () => {
    const r = lauf(`${FLEX}${MD_HIDDEN}`, {
      'A.tsx': 'export const A = () => <div className="karte rahmen">x</div>;',
      'A.module.css': '.flex { color: red; }',
      'styles/global.css': '.karte { color: red; }',
    });
    expect(r.exit).toBe(0);
    expect(r.fehler).toBe('');
  });

  it('@GS-002 eine Erlaubt-Liste mit einer Zeile ohne Begründung wird abgelehnt (Exit 2)', () => {
    const r = lauf(FLEX, { 'A.tsx': 'export const A = () => <div className="flex">x</div>;' }, { erlaubt: [{ klasse: 'flex', grund: '  ' }] });
    expect(r.exit).toBe(2);
    expect(r.fehler).toContain('ohne Begründung');
  });

  it('@GS-002 kein @layer-utilities-Block im gebauten CSS, obwohl src/styles/tailwind.css existiert: Exit 2 statt stiller Ruhe (Empfehlung Review PR 607)', () => {
    const ordner = mkdtempSync(join(tmpdir(), 'bestandsabgleich-'));
    aufraeumen.push(ordner);
    mkdirSync(join(ordner, 'dist', 'assets'), { recursive: true });
    mkdirSync(join(ordner, 'src', 'styles'), { recursive: true });
    writeFileSync(join(ordner, 'dist', 'assets', 'a-abc123.css'), '@layer base{.basis{x:1}}.flex{display:flex}');
    writeFileSync(join(ordner, 'src', 'styles', 'tailwind.css'), '@layer theme, base, components, utilities;');
    writeFileSync(join(ordner, 'src', 'A.tsx'), 'export const A = () => <div className="flex">x</div>;');
    const liste = join(ordner, 'erlaubt.json');
    writeFileSync(liste, JSON.stringify({ erlaubt: [] }));
    const r = spawnSync('node', [SKRIPT, join(ordner, 'dist'), join(ordner, 'src'), '--erlaubt', liste], { encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('kein "@layer utilities"-Block');
  });

  it('@GS-002 ohne src/styles/tailwind.css (Tailwind nicht eingebunden) bleibt ein CSS ohne Utilities-Block grün (Gegenprobe zu Exit 2)', () => {
    const ordner = mkdtempSync(join(tmpdir(), 'bestandsabgleich-'));
    aufraeumen.push(ordner);
    mkdirSync(join(ordner, 'dist', 'assets'), { recursive: true });
    mkdirSync(join(ordner, 'src'), { recursive: true });
    writeFileSync(join(ordner, 'dist', 'assets', 'a-abc123.css'), '.basis{x:1}');
    const liste = join(ordner, 'erlaubt.json');
    writeFileSync(liste, JSON.stringify({ erlaubt: [] }));
    expect(spawnSync('node', [SKRIPT, join(ordner, 'dist'), join(ordner, 'src'), '--erlaubt', liste], { encoding: 'utf8' }).status).toBe(0);
  });

  it('@GS-002 der Bau (postbuild) führt den Bestandsabgleich aus, hinter der Paketprüfung', () => {
    const paket = JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    const schritte = paket.scripts.postbuild.split('&&').map((s) => s.trim());
    const abgleich = schritte.findIndex((s) => s.startsWith('node scripts/tailwind/bestandsabgleich.mjs dist'));
    const paketPruefung = schritte.findIndex((s) => s.startsWith('node scripts/check-css-bundle.mjs'));
    expect(abgleich).toBeGreaterThan(paketPruefung);
    expect(paketPruefung).toBeGreaterThanOrEqual(0);
  });

  it('@GS-002 die eingecheckte Erlaubt-Liste ist lesbar und jede Zeile hat eine Begründung (seit Schritt 3 darf sie leer sein)', () => {
    const liste = lade();
    for (const z of liste) expect(z.grund.trim().length).toBeGreaterThan(20);
  });
});

describe('@GS-002 Klassen mit Regel in einem Stilblatt', () => {
  it('@GS-002 Selektoren, auch zusammengesetzt und in At-Regeln, liefern ihre Klassen', () => {
    expect([...stilblatt('@media (min-width:1px){.a:not(.b), c.d{x:1}} .e{y:2} @keyframes k{from{a:1}}')].sort()).toEqual(['a', 'b', 'd', 'e']);
  });

  it('@GS-002 Kommentare, Zeichenketten, url(…) und Zahlen sind keine Klassen (Gegenprobe)', () => {
    expect([...stilblatt('/* .z{} */ .k{margin:0.5rem;background:url(bild.png);content:".y"}')]).toEqual(['k']);
  });
});
