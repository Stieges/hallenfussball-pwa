/**
 * Torschützenliste des Turniers (A-20b, Plan `plan-endstand-abschluss.md`; Record Endstand und Torschützen
 * @ET-032–@ET-040, Record Korrigieren @EK-009). Das Format `ScorerRow` ist der Vertrag mit dem Endstand-Snapshot (A-20a).
 * Dieselbe Liste steht im Statistik-PDF (`lib/pdf/statisticsScorers.ts`); `calculateScorers` (utils/calculations) ist dort nicht mehr im Gebrauch.
 *
 * Regeln: Es zählen nur Tore (`GOAL`: reguläre Spielzeit und Verlängerung) – nie ein Strafstoß aus dem Schießen, nie
 * Spiele, die nicht ausgetragen/annulliert sind (`skipped`), nie reine Wertungen (@ET-035). Fehlen beim beendeten Spiel Tore
 * gegenüber dem geltenden Stand, stehen sie in „ohne Nummer“ (@EK-010, @ET-065; Regel in `core/match/missingGoals.ts`,
 * ohne Spielsteuerung aus dem Spiel selbst).
 * Ein Eigentor steht bei keinem Schützen, sondern in der Zeile „Eigentore“ des begünstigten Teams. Tore ohne gültige
 * Rückennummer (1–99, @SL-172; Altdaten außerhalb inklusive) stehen gesammelt je Team in „ohne Nummer“. Beide Sammelzeilen
 * haben keinen Rang und stehen am Ende. Rang: absteigend nach Toren, Gleichstand = gleicher Rang; darin Namensregel DIN 5007-2
 * (Ö wie Oe, @TS-008) nach Teamname, dann Nummer. Laufende und nicht beendete Spiele zählen mit (nur `skipped` und Wertungen nicht);
 * für das abgeschlossene Turnier ist das gleichwertig, eine Live-Liste müsste das wissen. Rein, ohne React.
 */
import type { Match, RuntimeMatchEvent, Tournament } from '../../types/tournament';
import { eventsForMatch, type EngineEventsById } from '../../utils/calculations';
import { isJerseyNumber } from '../match/jerseyNumber';
import { isForfeitMatch } from '../models/forfeit';
import { matchSideTeamId } from '../models/matchSlot';
import { matchFinalScore } from '../view/finalScore';
import { countsForStandings } from './countsForStandings';
import type { TeamId } from '../models/schemas/MatchSlotSchema';
import type { ScorerRow } from './finalStandings/types';
import { compareNames } from './nameOrder';

type PlayerRow = Extract<ScorerRow, { kind: 'player' }>;
type CollectiveRow = Extract<ScorerRow, { kind: 'noNumber' | 'ownGoals' }>;

const byTeamThenNumber = (a: PlayerRow, b: PlayerRow): number =>
  b.goals - a.goals || compareNames(a.teamName, b.teamName) || a.number - b.number;
const byTeam = (a: CollectiveRow, b: CollectiveRow): number => compareNames(a.teamName, b.teamName);

function getOrAdd<R>(map: Map<string, R>, key: string, make: () => R): R {
  const existing = map.get(key);
  if (existing) { return existing; }
  const created = make();
  map.set(key, created);
  return created;
}

/** Tore „ohne Nummer“ eines Spiels ohne Spielsteuerung: beendeter Stand minus gebuchte Tore, aus dem Spiel selbst. */
function missingFromMatch(match: Match, events: readonly RuntimeMatchEvent[]): Record<string, number> {
  const score = countsForStandings(match) ? matchFinalScore(match) : null;
  const missing: Record<string, number> = {};
  if (score === null) {
    return missing;
  }
  for (const side of ['A', 'B'] as const) {
    const teamId = matchSideTeamId(match, side);
    if (teamId === undefined) { continue; }
    const booked = events.filter((event) => event.type === 'GOAL' && event.payload.teamId === teamId).length;
    missing[teamId] = Math.max(0, (side === 'A' ? score.a : score.b) - booked);
  }
  return missing;
}

/** `fill: false` = der Stand ist nicht frisch geladen (lädt, veraltet, Ladefehler): nichts auffüllen (hf-9ld9). */
export function computeScorers(
  t: Pick<Tournament, 'teams' | 'matches'>,
  engineEventsById?: EngineEventsById,
  { fill = true }: { fill?: boolean } = {},
): ScorerRow[] {
  const nameOf = new Map(t.teams.map((team) => [team.id, team.name]));
  const players = new Map<string, PlayerRow>();
  const noNumber = new Map<string, CollectiveRow>();
  const ownGoals = new Map<string, CollectiveRow>();
  const addTo = (rows: Map<string, CollectiveRow>, kind: CollectiveRow['kind'], teamId: string, teamName: string, goals: number): void => {
    getOrAdd(rows, teamId, (): CollectiveRow => ({ kind, rank: null, teamId: teamId as TeamId, teamName, goals: 0 })).goals += goals;
  };

  for (const match of t.matches) {
    const facts = engineEventsById?.goalFacts?.get(match.id);
    const forfeit = facts === undefined ? isForfeitMatch(match) : facts.forfeit;
    if (match.matchStatus === 'skipped' || facts?.skipped === true || forfeit) { continue; }
    const events = eventsForMatch(match, engineEventsById);
    for (const event of events) {
      const teamId = event.payload.teamId;
      const teamName = teamId === undefined ? undefined : nameOf.get(teamId);
      if (event.type !== 'GOAL' || teamId === undefined || teamName === undefined || teamName === '') { continue; }
      const number = event.payload.playerNumber;
      if (event.payload.ownGoal === true) {
        addTo(ownGoals, 'ownGoals', teamId, teamName, 1);
      } else if (isJerseyNumber(number)) {
        getOrAdd(players, `${teamId}|${number}`, (): PlayerRow => ({ kind: 'player', rank: 0, teamId: teamId as TeamId, teamName, number, goals: 0 })).goals += 1;
      } else {
        addTo(noNumber, 'noNumber', teamId, teamName, 1);
      }
    }
    if (!fill) { continue; }
    for (const [teamId, goals] of Object.entries(facts === undefined ? missingFromMatch(match, events) : facts.missing)) {
      const teamName = nameOf.get(teamId);
      if (goals > 0 && teamName !== undefined && teamName !== '') {
        addTo(noNumber, 'noNumber', teamId, teamName, goals);
      }
    }
  }

  const ranked = [...players.values()].sort(byTeamThenNumber);
  let rank = 0;
  ranked.forEach((row, index) => {
    if (index === 0 || row.goals !== ranked[index - 1].goals) { rank = index + 1; }
    row.rank = rank;
  });
  return [...ranked, ...[...noNumber.values()].sort(byTeam), ...[...ownGoals.values()].sort(byTeam)];
}
