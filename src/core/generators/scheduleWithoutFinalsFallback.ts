/**
 * Lesepfad der Exporte und der öffentlichen Ansicht: Lässt sich die eingestellte Finalrunde nicht erzeugen (Turnier ohne
 * gespeicherte Spiele), erscheint der Spielplan ohne sie statt eines Absturzes (@TM-180). Andere Fehler bleiben sichtbar.
 */
import type { Tournament } from '../../types/tournament';
import { isFinalsPlanError } from './finalsTemplates';
import { generateFullSchedule, type GeneratedSchedule } from './scheduleGenerator';

export function generateScheduleForReading(tournament: Tournament): GeneratedSchedule {
  try {
    return generateFullSchedule(tournament);
  } catch (error) {
    if (!isFinalsPlanError(error)) {
      throw error;
    }
    console.error('[generateScheduleForReading] Finalrunde nicht erzeugbar:', error);
    return generateFullSchedule({
      ...tournament,
      finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
      finalsConfig: { ...tournament.finalsConfig, preset: 'none' },
    });
  }
}
