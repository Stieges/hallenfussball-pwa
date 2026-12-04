/**
 * @GS-002 Bestandsabgleich: die Klassen im Bestand gegen die von Tailwind erzeugten Selektoren.
 * Belegt unter anderem: die entfernte Klasse `md:hidden` in der Spielplan-Anzeige hatte keine Regel (sie war wirkungslos),
 * und kein literaler `className`-Wert im Bestand trifft eine Utility-Klasse von Tailwind.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { klassenAusCss, literaleKlassen, utilitiesBloecke } from '../bestandsabgleich.mjs';

const bloecke = utilitiesBloecke as (css: string) => string[];
const klassen = klassenAusCss as (css: string) => Set<string>;
const literale = literaleKlassen as (text: string) => Set<string>;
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

  it('@GS-002 die Spielplan-Anzeige trägt die wirkungslose Klasse md:hidden nicht mehr', () => {
    const quelle = readFileSync(resolve(WURZEL, 'src/components/ScheduleDisplay.tsx'), 'utf8');
    expect(quelle).not.toContain('md:hidden');
    // der Umbau war nur die Klasse: der Rahmen um den Turnierkopf bleibt
    expect(quelle).toMatch(/\{showTournamentHeader && \(\s*<div>\s*<TournamentHeader/);
  });
});
