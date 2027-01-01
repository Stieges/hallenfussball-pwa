/**
 * Smart Config Calculator - Pure functions for tournament time optimization
 * Extracted from SmartConfig.tsx for testability and reusability
 */

import type { FinalsPreset } from '../../../types/tournament';
import type { createPlanTimer } from '../../../core/generators/scheduleGenerator';
import { finalsOffers } from '../../../core/generators/finalsOffer';
import { appliedPlacements } from '../model/finalsSelection';
import i18next from 'i18next';

const STORAGE_KEY = 'smartConfig';

/** Stored configuration from localStorage */
export interface StoredConfig {
  lastHours: number;
  lastApplied?: {
    teams: number;
    fields: number;
    gameDuration: number;
    breakDuration: number;
  };
  /** Saved constraints from last session */
  lastConstraints?: LockedConstraints;
}

/** Fixed constraints that the algorithm cannot change */
export interface LockedConstraints {
  teams?: number;         // e.g., "exactly 8 teams"
  fields?: number;        // e.g., "only 1 field available"
  gameDuration?: number;  // e.g., "exactly 10 min game duration"
  breakDuration?: number; // e.g., "exactly 3 min break"
}

/** Result config to apply to tournament */
export interface SmartConfigResult {
  numberOfTeams: number;
  numberOfFields: number;
  groupPhaseGameDuration: number;
  groupPhaseBreakDuration: number;
}

/** Single recommendation configuration */
export interface Recommendation {
  teams: number;
  fields: number;
  gameDuration: number;
  breakDuration: number;
  totalMatches: number;
  /** Dauer des Spielplans, der mit diesen Werten entsteht (@W4-054). */
  durationMinutes: number;
  /** Gruppenzahl, mit der gerechnet wurde (nur bei mindestens 2 Gruppen, @W4-021) */
  groupCount?: number;
  /** Finalrunde, mit der gerechnet wurde (zusammen mit groupCount) */
  finalsPlan?: FinalsPreset;
}

/** Result of calculation attempt */
export interface CalculationResult {
  recommendation: Recommendation | null;
  constraintsImpossible: boolean;
  minRequiredHours?: number;
  /** Festgehaltene Teamzahl passt mit keiner Konfiguration in die Zeit (@W4-022) */
  teamsKeptTimeShort?: boolean;
  /** Teamzahl frei, auch der Vorschlag mit weniger Teams passt nicht in die Zeit (@W4-055) */
  reducedTeamsTimeShort?: boolean;
  /** Für diese Eingaben lässt sich kein Spielplan erzeugen. */
  noPlan?: boolean;
}

/** Die einmal geplanten Spiele zu einer Teamzahl und Felderzahl. */
export interface PlannedSetup {
  /** Dauer und Spielzahl dieser Belegung mit anderen Zeiten. */
  time: ReturnType<typeof createPlanTimer>;
  /** Gruppenzahl, mit der gerechnet wird (nur bei mindestens 2 Gruppen, @W4-021) */
  groupCount?: number;
  finalsPlan?: FinalsPreset;
}

/** Die im Assistenten eingestellten Werte, von denen die Suche ausgeht (@W4-058, @W4-059). */
export interface EnteredValues {
  fields: number;
  gameDuration: number;
  breakDuration: number;
}

/** Plant das Formular, wie es mit dieser Team- und Felderzahl nach „Übernehmen“ aussieht; null, wenn nicht erzeugbar. */
export interface RecommendationPlanner {
  (teams: number, fields: number): PlannedSetup | null;
  entered: EnteredValues;
}

/** Teams je Gruppe bei gleichmäßiger Verteilung, größere Gruppen zuerst. */
export function evenSizes(teams: number, groupCount: number): number[] {
  return Array.from({ length: groupCount }, (_, index) => Math.floor(teams / groupCount) + (index < teams % groupCount ? 1 : 0));
}

const FIELD_ORDER: readonly FinalsPreset[] = ['top-16', 'top-8', 'top-4'];

/** Erzeugt der Generator diese Feldgröße? (Bei 2 Gruppen lässt er „Nur Finale“ und „Top 4“ auch ohne Ausgeschiedene zu.) */
function isPlayable(sizes: readonly number[], preset: FinalsPreset): boolean {
  const offer = finalsOffers(sizes).offers.find((candidate) => candidate.preset === preset);
  return offer !== undefined && (offer.reason === undefined
    || (offer.reason === 'noGroupEliminates' && sizes.length === 2 && offer.teams <= 4 && Math.min(...sizes) >= offer.teams / 2));
}

/**
 * Finalrunde, die der Generator bei diesen Gruppen tatsächlich spielt (@W4-021): geht 16 nicht, 8, sonst 4; geht gar
 * nichts (heute 3, 5, 6, 7 Gruppen), keine. „Alle Plätze“ bleibt bei 2 Gruppen so benannt.
 */
export function effectiveFinalsPreset(sizes: readonly number[], preset: FinalsPreset): FinalsPreset {
  if (preset === 'none' || sizes.length < 2) { return 'none'; }
  if (preset === 'final-only') { return isPlayable(sizes, preset) ? preset : 'none'; }
  const wanted = preset === 'all-places' ? 'top-4' : preset;
  const found = FIELD_ORDER.slice(FIELD_ORDER.indexOf(wanted)).find((candidate) => isPlayable(sizes, candidate));
  if (found === undefined) { return 'none'; }
  return preset === 'all-places' && sizes.length === 2 ? preset : found;
}

const FIELD_SIZE: Readonly<Record<FinalsPreset, number>> = {
  none: 0, 'final-only': 2, 'top-4': 4, 'top-8': 8, 'top-16': 16, 'all-places': 4,
};

/** Zahl der Spiele der Finalrunde: Teams − 1 plus die Platzierungsspiele (@TM-004). */
export function finalsMatchCount(
  teams: number, groupCount: number, preset: FinalsPreset, placements?: number[],
): number {
  const sizes = evenSizes(teams, groupCount);
  const played = effectiveFinalsPreset(sizes, preset);
  if (played === 'none') { return 0; }
  const extra = played === 'final-only' ? 0 : appliedPlacements({ preset: played, placements }, sizes).length;
  return FIELD_SIZE[played] - 1 + extra;
}

// Storage functions
export function loadStoredConfig(): StoredConfig {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<StoredConfig>;
      return { lastHours: 4, ...parsed };
    }
  } catch {
    // Ignore parse errors
  }
  return { lastHours: 4 };
}

export function saveStoredConfig(config: StoredConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

const GAME_DURATIONS = [5, 6, 7, 8, 10, 12, 15];
const BREAK_DURATIONS = [0, 1, 2, 3, 5];
const MIN_REDUCED_TEAMS = 4;

interface Search {
  /** Passende Konfiguration: längste Pause bis zur eingestellten, darunter die längste Spielzeit. */
  fitting: Recommendation | null;
  /** Kürzeste Konfiguration; null, wenn sich nichts planen lässt. */
  fastest: Recommendation | null;
}

/**
 * Sucht für eine Teamzahl. Freie Werte (@W4-058, @W4-059): Felder wie eingestellt; zuerst die eingestellte Pause mit der
 * längsten passenden Spielzeit, sonst die nächstkürzere Pause bis 0. Festgehaltene Werte gehen vor. Geplant wird einmal,
 * dann nur neu getaktet.
 */
function search(teams: number, availableMinutes: number, constraints: LockedConstraints, planner: RecommendationPlanner): Search {
  const { entered } = planner;
  const fields = constraints.fields ?? entered.fields;
  const setup = planner(teams, fields);
  if (!setup) { return { fitting: null, fastest: null }; }
  // Die eingestellten Werte zählen auch, wenn sie nicht in der Auswahlliste stehen
  const gameDurations = constraints.gameDuration !== undefined
    ? [constraints.gameDuration]
    : [...new Set([...GAME_DURATIONS, entered.gameDuration])].sort((a, b) => b - a);
  const breakDurations = constraints.breakDuration !== undefined
    ? [constraints.breakDuration]
    : [entered.breakDuration, ...BREAK_DURATIONS.filter((pause) => pause < entered.breakDuration).sort((a, b) => b - a)];

  let fastest: Recommendation | null = null;
  for (const breakDuration of breakDurations) {
    for (const gameDuration of gameDurations) {
      const { minutes, matches } = setup.time({ groupPhaseGameDuration: gameDuration, groupPhaseBreakDuration: breakDuration });
      const candidate: Recommendation = {
        teams, fields, gameDuration, breakDuration, totalMatches: matches, durationMinutes: minutes,
        ...(setup.groupCount === undefined ? {} : { groupCount: setup.groupCount, finalsPlan: setup.finalsPlan }),
      };
      if (minutes <= availableMinutes) { return { fitting: candidate, fastest: candidate }; }
      if (fastest === null || minutes < fastest.durationMinutes) { fastest = candidate; }
    }
  }
  return { fitting: null, fastest };
}

/**
 * Calculate optimal tournament configuration based on available time and constraints
 */
export function calculateRecommendation(
  availableHours: number,
  currentTeams: number,
  constraints: LockedConstraints,
  planner: RecommendationPlanner,
): CalculationResult {
  const availableMinutes = Math.round(availableHours * 60);
  const full = search(currentTeams, availableMinutes, constraints, planner);
  if (full.fastest === null) {
    return { recommendation: null, constraintsImpossible: false, noPlan: true };
  }
  if (full.fitting !== null) {
    return { recommendation: full.fitting, constraintsImpossible: false };
  }

  // Festgehaltene Teamzahl: nie verändern, auch wenn die Zeit nicht reicht (@W4-022).
  // Festgehaltene Werte bleiben wie eingestellt, ebenso die Felderzahl; freie Pause und Spielzeit nehmen die kürzeste.
  // Der Hinweis sagt, dass die Zeit nicht reicht; „Übernehmen“ bleibt möglich.
  if (constraints.teams !== undefined) {
    return { recommendation: full.fastest, constraintsImpossible: false, teamsKeptTimeShort: true };
  }

  if (constraints.fields !== undefined || constraints.gameDuration !== undefined || constraints.breakDuration !== undefined) {
    return { recommendation: null, constraintsImpossible: true, minRequiredHours: full.fastest.durationMinutes / 60 };
  }

  // Fallback without constraints: reduce teams (ein Schritt, nie mehr Teams als eingestellt)
  const reducedTeams = Math.min(currentTeams, Math.max(MIN_REDUCED_TEAMS, Math.floor(currentTeams * 0.7)));
  const reduced = reducedTeams < currentTeams ? search(reducedTeams, availableMinutes, constraints, planner) : full;
  if (reduced.fitting !== null) {
    return { recommendation: reduced.fitting, constraintsImpossible: false };
  }
  // @W4-055: auch weniger Teams passen nicht (oder lassen sich nicht planen) – die wahre Dauer zeigen und sagen
  return { recommendation: reduced.fastest ?? full.fastest, constraintsImpossible: false, reducedTeamsTimeShort: true };
}

/**
 * Build constraints list for display in warnings
 */
export function buildConstraintsList(constraints: LockedConstraints): string[] {
  const minutes = (count: number): string => i18next.t('sport:zeit.minuteCount', { count });
  const { teams, fields, gameDuration, breakDuration } = constraints;
  const list: string[] = [];
  // @W4-057: auch „Pause 0“ ist ein fester Wert
  if (teams !== undefined) {list.push(i18next.t('wizard:smartConfig.constraintList.teams', { count: teams }));}
  if (fields !== undefined) {list.push(i18next.t('wizard:smartConfig.constraintList.fields', { count: fields }));}
  if (gameDuration !== undefined) {list.push(i18next.t('wizard:smartConfig.constraintList.gameDuration', { duration: minutes(gameDuration) }));}
  if (breakDuration !== undefined) {list.push(i18next.t('wizard:smartConfig.constraintList.breakDuration', { duration: minutes(breakDuration) }));}
  return list;
}
