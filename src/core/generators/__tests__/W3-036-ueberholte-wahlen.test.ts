/**
 * @W3-036 „… weist die App darauf hin, dass die Hand-Zuteilung neu gemacht werden muss“: bei drei Runden teilen sich
 * Spiele eine Paarung. Wird eines neu eingeteilt, bleibt der Hinweis für die anderen überholten Wahlen (Befund V5).
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { generateFullSchedule } from '../scheduleGenerator';
import { withHandReferee } from '../handReferees';

const turnier = (): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: 1, numberOfTeams: 4, numberOfRounds: 3, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: 4 },
    teams: [1, 2, 3, 4].map((i) => ({ id: `00000000-0000-4000-8000-00000000000${String(i)}`, name: `Team ${String(i)}` })),
  });

describe('@W3-036 überholte Wahlen bei drei Runden', () => {
  it('zwei überholt, eine neu eingeteilt: der Hinweis zählt noch 1', () => {
    const t = turnier();
    const plan = generateFullSchedule(t).allMatches;
    const paar = (m: (typeof plan)[number]) => JSON.stringify([m.slotA, m.slotB]);
    const erstes = plan.find((m) => plan.some((o) => o.id !== m.id && paar(o) === paar(m)))!;
    const zweites = plan.find((o) => o.id !== erstes.id && paar(o) === paar(erstes))!;
    const eins = { ...t, refereeConfig: withHandReferee(t, plan, erstes.id, 2) };
    const zwei = { ...eins, refereeConfig: withHandReferee(eins, plan, zweites.id, 3) };
    const laenger = { ...zwei, groupPhaseGameDuration: 12 };
    const neu = generateFullSchedule(laenger);
    expect(neu.staleHandReferees).toBe(2);

    const spiel = neu.allMatches.find((m) => m.matchNumber === erstes.matchNumber)!;
    const danach = { ...laenger, refereeConfig: withHandReferee(laenger, neu.allMatches, spiel.id, 1) };

    expect(generateFullSchedule(danach).staleHandReferees).toBe(1);
  });
});
