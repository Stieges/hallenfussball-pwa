/**
 * @W3-045: Beim Neuverteilen zählt der Schiedsrichter eines laufenden Spiels als belegt; das laufende Spiel behält ihn.
 */
import { describe, it, expect } from 'vitest';
import type { Match, Tournament } from '../../../../types/tournament';
import { TournamentCreationService } from '../../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../../core/generators';
import { redistributeOpenReferees } from '../refereeRedistribution';

const turnier = (): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 2, numberOfTeams: 8, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: 3, maxConsecutiveMatches: 1 },
    teams: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: `00000000-0000-4000-8000-00000000000${String(i)}`, name: `Team ${String(i)}` })),
  });

/**
 * Festgelegtes Turnier: die Zeitfenster davor sind beendet, im Zeitfenster `fenster` läuft ein Feld mit Schiedsrichter 1,
 * das andere ist noch nicht angepfiffen.
 */
const stand = (fenster: number, feld = 1): Tournament => {
  const base = turnier();
  const matches: Match[] = generateFullSchedule(base).allMatches.map((m) => {
    const laeuft = m.slot === fenster && m.field === feld;
    return {
      id: m.id, round: 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, matchNumber: m.matchNumber,
      scheduledTime: m.startTime, referee: laeuft ? 1 : m.referee,
      ...(laeuft ? { matchStatus: 'running' as const } : {}),
      ...((m.slot ?? 0) < fenster ? { matchStatus: 'finished' as const } : {}),
    };
  });
  return { ...base, matches };
};

const nachher = (t: Tournament): Match[] => {
  const patches = new Map((redistributeOpenReferees(t).step?.patches ?? []).map((p) => [p.matchId, p.referee]));
  return t.matches.map((m) => (patches.has(m.id) ? { ...m, referee: patches.get(m.id) ?? undefined } : m));
};

describe('@W3-045 Neu verteilen neben einem laufenden Spiel', () => {
  // Feld 2 laufend ist der gespiegelte Fall: das offene Spiel kommt in der Verteilung vor dem laufenden dran.
  it.each([[0, 1], [1, 1], [4, 1], [0, 2], [4, 2]])('Zeitfenster %i, Feld %i läuft: das andere Feld bekommt nicht Schiedsrichter 1', (fenster, feld) => {
    const vorher = stand(fenster, feld);
    const plan = nachher(vorher);
    const laufend = plan.find((m) => m.matchStatus === 'running')!;
    const daneben = plan.find((m) => m.slot === fenster && m.field !== feld)!;
    expect(laufend.referee).toBe(1);
    expect(daneben.referee).toBeDefined();
    expect(daneben.referee).not.toBe(1);
  });

  // Wer in den beendeten Spielen nie dran war, hat die geringste Belastung – und bekommt trotzdem nicht zwei Spiele zugleich.
  it('nach beendeten Spielen ohne Schiedsrichter 1 pfeift danach niemand zwei Spiele zur selben Zeit', () => {
    const base = turnier();
    const stand0 = stand(4);
    const vorher: Tournament = {
      ...stand0,
      refereeConfig: { ...base.refereeConfig!, maxConsecutiveMatches: 2 },
      matches: stand0.matches.map((m) => ((m.slot ?? 0) < 4 ? { ...m, referee: m.field === 1 ? 2 : 3 } : m)),
    };
    const plan = nachher(vorher);
    const offen = plan.filter((m) => m.matchStatus === undefined);
    const doppelt = offen.filter((a) => plan.some((b) => b.id !== a.id && b.slot === a.slot && b.referee === a.referee));
    expect(offen.length).toBeGreaterThan(2);
    expect(doppelt.map((m) => `Spiel ${String(m.matchNumber)}: SR ${String(m.referee)}`)).toEqual([]);
  });
});
