/**
 * scripts/lib/e2eWeiterkommenSeed.ts – Seed der Vorlage „Weiterkommen“ (@TM-231): 8 Teams, 2 Gruppen, Top 4 mit
 * Spiel um Platz 3, privat und unberührt. Nur lokaler Stack.
 */
import type { TournamentCreationService } from '../../src/core/services/TournamentCreationService';
import type { ITournamentRepository } from '../../src/core/repositories/ITournamentRepository';
import type { Team } from '../../src/core/models/types';
import { E2E_WEITERKOMMEN_CUP_ID, E2E_WEITERKOMMEN_CUP_TITLE, E2E_WEITERKOMMEN_GRUPPEN } from '../../tests/e2e/cloud/weiterkommenCup';
import { e2eUuid } from '../../tests/e2e/cloud/e2eUuid';
import { buildScheduledTournament, SEED_ENTSCHEIDUNG } from './e2eCupsSeed';
import type { EngineSeedDeps } from './engineSeedDb';

export async function seedWeiterkommenVorlage(
  deps: EngineSeedDeps,
  ownerRepo: ITournamentRepository,
  service: TournamentCreationService
): Promise<void> {
  deps.log('Lege Vorlage „Weiterkommen“ an…');
  const teams: Team[] = (['A', 'B'] as const).flatMap((group) =>
    E2E_WEITERKOMMEN_GRUPPEN[group].map((name) => ({ id: e2eUuid(`team:weiterkommen:${name}`), name, group }))
  );
  const tournament = buildScheduledTournament(
    service,
    {
      id: E2E_WEITERKOMMEN_CUP_ID,
      title: E2E_WEITERKOMMEN_CUP_TITLE,
      ageClass: 'U13',
      // weit in der Zukunft: die Vorlage taucht in keiner „heute“-Liste auf; die Kopien tragen das heutige Datum
      date: '2031-01-11',
      timeSlot: '09:00 - 16:00',
      startTime: '09:00',
      location: { name: 'Sporthalle Testumgebung' },
      numberOfFields: 2,
      numberOfTeams: teams.length,
      groupSystem: 'groupsAndFinals',
      numberOfGroups: 2,
      groupPhaseGameDuration: 60,
      gamePeriods: 2,
      finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false },
      finalsConfig: { preset: 'top-4', ...SEED_ENTSCHEIDUNG },
      teams,
    },
    /* isPublic */ false
  );
  tournament.publishedAt = new Date().toISOString();
  await ownerRepo.save(tournament);
  deps.log(`Vorlage „Weiterkommen“: ${tournament.matches.length} Spiele.`);
}
