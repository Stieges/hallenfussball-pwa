/** Test-Helfer der Setzregel: Schreibweise der Anforderungstabellen („VF1 1A – 2B“). Nur Testumgebung. */
import { seedFirstRound, type FinalsField, type GroupPlace } from '../knockoutSeeding';

const LETTERS = 'ABCDEFGHIJKLMNO';

export const groupIndex = (letter: string): number => LETTERS.indexOf(letter);

export const code = (place: GroupPlace): string => `${place.rank}${LETTERS[place.group]}`;

export function matchNames(field: FinalsField): string[] {
  if (field === 2) { return ['Finale']; }
  const prefix = { 4: 'HF', 8: 'VF', 16: 'AF' }[field];
  return Array.from({ length: field / 2 }, (_, i) => `${prefix}${i + 1}`);
}

export function spelled(groups: number, field: FinalsField, fillerGroups: readonly number[]): string[] {
  const names = matchNames(field);
  return seedFirstRound(groups, field, fillerGroups).map((m, i) => `${names[i]} ${code(m.home)} – ${code(m.away)}`);
}

/** Runde (1 = erste K.-o.-Runde), in der zwei Plätze frühestens aufeinandertreffen können. */
export function meetingRound(matches: readonly string[], first: string, second: string): number {
  let a = matches.findIndex((m) => m.split(' ').includes(first));
  let b = matches.findIndex((m) => m.split(' ').includes(second));
  if (a < 0 || b < 0) { throw new Error(`${first} oder ${second} steht nicht in der Runde`); }
  let round = 1;
  while (a !== b) {
    a = Math.floor(a / 2);
    b = Math.floor(b / 2);
    round++;
  }
  return round;
}

/** Alle Auswahlen von `size` aus den Gruppen 0 … groups−1. */
export function subsets(groups: number, size: number): number[][] {
  if (size === 0) { return [[]]; }
  return Array.from({ length: groups }, (_, last) => last)
    .flatMap((last) => subsets(last, size - 1).map((rest) => [...rest, last]));
}
