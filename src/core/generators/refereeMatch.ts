/**
 * Was die Schiedsrichter-Zuteilung von einem Spiel wissen muss, und die Fragen, die mehrere Stellen gleich beantworten
 * müssen (laufen zwei Spiele zur selben Zeit, zählt ein Spiel ohne Schiedsrichter als offen). Rein (kein React).
 */
import type { RefereeConfig } from '../../types/tournament';
import type { MatchSides } from '../models/matchSlot';

/** Passt auf `Match` und `ScheduledMatch`. Die Seiten kommen aus den Slots (Team-ID), nie aus Namen (A-03). */
export interface MatchLike extends MatchSides {
  id: string;
  field: number;
  slot?: number;
  referee?: number;
  /** nur an geplanten Spielen; ohne sie zählt der gleiche Slot als gleichzeitig */
  startTime?: Date;
  endTime?: Date;
  /** schon vorbei: zählt als Einsatz, hält aber weder Schiedsrichter noch Teams fest */
  released?: boolean;
  /** bekommt keinen Schiedsrichter, seine Teams spielen aber */
  noReferee?: boolean;
  /** abgesetzt: zählt gar nicht */
  skipped?: boolean;
  isFinal?: boolean;
  phase?: string;
}

/** Laufen beide Spiele zur selben Zeit? */
export const sameTime = (a: MatchLike, b: MatchLike): boolean =>
  a.startTime && a.endTime && b.startTime && b.endTime
    ? a.startTime < b.endTime && b.startTime < a.endTime
    : a.slot !== undefined && a.slot === b.slot;

export const isFinalGame = (match: { isFinal?: boolean; phase?: string }): boolean =>
  match.isFinal === true || (match.phase !== undefined && match.phase !== 'groupStage');

/**
 * Fehlt dem Spiel ein Schiedsrichter? Bei „Teams pfeifen“ mit „Keine Schiedsrichter in Finalphase“ fehlt Finalspielen
 * nichts (@W3-052). Ob das Spiel angepfiffen oder abgesetzt ist, entscheidet der Aufrufer.
 */
export function isOpenRefereeGame(config: RefereeConfig, match: { referee?: number; isFinal?: boolean; phase?: string }): boolean {
  return !match.referee && !(config.mode === 'teams' && config.finalsRefereeMode === 'none' && isFinalGame(match));
}
