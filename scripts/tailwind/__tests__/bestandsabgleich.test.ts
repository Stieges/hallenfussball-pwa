/**
 * @GS-002 Bestandsabgleich: die Klassen im Bestand gegen die von Tailwind erzeugten Selektoren.
 * Belegt unter anderem: die Klasse `md:hidden` der Spielplan-Anzeige hat ihre Regel als CSS-Text im Programmcode
 * (ScheduleDisplayStyles.tsx) und bleibt unverändert, und kein literaler `className`-Wert im Bestand trifft eine Utility-Klasse von Tailwind.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { klassenAusCss, klassenMitRegelImProgrammcode, literaleKlassen, utilitiesBloecke } from '../bestandsabgleich.mjs';

const bloecke = utilitiesBloecke as (css: string) => string[];
const klassen = klassenAusCss as (css: string) => Set<string>;
const literale = literaleKlassen as (text: string) => Set<string>;
const klassenImCode = klassenMitRegelImProgrammcode as (text: string) => Set<string>;
const WURZEL = resolve(__dirname, '..', '..', '..');

describe('@GS-002 Bestandsabgleich', () => {
  it('@GS-002 nur der Block @layer utilities zählt als von Tailwind erzeugt', () => {
    const css = '@layer base{.a{x:1}}@layer utilities{.flex{display:flex}.md\\:hidden{display:none}@media (min-width:1px){.hidden{display:none}}}.modul{y:2}';
    const erzeugt = bloecke(css).flatMap((b) => [...klassen(b)]);
    expect(erzeugt).toEqual(expect.arrayContaining(['flex', 'md:hidden', 'hidden']));
    expect(erzeugt).not.toContain('modul');
    expect(erzeugt).not.toContain('a');
  });

  it('@GS-002 literale className-Werte werden gefunden, Vorlagen mit ${} nicht', () => {
    const text = '<a className="x md:hidden"/><b className={\'y z\'}/><c className={`p ${q}`}/><d className={`fest`}/>';
    expect([...literale(text)].sort()).toEqual(['fest', 'md:hidden', 'x', 'y', 'z']);
  });

  it('@GS-002 Regel im Programmcode: eine CSS-Regel in einem Vorlagentext (<style>) wird gefunden', () => {
    const text = '<style>{`\n  @media (min-width: 769px) {\n    .md\\\\:hidden {\n      display: none !important;\n    }\n  }\n  .schedule-display, .andere { x: 1 }\n`}</style>';
    expect([...klassenImCode(text)].sort()).toEqual(['andere', 'md:hidden', 'schedule-display']);
    // Gegenprobe: Punkte in Zahlen, Ausdrücken und Dateinamen sind keine Klassen
    expect([...klassenImCode('const a = 1.5; const b = x.y.z; import "./f.css"; const c = `a.b ${d.e}`;')]).toEqual([]);
  });

  it('@GS-002 Regel im Programmcode: die Bestandsregel .schedule-kopf-nur-mobil in ScheduleDisplayStyles.tsx wird gefunden (Umbenennung 2.0e)', () => {
    const quelle = readFileSync(resolve(WURZEL, 'src/components/ScheduleDisplayStyles.tsx'), 'utf8');
    expect(klassenImCode(quelle).has('schedule-kopf-nur-mobil')).toBe(true);
    expect(klassenImCode(quelle).has('md:hidden')).toBe(false);
  });

  it('@GS-002 die Spielplan-Anzeige trägt den umbenannten Rahmen des Turnierkopfes, in beiden Dateien derselbe Name, md:hidden kommt nirgends mehr vor (E-5)', () => {
    const anzeige = readFileSync(resolve(WURZEL, 'src/components/ScheduleDisplay.tsx'), 'utf8');
    const stile = readFileSync(resolve(WURZEL, 'src/components/ScheduleDisplayStyles.tsx'), 'utf8');
    expect(anzeige).toMatch(/\{showTournamentHeader && \(\s*<div className="schedule-kopf-nur-mobil">\s*<TournamentHeader/);
    expect(anzeige).not.toContain('md:hidden');
    expect(stile).not.toContain('md\\\\:hidden');
    expect(stile).toMatch(/\$\{mediaQueries\.desktop\}\s*\{\s*\.schedule-kopf-nur-mobil\s*\{\s*display:\s*none !important;/);
  });
});
