/**
 * PhaseView (B-08a, GB5 Punkt 1): Abschnitt, Phase, Pausen-Restzeit, laufende Strafen, Strafstoßschießen,
 * Uhr-Korrekturen und Entscheidungsart aus dem Engine-Zustand. Rein, ohne React; die Zeit kommt als
 * `serverNow` herein. Szenarien: @FU-073, @FU-074, @FU-075, @SL-013, @SL-014, @SL-032, @SL-053, @SL-081, @SL-097.
 */
import {
  activePenalties,
  ergaenzenTeams,
  penaltyStatuses,
  elapsedAt,
  penaltyRemainingMs,
  shootoutWinner,
  type MatchContext,
  type MatchState,
  type MatchStatus,
  type Phase,
  type TiebreakMode,
} from '..';
import { enteredShootoutStatus, shootoutCounts } from '../shootoutStatus';
import { endeDurchAblaufOf, fortsetzenSperreAmGeraet, type FortsetzenSperre } from './fortsetzenSperre';

export interface PhasePenalty {
  id: string;
  teamId: string;
  playerNumber?: number;
  remainingMs: number;
  /** Länge der Strafe (Strafen-Karte: Balken zeigt den Rest davon). */
  durationMs?: number;
  /** Spielzeit im Abschnitt, in dem die Strafe verhängt wurde; `null`, wenn sie aus einem früheren Abschnitt stammt. */
  seitMs?: number | null;
  /** Strafe aus der 1. Halbzeit, jetzt läuft die 2.: Spielzeit des Beginns in der 1. Halbzeit (der erste Abschnitt beginnt bei 0). Sonst nicht gesetzt. */
  seitErsteHalbzeitMs?: number;
}

export interface PhaseShootout {
  kicks: Record<string, number>;
  goals: Record<string, number>;
  /** Die Schüsse je Team in der Reihenfolge der Abgabe (`true` = Treffer); Grundlage der Schusstabelle im Cockpit (@SL-103). */
  results: Record<string, boolean[]>;
  /** Alle Schüsse in der Reihenfolge der Abgabe mit der optionalen Schützennummer (Eintragsliste, @SL-103). */
  entries: { id: string; teamId: string; scored: boolean; shooterNumber?: number }[];
  /** Schützen je Team laut Spielregel (Runden der Tabelle); 0, wenn die Regel fehlt. */
  shooters: number;
  winner: string | null;
  nextTeam: string | null;
}

export interface PhaseClockAdjustment {
  id: string;
  section: number | null;
  clockMs: number;
  previousClockMs: number;
}

export interface PhaseView {
  status: MatchStatus;
  phase: Phase;
  /** Aktueller Abschnitt, 1-basiert; in der Verlängerung `sections + 1`. */
  section: number;
  sections: number;
  /** Gespielte Zeit im Abschnitt (Spieluhr seit `sectionStartMs`). */
  sectionElapsedMs: number;
  sectionLimitMs: number;
  /** Grenze des Abschnitts auf der Spieluhr (absolut, ms): Nullpunkt + Grenze. Damit endet der Abschnitt von selbst (B-08b). */
  limitClockMs: number;
  /** Wanduhr-Zeitpunkt (Serverzeit), an dem die laufende Uhr die Grenze erreicht; `null`, wenn die Uhr steht. */
  limitAt: number | null;
  /** Wie oft das Spiel nach dem Abpfiff wieder eröffnet wurde (trennt zwei Enden desselben Abschnitts). */
  reopenCount: number;
  isLastRegularSection: boolean;
  /** Restzeit der Abschnittspause, geklemmt auf 0; `null` außerhalb der Pause. */
  breakRemainingMs: number | null;
  /** Länge der Abschnittspause (Zeitbalken der Pause); `null` außerhalb der Pause. */
  breakTotalMs?: number | null;
  /**
   * Restzeit der Quittung nach dem Abpfiff in ms (@SL-152, 30 Sekunden ab dem Abpfiff-Ereignis), geklemmt auf 0; `null`,
   * solange das Spiel nicht beendet ist (auch ausgefallen) oder der Abpfiff keine Zeit trägt.
   */
  quittungRestMs: number | null;
  /** Ganze gespielte Zeit über alle Abschnitte (Spieluhr, ohne Pausen), für die Tafel nach dem Ende (@SL-169). */
  playedMs: number;
  /** Ganze geplante Spielzeit: alle regulären Abschnitte, in der Verlängerung zusätzlich deren Dauer (@SL-169). */
  plannedMs: number;
  /** Kleinste zulässige Uhr im Abschnitt (relativ): spätester Eintrag des Abschnitts. */
  earliestAdjustMs: number;
  /** Der spätere Eintrag, der die Untergrenze setzt, ist ein Tor (für den Hinweis im Korrektur-Dialog, B-08d). */
  earliestAdjustIsGoal: boolean;
  penalties: PhasePenalty[];
  /** Teams, die sich nach einem Gegentor ergänzen dürfen (@SL-030, @SL-092); abgeleitet, leer nach dem Abpfiff. */
  ergaenzenTeamIds: string[];
  shootout: PhaseShootout | null;
  clockAdjustments: PhaseClockAdjustment[];
  /** Entscheidungsart der K.-o.-Runde; im Gruppenspiel `null`. */
  tiebreakMode: TiebreakMode | null;
  /**
   * @W2A-016, @W2A-029: Zeitstrafen-Dauer dieses Spiels in Sekunden aus der Regel beim Anpfiff (`rules.penaltySeconds`);
   * `null` vor dem Anpfiff (dann gilt die Einstellung des Turniers).
   */
  penaltySeconds: number | null;
  /**
   * @FU-112, @FU-115: ID des Ergebnis-Eintrags, mit dem die Turnierleitung das angepfiffene Spiel im Spielplan beendet hat
   * (Abpfiff und Ergebnis in einem Schritt); `null`, wenn das Spiel anders endete oder nicht beendet ist.
   */
  eingetragenImSpielplan: string | null;
  /**
   * LT-6 (@SL-074, @SL-075, @SL-146, @SL-104): warum der Helfer das Spiel jetzt nicht fortsetzen dürfte -- `continueBlockReason`
   * der Engine (nach einem Abpfiff, von Hand oder durch Ablauf, mehrfach; nicht nach Strafstoßschießen; nach einem Golden Goal wie nach einem Abpfiff, @SL-279); `null` = „Spiel fortsetzen“ ginge. Die 30 Sekunden prüft das Cockpit über `quittungRestMs`. Fehlt in der Ersatz-Ansicht ohne Engine: dann wird nie angeboten.
   */
  fortsetzenSperre?: FortsetzenSperre | null;
  /** Fortsetzen PR-6 (@AP-015 Z. 1/2): das Spiel endete durch Ablauf der Spielzeit (dann stellt Tom die Restzeit ein) und nicht von Hand (dann ohne Regler). */
  fortsetzenDurchAblauf?: boolean;
  /** Fortsetzen PR-6: Uhrstand beim Abpfiff (absolute Spieluhr, ms); ohne Regler läuft das Spiel von hier weiter (Restzeit von vorher). */
  fortsetzenAbpfiffUhrMs?: number;
  /** LT-6: kleinste Spielzeit im Abschnitt beim Fortsetzen (relativ): spätester Eintrag des Abschnitts ohne den Abpfiff selbst. */
  fortsetzenFruehestMs?: number;
  /**
   * @SL-279 (Teil B): nach einem Golden Goal das beendende Tor (Team, Spieluhr in ms), das „Spiel fortsetzen“ zurücknimmt; sonst `null`. Gleiche Wahl wie die
   * Engine (`takeBackEndingGoal`): das letzte nicht zurückgenommene Tor. Speist die zweite Zeile des Dialogs.
   */
  fortsetzenTor?: { teamId: string; atMs: number } | null;
}

/** Dauer der Quittung nach dem Abpfiff in ms (@SL-152): so lange steht die Zeile „Abgepfiffen · 2:1 gespeichert“. */
export const QUITTUNG_MS = 30_000;

/** Restzeit der Quittung; nur ein beendetes Spiel mit Abpfiff-Zeitpunkt hat eine (ausgefallen: `finishedAt` bleibt `null`). */
export function quittungRestOf(state: MatchState, serverNow: number): number | null {
  if (state.status !== 'finished' || state.finishedAt === null) {
    return null;
  }
  // nach oben auf 30 s begrenzt: liegt der Abpfiff durch eine fremde Geräteuhr in der Zukunft, steht die Zeile nicht länger
  return Math.min(QUITTUNG_MS, Math.max(0, QUITTUNG_MS - (serverNow - state.finishedAt)));
}

/** Geplante Gesamtzeit bis zum Ende des aktuellen Abschnitts-Typs: reguläre Abschnitte, in der Verlängerung dazu deren Dauer. */
function plannedMsOf(state: MatchState): number {
  const rules = state.rules;
  if (!rules) {
    return 0;
  }
  return (rules.sections * rules.sectionSeconds + (state.phase === 'overtime' ? rules.overtimeSeconds : 0)) * 1000;
}

/**
 * @FU-112: das Spiel wurde angepfiffen (Regeln aus dem Anpfiff) und endete mit einem Direkteintrag -- die letzte
 * Überschreibung ist `direct` und trägt den Zeitpunkt des Spielendes (nach einem späteren Abpfiff nicht mehr).
 */
export function eingetragenImSpielplanOf(state: MatchState): string | null {
  if (state.status !== 'finished' || !state.rules) {
    return null;
  }
  const last = state.overrides.at(-1);
  if (last?.kind !== 'direct' || last.at !== state.finishedAt) {
    return null;
  }
  return last.id;
}

/** Ereignistypen, die keine Uhr-Stellung eines Eintrags sind. */
const NON_ENTRY_TYPES = new Set(['RETRACT', 'AMEND']);
/** Beim Fortsetzen zählt der Abpfiff (und ein früheres Fortsetzen) nicht als Eintrag des Abschnitts (LT-6). */
const ABPFIFF_TYPES = new Set([...NON_ENTRY_TYPES, 'MATCH_END', 'REOPEN']);

export function phaseViewOf(state: MatchState, ctx: MatchContext, serverNow: number): PhaseView {
  const rules = state.rules;
  const sections = rules?.sections ?? 1;
  const elapsedMs = elapsedAt(state.clock, serverNow);
  const breakRemainingMs =
    state.status === 'section_break' && rules
      ? Math.max(0, rules.breakSeconds * 1000 - (serverNow - (state.breakStartedAt ?? serverNow)))
      : null;
  return {
    status: state.status,
    phase: shownPhase(state, ctx),
    section: state.section,
    sections,
    sectionElapsedMs: Math.max(0, elapsedMs - sectionBasisOf(state)),
    sectionLimitMs: sectionLimitOf(state),
    limitClockMs: sectionBasisOf(state) + sectionLimitOf(state),
    limitAt: limitAtOf(state),
    reopenCount: reopenCountOf(state),
    isLastRegularSection: state.section >= sections,
    breakRemainingMs,
    breakTotalMs: state.status === 'section_break' && rules ? rules.breakSeconds * 1000 : null,
    quittungRestMs: quittungRestOf(state, serverNow),
    playedMs: elapsedMs,
    plannedMs: plannedMsOf(state),
    earliestAdjustMs: earliestAdjustOf(state).ms,
    earliestAdjustIsGoal: earliestAdjustOf(state).isGoal,
    penalties: penaltiesOf(state, elapsedMs),
    ergaenzenTeamIds: ergaenzenOf(state, elapsedMs),
    shootout: shootoutOf(state, ctx),
    clockAdjustments: clockAdjustmentsOf(state),
    tiebreakMode: rules?.knockout ? state.tiebreakMode : null,
    penaltySeconds: rules?.penaltySeconds ?? null,
    eingetragenImSpielplan: eingetragenImSpielplanOf(state),
    fortsetzenSperre: fortsetzenSperreAmGeraet(state, serverNow),
    fortsetzenDurchAblauf: endeDurchAblaufOf(state),
    fortsetzenAbpfiffUhrMs: state.clock.elapsedMs,
    fortsetzenFruehestMs: earliestAdjustOf(state, ABPFIFF_TYPES).ms,
    fortsetzenTor: fortsetzenTorOf(state),
  };
}

/** @SL-279: das Tor, das „Spiel fortsetzen“ nach einem Golden Goal zurücknimmt (das letzte nicht zurückgenommene); sonst `null`. */
function fortsetzenTorOf(state: MatchState): { teamId: string; atMs: number } | null {
  if (state.baseDecidedBy !== 'goldenGoal') { return null; }
  const tor = [...state.goals].reverse().find((g) => !state.retracted.includes(g.id));
  return tor ? { teamId: tor.scoringTeamId, atMs: tor.atMs } : null;
}

/**
 * Nullpunkt der Abschnittszeit in ms. In der laufenden Verlängerung ist es die volle Sekunde des
 * Anpfiffs (`floor`), damit Tafel und Monitor die Sekunden im Gleichtakt zählen: `Basis + Grenze`
 * ist dann `viewDurationSeconds·1000` (Auto-Ende, #244). Sonst gilt `sectionStartMs`.
 */
function sectionBasisOf(state: MatchState): number {
  if (state.phase === 'overtime' && state.status !== 'section_break') {
    return Math.floor(state.sectionStartMs / 1000) * 1000;
  }
  return state.sectionStartMs;
}

/** Grenze des Abschnitts in ms, ab `sectionBasisOf` gezählt. */
function sectionLimitOf(state: MatchState): number {
  const rules = state.rules;
  if (!rules) {
    return 0;
  }
  return state.phase === 'overtime' ? rules.overtimeSeconds * 1000 : rules.sectionSeconds * 1000;
}

/** Wanduhr-Zeitpunkt der Grenze: nur bei laufender Uhr (`anchorAt` + Rest bis zur Grenze). */
function limitAtOf(state: MatchState): number | null {
  const clock = state.clock;
  if (state.status !== 'running' || !clock.running || clock.anchorAt === null) {
    return null;
  }
  return clock.anchorAt + (sectionBasisOf(state) + sectionLimitOf(state) - clock.elapsedMs);
}

/** Wirksame Wiedereröffnungen des Spiels (nicht zurückgenommen). */
function reopenCountOf(state: MatchState): number {
  return Object.values(state.accepted).filter((event) => event.type === 'REOPEN' && !state.retracted.includes(event.id)).length;
}

/** Spätester Uhrstand eines wirksamen Eintrags im aktuellen Abschnitt, relativ zum Abschnittsbeginn, mind. 0; `isGoal` für ein Tor. */
function earliestAdjustOf(state: MatchState, ohne: ReadonlySet<string> = NON_ENTRY_TYPES): { ms: number; isGoal: boolean } {
  let latest: { clockMs: number; type: string } | null = null;
  for (const event of Object.values(state.accepted)) {
    if (
      ohne.has(event.type) ||
      state.retracted.includes(event.id) ||
      event.section !== state.section ||
      event.clockMs === null
    ) {
      continue;
    }
    if (latest === null || event.clockMs > latest.clockMs) {
      latest = { clockMs: event.clockMs, type: event.type };
    }
  }
  if (latest === null) {
    return { ms: 0, isGoal: false };
  }
  return { ms: Math.max(0, latest.clockMs - sectionBasisOf(state)), isGoal: latest.type === 'GOAL' };
}

/** Teams mit Hinweis „darf sich ergänzen“ (@SL-204): nur im laufenden oder angehaltenen Abschnitt, nie in der Pause oder im Strafstoßschießen. */
function ergaenzenOf(state: MatchState, elapsedMs: number): string[] {
  if ((state.status !== 'running' && state.status !== 'paused') || state.phase === 'shootout') {
    return [];
  }
  return ergaenzenTeams(penaltyStatuses(state, elapsedMs), elapsedMs, sectionBasisOf(state));
}

/** Laufende Strafen; bei beendetem Spiel keine (@SL-097). */
function penaltiesOf(state: MatchState, elapsedMs: number): PhasePenalty[] {
  if (state.status === 'finished') {
    return [];
  }
  const basis = sectionBasisOf(state);
  return activePenalties(state, elapsedMs).map((penalty) => ({
    id: penalty.id,
    teamId: penalty.teamId,
    ...(penalty.playerNumber !== undefined ? { playerNumber: penalty.playerNumber } : {}),
    remainingMs: penaltyRemainingMs(penalty, elapsedMs),
    durationMs: penalty.durationMs,
    seitMs: penalty.startMs >= basis ? penalty.startMs - basis : null,
    ...(penalty.startMs < basis && state.section === 2 && state.phase !== 'overtime' ? { seitErsteHalbzeitMs: penalty.startMs } : {}),
  }));
}

/**
 * @EK-053: hat eine Korrektur das Schießen abgelöst und trägt kein neues Ergebnis, endete das Spiel für die Anzeige nicht
 * „nach Strafstoßschießen“.
 */
function shownPhase(state: MatchState, ctx: MatchContext): Phase {
  if (state.phase !== 'shootout' || shootoutCounts(state) || enteredShootoutStatus(state, ctx)?.kind === 'counts') {
    return state.phase;
  }
  return state.section > (state.rules?.sections ?? 1) ? 'overtime' : 'regular';
}

function shootoutOf(state: MatchState, ctx: MatchContext): PhaseShootout | null {
  if (state.status !== 'shootout' && (state.shootoutKicks.length === 0 || !shootoutCounts(state))) {
    return null;
  }
  const teams = [ctx.teamAId, ctx.teamBId];
  const kicks: Record<string, number> = {};
  const goals: Record<string, number> = {};
  const results: Record<string, boolean[]> = {};
  for (const teamId of teams) {
    const own = state.shootoutKicks.filter((kick) => kick.teamId === teamId);
    kicks[teamId] = own.length;
    goals[teamId] = own.filter((kick) => kick.scored).length;
    results[teamId] = own.map((kick) => kick.scored);
  }
  const winner = shootoutWinner(state, ctx);
  // Die Reihenfolge wird nicht erzwungen (Engine); der Schütze wechselt, Gleichstand beginnt Team A.
  const nextTeam = winner !== null ? null : kicks[ctx.teamAId] <= kicks[ctx.teamBId] ? ctx.teamAId : ctx.teamBId;
  const entries = state.shootoutKicks.map((kick) => ({
    id: kick.id, teamId: kick.teamId, scored: kick.scored, ...(kick.shooterNumber !== undefined ? { shooterNumber: kick.shooterNumber } : {}),
  }));
  return { kicks, goals, results, entries, shooters: state.rules?.shootersPerTeam ?? 0, winner, nextTeam };
}

/** Uhr-Stellungen aus dem Log (CLOCK_ADJUST, nicht zurückgenommen), in Log-Reihenfolge. */
function clockAdjustmentsOf(state: MatchState): PhaseClockAdjustment[] {
  const result: PhaseClockAdjustment[] = [];
  for (const event of Object.values(state.accepted)) {
    const previous = event.payload.previousClockMs;
    if (
      event.type !== 'CLOCK_ADJUST' ||
      state.retracted.includes(event.id) ||
      event.clockMs === null ||
      typeof previous !== 'number'
    ) {
      continue;
    }
    result.push({ id: event.id, section: event.section, clockMs: event.clockMs, previousClockMs: previous });
  }
  return result;
}
