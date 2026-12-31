/**
 * @W3-036: Der Hinweis auf überholte Wahlen nennt Zahl und Spiele passend, auch wenn dieselben Teams mehrmals
 * gegeneinander spielen (4 Teams, 3 Runden, 6 Wahlen). Echter Erzeuger, echte Texte.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { generateFullSchedule } from '../../../core/generators';
import { withHandReferee } from '../../../core/generators/handReferees';
import { HandRefereeHint } from '../components/HandRefereeHint';
import { handGameName } from '../utils/handGameNames';

await initRealDeI18n();

describe('@W3-036 Zahl im Hinweis bei mehreren Runden', () => {
  it('6 überholte Wahlen: 3 Spiele genannt „und 3 weitere“', () => {
    const basis = new TournamentCreationService({} as never).createDraft({
      title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 1, numberOfTeams: 4, groupSystem: 'roundRobin',
      refereeConfig: { mode: 'organizer', numberOfReferees: 2 },
      teams: Array.from({ length: 4 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, name: `Team ${String(i + 1)}` })),
    });
    let tournament: Tournament = { ...basis, numberOfRounds: 3 };
    const plan = generateFullSchedule(tournament).allMatches;
    const paar = (m: (typeof plan)[number]): string => JSON.stringify([m.slotA, m.slotB]);
    // vier Paarungen und zwei davon noch einmal aus einer späteren Runde
    const vier = plan.slice(0, 4);
    const nochmal = vier.flatMap((m) => plan.filter((o) => o.id !== m.id && paar(o) === paar(m)).slice(0, 1)).slice(0, 2);
    expect(nochmal).toHaveLength(2);
    for (const m of [...vier, ...nochmal]) {
      tournament = { ...tournament, refereeConfig: withHandReferee(tournament, plan, m.id, 1) };
    }
    const geaendert = { ...tournament, numberOfFields: 2 };
    const schedule = generateFullSchedule(geaendert);
    expect(schedule.staleHandReferees).toBe(6);
    render(
      <HandRefereeHint
        count={schedule.staleHandReferees ?? 0}
        games={schedule.staleHandGames?.map((game) => handGameName(game, geaendert.teams))}
      />
    );
    const spiele = screen.getByTestId('referee-hand-games').textContent ?? '';
    expect(spiele).toMatch(/^Betrifft: .+ und 3 weitere$/);
    expect(spiele.split(', ')).toHaveLength(3);
  });
});
