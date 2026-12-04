/**
 * @GS-002 Kern des Stil-Vergleichs (reine Funktionen, ohne Browser). Der Test im echten Browser mit Gegenbeispiel-Fixture
 * liegt in `scripts/tailwind/browser/stilvergleich.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import {
  eigenschaftsUnterschiede,
  elementAusgeschlossen,
  hashe,
  istAusgeklammert,
  stilHash,
  summeAbweichungen,
  vergleicheErfassung,
  vergleicheLaeufe,
  // @ts-expect-error -- ESM-Hilfsmodul ohne Typen
} from '../stilvergleich-kern.mjs';

type Erfassung = { k: string; h: string }[];
const hash = hashe as (t: string) => string;
const stil = stilHash as (e: Record<string, string>, a?: { eigenschaften: { name: string }[] }) => string;
const ausgeklammert = istAusgeklammert as (n: string, a?: { eigenschaften: { name: string }[] }) => boolean;
const erfassung = vergleicheErfassung as (a: Erfassung, b: Erfassung) => { abweichend: string[]; nurBasis: string[]; nurZweig: string[] };
const laeufe = vergleicheLaeufe as (a: { ansichten: Record<string, Erfassung> }, b: { ansichten: Record<string, Erfassung> }) => { schluessel: string; abweichend: number; nurBasis: number; nurZweig: number; fehlt?: string }[];
const summe = summeAbweichungen as (z: ReturnType<typeof laeufe>) => number;
const unterschiede = eigenschaftsUnterschiede as (a: Record<string, string>, b: Record<string, string>) => { eigenschaft: string }[];
const ausgeschlossen = elementAusgeschlossen as (t: string, a: { elemente: { enthaelt: string }[] }) => boolean;

describe('@GS-002 Stil-Vergleich, Kern', () => {
  it('@GS-002 Kern: ein geänderter Stilwert ändert den Hash, ein gleicher nicht', () => {
    expect(stil({ padding: '8px', color: 'red' })).toBe(stil({ color: 'red', padding: '8px' }));
    expect(stil({ padding: '8px' })).not.toBe(stil({ padding: '9px' }));
    expect(hash('a')).toHaveLength(16);
  });

  it('@GS-002 Kern: Eigenschaften mit --tw- werden ausgeklammert', () => {
    expect(ausgeklammert('--tw-shadow')).toBe(true);
    expect(ausgeklammert('--color-primary')).toBe(false);
    expect(stil({ padding: '8px', '--tw-ring': '1' })).toBe(stil({ padding: '8px', '--tw-ring': '2' }));
    expect(stil({ padding: '8px', '--color-x': '1' })).not.toBe(stil({ padding: '8px', '--color-x': '2' }));
  });

  it('@GS-002 Kern: eine Eigenschaft der Ausschlussliste wird nicht verglichen', () => {
    const aus = { eigenschaften: [{ name: 'color' }] };
    expect(stil({ color: 'red', padding: '1px' }, aus)).toBe(stil({ color: 'blue', padding: '1px' }, aus));
    expect(stil({ color: 'red', padding: '1px' })).not.toBe(stil({ color: 'blue', padding: '1px' }));
  });

  it('@GS-002 Kern: ein Element der Ausschlussliste wird erkannt', () => {
    expect(ausgeschlossen('html>body>div[1]>span[3]', { elemente: [{ enthaelt: 'span[3]' }] })).toBe(true);
    expect(ausgeschlossen('html>body>div[1]', { elemente: [{ enthaelt: 'span[3]' }] })).toBe(false);
  });

  it('@GS-002 Kern: abweichende, fehlende und neue Elemente werden gezählt', () => {
    const basis = [{ k: 'a', h: '1' }, { k: 'b', h: '2' }, { k: 'c', h: '3' }];
    const zweig = [{ k: 'a', h: '1' }, { k: 'b', h: 'X' }, { k: 'd', h: '4' }];
    expect(erfassung(basis, zweig)).toEqual({ abweichend: ['b'], nurBasis: ['c'], nurZweig: ['d'] });
    expect(erfassung(basis, basis)).toEqual({ abweichend: [], nurBasis: [], nurZweig: [] });
  });

  it('@GS-002 Kern: ein Lauf mit einer fehlenden Ansicht zählt als Abweichung, zwei gleiche Läufe nicht', () => {
    const lauf = { ansichten: { 'x|dark|normal': [{ k: 'a', h: '1' }], 'y|dark|normal': [{ k: 'a', h: '1' }] } };
    expect(summe(laeufe(lauf, lauf))).toBe(0);
    const ohneY = { ansichten: { 'x|dark|normal': [{ k: 'a', h: '1' }] } };
    const z = laeufe(lauf, ohneY);
    expect(z.find((r) => r.schluessel === 'y|dark|normal')?.fehlt).toBe('zweig');
    expect(summe(z)).toBe(1);
  });

  it('@GS-002 Kern: die einzelnen Eigenschaften eines abweichenden Elements werden benannt', () => {
    expect(unterschiede({ padding: '8px', color: 'red' }, { padding: '9px', color: 'red' })).toEqual([{ eigenschaft: 'padding', basis: '8px', zweig: '9px' }]);
    expect(unterschiede({ '--tw-a': '1' }, { '--tw-a': '2' })).toEqual([]);
  });
});
