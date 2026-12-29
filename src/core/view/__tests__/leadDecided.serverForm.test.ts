/**
 * Hinweis aus der echten Form der Server-Antwort (hf-pt8f PR 5, T3; @TM-239, @TM-244): Antwort → `Match` → Ansicht.
 * Der Server liefert die Festlegung im Kindermodus nicht (`20261229_001`); Grund und Name liefert er nie.
 */
import { describe, expect, it } from 'vitest';
import { parsePublicPayload } from '../../repositories/publicPayload';
import { ADV } from '../../../test/advancementKit';
import { buildTournamentView } from '../tournamentView';

const row = (id: string, matchNumber: number, extra: Record<string, unknown>) => ({
  id, match_number: matchNumber, round: 1, field: 1, is_final: true, ...extra,
});
const source = (role: 'winner' | 'loser') => ({ kind: 'matchResult', matchId: ADV.hf1, role });

function screenView(audience: 'viewer' | 'screen', config: Record<string, unknown>, advance: Record<string, unknown>) {
  const parsed = parsePublicPayload({
    state: 'full', version: 1, server_now: 1,
    tournament: { id: ADV.gruppe, title: 'x', date: '2026-11-21', number_of_fields: 1, config },
    teams: [{ id: ADV.nord, name: 'FC Nord' }, { id: ADV.berg, name: 'DJK Berg' }, { id: ADV.sued, name: 'SV Süd' }],
    matches: [
      row(ADV.hf1, 11, {
        team_a_id: ADV.nord, team_b_id: ADV.berg, match_status: 'finished', score_a: 0, score_b: 0,
        decided_by: 'forfeit', forfeit_absent: 'both', ...advance,
      }),
      row(ADV.finale, 14, { team_a_id: ADV.berg, team_b_id: ADV.sued, final_type: 'final', match_status: 'scheduled', slot_a_source: source('winner') }),
    ],
  });
  if (parsed.kind !== 'full') { throw new Error('Testlage'); }
  return buildTournamentView(parsed.tournament, { audience, medium: 'app', locale: 'de' }).byId.get(ADV.finale);
}

describe('@TM-239 Hinweis aus der Server-Antwort', () => {
  it.each(['viewer', 'screen'] as const)('%s: DJK Berg steht im Finale, mit Hinweis', (audience) => {
    const finale = screenView(audience, {}, { advance_team_id: ADV.berg });
    expect(finale?.home.teamName).toBe('DJK Berg');
    expect(finale?.leadDecided).toBe(true);
  });

  it.each(['viewer', 'screen'] as const)('%s: ohne Festlegung (alter Server, Felder fehlen) kein Hinweis', (audience) => {
    expect(screenView(audience, {}, {})?.leadDecided).toBeUndefined();
  });

  it.each(['viewer', 'screen'] as const)('@TM-244 %s im Kindermodus: die Antwort trägt keine Festlegung → kein Hinweis', (audience) => {
    expect(screenView(audience, { hideScoresForPublic: true }, {})?.leadDecided).toBeUndefined();
  });
});
