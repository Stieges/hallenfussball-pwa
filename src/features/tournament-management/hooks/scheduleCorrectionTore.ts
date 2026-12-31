/**
 * Was die Korrektur-Rückfragen über die betroffenen Tore zeigen (hf-9ld9 PR3, @EK-011, @EK-039, @EK-074–@EK-076):
 * Hinweise für die Grund-Rückfrage (feststehende Folgen) und die Auswahl, wenn gewählt werden muss. Die Regel selbst steht in
 * `core/match/removedGoalsPlan.ts`, hier kommen nur Teamname, Nummer und Spielminute dazu. Rein, ohne React.
 */
import { effectiveScoreFor, type GoalPicks, type GoalRecord, type MatchState, type TeamGoalPlan } from '../../../core/match';
import { minutenRegeln, regulaereSpielminuteKurz } from '../../../core/match/spielminute';

export interface TorAngabe {
  id: string;
  /** Rückennummer; fehlt, wenn keine erfasst ist. */
  nummer?: number;
  eigentor: boolean;
  /** Team, dem der Schütze gehört (beim Eigentor das gegnerische), mit geschütztem Leerzeichen. */
  schuetzenTeam: string;
  /** Spielminute wie im Protokoll; fehlt ohne erfasste Zeit. */
  minute?: string;
}

/** Feststehende Folgen für ein Team, in der Grund-Rückfrage. */
export interface TorHinweis {
  teamId: string;
  teamName: string;
  entfaellt: TorAngabe[];
  zaehltWieder: TorAngabe[];
  ohneNummerEntfaellt: number;
}

/** Eine Wahl für ein Team: `anzahl` Tore aus `kandidaten`. */
export interface TorWahl {
  teamId: string;
  teamName: string;
  art: 'entfaellt' | 'zaehlt';
  anzahl: number;
  kandidaten: TorAngabe[];
  /** Nur beim Entfallen: so viele sind gebucht, so viele bleiben (gezeigt, wenn mehr entfallen als der Stand sinkt). */
  gebucht?: { gebucht: number; bleibt: number };
}

const nbsp = (name: string): string => name.replace(/ /g, '\u00A0');

export function torAngaben(state: MatchState, goals: readonly GoalRecord[], teamName: (teamId: string) => string): TorAngabe[] {
  const regeln = minutenRegeln(state.rules?.sections ?? 0, state.rules?.sectionSeconds ?? 0);
  return goals.map((goal) => {
    const event = state.accepted[goal.id];
    const details = state.details[goal.id];
    const raw = details ? details.playerNumber : event.payload.playerNumber;
    const eigentor = event.type === 'OWN_GOAL';
    return {
      id: goal.id,
      ...(typeof raw === 'number' ? { nummer: raw } : {}),
      eigentor,
      schuetzenTeam: nbsp(teamName(event.teamId ?? goal.scoringTeamId)),
      ...(event.clockMs === null ? {} : { minute: regulaereSpielminuteKurz({ clockMs: event.clockMs, section: event.section }, regeln).kurz }),
    };
  });
}

export function torHinweise(state: MatchState, plan: readonly TeamGoalPlan[], teamName: (teamId: string) => string): TorHinweis[] {
  return plan
    .filter((team) => team.forcedRemove.length > 0 || team.restoreAll.length > 0 || team.missingDropped > 0)
    .map((team) => ({
      teamId: team.teamId,
      teamName: nbsp(teamName(team.teamId)),
      entfaellt: torAngaben(state, team.forcedRemove, teamName),
      zaehltWieder: torAngaben(state, team.restoreAll, teamName),
      ohneNummerEntfaellt: team.missingDropped,
    }));
}

export function torWahlen(
  state: MatchState, plan: readonly TeamGoalPlan[], scores: Readonly<Record<string, number>>, teamName: (teamId: string) => string,
): TorWahl[] {
  return plan.flatMap((team): TorWahl[] => {
    const base = { teamId: team.teamId, teamName: nbsp(teamName(team.teamId)) };
    const wahlen: TorWahl[] = [];
    if (team.removeChoice !== undefined) {
      const { count, candidates } = team.removeChoice;
      const sinkt = effectiveScoreFor(state, team.teamId) - (scores[team.teamId] ?? 0);
      wahlen.push({
        ...base, art: 'entfaellt', anzahl: count, kandidaten: torAngaben(state, candidates, teamName),
        ...(count > sinkt ? { gebucht: { gebucht: team.booked, bleibt: team.booked - count } } : {}),
      });
    }
    if (team.restoreChoice !== undefined) {
      wahlen.push({ ...base, art: 'zaehlt', anzahl: team.restoreChoice.count, kandidaten: torAngaben(state, team.restoreChoice.candidates, teamName) });
    }
    return wahlen;
  });
}

/** Antwort der Tor-Auswahl (Zeichenkette wie alle Rückfragen) ↔ gewählte IDs. */
export const antwortDerAuswahl = (picks: Pick<GoalPicks, 'remove' | 'restore'>): string => JSON.stringify({ remove: picks.remove, restore: picks.restore });
export const auswahlAusAntwort = (answer: string): { remove: string[]; restore: string[] } => JSON.parse(answer) as { remove: string[]; restore: string[] };
