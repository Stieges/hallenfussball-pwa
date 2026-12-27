/**
 * useSpielplanKorrektur (@EK-063, @SL-193): „Ergebnis korrigieren“ in der Aktionsauswahl des Spielplans. Kein eigener Weg:
 * derselbe Dialog und dieselbe Korrektur wie im Cockpit (`useKorrekturEinstieg`), das bisherige Ergebnis kommt aus der Ansicht.
 */
import { useCallback } from 'react';
import type { TournamentView } from '../../../core/view';
import type { EnterScore } from './useScheduleResultEntry';
import type { KorrekturLageQuelle } from './korrekturLage';
import { useKorrekturEinstieg, type KorrekturEinstieg, type KorrekturSpiel } from './useKorrekturEinstieg';

export function useSpielplanKorrektur(options: {
  view: TournamentView;
  enterScore: EnterScore;
  /** Turnierleitung (`leadMatches`); der Helfer bekommt keinen Handler (@HE-042, @FU-113) */
  istLeitung: boolean;
  korrekturLage: KorrekturLageQuelle;
}): KorrekturEinstieg {
  const { view, enterScore, istLeitung, korrekturLage } = options;
  const spielOf = useCallback((matchId: string): KorrekturSpiel | null => {
    const match = view.byId.get(matchId);
    if (match?.score === undefined) { return null; }
    return { number: match.matchNumber ?? 0, homeName: match.home.label, awayName: match.away.label, scoreHome: match.score.a, scoreAway: match.score.b, penalty: match.score.penalty };
  }, [view]);
  return useKorrekturEinstieg({ enterScore, spielOf, istLeitung, korrekturLage });
}
