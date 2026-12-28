/**
 * @W3-044: Die automatische Zuteilung setzt keinen Schiedsrichter zur selben Zeit auf zwei Feldern ein – auch in der
 * ersten Spielrunde und in der Finalrunde. Echter Spielplan-Erzeuger.
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { generateFullSchedule, type ScheduledMatch } from '../scheduleGenerator';

const team = (i: number) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Team ${String(i)}` });

const FINALE: Partial<Tournament> = { groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' } };

const turnier = (teams: number, felder: number, sr: number, mehr: Partial<Tournament> = {}): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: felder, numberOfTeams: teams, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: sr, maxConsecutiveMatches: 1 },
    teams: Array.from({ length: teams }, (_, i) => ({ ...team(i + 1), ...(mehr.groupSystem === 'groupsAndFinals' ? { group: i % 2 === 0 ? 'A' : 'B' } : {}) })),
    ...mehr,
  });

/** Schiedsrichter, die gleichzeitig zwei Spiele pfeifen. */
const doppelt = (plan: readonly ScheduledMatch[]): string[] =>
  plan.flatMap((a) => plan.filter((b) => a.matchNumber < b.matchNumber && a.startTime < b.endTime && b.startTime < a.endTime
    && a.referee !== undefined && a.referee === b.referee)
    .map((b) => `SR ${String(a.referee)}: Spiel ${String(a.matchNumber)} und ${String(b.matchNumber)}`));

/** Jedes Spiel hat einen Schiedsrichter und keiner zwei zur selben Zeit. */
const pruefe = (t: Tournament): { ohne: number; doppelt: string[] } => {
  const plan = generateFullSchedule(t).allMatches;
  return { ohne: plan.filter((m) => m.referee === undefined).length, doppelt: doppelt(plan) };
};

describe('@W3-044 die Automatik setzt niemanden zur selben Zeit auf zwei Feldern ein', () => {
  it('8 Teams, 3 Felder, 3 Schiedsrichter', () => {
    expect(pruefe(turnier(8, 3, 3))).toEqual({ ohne: 0, doppelt: [] });
  });

  it('mit Finalrunde: 8 Teams, 2 Gruppen, Halbfinale, 3 Felder, 3 Schiedsrichter', () => {
    const t = turnier(8, 3, 3, FINALE);
    expect(generateFullSchedule(t).allMatches.some((m) => m.phase !== 'groupStage')).toBe(true);
    expect(pruefe(t)).toEqual({ ohne: 0, doppelt: [] });
  });

  // Feste Stichprobe (klein, unter Abdeckungsmessung läuft jeder Spielplan ein Vielfaches länger):
  // [Teams, Felder, Schiedsrichter], immer mindestens so viele Schiedsrichter wie Felder.
  const stichprobe: Array<[string, Partial<Tournament>, Array<[number, number, number]>]> = [
    ['jeder gegen jeden', {}, [4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap((n): Array<[number, number, number]> => [[n, 2, 2], [n, 3, 3]])],
    ['mit Finalrunde', FINALE, [8, 10, 12, 14, 16].flatMap((n): Array<[number, number, number]> => [[n, 2, 2], [n, 3, 3], [n, 4, 4]])],
  ];

  it.each(stichprobe)('Stichprobe %s', (_name, mehr, faelle) => {
    const befunde = faelle.flatMap(([teams, felder, sr]) => {
      const { ohne, doppelt: liste } = pruefe(turnier(teams, felder, sr, mehr));
      return ohne === 0 && liste.length === 0 ? [] : [`${String(teams)}/${String(felder)}/${String(sr)}: ${String(ohne)} ohne, ${liste[0] ?? ''}`];
    });
    expect(befunde).toEqual([]);
  }, 30000);
});
