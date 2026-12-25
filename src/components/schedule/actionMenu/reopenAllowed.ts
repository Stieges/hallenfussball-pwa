/**
 * „Wieder öffnen“ im Spielplan (@SL-292): darf die Turnierleitung dieses beendete Spiel jetzt wieder öffnen? Dieselbe Regel wie die Taste im Cockpit
 * (`wiederOeffnenMoeglich`: Regel D, K.-o.-Folgespiel, kein Strafstoßschießen, nie nach Wertung oder Direkteintrag), aber ohne die 30 Sekunden Endstand –
 * im Spielplan gibt es kein „Spiel fortsetzen“, also steht „Wieder öffnen“ auch kurz nach dem Abpfiff da. Rein, ohne React.
 * Gerechnet wird aus dem, was dieses Gerät kennt (Engine-Sicht, Spielstatus, Anpfiff der Turnierkopie); der Server prüft Regel D zusätzlich.
 */
import type { ScheduledMatch } from '../../../core/generators';
import type { MatchEngine } from '../../../core/match/client';
import { phaseViewOf } from '../../../core/match/client/phaseView';
import { folgespielAmFeldOf, koFolgespielOf, type TurnierSpielKopie } from '../../../features/tournament-management/hooks/useFolgespielAmFeld';
import type { LiveMatch } from '../../live-cockpit/types';
import { wiederOeffnenMoeglich } from '../../live-cockpit/model/wiederOeffnen';

export interface ReopenAllowedInput {
  /** Alle Spiele des Spielplans (mit Feld). */
  matches: readonly Pick<ScheduledMatch, 'id' | 'field'>[];
  liveMatches: ReadonlyMap<string, Pick<LiveMatch, 'status'> & { number?: number }>;
  engine: Pick<MatchEngine, 'view' | 'serverNow'> | null;
  turnierSpiele: readonly TurnierSpielKopie[];
}

export function reopenAllowedOf(matchId: string, { matches, liveMatches, engine, turnierSpiele }: ReopenAllowedInput): boolean {
  const match = matches.find((m) => m.id === matchId);
  const state = engine?.view(matchId)?.result.state;
  if (engine === null || match === undefined || state === undefined) { return false; }
  // Die Teams stehen als Schlüssel in `state.scores` (wie `useEnginePhase`)
  const [teamAId, teamBId, ...rest] = Object.keys(state.scores);
  if (teamAId === undefined || teamBId === undefined || rest.length > 0) { return false; }
  const view = phaseViewOf(state, { matchId, teamAId, teamBId }, engine.serverNow());
  const feld = matches.filter((m) => m.field === match.field);
  const folgespiel = folgespielAmFeldOf(matchId, feld, liveMatches, engine, turnierSpiele) || koFolgespielOf(matchId, liveMatches, engine, turnierSpiele) !== null;
  return wiederOeffnenMoeglich(view, { kannSteuern: true, istLeitung: true, endstandSteht: false, folgespielAmFeld: folgespiel });
}
