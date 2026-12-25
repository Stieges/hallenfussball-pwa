/**
 * Prüfstand-Daten „Nachrücken statt doppelt“ (@TM-217): Halbfinale 1 läuft (FC Nord – VfB Ufer), nach der Korrektur ist VfB Ufer
 * Erster Gruppe B; in Halbfinale 2 ist DJK Berg nachgerückt. Zwei Folgen-Hinweise wie vom Server. Nur Testumgebung.
 */
import { createMockMatch, createMockTeam, createMockTournament } from '../../../src/test/factories';
import { testUuid } from '../../../src/test/testIds';
import { resolveSlot } from '../../../src/core/models/matchSlot';
import { hinweis } from '../../../src/features/folgenhinweise/__tests__/folgenKit';
import type { Tournament } from '../../../src/types/tournament';

const [nord, ufer, berg, sued] = [1, 2, 3, 4].map((n) => testUuid(n));
const [hf1, hf2] = [101, 102].map((n) => testUuid(n));
const rang = (group: string, rank: number) => ({ kind: 'groupRank', group, rank }) as const;
const halbfinale = (id: string, n: number, a: [string, string, number], b: [string, string, number], matchStatus: 'running' | 'scheduled') =>
  createMockMatch({
    id, label: `${String(n)}. Halbfinale`, matchNumber: 12 + n, isFinal: true, matchStatus,
    actualStart: matchStatus === 'running' ? '2026-12-17T09:00:00Z' : undefined,
    slotA: resolveSlot(rang(a[1], a[2]), a[0]), slotB: resolveSlot(rang(b[1], b[2]), b[0]),
    originA: rang(a[1], a[2]), originB: rang(b[1], b[2]),
  });

export function nachrueckenTurnier(): Tournament {
  return createMockTournament({
    id: 'nachruecken-cup',
    title: 'Hallencup Nord',
    lifecycleStatus: 'fixed',
    teams: [[nord, 'FC Nord'], [ufer, 'VfB Ufer'], [berg, 'DJK Berg'], [sued, 'SV Süd']].map(([id, name]) => createMockTeam({ id, name })),
    matches: [
      halbfinale(hf1, 1, [nord, 'A', 1], [ufer, 'B', 2], 'running'),
      halbfinale(hf2, 2, [berg, 'B', 1], [sued, 'A', 2], 'scheduled'),
    ],
  });
}

export const nachrueckenHinweise = [
  hinweis({ kind: 'started_follow_up', side: 'B', matchId: hf1, originTeamId: berg, currentTeamId: ufer }),
  hinweis({ kind: 'started_follow_up', side: 'A', matchId: hf2, originTeamId: ufer, currentTeamId: berg }),
];
