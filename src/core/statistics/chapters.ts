/**
 * Kapitel des Statistik-Berichts (@DR-065): feste Reihenfolge und Vorauswahl. Im Kindermodus ist die Torschützenliste
 * nicht vorausgewählt (@DR-070). Rein, ohne React.
 */
export const STATISTICS_CHAPTERS = ['numbers', 'placement', 'scorers', 'fairPlay', 'records', 'cleanSheets', 'shootouts'] as const;
export type StatisticsChapter = (typeof STATISTICS_CHAPTERS)[number];

const PRESELECTED: readonly StatisticsChapter[] = ['numbers', 'placement', 'scorers', 'fairPlay'];

export function defaultChapters(kidsMode: boolean): StatisticsChapter[] {
  return PRESELECTED.filter(chapter => !(kidsMode && chapter === 'scorers'));
}

/** Auswahl in der festen Reihenfolge; Unbekanntes und Doppeltes fällt heraus. */
export function orderedChapters(selection: Iterable<string>): StatisticsChapter[] {
  const chosen = new Set(selection);
  return STATISTICS_CHAPTERS.filter(chapter => chosen.has(chapter));
}
