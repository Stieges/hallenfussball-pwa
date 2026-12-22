/**
 * Statistik-Export aus der Turnierverwaltung: die Turnierfarbe kommt wie beim Spielplan aus den Grafiken im Gerätespeicher
 * (@DR-069). Sind sie nicht lesbar, gilt das Grün der App.
 */
import { graphicsOptions } from '../../../../components/dialogs/pdfExport/graphicsOptions';
import { tournamentGraphicsStore } from '../../../../core/storage/tournamentGraphicsStore';
import { exportStatisticsToPDF } from '../../../../lib/pdf/statisticsPdf';
import type { Tournament } from '../../../../types/tournament';
import type { EngineEventsById } from '../../../../utils/calculations';

export async function exportStatistics(tournament: Tournament, events: EngineEventsById | undefined): Promise<void> {
  const graphics = await tournamentGraphicsStore.load(tournament.id).catch(() => undefined);
  const { accent } = graphicsOptions(graphics);
  await exportStatisticsToPDF(tournament, events, undefined, accent === undefined ? {} : { accent });
}
