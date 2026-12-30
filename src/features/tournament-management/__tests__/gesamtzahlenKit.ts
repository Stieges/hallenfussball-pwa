/**
 * Testdaten zu @ET-083 bis @ET-085: „Hallencup Nord“ wie in @ET-012 ohne Spiel um Platz 3. Halbfinale 1 Nord – Berg 2:1,
 * Halbfinale 2 Mitte – Süd 1:1, nach Verlängerung 4:1; das Finale steht im Plan. Nur Testumgebung.
 */
import { finale, hallencup, koMatch, semi1, semi2, type KoResult } from '../../../core/standings/finalStandings/__tests__/hallencupKit';
import type { Match, Tournament } from '../../../types/tournament';

export type FinalMatchState = 'offen' | 'laeuft' | KoResult;

export interface CupStates {
  hf1?: FinalMatchState;
  hf2?: FinalMatchState;
  finale?: FinalMatchState;
}

export const HF1: KoResult = { score: [2, 1] };
export const HF2: KoResult = { score: [1, 1], overtime: [3, 0] };
export const FINALE: KoResult = { score: [2, 0] };

function inState(match: Match, state: FinalMatchState): Match {
  if (typeof state !== 'string') {
    return match;
  }
  const open: Match = { ...match, matchStatus: state === 'laeuft' ? 'running' : 'scheduled' };
  delete open.decidedBy;
  if (state === 'offen') {
    delete open.scoreA;
    delete open.scoreB;
  }
  return open;
}

export function gesamtzahlenCup({ hf1 = HF1, hf2 = HF2, finale: endspiel = 'offen' }: CupStates = {}): Tournament {
  const base = hallencup({ ko: [] });
  const spiel = (game: Parameters<typeof koMatch>[0], state: FinalMatchState, round: number): Match =>
    inState(koMatch(game, round), state);
  const played = (state: FinalMatchState, fallback: KoResult): KoResult => (typeof state === 'string' ? fallback : state);
  return {
    ...base,
    matches: [
      ...base.matches,
      spiel(semi1(played(hf1, { score: [0, 0] })), hf1, 13),
      spiel(semi2(played(hf2, { score: [0, 0] })), hf2, 14),
      spiel(finale(played(endspiel, { score: [0, 0] })), endspiel, 15),
    ],
  };
}
