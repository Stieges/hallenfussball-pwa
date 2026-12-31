/**
 * Hand-Zuteilung der Schiedsrichter vor dem Fertigstellen (@W3-036).
 *
 * Die Spiel-IDs entstehen bei jeder Erzeugung neu, eine Wahl in der Vorschau kann deshalb nicht an ihnen hängen. Sie
 * merkt sich das Spiel (Phase, Gruppe, Art, Paarung), seinen Platz im Plan (Feld, Minuten ab dem ersten Anstoß) und die
 * Angaben, unter denen sie getroffen wurde (Modus, Teams, Spielzeit, Felder). Nur wenn alles noch passt, gilt sie;
 * sonst wird sie als überholt gemeldet und landet an keinem anderen Spiel. Rein (kein React).
 */
import type { HandReferee, RefereeConfig, Tournament } from '../../types/tournament';
import { slotTeamId } from '../models/matchSlot';
import type { MatchSlot } from '../models/schemas/MatchSlotSchema';
import type { RefereeChoiceEntry } from './handOverlay';

/** Wahl „Kein Schiedsrichter“ (@W3-048); `null` bei `withHandReferee` nimmt dagegen die Wahl zurück. */
export const NO_REFEREE = 'keiner';

interface PlanMatch {
  id: string;
  phase?: string;
  group?: string;
  finalType?: string;
  label?: string;
  slotA: MatchSlot;
  slotB: MatchSlot;
  field: number;
  startTime: Date;
}

/** Das Spiel selbst; offene Seiten der Finalrunde unterscheidet die Bezeichnung. */
const gameKey = (m: PlanMatch): string =>
  JSON.stringify([m.phase, m.group, m.finalType, m.label, slotTeamId(m.slotA), slotTeamId(m.slotB)]);

/** Feld und Anstoß, relativ zum ersten Spiel: ein anderes Datum oder ein späterer Turnierbeginn ändert nichts. */
const placeKey = (m: PlanMatch, plan: readonly PlanMatch[]): string => {
  const first = Math.min(...plan.map((p) => p.startTime.getTime()));
  return `${String(m.field)}@${String(Math.round((m.startTime.getTime() - first) / 60000))}`;
};

function setupKey(t: Tournament): string {
  const teams = t.teams.filter((team) => !team.isRemoved).map((team) => `${team.id}:${team.group ?? ''}`);
  // Im Modus „Teams pfeifen“ ist die Schiedsrichter-Nummer die Stelle in der Teamliste, sonst zählt die Reihenfolge nicht.
  if (t.refereeConfig?.mode !== 'teams') { teams.sort(); }
  return JSON.stringify([
    t.refereeConfig?.mode, teams, t.numberOfFields,
    t.groupPhaseGameDuration, t.groupPhaseBreakDuration ?? 0,
    t.finalRoundGameDuration ?? t.groupPhaseGameDuration, t.finalRoundBreakDuration ?? t.groupPhaseBreakDuration ?? 0,
    t.gamePeriods ?? 1, t.halftimeBreak ?? 0, t.breakBetweenPhases ?? 0,
  ]);
}

export interface ResolvedHandReferees {
  /** Spiel-ID des Plans → Schiedsrichter-Nummer, nur für Wahlen, die noch gelten */
  assignments: Record<string, number>;
  /** geltende Wahlen in der Reihenfolge, in der sie getroffen wurden (`null` = kein Schiedsrichter) */
  choices: RefereeChoiceEntry[];
  /** Wahlen, die nicht mehr gelten */
  stale: HandReferee[];
}

export function resolveHandReferees(tournament: Tournament, plan: readonly PlanMatch[]): ResolvedHandReferees {
  const config = tournament.refereeConfig;
  const result: ResolvedHandReferees = { assignments: {}, choices: [], stale: [] };
  if (!config?.handAssignments || config.mode === 'none') { return result; }

  const setup = setupKey(tournament);
  const highest = config.mode === 'teams' ? tournament.teams.length : config.numberOfReferees ?? 2;
  for (const hand of config.handAssignments) {
    const match = hand.setup === setup && (hand.referee === null || hand.referee <= highest)
      ? plan.find((m) => gameKey(m) === hand.game && placeKey(m, plan) === hand.place)
      : undefined;
    if (match) {
      if (hand.referee !== null) { result.assignments[match.id] = hand.referee; }
      result.choices.push([match.id, hand.referee]);
    } else {
      result.stale.push(hand);
    }
  }
  return result;
}

/**
 * Wahl für ein Spiel des gezeigten Plans merken (`null` = zurücknehmen). Eine frühere Wahl für dieses Spiel wird an
 * ihrer Stelle ersetzt, sonst höchstens eine überholte derselben Paarung: Bei drei Runden haben mehrere Spiele dieselbe
 * Paarung, die übrigen Wahlen und ihr Hinweis bleiben.
 */
export function withHandReferee(
  tournament: Tournament,
  plan: readonly PlanMatch[],
  matchId: string,
  referee: number | typeof NO_REFEREE | null,
): RefereeConfig | undefined {
  const config = tournament.refereeConfig;
  const match = plan.find((m) => m.id === matchId);
  if (!config || !match) { return config; }
  const game = gameKey(match);
  const place = placeKey(match, plan);
  const hands = [...(config.handAssignments ?? [])];
  let index = hands.findIndex((hand) => hand.game === game && hand.place === place);
  if (index < 0) {
    const stale = new Set(resolveHandReferees(tournament, plan).stale);
    index = hands.findIndex((hand) => hand.game === game && stale.has(hand));
  }
  const added = referee === null ? [] : [{ game, place, setup: setupKey(tournament), referee: referee === NO_REFEREE ? null : referee }];
  hands.splice(index < 0 ? hands.length : index, index < 0 ? 0 : 1, ...added);
  return { ...config, manualAssignments: undefined, handAssignments: hands };
}

/**
 * Konfiguration für einen erzeugten Plan: Hand-Zuteilungen nach Spiel-ID, nur für Spiele des Plans (alte Einträge ohne
 * passendes Spiel entfallen). Ohne irgendeine Hand-Zuteilung bleibt die Konfiguration unverändert.
 */
export function refereeConfigForPlan(tournament: Tournament, plan: readonly PlanMatch[]): RefereeConfig | undefined {
  const config = tournament.refereeConfig;
  if (!config || (!config.manualAssignments && !config.handAssignments)) { return config; }
  const ids = new Set(plan.map((m) => m.id));
  const { assignments, choices } = resolveHandReferees(tournament, plan);
  const chosen = new Set(choices.map(([id]) => id));
  const existing = Object.entries(config.manualAssignments ?? {}).filter(([id]) => ids.has(id) && !chosen.has(id));
  return { ...config, manualAssignments: { ...Object.fromEntries(existing), ...assignments } };
}
