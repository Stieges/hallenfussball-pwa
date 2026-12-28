// @vitest-environment jsdom
/**
 * @TM-181 (mit Halbzeiten): Sind nur die Gruppenspiele gespeichert, rechnet die App die Finalrunde beim Öffnen nach und
 * beginnt sie wie vorher – nach dem Anstoß des letzten Gruppenspiels plus Spielzeit und Phasenpause, ohne die
 * Halbzeitpause. Ohne gespeicherte Anstöße dürfen sich die Zeitfenster nicht überlappen (@W4-051).
 */
import { describe, it, expect } from 'vitest';
import { generateFullSchedule } from '..';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import type { ITournamentRepository } from '../../repositories';
import type { Tournament } from '../../../types/tournament';

const repository = { get: () => Promise.resolve(null), save: () => Promise.resolve() } as unknown as ITournamentRepository;
const service = new TournamentCreationService(repository);

const eingabe = (extra: Partial<Tournament> = {}): Partial<Tournament> => ({
  ...service.createNewTournament(),
  title: 'Mustercup', date: '2030-01-07', timeSlot: '09:00',
  groupSystem: 'groupsAndFinals', numberOfGroups: 2, numberOfTeams: 6, numberOfFields: 2,
  groupPhaseGameDuration: 10, groupPhaseBreakDuration: 3, finalRoundGameDuration: 15, finalRoundBreakDuration: 2,
  breakBetweenPhases: 5, gamePeriods: 2, halftimeBreak: 3, finalsConfig: { preset: 'top-4' },
  teams: Array.from({ length: 6 }, (_, i) => ({
    id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, name: `Muster ${String(i + 1)}`, group: 'AB'[i % 2],
  })),
  ...extra,
});

const nurGruppenspiele = (tournament: Tournament): Tournament => ({
  ...tournament, matches: tournament.matches.filter((m) => !m.isFinal && (m.phase ?? 'groupStage') === 'groupStage'),
});

const ohneAnstoss = (tournament: Tournament): Tournament => ({
  ...tournament, matches: tournament.matches.map((m) => ({ ...m, scheduledTime: undefined })),
});

/** Paare von Spielen auf demselben Feld, die sich zeitlich überschneiden. */
const ueberschneidungen = (tournament: Tournament): string[] => {
  const spiele = generateFullSchedule(tournament).allMatches;
  return spiele.flatMap((a) => spiele
    .filter((b) => a.id !== b.id && a.field === b.field && a.startTime <= b.startTime && b.startTime < a.endTime)
    .map((b) => `${String(a.matchNumber)}/${String(b.matchNumber)}`));
};

describe('@TM-181 nachgerechnete Finalrunde mit Halbzeiten', () => {
  it('Finalanstöße wie vorher: letzter Gruppenanstoß + 10 Minuten Spielzeit + 5 Minuten Pause, dann je 20 Minuten', async () => {
    const plan = generateFullSchedule(nurGruppenspiele(await service.publish(eingabe())));
    const gruppe = plan.allMatches.filter((m) => m.phase === 'groupStage');
    const beginn = Math.max(...gruppe.map((m) => m.startTime.getTime())) + 15 * 60_000;
    const finals = plan.allMatches.filter((m) => m.phase !== 'groupStage').map((m) => (m.startTime.getTime() - beginn) / 60_000);
    // Finalfenster: 15 Spielzeit + 3 Halbzeitpause + 2 Wechsel
    expect(finals).toEqual([0, 0, 20, 40]);
  });
});

describe('@W4-051 ohne gespeicherte Anstöße keine Überschneidung', () => {
  it.each([
    ['vollständig gespeichert', (t: Tournament) => ohneAnstoss(t)],
    ['Finalrunde nachgerechnet', (t: Tournament) => ohneAnstoss(nurGruppenspiele(t))],
  ])('%s: auf keinem Feld beginnt ein Spiel, bevor das vorige endet', async (_name, fassung) => {
    expect(ueberschneidungen(fassung(await service.publish(eingabe())))).toEqual([]);
  });

  it('ohne Halbzeiten und mit gleicher Spielzeit bleiben die Zeitfenster wie bisher (je 13 Minuten)', async () => {
    const gespeichert = await service.publish(eingabe({ gamePeriods: 1, finalRoundGameDuration: 10 }));
    for (const m of generateFullSchedule(ohneAnstoss(gespeichert)).allMatches) {
      const slot = gespeichert.matches.find((g) => g.id === m.id)?.slot ?? Number.NaN;
      expect((m.startTime.getTime() - generateFullSchedule(ohneAnstoss(gespeichert)).startTime.getTime()) / 60_000).toBe(slot * 13);
    }
  });
});
