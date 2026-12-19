/**
 * scripts/lib/e2eArbeitsplatzFelderSeed.ts – Seed des Cups „Arbeitsplatz Felder“ (@AB-066 letzte Zeile): zwei Felder, auf jedem läuft das erste Spiel
 * (Engine-Spiel wie beim Live-Cup: Anpfiff vor 60 s, Tor Heim vor 30 s). Nur lokaler Stack.
 */
import type { TournamentCreationService } from '../../src/core/services/TournamentCreationService';
import type { ITournamentRepository } from '../../src/core/repositories/ITournamentRepository';
import { localDateIso } from '../../src/core/view/time';
import type { Team } from '../../src/core/models/types';
import {
  E2E_ARBEITSPLATZ_FELDER_CUP_ID,
  E2E_ARBEITSPLATZ_FELDER_CUP_TITLE,
  E2E_ARBEITSPLATZ_FELDER_TEAM_NAMES,
  arbeitsplatzFelderTeamId,
} from '../../tests/e2e/cloud/arbeitsplatzFelderCup';
import { e2eUuid } from '../../tests/e2e/cloud/e2eUuid';
import { ENGINE_CUP_SEED_NOW_START_OFFSET_MS } from '../../tests/e2e/cloud/engineCups';
import { matchSideTeamId } from '../../src/core/models/matchSlot';
import { buildScheduledTournament } from './e2eCupsSeed';
import { seedEngineMatch, type EngineSeedDeps } from './engineSeedDb';

export async function seedArbeitsplatzFelderCup(
  deps: EngineSeedDeps,
  ownerRepo: ITournamentRepository,
  service: TournamentCreationService
): Promise<void> {
  deps.log('Lege Arbeitsplatz-Felder-Cup an…');
  const teams: Team[] = E2E_ARBEITSPLATZ_FELDER_TEAM_NAMES.map((name) => ({ id: arbeitsplatzFelderTeamId(name), name }));
  const tournament = buildScheduledTournament(
    service,
    {
      id: E2E_ARBEITSPLATZ_FELDER_CUP_ID,
      title: E2E_ARBEITSPLATZ_FELDER_CUP_TITLE,
      ageClass: 'U13',
      date: localDateIso(),
      // 00:00 wie bei den Ein-Spiel-Cups: der Anstoß liegt zu jeder Uhrzeit des Laufs in der Vergangenheit (@SL-195)
      timeSlot: '00:00 - 16:00',
      startTime: '00:00',
      location: { name: 'Sporthalle Testumgebung' },
      numberOfFields: 2,
      numberOfTeams: teams.length,
      groupSystem: 'roundRobin',
      numberOfGroups: 1,
      groupPhaseGameDuration: 60,
      gamePeriods: 1,
      teams,
    },
    /* isPublic */ false
  );
  await ownerRepo.save(tournament);
  for (const feld of [1, 2]) {
    const erstes = tournament.matches.filter((m) => m.field === feld).sort((a, b) => a.slot - b.slot)[0];
    if (erstes === undefined) {
      throw new Error(`Arbeitsplatz-Felder-Cup: auf Feld ${feld} gibt es kein Spiel.`);
    }
    const heim = matchSideTeamId(erstes, 'A');
    const gast = matchSideTeamId(erstes, 'B');
    if (!heim || !gast) {
      throw new Error(`Arbeitsplatz-Felder-Cup: Spiel ${erstes.id} hat keine Team-IDs.`);
    }
    // Wie `seedRunningEngineMatch`, aber ohne die Auto-Auswahl-Prüfung (sie gilt nur für Feld 1)
    await seedEngineMatch(deps, {
      slug: `Arbeitsplatz-Felder-Cup Feld ${feld}`,
      matchId: erstes.id,
      homeTeamId: heim,
      awayTeamId: gast,
      form: 'running',
      specs: [
        { key: 'start', type: 'MATCH_START', atOffsetMs: ENGINE_CUP_SEED_NOW_START_OFFSET_MS },
        { key: 'goal-home', type: 'GOAL', side: 'home', atOffsetMs: -30_000 },
      ],
      idFor: (key) => e2eUuid(`event:arbeitsplatz-felder-cup:${erstes.id}:${key}`),
      startOffsetMs: ENGINE_CUP_SEED_NOW_START_OFFSET_MS,
      expected: { status: 'running', scoreA: 1, scoreB: 0 },
    });
  }
}
