/**
 * Gemerkte Kapitel-Auswahl des Statistik-Berichts (@DR-067): je Turnier, nur auf diesem Gerät (ohne Migration, weil der
 * Server `config` abgeschlossener Turniere sperrt). `localStorage['hallenfussball.statistikKapitel']` =
 * `{ [turnierId]: StatisticsChapter[] }`. Im Kindermodus ist die Torschützenliste beim Öffnen nie vorausgewählt (@DR-070).
 * Fehlt der Speicher, wirft er oder steht Unsinn darin, gilt die Vorauswahl.
 */
import { defaultChapters, orderedChapters, type StatisticsChapter } from './chapters';

const KEY = 'hallenfussball.statistikKapitel';

function readAll(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function readChapterSelection(tournamentId: string, kidsMode: boolean): StatisticsChapter[] {
  const stored = readAll()[tournamentId];
  const chapters = Array.isArray(stored) ? orderedChapters(stored.filter((c): c is string => typeof c === 'string')) : [];
  const usable = kidsMode ? chapters.filter(chapter => chapter !== 'scorers') : chapters;
  return usable.length === 0 ? defaultChapters(kidsMode) : usable;
}

export function writeChapterSelection(tournamentId: string, chapters: readonly StatisticsChapter[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [tournamentId]: chapters }));
  } catch {
    // Speicher gesperrt oder voll: die Auswahl wird nicht gemerkt, mehr nicht.
  }
}
