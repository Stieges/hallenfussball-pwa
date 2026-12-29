/**
 * „Weiterkommen festlegen“ in Spielplan und Live (hf-pt8f, @TM-062, @TM-083): ein Dialog, eine Adresse
 * (`?weiterkommen=<Spiel>`). Das Recht ist dasselbe, das der Server prüft (`manageLifecycle`); nach dem Abschluss ist es
 * verneint. Spielplan und Cockpit fragen über `MatchAdvancementContext`, was am Spiel anzubieten ist und ob der Hinweis
 * „Turnierleitung hat entschieden“ dazugehört.
 */
import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MatchAdvancementContext, type MatchAdvancement } from '../../components/schedule/matchAdvancementContext';
import { advancementGame } from '../../core/services/openAdvancements';
import { isLeadDecided } from '../../core/view/leadDecided';
import type { Tournament } from '../../types/tournament';
import { useCan, useCanState } from '../auth/hooks/useCan';
import { AdvancementDialog } from './AdvancementDialog';
import { ADVANCEMENT_PARAM, withAdvancementDialog, withoutAdvancementDialog } from './advancementRoute';

export interface AdvancementProviderProps {
  tournament: Tournament;
  /** Frisch aus Speicher bzw. Cloud lesen. */
  reload: () => Promise<void>;
  children: ReactNode;
}

/** Adresse ohne Recht: Parameter still entfernen, aber erst, wenn die Rolle bekannt ist. */
function ForgetRefused({ tournamentId, onForget }: { tournamentId: string; onForget: () => void }) {
  const { allowed, isLoading } = useCanState('manageLifecycle', tournamentId);
  const refused = !allowed && !isLoading;
  useEffect(() => {
    if (refused) {
      onForget();
    }
  }, [refused, onForget]);
  return null;
}

export function AdvancementProvider({ tournament, reload, children }: AdvancementProviderProps) {
  const [params, setParams] = useSearchParams();
  const allowed = useCan('manageLifecycle', tournament.id);
  const matchId = params.get(ADVANCEMENT_PARAM);

  const close = useCallback(() => {
    setParams((current) => withoutAdvancementDialog(current), { replace: true });
  }, [setParams]);

  const value = useMemo<MatchAdvancement>(() => ({
    stateOf: (id) => {
      const game = allowed ? advancementGame(tournament, id) : undefined;
      return game === undefined || game.removedTeamId !== undefined ? undefined : { task: game.task, decided: game.decided };
    },
    leadDecided: (id) => {
      const match = tournament.matches.find((candidate) => candidate.id === id);
      return match !== undefined && isLeadDecided(match, tournament.matches);
    },
    open: (id) => {
      if (allowed) {
        setParams((current) => withAdvancementDialog(current, id));
      }
    },
  }), [allowed, tournament, setParams]);

  return (
    <MatchAdvancementContext.Provider value={value}>
      {children}
      {matchId !== null && allowed && (
        <AdvancementDialog key={matchId} tournament={tournament} matchId={matchId} reload={reload} onClose={close} />
      )}
      {matchId !== null && !allowed && <ForgetRefused tournamentId={tournament.id} onForget={close} />}
    </MatchAdvancementContext.Provider>
  );
}
