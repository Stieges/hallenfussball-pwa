/**
 * @TM-176:teil und die Zusage der Anforderung als Eigenschaft über ALLE Fälle, die das Angebot zulässt (2 bis 15 Gruppen,
 * Felder 2/4/8/16, jede Auswahl der Auffüller-Gruppen) – keine Stichprobe.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../finalsSwitches', () => ({ FINALS_ALLOCATION_ENABLED: true, FINALS_ROUND_OF_16_ENABLED: true }));

import { finalsOffers } from '../finalsOffer';
import { seedFirstRound, seedingShape, type FinalsField } from '../knockoutSeeding';
import { subsets } from './knockoutSeedingHelpers';

/** Gruppen groß genug, dass nur Gruppenzahl und Feld über das Angebot entscheiden. */
const admitted: Array<[number, FinalsField]> = Array.from({ length: 14 }, (_, i) => i + 2).flatMap((groups) =>
  finalsOffers(Array.from({ length: groups }, () => 16))
    .offers.filter((o) => o.reason === undefined)
    .map((o): [number, FinalsField] => [groups, o.teams]));

/** Größter Unterschied der Anzahl je Teil (Hälften, Viertel, …, Spiel) über alle Teilungen. */
function maxDifference(flags: readonly boolean[]): number {
  let worst = 0;
  for (let size = flags.length / 2; size >= 2; size /= 2) {
    const counts = Array.from({ length: flags.length / size }, (_, i) => flags.slice(i * size, (i + 1) * size).filter(Boolean).length);
    worst = Math.max(worst, Math.max(...counts) - Math.min(...counts));
  }
  return worst;
}

describe('@TM-176:teil jede angebotene Finalrunde geht auf', () => {
  it('@TM-176:teil das Angebot lässt Fälle zu', () => {
    expect(admitted.length).toBeGreaterThan(20);
    expect(admitted).toContainEqual([2, 8]);
    expect(admitted).toContainEqual([15, 16]);
    expect(admitted).not.toContainEqual([5, 4]);
  });

  it.each(admitted)('@TM-176:teil %i Gruppen, %i Teams: alle Auffüller-Auswahlen', (groups, field) => {
    const { direct, fillers, fillRank } = seedingShape(groups, field);
    for (const choice of subsets(groups, fillers)) {
      const matches = seedFirstRound(groups, field, choice);
      const slots = matches.flatMap((m) => [m.home, m.away]);
      const expected = [
        ...Array.from({ length: groups * direct }, (_, i) => `${Math.floor(i / groups) + 1}/${i % groups}`),
        ...choice.map((group) => `${fillRank}/${group}`),
      ];
      // jeder Platz genau einmal, jeder Gruppensieger dabei, Auffüller aus den gewählten Gruppen
      expect(slots.map((s) => `${s.rank}/${s.group}`).sort()).toEqual(expected.sort());
      for (const m of matches) {
        expect(m.home.group).not.toBe(m.away.group);
        expect(m.home.rank).toBeLessThanOrEqual(m.away.rank);
        expect([m.home.rank, m.away.rank]).not.toEqual([fillRank, fillRank]);
      }
      if (field === 2) { continue; }
      for (let group = 0; group < groups; group++) {
        expect(maxDifference(slots.map((s) => s.group === group))).toBeLessThanOrEqual(1);
      }
      for (let rank = 1; rank <= direct; rank++) {
        expect(maxDifference(slots.map((s) => s.rank <= rank))).toBeLessThanOrEqual(1);
      }
    }
  }, 20_000);
});
