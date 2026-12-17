/**
 * Testdaten für die Folgen-Hinweise (B2b, hf-xos.14): ein Turnier mit Halbfinale 1, Halbfinale 2, Spiel um Platz 3 und Finale
 * („FC Nord gegen DJK Berg“ im Finale, „SG Mitte gegen TSV West“ um Platz 3), dazu Hinweiszeilen wie `bracket_notices`.
 */
import { createMockTournament, createMockTeam, createMockMatch } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import { teamSlot, pendingSlot } from '../../../core/models/matchSlot';
import type { Match, MatchStatus, Tournament } from '../../../types/tournament';
import type { FolgenHinweis } from '../../../core/repositories/bracketNoticesCloud';

export const TEAM = { nord: testUuid(1), berg: testUuid(2), mitte: testUuid(3), sued: testUuid(4), west: testUuid(5) } as const;
export const SPIEL = { hf1: testUuid(101), hf2: testUuid(102), platz3: testUuid(103), finale: testUuid(104) } as const;

export function folgenTurnier(over: { finale?: MatchStatus; platz3?: MatchStatus; lifecycle?: Tournament['lifecycleStatus'] } = {}): Tournament {
  const namen: Record<string, string> = { [TEAM.nord]: 'FC Nord', [TEAM.berg]: 'DJK Berg', [TEAM.mitte]: 'SG Mitte', [TEAM.sued]: 'SV Süd', [TEAM.west]: 'TSV West' };
  const teams = Object.entries(namen).map(([id, name]) => createMockTeam({ id, name, group: 'A' }));
  const hf1Sieger = { kind: 'matchResult', matchId: SPIEL.hf1, role: 'winner' } as const;
  const hf2Sieger = { kind: 'matchResult', matchId: SPIEL.hf2, role: 'winner' } as const;
  const hf1Verlierer = { kind: 'matchResult', matchId: SPIEL.hf1, role: 'loser' } as const;
  const hf2Verlierer = { kind: 'matchResult', matchId: SPIEL.hf2, role: 'loser' } as const;
  const matches: Match[] = [
    createMockMatch({ id: SPIEL.hf1, label: '1. Halbfinale', matchNumber: 13, matchStatus: 'finished', slotA: teamSlot(TEAM.nord), slotB: teamSlot(TEAM.mitte) }),
    createMockMatch({ id: SPIEL.hf2, label: '2. Halbfinale', matchNumber: 14, matchStatus: 'finished', slotA: teamSlot(TEAM.berg), slotB: teamSlot(TEAM.west) }),
    createMockMatch({
      id: SPIEL.platz3, label: 'Spiel um Platz 3', finalType: 'thirdPlace', isFinal: true, matchNumber: 15, matchStatus: over.platz3 ?? 'running',
      slotA: teamSlot(TEAM.mitte, hf1Verlierer), slotB: teamSlot(TEAM.west, hf2Verlierer), originA: hf1Verlierer, originB: hf2Verlierer,
    }),
    createMockMatch({
      id: SPIEL.finale, label: 'Finale', finalType: 'final', isFinal: true, matchNumber: 16, matchStatus: over.finale ?? 'running',
      slotA: teamSlot(TEAM.nord, hf1Sieger), slotB: teamSlot(TEAM.berg, hf2Sieger), originA: hf1Sieger, originB: hf2Sieger,
    }),
  ];
  return createMockTournament({ id: 'folgen-cup', teams, matches, lifecycleStatus: over.lifecycle ?? 'fixed' });
}

/** Ein Turnier, dessen Finale-Heimseite wieder offen ist („Sieger Halbfinale 1“), für `released`. */
export function turnierMitOffenerSeite(): Tournament {
  const turnier = folgenTurnier({ finale: 'scheduled' });
  const source = { kind: 'matchResult', matchId: SPIEL.hf1, role: 'winner' } as const;
  return { ...turnier, matches: turnier.matches.map((m) => (m.id === SPIEL.finale ? { ...m, slotA: pendingSlot(source) } : m)) };
}

let zaehler = 0;
export function hinweis(over: Partial<FolgenHinweis> & Pick<FolgenHinweis, 'kind' | 'matchId'>): FolgenHinweis {
  zaehler += 1;
  return { id: zaehler, side: 'A', createdAt: '2026-12-17T10:00:00Z', ...over };
}
