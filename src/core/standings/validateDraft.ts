/**
 * Prüfung eines Gleichstands-Eintrags gegen das Turnier, ohne zu schreiben (Paket TB, Plan v2 § 3.2): dieselben
 * Prüfungen in der Tabelle (`StandingDecisionService.decide`) und beim Abschluss ohne Netz (GA4 A-13b/A-15c, @TM-146).
 * Reihenfolge: zuerst der Eintrag selbst (Sieger, Reihenfolge, Grund), dann der Stand der Tabelle (schon entschieden,
 * Block geändert, „Ergebnis so akzeptieren“ erlaubt). Die Gruppenkennung kommt aus der gerechneten Tabelle (`groupId` im
 * Ergebnis): bei genau einer Buchstabengruppe wird ein Eintrag mit leerer Kennung auf sie bezogen (Review TB-A Auflage 1).
 * Bei mehreren Gruppen ohne Finalrunde meint die leere Kennung den Gleichstand auf Platz 1 zwischen den Gruppen (A5-2).
 * Rein, ohne React.
 */
import type { Tournament } from '../../types/tournament';
import { OVERALL_GROUP } from '../models/standingsGroups';
import { crossGroupTie, type CrossGroupTie } from './finalStandings';
import { checkDraftFields, sameTeamSet, sharedPlaceAllowed, type DecisionDraft, type DecisionErrorCode } from './decisions';
import { rankGroup } from './groupTable';
import { tableInput } from './tournamentTable';

export type DraftCheck =
  | { ok: true; groupId: string; block: { place: number; size: number } }
  /** `decisionId`: bei `ALREADY_DECIDED` die Kennung der geltenden Entscheidung (daraus „von wem“ aus dem Verlauf, @W2A-060). */
  | { ok: false; code: DecisionErrorCode; decisionId?: string };

type CheckedTournament = Pick<Tournament, 'teams' | 'matches' | 'pointSystem' | 'placementLogic' | 'standingDecisions' | 'placementsToPlayOut' | 'forfeitScore'
  | 'groupCompletions' | 'finalsConfig' | 'groupSystem'>;

/** Freiwillige Entscheidung um Platz 1 zwischen Gruppen: erst nach allen Abschlüssen, nur Schießen oder Reihenfolge. */
function validateCrossGroupDraft(draft: DecisionDraft, tie: CrossGroupTie): DraftCheck {
  if (tie.decision !== undefined && sameTeamSet(tie.decision.teamIds, draft.teamIds)) {
    return { ok: false, code: 'ALREADY_DECIDED', decisionId: tie.decision.id };
  }
  if (!tie.fixed || !sameTeamSet(tie.teamIds, draft.teamIds)) {
    return { ok: false, code: 'BLOCK_CHANGED' };
  }
  if (draft.kind === 'shared') {
    return { ok: false, code: 'SHARED_PLACE_NOT_ALLOWED' };
  }
  return { ok: true, groupId: OVERALL_GROUP, block: { place: 1, size: tie.teamIds.length } };
}

export function validateDraft(draft: DecisionDraft, tournament: CheckedTournament): DraftCheck {
  const fieldError = checkDraftFields(draft);
  if (fieldError !== null) {
    return { ok: false, code: fieldError };
  }
  const acrossGroups = draft.groupId === OVERALL_GROUP ? crossGroupTie(tournament) : null;
  if (acrossGroups !== null) {
    return validateCrossGroupDraft(draft, acrossGroups);
  }
  const input = tableInput(tournament.teams, tournament.matches, tournament, draft.groupId);
  const groupId = input.groupId;
  const table = rankGroup(input);
  // „Von wem“ steht nicht im öffentlich lesbaren config (@W2A-072); es kommt aus dem Verlauf der Turnierleitung (`decisionLog`).
  const applied = table.rows.find((r) => r.decision !== undefined && sameTeamSet(r.decision.teamIds, draft.teamIds))?.decision;
  if (applied !== undefined) {
    return { ok: false, code: 'ALREADY_DECIDED', decisionId: applied.id };
  }
  const blockRows = table.rows.filter((r) => draft.teamIds.includes(r.team.id));
  const open = table.openTies.some((block) => sameTeamSet(block, draft.teamIds));
  if (!open || blockRows.length !== draft.teamIds.length || !blockRows.every((r) => r.decisionNeeded)) {
    return { ok: false, code: 'BLOCK_CHANGED' };
  }
  const block = { place: blockRows[0].place, size: blockRows.length };
  if (draft.kind === 'shared' && !sharedPlaceAllowed(tournament, groupId, block)) {
    return { ok: false, code: 'SHARED_PLACE_NOT_ALLOWED' };
  }
  return { ok: true, groupId, block };
}
