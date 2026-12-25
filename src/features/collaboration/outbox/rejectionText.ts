/**
 * Klartext je Ablehnungscode (D-C1) und Kurzbeschreibung eines Eintrags.
 * Reine Funktionen ohne i18n-Zugriff: sie liefern nur Schluessel und Werte.
 */
import type { RejectedEntry } from '../../../core/match/client/matchCopy';
import { regulaereSpielminuteKurz, type MinutenRegeln } from '../../../core/match/spielminute';
import type { EventType, MatchContext } from '../../../core/match/types';

/** Team-Zuordnung fuer „Tor Team A/B“ (optional, ohne bleibt Team unbestimmt). */
export type EventTeams = Pick<MatchContext, 'teamAId' | 'teamBId'>;

/** A-08f3e2 Fixrunde 1 (M-4): Spiel eines Eintrags fuer die Ablehnungsliste (Nummer, Teams). */
export interface EventMatch {
  number: number;
  home: string;
  away: string;
  teamAId: string;
  teamBId: string;
  /** Abschnitte und reguläre Spielzeit des Spiels (`minutenRegelnOf`), damit „10:00 im Abschnitt 1“ auch hier „10“ ist (@AE-023). */
  minutenRegeln?: MinutenRegeln | null;
}

export interface EventDescription {
  /** i18n-Schluessel der Zeile: `outbox.eventLine.*`, je nach verfuegbaren Werten. */
  key: string;
  /** Werte fuer die Zeile (`what` = Schluessel des Typs, Team A/B, Spielminute; bei Spiel-Eintraegen Spiel/Teams/Stand). */
  values: {
    typeKey: string;
    team: 'A' | 'B' | null;
    minute: string | null;
    number?: number;
    home?: string;
    away?: string;
    score?: string;
  };
}

/** Eintraege, die das ganze Spiel betreffen (Direkteintrag, Korrektur, Absetzen): keine Spielminute. */
const MATCH_LEVEL_TYPES: ReadonlySet<EventType> = new Set(['RESULT_ENTRY', 'CORRECTION', 'SKIP', 'UNSKIP']);

const REASON_KEYS: Record<string, string> = {
  INVALID_TRANSITION: 'outbox.rejection.INVALID_TRANSITION',
  FORBIDDEN_ACTOR: 'outbox.rejection.FORBIDDEN_ACTOR',
  UNKNOWN_TARGET: 'outbox.rejection.UNKNOWN_TARGET',
  ALREADY_RETRACTED: 'outbox.rejection.ALREADY_RETRACTED',
  STALE_BASE: 'outbox.rejection.STALE_BASE',
  INVALID_PAYLOAD: 'outbox.rejection.INVALID_PAYLOAD',
  MATCH_FINISHED: 'outbox.rejection.MATCH_FINISHED',
  NO_WINNER: 'outbox.rejection.NO_WINNER',
  DEPENDS_ON_REJECTED: 'outbox.rejection.DEPENDS_ON_REJECTED',
  ID_CONFLICT: 'outbox.rejection.ID_CONFLICT',
  NOT_CONTROLLER: 'outbox.rejection.NOT_CONTROLLER',
  MATCH_FULL: 'outbox.rejection.MATCH_FULL',
  MATCH_GONE: 'outbox.rejection.MATCH_GONE',
  TOURNAMENT_FINISHED: 'outbox.rejection.TOURNAMENT_FINISHED',
};

const UNKNOWN_REASON_KEY = 'outbox.rejection.unknown';

const TYPE_KEYS: Partial<Record<EventType, string>> = {
  MATCH_START: 'outbox.eventType.matchStart',
  PAUSE: 'outbox.eventType.pause',
  RESUME: 'outbox.eventType.resume',
  SECTION_END: 'outbox.eventType.sectionEnd',
  SECTION_START: 'outbox.eventType.sectionStart',
  CLOCK_ADJUST: 'outbox.eventType.clockAdjust',
  MATCH_END: 'outbox.eventType.matchEnd',
  TIEBREAK_CHOICE: 'outbox.eventType.tiebreakChoice',
  SHOOTOUT_KICK: 'outbox.eventType.shootoutKick',
  SHOOTOUT_END: 'outbox.eventType.shootoutEnd',
  RETRACT: 'outbox.eventType.retract',
  CORRECTION: 'outbox.eventType.correction',
  REOPEN: 'outbox.eventType.reopen',
  SKIP: 'outbox.eventType.skip',
  UNSKIP: 'outbox.eventType.unskip',
  RESULT_ENTRY: 'outbox.eventType.resultEntry',
  REVIEW_ACCEPT: 'outbox.eventType.reviewAccept',
  REVIEW_DISCARD: 'outbox.eventType.reviewDiscard',
  GOAL: 'outbox.eventType.goal',
  OWN_GOAL: 'outbox.eventType.ownGoal',
  YELLOW_CARD: 'outbox.eventType.yellowCard',
  YELLOW_RED_CARD: 'outbox.eventType.yellowRedCard',
  RED_CARD: 'outbox.eventType.redCard',
  TIME_PENALTY: 'outbox.eventType.timePenalty',
  SUBSTITUTION: 'outbox.eventType.substitution',
  FOUL: 'outbox.eventType.foul',
  AMEND: 'outbox.eventType.amend',
};

const UNKNOWN_TYPE_KEY = 'outbox.eventType.unknown';

/** i18n-Schluessel (Namensraum common) der Eintragsart, z. B. „Tor“ (B-50 Klärungsliste). */
export function eventTypeKey(type: EventType): string {
  return TYPE_KEYS[type] ?? UNKNOWN_TYPE_KEY;
}

/**
 * i18n-Schluessel zum Ablehnungscode; unbekannte Codes laufen auf „unbekannter Grund“. `INVALID_TRANSITION` mit `detail.reason = ALREADY_CONTINUED`
 * (zweites Gerät setzt ein schon fortgesetztes Spiel fort, @SL-267 Z. 1/2) heißt „schon fortgesetzt“ statt „passt nicht zum Spielablauf“.
 */
export function rejectionReasonKey(code: string, detail?: unknown): string {
  if (code === 'INVALID_TRANSITION' && typeof detail === 'object' && detail !== null && 'reason' in detail && detail.reason === 'ALREADY_CONTINUED') {
    return 'outbox.rejection.ALREADY_CONTINUED';
  }
  // @EK-064: Korrektur auf K.-o.-Gleichstand ohne Strafstoßergebnis (älterer, noch wartender Eintrag): sagen, was fehlt
  if (code === 'INVALID_PAYLOAD' && typeof detail === 'object' && detail !== null && 'reason' in detail && detail.reason === 'SHOOTOUT_REQUIRED') {
    return 'outbox.rejection.SHOOTOUT_REQUIRED';
  }
  return REASON_KEYS[code] ?? UNKNOWN_REASON_KEY;
}

/**
 * Spielminute (@AE-023: dieselbe Minute wie Cockpit, Zuschauer-Seite und Export) aus der Spieluhr als Text („13“, nach verspätetem
 * Pfiff „10(+1)“); `null`, solange keine Uhr läuft. Mit den Regeln des Spiels ist 10:00 im Abschnitt 1 die „10“.
 */
export function minuteFromClock(clockMs: number | null | undefined, section?: number | null, regeln?: MinutenRegeln | null): string | null {
  if (clockMs === null || clockMs === undefined) {
    return null;
  }
  return regulaereSpielminuteKurz({ clockMs, section }, regeln).kurz;
}

function sideOf(teamId: string | null | undefined, teams: EventTeams | undefined): 'A' | 'B' | null {
  if (!teams || !teamId) {
    return null;
  }
  if (teamId === teams.teamAId) {
    return 'A';
  }
  return teamId === teams.teamBId ? 'B' : null;
}

function matchLevelDescription(entry: RejectedEntry, typeKey: string, match: EventMatch | undefined): EventDescription {
  const base = { typeKey, team: null, minute: null };
  if (!match) {
    return { key: 'outbox.eventLine.plain', values: base };
  }
  const scores = entry.event.payload.scores as Record<string, number> | undefined;
  const values = { ...base, number: match.number, home: match.home, away: match.away };
  if (scores && typeof scores[match.teamAId] === 'number' && typeof scores[match.teamBId] === 'number') {
    return { key: 'outbox.eventLine.matchScore', values: { ...values, score: `${scores[match.teamAId]}:${scores[match.teamBId]}` } };
  }
  return { key: 'outbox.eventLine.match', values };
}

/** Kurzbeschreibung „was es war“ (Typ, Team A/B, Minute aus `clockMs`; Spiel-Eintraege mit Spiel und Teams). */
export function describeEvent(entry: RejectedEntry, teams?: EventTeams, match?: EventMatch): EventDescription {
  const typeKey = TYPE_KEYS[entry.event.type] ?? UNKNOWN_TYPE_KEY;
  if (MATCH_LEVEL_TYPES.has(entry.event.type)) {
    return matchLevelDescription(entry, typeKey, match);
  }
  const team = sideOf(entry.event.teamId, teams);
  const minute = minuteFromClock(entry.event.clockMs, entry.event.section, match?.minutenRegeln);
  /** Nachspielzeit „10(+1)“ steht ohne Punkt und ohne das Wort „Minute“ (@AE-022). */
  const nachspiel = minute?.includes('(') === true;
  if (team !== null && minute !== null) {
    return { key: nachspiel ? 'outbox.eventLine.teamAndNachspiel' : 'outbox.eventLine.teamAndMinute', values: { typeKey, team, minute } };
  }
  if (team !== null) {
    return { key: 'outbox.eventLine.team', values: { typeKey, team, minute } };
  }
  if (minute !== null) {
    return { key: nachspiel ? 'outbox.eventLine.nachspiel' : 'outbox.eventLine.minute', values: { typeKey, team, minute } };
  }
  return { key: 'outbox.eventLine.plain', values: { typeKey, team, minute } };
}

/** Zeigt der Schluessel einen unbekannten Code an (D-C1: Code zusaetzlich zeigen)? */
export function isUnknownReason(reasonKey: string): boolean {
  return reasonKey === UNKNOWN_REASON_KEY;
}
