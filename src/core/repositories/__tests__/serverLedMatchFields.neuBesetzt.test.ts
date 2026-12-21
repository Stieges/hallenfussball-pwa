/**
 * @TM-070/@TM-071/@TM-165: die Marke „neu besetzt“ kommt auf jedem Gerät an – auch ihr Wegfall (NULL beim Leeren, @TM-157).
 * Der Feldweg (Regel S) übernimmt `reassignedAt` wie `actualStart`; die Spalte schreibt nur der Server.
 */
import { describe, it, expect } from 'vitest';
import { applyServerLedPatch, mergeServerLedFields, SERVER_LED_MATCH_FIELDS } from '../serverLedMatchFields';
import { createMockMatch, createMockTournament } from '../../../test/factories';

const GESETZT = '2026-11-14T14:19:00.000Z';

function tournamentWith(reassignedAt: string | undefined) {
  return createMockTournament({ matches: [createMockMatch({ id: 'finale', reassignedAt })] });
}

describe('@TM-165 Feldweg übernimmt reassignedAt', () => {
  it('reassignedAt ist ein server-geführtes Feld', () => {
    expect(SERVER_LED_MATCH_FIELDS).toContain('reassignedAt');
  });

  it('die Cloud trägt die Marke, das Gerät noch nicht → Patch setzt sie', () => {
    const merged = mergeServerLedFields(tournamentWith(undefined), tournamentWith(GESETZT), new Map([['finale', 3]]), new Map([['finale', 2]]), 'stufe2');
    expect(merged.patch.get('finale')?.reassignedAt).toBe(GESETZT);
    expect(applyServerLedPatch(tournamentWith(undefined).matches, merged.patch)[0].reassignedAt).toBe(GESETZT);
  });

  it('Wegfall: die Cloud hat NULL (Platz geleert), das Gerät trägt noch die Marke → Patch entfernt sie', () => {
    const merged = mergeServerLedFields(tournamentWith(GESETZT), tournamentWith(undefined), new Map([['finale', 4]]), new Map([['finale', 3]]), 'stufe2');
    expect(merged.patch.has('finale')).toBe(true);
    expect(applyServerLedPatch(tournamentWith(GESETZT).matches, merged.patch)[0].reassignedAt).toBeUndefined();
  });

  it('@EK-017 Gegenbeispiel: ohne Marke in der Cloud und lokal gibt es keinen Patch', () => {
    const merged = mergeServerLedFields(tournamentWith(undefined), tournamentWith(undefined), new Map([['finale', 3]]), new Map([['finale', 2]]), 'stufe2');
    expect(merged.patch.size).toBe(0);
  });
});
