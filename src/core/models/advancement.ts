/**
 * „Weiterkommen festlegen“ (hf-pt8f, @TM-231 bis @TM-237, @ET-004, @ET-006): die Regeln am Gerät. Treten in der
 * Finalrunde beide Teams nicht an, legt die Turnierleitung fest, wer weiterkommt bzw. welcher Platz geteilt wird.
 * Mit Konto entscheidet der Server (`set_advancement`, Migration `20261229_001`); die App liest dessen Felder nur.
 * Ohne Konto steht der Eintrag `localAdvance` nur auf diesem Gerät. Rein, ohne React.
 */
import type { Match } from '../../types/tournament';
import type { EngineOverlayFields } from '../match/client/applyEngineOverlay';
import { isDoubleForfeit } from './forfeit';
import { matchSideTeamId } from './matchSlot';
import type { TeamId } from './schemas/MatchSlotSchema';

/** Wahl der Turnierleitung: ein Team oder „Platz teilen“. */
export type AdvancementChoice = { teamId: TeamId; shared?: never } | { shared: true; teamId?: never };

/** Eintrag ohne Konto; gilt nur zur Wertung mit der Kennung `forfeitEventId`. */
export type LocalAdvance = AdvancementChoice & { reason: string; forfeitEventId: string };

/** Die geltende Festlegung eines Spiels (in der Cloud die Spalten `advance_team_id` / `advance_shared`). */
export interface AdvanceValue {
  advanceTeamId?: TeamId;
  advanceShared?: true;
}

/** Was das Gerät aus den Einträgen eines Spiels weiß. */
export interface DeviceForfeitState {
  /** Kennung der Wertung „beide nicht angetreten“, solange sie das beendete Spiel entscheidet. */
  doubleForfeitId?: string;
  /** Ein Eintrag dieses Spiels wartet noch auf den Server. */
  unsent?: boolean;
}

const PLACEMENT_GAMES: ReadonlySet<string> = new Set(['thirdPlace', 'fifthSixth', 'seventhEighth']);

/** „Geteilt“ gibt es nur in einem Platzierungsspiel – Platz 1 wird nie geteilt (@ET-006). */
export const isPlacementGame = (match: Pick<Match, 'finalType'>): boolean =>
  match.finalType !== undefined && PLACEMENT_GAMES.has(match.finalType);

/** Geteilt braucht außerdem zwei Teams. */
function canShare(match: Pick<Match, 'finalType' | 'slotA' | 'slotB'>): boolean {
  return isPlacementGame(match)
    && matchSideTeamId(match, 'A') !== undefined && matchSideTeamId(match, 'B') !== undefined;
}

/** Teilen sich die beiden Teams dieses Spiels den oberen Platz (@ET-004)? */
export function isSharedPlacement(match: Match): boolean {
  return match.advanceShared === true && match.matchStatus === 'finished' && isDoubleForfeit(match) && canShare(match);
}

/**
 * Die am Gerät geltende Festlegung. `match` ist immer die gespeicherte Zeile, nie ein früheres Ergebnis der Überlagerung.
 * Mit Konto: der Wert des Servers, solange beide nicht angetreten sind und nichts auf das Senden wartet (@TM-235).
 * Ohne Konto: der Eintrag des Geräts, solange er zur geltenden Wertung gehört und zum Spiel passt (@TM-234).
 */
export function effectiveAdvancement(match: Match, device: DeviceForfeitState, withoutAccount: boolean): AdvanceValue {
  const none: AdvanceValue = { advanceTeamId: undefined, advanceShared: undefined };
  if (device.doubleForfeitId === undefined) {
    return none;
  }
  if (!withoutAccount) {
    return device.unsent ? none : { advanceTeamId: match.advanceTeamId, advanceShared: match.advanceShared };
  }
  const local = match.localAdvance;
  if (local?.forfeitEventId !== device.doubleForfeitId) {
    return none;
  }
  if (local.shared === true) {
    return canShare(match) ? { ...none, advanceShared: true } : none;
  }
  const onPitch = [matchSideTeamId(match, 'A'), matchSideTeamId(match, 'B')].includes(local.teamId);
  return onPitch ? { ...none, advanceTeamId: local.teamId } : none;
}

export const ADVANCEMENT_REASON_MAX = 500;

/** Der Grund, wie er gespeichert wird; `undefined` = leer oder länger als 500 Zeichen (@TM-081). */
export function advancementReason(text: string): string | undefined {
  const reason = text.trim();
  const length = [...reason].length;
  return length >= 1 && length <= ADVANCEMENT_REASON_MAX ? reason : undefined;
}

/** Ablehnungen in der Reihenfolge der Prüfung in `set_advancement`; der lokale Zwilling hält dieselbe ein. */
export const ADVANCEMENT_REJECTIONS = [
  'INVALID_INPUT', 'REASON_REQUIRED', 'TOURNAMENT_FINISHED', 'NOT_APPLICABLE', 'SHARE_NOT_ALLOWED',
  'TEAM_NOT_IN_MATCH', 'TEAM_REMOVED', 'DECIDED_ELSEWHERE', 'FOLLOW_UP_STARTED',
] as const;
export type AdvancementRejection = typeof ADVANCEMENT_REJECTIONS[number];

export interface SetAdvancementRequest {
  matchId: string;
  choice: AdvancementChoice;
  reason: string;
  /** Die Festlegung, die das Gerät beim Wählen kannte; fehlt = noch keine. */
  expected?: AdvancementChoice;
  /** Nur ohne Konto: Stand der Einträge dieses Spiels und seiner Folgespiele (`readAdvancementLocalState`). */
  localState?: ReadonlyMap<string, EngineOverlayFields>;
}

export type SetAdvancementResult =
  | { status: 'ok'; alreadyApplied: boolean }
  | { status: 'rejected'; code: AdvancementRejection; teamId?: TeamId; shared?: boolean; matchId?: string }
  | { status: 'forbidden' };
