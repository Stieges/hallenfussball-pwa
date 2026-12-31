/**
 * Zustand der Kapitelwahl (@DR-065, @DR-067, @DR-070, @DR-073): Auswahl, gespeicherter Endstand und Erzeugen.
 * Endplatzierung und Torschützen eines abgeschlossenen Turniers kommen nur aus dem beim Abschluss gespeicherten Endstand, nie
 * neu gerechnet (@ET-045); ist er nicht lesbar, entsteht keine Datei statt still ohne das Kapitel.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { orderedChapters, STATISTICS_CHAPTERS, type StatisticsChapter } from '../../../../core/statistics/chapters';
import { readChapterSelection, writeChapterSelection } from '../../../../core/statistics/chapterPreference';
import { useStoredFinalStandingsReload } from '../../../tournament-finish/hooks/useStoredFinalStandings';
import type { Tournament } from '../../../../types/tournament';
import { exportStatistics } from './statisticsExport';
import { useExportEngineEvents } from './useExportEngineEvents';

export interface StatisticsMessage {
  tone: 'ok' | 'warn';
  text: string;
}

export function useStatisticsReport(tournament: Tournament) {
  const { t } = useTranslation('admin');
  const [selection, setSelection] = useState<StatisticsChapter[]>(
    () => readChapterSelection(tournament.id, tournament.hideScoresForPublic),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<StatisticsMessage | null>(null);
  const loadEngineEvents = useExportEngineEvents(tournament);
  const finished = tournament.lifecycleStatus === 'finished';
  const { state: stored, reload } = useStoredFinalStandingsReload(tournament.id, finished, tournament.finishedAt);
  const wantsPlacement = selection.includes('placement') && finished;
  /** Platzierung und Torschützen eines abgeschlossenen Turniers kommen aus dem gespeicherten Endstand (@ET-045). */
  const wantsStored = wantsPlacement || (selection.includes('scorers') && finished);
  /** Die Taste wartet, solange der gewählte Endstand noch lädt. */
  const waiting = wantsStored && stored.status === 'loading';

  const toggle = useCallback((chapter: StatisticsChapter, checked: boolean) => {
    setMessage(null);
    setSelection(current => orderedChapters(checked ? [...current, chapter] : current.filter(c => c !== chapter)));
  }, []);

  const create = useCallback(async () => {
    setMessage(null);
    writeChapterSelection(tournament.id, selection);
    if (wantsStored && stored.status !== 'ok') {
      // 'none': kein Endstand gespeichert – erneutes Lesen hilft nicht (und neu gerechnet wird nie, @ET-045).
      if (stored.status === 'none') {
        setMessage({ tone: 'warn', text: t('exports.statistics.placementNotStored') });
        return;
      }
      setMessage({ tone: 'warn', text: t('exports.statistics.placementUnavailable') });
      reload();
      return;
    }
    setBusy(true);
    try {
      const events = await loadEngineEvents();
      const placement = wantsPlacement && stored.status === 'ok' ? stored.snapshot.ranking : [];
      const scorers = wantsStored && stored.status === 'ok' ? stored.snapshot.scorers : undefined;
      const result = await exportStatistics(tournament, events, { chapters: selection, placement, ...(scorers === undefined ? {} : { scorers }) });
      setMessage(result === 'empty'
        ? { tone: 'warn', text: t('exports.statistics.nothingToShow') }
        : { tone: 'ok', text: t('exports.statistics.success') });
    } catch (error) {
      console.error(error);
      setMessage({ tone: 'warn', text: t('exports.statistics.error') });
    } finally {
      setBusy(false);
    }
  }, [tournament, selection, wantsPlacement, wantsStored, stored, reload, loadEngineEvents, t]);

  return { chapters: STATISTICS_CHAPTERS, selection, toggle, create, busy, waiting, finished, message };
}
