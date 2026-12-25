/**
 * useScheduleTabActions - Ergebnis-Eingabe im Spielplan (Schnelleingabe).
 *
 * Tauschen, Schiedsrichter, Feld und Neuverteilen stehen seit G1a in `useScheduleEditActions` (Entwurf, @ZP-101).
 */

import { useCallback } from 'react';
import { Tournament } from '../../../types/tournament';
import { useScheduleResultEntry, type KnownScore, type ScheduleResultEntry, type StaleInfo, type UseScheduleResultEntryOptions } from './useScheduleResultEntry';
import type { ToastOptions } from '../../../components/ui/Toast';

interface UseScheduleTabActionsProps {
  tournament: Tournament;
  showWarning: (message: string, options?: ToastOptions) => void;
  lockFinishedResults: boolean;
  /** B-49 (@FU-081): fremd gesteuertes Feld bei laufendem Spiel – Hinweis bzw. „Spielleitung übernehmen“. */
  offerTakeover?: (matchId: string, field: number | null) => Promise<boolean>;
  /** @EK-066: „Wieder öffnen“ aus der Korrektur führt ins Cockpit */
  onWiederOeffnen?: (matchId: string) => void;
  liveMatches?: UseScheduleResultEntryOptions['liveMatches'];
}

interface UseScheduleTabActionsResult {
  handleScoreChange: (matchId: string, scoreA: number, scoreB: number, knownScore?: KnownScore, onStale?: (info: StaleInfo) => void) => Promise<boolean>;
  /** A-08f3e2: Rückfrage (Grund bzw. abgesetzt) der Schnelleingabe -- ScheduleTab zeigt sie an. */
  resultEntry: Pick<ScheduleResultEntry, 'prompt' | 'answerPrompt' | 'changeAuthor'>;
}

export function useScheduleTabActions({
  tournament,
  showWarning,
  lockFinishedResults,
  offerTakeover,
  onWiederOeffnen,
  liveMatches,
}: UseScheduleTabActionsProps): UseScheduleTabActionsResult {
  // A-08f3e2: die Schnelleingabe schreibt nur noch Server-Einträge (useScheduleResultEntry), nie den Spielstand selbst.
  const resultEntry = useScheduleResultEntry({ tournament, showWarning, lockFinishedResults, offerTakeover, onWiederOeffnen, liveMatches });
  const { enterScore } = resultEntry;
  const handleScoreChange = useCallback((matchId: string, scoreA: number, scoreB: number, knownScore?: KnownScore, onStale?: (info: StaleInfo) => void) => {
    return enterScore(matchId, scoreA, scoreB, knownScore, onStale);
  }, [enterScore]);

  return {
    handleScoreChange,
    resultEntry: { prompt: resultEntry.prompt, answerPrompt: resultEntry.answerPrompt, changeAuthor: resultEntry.changeAuthor },
  };
}
