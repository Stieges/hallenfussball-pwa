/**
 * Reihenfolge und Platzziffern über Gruppen hinweg (Record Endstand „Wie ein Platz entsteht“, @ET-010, @ET-017 bis @ET-019,
 * @ET-061 bis @ET-063, @ET-067): zuerst der Gruppenplatz, dann die Wertung je Spiel; gleichauf über Gruppen = geteilter Platz.
 * Genutzt mit Finalrunde (die in der Gruppe Ausgeschiedenen) und ohne (`groupsOnly.ts`: alle Teams). Rein, ohne React.
 */
import { compareByCriteria, type Tally } from './koLosers';
import type { FinalStandingRow } from './types';

export interface Wertung {
  tallyOf: (row: FinalStandingRow) => Tally;
  criteria: ReadonlyArray<(tally: Tally) => number>;
}

const groupPlaceOf = (row: FinalStandingRow): number => (row.origin.kind === 'groupPlace' ? row.origin.place : 0);
const groupOf = (row: FinalStandingRow): string => (row.origin.kind === 'groupPlace' ? row.origin.group : '');

export interface RankedRow {
  row: FinalStandingRow;
  /** Trägt dieselbe Platzziffer wie die Zeile davor. */
  shares: boolean;
}

/**
 * Reihenfolge und geteilte Plätze. Was die Gruppe gleich gestellt hat (dieselbe Gruppe, dieselbe Ziffer – Entscheidung der
 * Turnierleitung), bleibt ein Block (@ET-086): Er steht dort, wo sein Team mit den besseren Werten je Spiel steht. Blöcke
 * verschiedener Gruppen mit demselben Gruppenplatz teilen, wenn diese Werte gleich sind, auch beide ganz ohne gewertetes Spiel
 * (@ET-087); Teams ohne gewertetes Spiel stehen hinter den übrigen. Nie über Gruppen hinweg für Teams in `unshared` (offener
 * Gleichstand in ihrer Gruppe); sie stehen bei Wertgleichheit hinten, damit die Plätze nicht von der Eingabereihenfolge abhängen.
 */
export function rankAcrossGroups(
  rows: readonly FinalStandingRow[], { tallyOf, criteria }: Wertung, unshared: ReadonlySet<string> = new Set(),
): RankedRow[] {
  const unplayed = (row: FinalStandingRow): number => (tallyOf(row).games === 0 ? 1 : 0);
  const open = (row: FinalStandingRow): number => (unshared.has(row.teamId) ? 1 : 0);
  const compareValues = (a: FinalStandingRow, b: FinalStandingRow): number =>
    unplayed(a) - unplayed(b) || compareByCriteria(tallyOf(a), tallyOf(b), criteria);

  const blocks = new Map<string, FinalStandingRow[]>();
  for (const row of rows) {
    const key = `${groupOf(row)}:${String(row.place)}`;
    blocks.set(key, [...(blocks.get(key) ?? []), row]);
  }
  // Das erste Team eines Blocks ist sein bestes und bestimmt seinen Ort (stabile Sortierung).
  const sorted = [...blocks.values()].map((members) => [...members].sort(compareValues))
    .sort(([a], [b]) => groupPlaceOf(a) - groupPlaceOf(b) || compareValues(a, b) || open(a) - open(b));

  const sharesWith = (previous: FinalStandingRow, row: FinalStandingRow): boolean =>
    groupOf(previous) !== groupOf(row) && groupPlaceOf(previous) === groupPlaceOf(row)
    && open(previous) === 0 && open(row) === 0 && compareValues(previous, row) === 0;

  return sorted.flatMap((members, i) => members.map((row, k): RankedRow => ({
    row, shares: k > 0 || (i > 0 && sharesWith(sorted[i - 1][0], row)),
  })));
}
