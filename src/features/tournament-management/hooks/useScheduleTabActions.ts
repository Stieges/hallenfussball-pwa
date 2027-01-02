/**
 * useScheduleTabActions - Ergebnis-Eingabe im Spielplan (Schnelleingabe).
 *
 * Tauschen, Schiedsrichter, Feld und Neuverteilen stehen seit G1a in `useScheduleEditActions` (Entwurf, @ZP-101).
 */

import { useCallback } from 'react';
import { Tournament } from '../../../types/tournament';
import { useScheduleResultEntry, type EnterScore, type ScheduleResultEntry, type UseScheduleResultEntryOptions } from './useScheduleResultEntry';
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
  handleScoreChange: EnterScore;
  handleScoreEntry: (matchId: string, scoreA: number, scoreB: number) => Promise<boolean | 'unsaved'>;
  /** A-08f3e2: Rückfrage (Grund bzw. abgesetzt) der Schnelleingabe -- ScheduleTab zeigt sie an. */
  resultEntry: Pick<ScheduleResultEntry, 'prompt' | 'answerPrompt' | 'changeAuthor' | 'korrekturLage'>;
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
  const handleScoreChange = useCallback<EnterScore>((matchId, scoreA, scoreB, knownScore, onStale, shootout, onUnsaved) => {
    return enterScore(matchId, scoreA, scoreB, knownScore, onStale, shootout, onUnsaved);
  }, [enterScore]);
  // Für die Eingabefelder: nach gescheitertem Schreiben bleiben die getippten Zahlen stehen (@TM-252)
  const handleScoreEntry = useCallback(async (matchId: string, scoreA: number, scoreB: number): Promise<boolean | 'unsaved'> => {
    let unsaved = false;
    const saved = await enterScore(matchId, scoreA, scoreB, undefined, undefined, undefined, () => { unsaved = true; });
    return unsaved ? 'unsaved' : saved;
  }, [enterScore]);

  return {
    handleScoreChange,
    handleScoreEntry,
    resultEntry: { prompt: resultEntry.prompt, answerPrompt: resultEntry.answerPrompt, changeAuthor: resultEntry.changeAuthor, korrekturLage: resultEntry.korrekturLage },
  };
}
