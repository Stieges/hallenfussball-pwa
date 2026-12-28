/**
 * Bündel B11 (Beads hf-xos.11): @W4-026 „Vor der Finalrunde liegt eine einstellbare Pause“
 * (Record `2026-09-27_wizard-zeitrahmen-fairness`). Aus dem Gherkin abgeleitet, echter Weg: Assistent veröffentlicht
 * (`TournamentCreationService.publish` → `generateFullSchedule`), geprüft werden die Anstoßzeiten im Spielplan.
 *
 * Gegeben die Turnierleitung legt ein Turnier mit Gruppenphase und Finalrunde an und ändert nichts an der Pause vor der
 * Finalrunde · Wenn der Spielplan erzeugt wird · Dann beginnt die Finalrunde 5 Minuten nach dem Ende des letzten
 * Gruppenspiels · (Und Spielplan und PDF zeigen die Pause als eigene Zeile: `ScheduleDisplay.w4026.test.tsx`)
 * · Und stellt sie 0 Minuten ein, beginnt die Finalrunde direkt im nächsten Zeitfenster.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import type { ITournamentRepository } from '../../repositories/ITournamentRepository';
import type { Team, Tournament } from '../../../types/tournament';
import { generateFullSchedule } from '..';
import { testUuid } from '../../../test/testIds';

const GAME_MINUTES = 10;

beforeAll(() => {
  vi.stubGlobal('window', { crypto: globalThis.crypto });
});

const teams: Team[] = ['A', 'B'].flatMap((group, g) =>
  [1, 2, 3, 4].map((n) => ({ id: testUuid(g * 20 + n), name: `Team ${group}${n}`, group })),
);

/** Hallencup Nord; `phasePause` weggelassen = die Pause bleibt, wie der Assistent sie vorbelegt. */
const hallencup = (phasePause?: number): Partial<Tournament> => ({
  title: 'Hallencup Nord', date: '2026-11-14', timeSlot: '13:00', numberOfFields: 1, numberOfTeams: 8, numberOfGroups: 2,
  // @W4-026 (präzisiert 2026-12-26): die eingestellten Werte gelten nur mit Mindestpause 0
  minRestSlots: 0, groupSystem: 'groupsAndFinals', groupPhaseGameDuration: GAME_MINUTES, finalsConfig: { preset: 'top-4' }, teams,
  ...(phasePause === undefined ? {} : { breakBetweenPhases: phasePause }),
});

/** Minuten zwischen dem Ende des letzten Gruppenspiels und dem Anpfiff des ersten Spiels der Finalrunde. */
async function pauseBeforeFinals(input: Partial<Tournament>): Promise<number> {
  const published = await new TournamentCreationService({ save: vi.fn(() => Promise.resolve()) } as unknown as ITournamentRepository).publish(input);
  const { allMatches } = generateFullSchedule(published);
  const start = (m: { startTime: Date }): number => m.startTime.getTime();
  const lastGroupEnd = Math.max(...allMatches.filter((m) => m.phase === 'groupStage').map(start)) + GAME_MINUTES * 60_000;
  const firstFinal = Math.min(...allMatches.filter((m) => m.phase !== 'groupStage').map(start));
  return (firstFinal - lastGroupEnd) / 60_000;
}

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('@W4-026:teil Pause vor der Finalrunde', () => {
  it('@W4-026:teil ohne Änderung an der Pause beginnt die Finalrunde 5 Minuten nach dem Ende des letzten Gruppenspiels', async () => {
    expect(await pauseBeforeFinals(hallencup())).toBe(5);
  });

  it('@W4-026:teil stellt die Turnierleitung 0 Minuten ein, beginnt die Finalrunde direkt nach dem letzten Gruppenspiel', async () => {
    expect(await pauseBeforeFinals(hallencup(0))).toBe(0);
  });

  it.each([10, 20])('@W4-026:teil Gegenbeispiel: eingestellte Pause von %i Minuten gilt statt der 5 Minuten', async (minutes) => {
    expect(await pauseBeforeFinals(hallencup(minutes))).toBe(minutes);
  });
});
