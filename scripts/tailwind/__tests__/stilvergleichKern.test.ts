/**
 * @GS-002 Kern des Stil-Vergleichs (reine Funktionen, ohne Browser). Der Test im echten Browser mit Gegenbeispiel-Fixture
 * liegt in `scripts/tailwind/browser/stilvergleich.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import {
  eigenschaftsUnterschiede,
  hashe,
  istAusgeklammert,
  sammleProbleme,
  stilHash,
  summeAbweichungen,
  vergleicheErfassung,
  vergleicheLaeufe,
  // @ts-expect-error -- ESM-Hilfsmodul ohne Typen
} from '../stilvergleich-kern.mjs';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { bewerte } from '../stilvergleich.mjs';

type Erfassung = { k: string; h: string }[];
const hash = hashe as (t: string) => string;
const stil = stilHash as (e: Record<string, string>, a?: { eigenschaften: { name: string }[] }) => string;
const ausgeklammert = istAusgeklammert as (n: string, a?: { eigenschaften: { name: string }[] }) => boolean;
const erfassung = vergleicheErfassung as (a: Erfassung, b: Erfassung) => { abweichend: string[]; nurBasis: string[]; nurZweig: string[] };
const laeufe = vergleicheLaeufe as (a: { ansichten: Record<string, Erfassung> }, b: { ansichten: Record<string, Erfassung> }) => { schluessel: string; abweichend: number; nurBasis: number; nurZweig: number; fehlt?: string }[];
const summe = summeAbweichungen as (z: ReturnType<typeof laeufe>) => number;
const unterschiede = eigenschaftsUnterschiede as (a: Record<string, string>, b: Record<string, string>) => { eigenschaft: string }[];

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

  describe('Probleme der Läufe (Klick nicht möglich, Ansicht nicht sichtbar) im Modus --basis', () => {
    type Lauf = { ansichten: Record<string, Erfassung>; probleme?: string[]; hinweise?: string[] };
    const gleich: Lauf = { ansichten: { 'a|dark|normal': [{ k: 'x', h: '1' }] }, probleme: [] };
    const bewertung = bewerte as (a: Lauf, b: Lauf, ausgabe: { write: (t: string) => void }) => number;
    const sammle = sammleProbleme as (a: Lauf, b: Lauf) => string[];
    const lauf = (a: Lauf, b: Lauf): { code: number; text: string } => {
      let text = '';
      const code = bewertung(a, b, { write: (t: string) => { text += t; } });
      return { code, text };
    };

    it('@GS-002 zwei gleiche Läufe ohne Probleme: Exit 0, Problemzahl 0 steht in der Ausgabe', () => {
      const r = lauf(gleich, gleich);
      expect(r.code).toBe(0);
      expect(r.text).toContain('Probleme: 0');
    });

    it('@GS-002 ein Klick-Problem auf beiden Seiten bei gleichen Stilen ist trotzdem ein Fehler und wird ausgegeben', () => {
      const mit: Lauf = { ...gleich, probleme: ['zuschauer-mein-team|dark: Klick auf button nicht möglich'] };
      const r = lauf(mit, mit);
      expect(r.code).toBe(1);
      expect(r.text).toContain('PROBLEM Basis: zuschauer-mein-team|dark: Klick auf button nicht möglich');
      expect(r.text).toContain('PROBLEM Zweig: zuschauer-mein-team|dark: Klick auf button nicht möglich');
    });

    it('@GS-002 ein Problem nur im Zweig ("Ansicht nicht sichtbar") wird einzeln der Seite zugeordnet', () => {
      expect(sammle(gleich, { ...gleich, probleme: ['b|dark: erwartete Ansicht .x nicht sichtbar'] })).toEqual(['Zweig: b|dark: erwartete Ansicht .x nicht sichtbar']);
    });

    it('@GS-002 Rückfälle beim Klicken (letzter Treffer) werden ausgegeben, ohne den Lauf zu verwerfen', () => {
      const r = lauf({ ...gleich, hinweise: ['c|dark: Klick auf button nur mit dem letzten Treffer (Rückfall)'] }, gleich);
      expect(r.code).toBe(0);
      expect(r.text).toContain('HINWEIS c|dark');
    });
  });
});
