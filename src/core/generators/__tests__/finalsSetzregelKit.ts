/**
 * Testhilfen B1.4 (Record Turniermodi, „Die Setzregel in Worten“): Turnier mit n Gruppen über den echten Weg
 * veröffentlichen und die Finalrunde als Cloud-Zeilen lesen. Nur Testumgebung.
 */
import { vi } from 'vitest';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { mapTournamentToSupabase } from '../../repositories/supabaseMappers';
import type { ITournamentRepository } from '../../repositories/ITournamentRepository';
import type { FinalsConfig, Team, Tournament } from '../../../types/tournament';
import { testUuid } from '../../../test/testIds';

export type Row = ReturnType<typeof mapTournamentToSupabase>['matchRows'][number];
export interface Origin { kind: 'groupRank' | 'matchResult'; group?: string; rank?: number; matchId?: string; role?: string }

export const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export const teamsOfGroups = (groups: readonly string[], perGroup: number): Team[] =>
  groups.flatMap((group, g) =>
    Array.from({ length: perGroup }, (_, n) => ({ id: testUuid(g * 20 + n + 1), name: `Team ${group}${String(n + 1)}`, group })));

export const cupInput = (finalsConfig: FinalsConfig, groups: readonly string[], perGroup: number): Partial<Tournament> => {
  const teams = teamsOfGroups(groups, perGroup);
  return {
    title: 'Hallencup Nord', date: '2026-11-14', timeSlot: '13:00', numberOfFields: 2, numberOfTeams: teams.length,
    numberOfGroups: groups.length, groupSystem: 'groupsAndFinals', groupPhaseGameDuration: 10, finalsConfig, teams,
  };
};

const repository = (): ITournamentRepository => ({ save: vi.fn(() => Promise.resolve()) }) as unknown as ITournamentRepository;

export async function publishedFinals(input: Partial<Tournament>): Promise<{ tournament: Tournament; finals: Row[] }> {
  vi.stubGlobal('window', { crypto: globalThis.crypto }); // Share-Code (utils/shareCode.ts)
  const tournament = await new TournamentCreationService(repository()).publish(input);
  const { matchRows } = mapTournamentToSupabase(tournament, testUuid(900));
  const finals = matchRows.filter((r) => r.is_final === true).sort((a, b) => (a.match_number ?? 0) - (b.match_number ?? 0));
  return { tournament, finals };
}

/** Kurzname wie in den Tabellen des Records: „VF1“, „HF2“, „Finale“, „P3“. */
export function shortName(label: string): string {
  const round = /(Achtelfinale|Viertelfinale) (\d)/.exec(label);
  if (round !== null) { return `${round[1] === 'Achtelfinale' ? 'AF' : 'VF'}${round[2]}`; }
  const semi = /^(\d)\. Halbfinale$/.exec(label);
  if (semi !== null) { return `HF${semi[1]}`; }
  const place = /^Spiel um Platz (\d)$/.exec(label);
  return place !== null ? `P${place[1]}` : label;
}

/** Herkunft wie im Record: „1A“, „Sieger VF1“. */
export function originShort(origin: unknown, rows: readonly Row[]): string {
  const o = origin as Origin | null | undefined;
  if (o === null || o === undefined) { return '–'; }
  if (o.kind === 'groupRank') { return `${String(o.rank)}${o.group ?? ''}`; }
  const target = rows.find((r) => r.id === o.matchId)?.label ?? '?';
  return `${o.role === 'winner' ? 'Sieger' : 'Verlierer'} ${shortName(target)}`;
}

export const lines = (rows: readonly Row[], all: readonly Row[] = rows): string[] =>
  rows.map((r) => `${shortName(r.label ?? '')} ${originShort(r.origin_a, all)} – ${originShort(r.origin_b, all)}`);

/** Erste K.-o.-Runde: beide Seiten aus der Gruppenphase, kein Platzierungsspiel. */
export const firstRound = (finals: readonly Row[]): Row[] =>
  finals.filter((r) => [r.origin_a, r.origin_b].every((o) => (o as unknown as Origin).kind === 'groupRank')
    && (r.final_type === null || r.final_type === 'final'));
