/** Gemeinsame Bausteine der Tests „Teams pfeifen“: Teams A, B, C … in Listenreihenfolge, Spiele von Hand oder erzeugt. */
import type { RefereeConfig, Team, Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { teamSlot } from '../../models/matchSlot';
import type { MatchSlot } from '../../models/schemas/MatchSlotSchema';
import { testUuid } from '../../../test/matchSlotFixtures';
import { assignReferees } from '../refereeAssigner';
import { generateFullSchedule, type ScheduledMatch } from '../scheduleGenerator';

export const TEAMS_PFEIFEN: RefereeConfig = { mode: 'teams' };
const BUCHSTABEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij';

export const teamsAB = (anzahl: number, gruppen = 0): Team[] =>
  Array.from({ length: anzahl }, (_, i) => ({
    id: testUuid(i + 1),
    name: `Team ${BUCHSTABEN[i]}`,
    ...(gruppen > 0 ? { group: 'ABCD'[i % gruppen] } : {}),
  }));

export interface Spiel {
  id: string;
  field: number;
  slot?: number;
  referee?: number;
  startTime?: Date;
  endTime?: Date;
  released?: boolean;
  noReferee?: boolean;
  skipped?: boolean;
  isFinal?: boolean;
  phase?: string;
  slotA: MatchSlot;
  slotB: MatchSlot;
}

export const seite = (buchstabe: string): MatchSlot => teamSlot(testUuid(BUCHSTABEN.indexOf(buchstabe) + 1));

/** Spiel im Zeitfenster `slot`, z. B. spiel(1, 'CD'). */
export const spiel = (slot: number, paarung: string, mehr: Partial<Spiel> = {}): Spiel => ({
  id: `s${String(slot)}f${String(mehr.field ?? 1)}`,
  field: 1,
  slot,
  slotA: seite(paarung[0]),
  slotB: seite(paarung[1]),
  ...mehr,
});

export const nummer = (buchstabe: string): number => BUCHSTABEN.indexOf(buchstabe) + 1;

export const zuteilen = (spiele: Spiel[], teams: Team[], config: RefereeConfig = TEAMS_PFEIFEN): Map<string, number | undefined> =>
  new Map(assignReferees(spiele, teams, config).map((m) => [m.id, m.referee]));

export const turnier = (anzahl: number, felder: number, mehr: Partial<Tournament> = {}, gruppen = 0): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: felder, numberOfTeams: anzahl,
    groupSystem: gruppen > 0 ? 'groupsAndFinals' : 'roundRobin', ...(gruppen > 0 ? { numberOfGroups: gruppen } : {}),
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, minRestSlots: 1,
    refereeConfig: TEAMS_PFEIFEN,
    teams: teamsAB(anzahl, gruppen),
    ...mehr,
  });

export const plan = (t: Tournament): ScheduledMatch[] => generateFullSchedule(t).allMatches;

const gleichzeitig = (a: ScheduledMatch, b: ScheduledMatch): boolean => a.startTime < b.endTime && b.startTime < a.endTime;

const spielende = (m: ScheduledMatch): string[] => [m.originalTeamA, m.originalTeamB];

/** Verstöße gegen „nie während eines eigenen Spiels“ und „nie zwei Spiele zugleich“ (@W3-007), mit der echten Dauer. */
export function verstoesse(spiele: readonly ScheduledMatch[], teams: readonly Team[]): string[] {
  return spiele.flatMap((m) => {
    if (m.referee === undefined) { return []; }
    const id = teams[m.referee - 1].id;
    return spiele
      .filter((o) => gleichzeitig(m, o))
      .filter((o) => spielende(o).includes(id) || (o !== m && o.referee === m.referee))
      .map((o) => `${String(m.matchNumber)}/${String(o.matchNumber)}: Team ${String(m.referee)}`);
  });
}

export const offen = (spiele: ReadonlyArray<{ referee?: number }>): number => spiele.filter((m) => m.referee === undefined).length;

export function einsaetze(spiele: ReadonlyArray<{ referee?: number }>, anzahl: number): number[] {
  return Array.from({ length: anzahl }, (_, i) => spiele.filter((m) => m.referee === i + 1).length);
}
