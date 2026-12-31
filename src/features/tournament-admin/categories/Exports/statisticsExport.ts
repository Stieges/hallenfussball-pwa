/**
 * Statistik-Export aus der Turnierverwaltung: die Turnierfarbe kommt wie beim Spielplan aus den Grafiken im Gerätespeicher
 * (@DR-069). Sind sie nicht lesbar, gilt das Grün der App.
 */
import { graphicsOptions } from '../../../../components/dialogs/pdfExport/graphicsOptions';
import { tournamentGraphicsStore } from '../../../../core/storage/tournamentGraphicsStore';
import type { StatisticsChapter } from '../../../../core/statistics/chapters';
import type { PlacementRow } from '../../../../core/statistics/rankings';
import type { ScorerRow } from '../../../../core/standings/finalStandings';
import { exportStatisticsToPDF } from '../../../../lib/pdf/statisticsPdf';
import type { Tournament } from '../../../../types/tournament';
import type { EngineEventsById } from '../../../../utils/calculations';

export interface StatisticsSelection {
  chapters: readonly StatisticsChapter[];
  /** Gespeicherter Endstand; leer, wenn die Endplatzierung entfällt. */
  placement: ReadonlyArray<PlacementRow>;
  /** Gespeicherte Torschützenliste (@ET-045); nur beim abgeschlossenen Turnier. */
  scorers?: ReadonlyArray<ScorerRow>;
}

export async function exportStatistics(
  tournament: Tournament, events: EngineEventsById | undefined, selection: Partial<StatisticsSelection> = {},
): Promise<'saved' | 'empty'> {
  const graphics = await tournamentGraphicsStore.load(tournament.id).catch(() => undefined);
  const { accent } = graphicsOptions(graphics);
  return exportStatisticsToPDF(tournament, events, undefined, { ...selection, ...(accent === undefined ? {} : { accent }) });
}
