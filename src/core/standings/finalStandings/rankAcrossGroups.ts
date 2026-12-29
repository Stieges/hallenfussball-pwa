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

/** Stabil; Teams ohne gewertetes Spiel stehen hinter den übrigen mit demselben Gruppenplatz (sie wären „gleich mit jedem“). */
export function orderAcrossGroups(rows: readonly FinalStandingRow[], { tallyOf, criteria }: Wertung): FinalStandingRow[] {
  const unplayed = (row: FinalStandingRow): number => (tallyOf(row).games === 0 ? 1 : 0);
  return [...rows].sort((a, b) => groupPlaceOf(a) - groupPlaceOf(b)
    || unplayed(a) - unplayed(b)
    || compareByCriteria(tallyOf(a), tallyOf(b), criteria));
}

/**
 * Teilt `row` den Platz mit dem Team davor? Ja, wenn schon die Gruppe beide gleich gestellt hat (Entscheidung der
 * Turnierleitung) oder beide in verschiedenen Gruppen denselben Platz und dieselben Werte je Spiel haben. Nie über
 * Gruppen hinweg für Teams ohne gewertetes Spiel und für Teams in `unshared` (offener Gleichstand in ihrer Gruppe).
 */
export function sharesAcrossGroups(
  previous: FinalStandingRow, row: FinalStandingRow, { tallyOf, criteria }: Wertung, unshared: ReadonlySet<string> = new Set(),
): boolean {
  if (previous.place === row.place) {
    return true;
  }
  const comparable = (r: FinalStandingRow): boolean => tallyOf(r).games > 0 && !unshared.has(r.teamId);
  return groupOf(previous) !== groupOf(row) && groupPlaceOf(previous) === groupPlaceOf(row)
    && comparable(previous) && comparable(row) && compareByCriteria(tallyOf(previous), tallyOf(row), criteria) === 0;
}
