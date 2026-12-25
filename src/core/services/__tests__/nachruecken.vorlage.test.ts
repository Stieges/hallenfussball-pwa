/**
 * Gemeinsame Prüffälle Gerät ↔ Server für „Nachrücken statt doppelt“ (@TM-217 bis @TM-221, dazu @TM-099, @TM-145): die
 * Zeilen der Tabellen in Plan Finalrunde § 3.11 (Erwartung aus der Regel, von Hand) und eine feste Auswahl aus dem
 * Eigenschaftstest. Die Server-Seite (`match_engine.plan_group_sides`) prüft dieselbe Datei in
 * `scripts/nachruecken-check.sh`.
 */
import { describe, expect, it } from 'vitest';
import { planGroupSides, type PlannedSide, type SideState } from '../followUpPlacement';
import vorlage from './fixtures/nachruecken.json';

interface Fall {
  name: string;
  groupId: string;
  ranking: string[];
  openRanks: number[];
  sides: SideState[];
  expected: PlannedSide[];
}

describe('@TM-217 @TM-218 @TM-219 @TM-220 @TM-221 gemeinsame Prüffälle (Gerät)', () => {
  it.each((vorlage.cases as unknown as Fall[]).map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(planGroupSides(c.sides, c.groupId, c.ranking, c.openRanks)).toEqual(c.expected);
  });
});
