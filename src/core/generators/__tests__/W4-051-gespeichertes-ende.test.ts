// @vitest-environment jsdom
/**
 * @W4-051 (hf-5yq4, C-ENDE-GESPEICHERT-OHNE-HALBZEITEN): Ein gespeicherter Spielplan behält seine Anstöße, und sein
 * Ende rechnet wie beim Erzeugen mit Halbzeiten und eigener Final-Spielzeit.
 */
import { describe, it, expect } from 'vitest';
import { generateFullSchedule } from '..';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import type { ITournamentRepository } from '../../repositories';
import type { Tournament } from '../../../types/tournament';

const repository = { get: () => Promise.resolve(null), save: () => Promise.resolve() } as unknown as ITournamentRepository;
const service = new TournamentCreationService(repository);

const data: Partial<Tournament> = {
  ...service.createNewTournament(),
  title: 'Mustercup', date: '2030-01-07', timeSlot: '09:00',
  groupSystem: 'groupsAndFinals', numberOfGroups: 2, numberOfTeams: 6, numberOfFields: 2,
  groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 15, finalRoundBreakDuration: 3,
  gamePeriods: 2, halftimeBreak: 3, finalsConfig: { preset: 'top-4' },
  teams: Array.from({ length: 6 }, (_, i) => ({
    id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, name: `Muster ${String(i + 1)}`, group: 'AB'[i % 2],
  })),
};

const zeiten = (tournament: Tournament) => {
  const plan = generateFullSchedule(tournament);
  return {
    ende: plan.endTime.toISOString(),
    spiele: [...plan.allMatches]
      .sort((a, b) => a.matchNumber - b.matchNumber)
      .map((m) => ({ nr: m.matchNumber, von: m.startTime.toISOString(), bis: m.endTime.toISOString(), dauer: m.duration })),
  };
};

describe('@W4-051 gespeicherter Spielplan: Ende mit Halbzeiten und Final-Spielzeit', () => {
  it('wieder geöffnet = beim Erzeugen (Anstoß, Ende und Dauer je Spiel)', async () => {
    const erzeugt = zeiten(service.createDraft(data));
    expect(zeiten(await service.publish(data))).toEqual(erzeugt);
  });

  it('ohne gespeicherte Anstöße bleiben die Zeitfenster, das Ende zählt die Halbzeiten mit', async () => {
    const gespeichert = await service.publish(data);
    const ohneAnstoss = { ...gespeichert, matches: gespeichert.matches.map((m) => ({ ...m, scheduledTime: undefined })) };
    for (const spiel of generateFullSchedule(ohneAnstoss).allMatches) {
      const dauer = spiel.phase === 'groupStage' ? 10 + 3 : 15 + 3;
      expect(spiel.duration).toBe(dauer);
      expect(spiel.endTime.getTime() - spiel.startTime.getTime()).toBe(dauer * 60_000);
    }
  });
});
