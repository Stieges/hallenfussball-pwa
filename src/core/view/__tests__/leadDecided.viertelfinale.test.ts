/**
 * Durchlauf ab dem Viertelfinale (hf-pt8f PR 5; @TM-239, @TM-113, @TM-231, @ET-070, @ET-071): „beide nicht angetreten“ in
 * jeder Runde, Festlegung, Folgespiele besetzen sich (Weg ohne Konto), Hinweis bis zum Anpfiff, Endstand-Herkunft.
 */
import { describe, expect, it } from 'vitest';
import type { Match, Tournament } from '../../../types/tournament';
import { testUuid } from '../../../test/matchSlotFixtures';
import { TeamIdSchema } from '../../models/schemas/MatchSlotSchema';
import { pendingSlot } from '../../models/matchSlot';
import { placementDecision } from '../../models/advancementOrigin';
import { followUpUpdatesWithoutServer } from '../../services/koSlotUpdates';
import { computeFinalStandings } from '../../standings/finalStandings';
import { H, hallencup, type KoGame } from '../../standings/finalStandings/__tests__/hallencupKit';
import { buildTournamentView } from '../tournamentView';

const S = { vf1: testUuid(981), vf2: testUuid(982), vf3: testUuid(983), vf4: testUuid(984), hf1: testUuid(985), hf2: testUuid(986), finale: testUuid(987), platz3: testUuid(988) };
const id = (key: keyof typeof H) => TeamIdSchema.parse(H[key]);
const von = (matchId: string, role: 'winner' | 'loser') => pendingSlot({ kind: 'matchResult', matchId, role });
const offen = (m: string, rest: Partial<Match>): Match => ({ id: m, round: 20, field: 1, isFinal: true, matchStatus: 'scheduled', ...rest } as Match);

const VF: KoGame[] = (['nord:tal', 'mitte:ost', 'sued:ufer', 'berg:west'] as const).map((paar, i) => {
  const [home, away] = paar.split(':') as [keyof typeof H, keyof typeof H];
  return { id: S[`vf${i + 1}` as keyof typeof S], home, away, result: { score: [0, 0] }, phase: 'quarterfinal', label: `${i + 1}. Viertelfinale` };
});

function start(): Tournament {
  const basis = hallencup({ ko: VF });
  return {
    ...basis,
    matches: [
      // alle Viertelfinals noch offen
      ...basis.matches.map((m) => (m.phase === 'quarterfinal' ? { ...m, matchStatus: 'scheduled' as const, scoreA: undefined, scoreB: undefined, decidedBy: undefined } : m)),
      offen(S.hf1, { phase: 'semifinal', slotA: von(S.vf1, 'winner'), slotB: von(S.vf2, 'winner') }),
      offen(S.hf2, { phase: 'semifinal', slotA: von(S.vf3, 'winner'), slotB: von(S.vf4, 'winner') }),
      offen(S.finale, { finalType: 'final', slotA: von(S.hf1, 'winner'), slotB: von(S.hf2, 'winner') }),
      offen(S.platz3, { finalType: 'thirdPlace', slotA: von(S.hf1, 'loser'), slotB: von(S.hf2, 'loser') }),
    ],
  };
}

type Wahl = keyof typeof H | 'geteilt';

/** Wertet `matchId` als „beide nicht angetreten“ mit Festlegung und besetzt danach die Folgespiele. */
function werte(t: Tournament, matchId: string, wahl: Wahl): Tournament {
  const gewertet: Tournament = {
    ...t,
    matches: t.matches.map((m) => (m.id !== matchId ? m : {
      ...m, matchStatus: 'finished', scoreA: 0, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'both',
      ...(wahl === 'geteilt' ? { advanceShared: true as const } : { advanceTeamId: id(wahl) }),
    })),
  };
  const updates = new Map(followUpUpdatesWithoutServer(gewertet, [matchId]).map((u) => [u.id, u]));
  return {
    ...gewertet,
    matches: gewertet.matches.map((m) => {
      const u = updates.get(m.id);
      return u ? { ...m, slotA: u.slotA ?? m.slotA, slotB: u.slotB ?? m.slotB } : m;
    }),
  };
}

const markiert = (t: Tournament): string[] =>
  buildTournamentView(t, { audience: 'viewer', medium: 'app', locale: 'de' }).matches.filter((m) => m.leadDecided === true).map((m) => m.id).sort();

describe('@TM-239 Durchlauf ab dem Viertelfinale', () => {
  it('Hinweis wandert Runde um Runde mit; gespielte Spiele verlieren ihn; der Endstand nennt „festgelegt“ und „geteilt“', () => {
    let t = start();
    expect(markiert(t)).toEqual([]);

    for (const [spiel, wahl] of [[S.vf1, 'nord'], [S.vf2, 'mitte'], [S.vf3, 'sued'], [S.vf4, 'berg']] as const) { t = werte(t, spiel, wahl); }
    expect(markiert(t)).toEqual([S.hf1, S.hf2]);

    t = werte(werte(t, S.hf1, 'nord'), S.hf2, 'berg');
    // die Halbfinals sind gespielt (gewertet): dort endet der Hinweis (@TM-243)
    expect(markiert(t)).toEqual([S.finale, S.platz3]);

    t = werte(werte(t, S.finale, 'berg'), S.platz3, 'geteilt');
    expect(markiert(t)).toEqual([]);
    expect(placementDecision(t.matches, 'final', H.berg)).toBe('decided');
    expect(placementDecision(t.matches, 'final', H.nord)).toBe('decided');
    expect(placementDecision(t.matches, 'thirdPlace', H.mitte)).toBe('shared');
    expect(placementDecision(t.matches, 'thirdPlace', H.sued)).toBe('shared');

    const endstand = computeFinalStandings(t);
    expect(endstand.state).toBe('complete');
    const plaetze = new Map(endstand.ranking.map((r) => [r.teamId as string, r.place]));
    expect([H.berg, H.nord, H.mitte, H.sued].map((team) => plaetze.get(team))).toEqual([1, 2, 3, 3]);
    expect(endstand.ranking.map((r) => r.place).slice(0, 5)).toEqual([1, 2, 3, 3, 5]);
  });
});
