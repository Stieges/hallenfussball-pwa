/**
 * @W3-048, @W3-050: Der Umbau für „Teams pfeifen“ darf „Veranstalter stellt“ nicht verändern. Die erwarteten
 * Zuteilungen wurden vor dem Umbau mit derselben Matrix erzeugt (je Spiel eine Ziffer, `-` = keiner).
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { assignRefereesWithChoices, type RefereeChoiceEntry } from '../handOverlay';
import { generateFullSchedule } from '../scheduleGenerator';

const team = (i: number) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Team ${String(i)}` });

const turnier = (teams: number, felder: number, sr: number, finale: boolean): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: felder, numberOfTeams: teams,
    groupSystem: finale ? 'groupsAndFinals' : 'roundRobin', ...(finale ? { finalsConfig: { preset: 'top-4' as const } } : {}),
    refereeConfig: { mode: 'organizer', numberOfReferees: sr, maxConsecutiveMatches: 1 },
    teams: Array.from({ length: teams }, (_, i) => ({ ...team(i + 1), ...(finale ? { group: i % 2 === 0 ? 'A' : 'B' } : {}) })),
  });

const zeile = (plan: ReadonlyArray<{ referee?: number }>): string => plan.map((m) => (m.referee === undefined ? '-' : String(m.referee))).join('');

/** Ohne Wahl, mit „Kein Schiedsrichter“ bei Spiel 2 und einer Wahl bei Spiel 3. */
function bild(t: Tournament): string[] {
  const plan = generateFullSchedule(t).allMatches;
  const choices: RefereeChoiceEntry[] = [[plan[1].id, null], [plan[2].id, 1]];
  return [zeile(plan), zeile(assignRefereesWithChoices(plan.map((m) => ({ ...m, referee: undefined })), t.teams, t.refereeConfig!, choices))];
}

const FAELLE: Array<[number, number, number, boolean]> = [
  [6, 1, 2, false], [8, 2, 2, false], [9, 3, 2, false], [12, 3, 4, false], [8, 2, 3, true], [12, 3, 2, true],
];

describe('@W3-048 @W3-050 „Veranstalter stellt“ rechnet wie vor dem Umbau', () => {
  it('Zuteilung mit und ohne Wahlen von Hand', () => {
    expect(FAELLE.map(([teams, felder, sr, finale]) => bild(turnier(teams, felder, sr, finale)))).toMatchSnapshot();
  });
});
