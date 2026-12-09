/**
 * Regeln „Lage der Felder“ (reine Funktion, Ebene „Regel“), Grundlage von @AB-036 (Feld beim Öffnen) und @AB-070 (Feld fertig, anderes läuft).
 */
import { describe, expect, it } from 'vitest';
import { teamSlot } from '../../../../core/models/matchSlot';
import type { Match } from '../../../../types/tournament';
import { felderLage, felderMitLaufendemSpiel } from '../felderLage';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const spiel = (id: string, field: number, nummer: number, extra: Partial<Match> = {}): Match => ({
  id, field, round: 1, matchNumber: nummer, slotA: teamSlot(A), slotB: teamSlot(B), matchStatus: 'scheduled',
  scheduledTime: new Date(2026, 11, 12, 9, nummer), ...extra,
});

describe('@AB-070 Lage der Felder [Regel]', () => {
  it('@AB-070 Zeile 1 [Regel] Ein Spiel mit Engine-Stand „läuft“ macht sein Feld zum laufenden', () => {
    const lage = felderLage([spiel('a', 1, 1), spiel('b', 2, 2)], 2, (id) => (id === 'b' ? 'RUNNING' : undefined));
    expect(felderMitLaufendemSpiel(lage)).toEqual([2]);
    expect(lage[1]?.laufend?.nummer).toBe(2);
  });

  it('@AB-070 Zeile 2 [Regel] Ein angehaltenes Spiel zählt als laufend', () => {
    const lage = felderLage([spiel('a', 1, 1, { matchStatus: 'paused' })], 1, () => undefined);
    expect(lage[0]?.laufend?.nummer).toBe(1);
  });

  it('@AB-070 Zeile 3 [Regel] Beendete Spiele zählen nicht als offen, auch wenn nur die Engine „beendet“ sagt', () => {
    const lage = felderLage([spiel('a', 1, 1), spiel('b', 1, 2)], 1, (id) => (id === 'a' ? 'FINISHED' : undefined));
    expect(lage[0]?.offen).toBe(1);
    expect(lage[0]?.laufend).toBeNull();
  });

  it('@AB-070 Zeile 4 [Regel] Felder ohne Spiele erscheinen mit offen 0', () => {
    expect(felderLage([], 3, () => undefined).map((f) => f.offen)).toEqual([0, 0, 0]);
  });
});
