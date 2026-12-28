// @vitest-environment jsdom
/**
 * @W3-036 Gegenbeispiel: nach dem Fertigstellen (Spielplan, Schnellbearbeitung, laufendes Turnier) bleiben
 * Zuteilungen, wie sie sind. Ein alter gespeicherter Eintrag ohne passendes Spiel stürzt nichts ab und entfällt.
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../TournamentCreationService';

const repository = { get: () => Promise.resolve(null), save: () => Promise.resolve() } as never;
const service = new TournamentCreationService(repository);
const teams = [1, 2, 3, 4].map((i) => ({ id: `00000000-0000-4000-8000-00000000000${String(i)}`, name: `Team ${String(i)}` }));

async function festgelegt(manual?: Record<string, number>): Promise<Tournament> {
  const fertig = await service.publish(service.createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfTeams: 4, numberOfFields: 1, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: 3 }, teams,
  }));
  if (!manual) { return fertig; }
  // wie im Spielplan von Hand geändert: Spiel und Eintrag nach Spiel-ID; das erste Spiel läuft schon
  const [erstes, zweites] = fertig.matches;
  return {
    ...fertig,
    matches: fertig.matches.map((m) => (m.id === zweites.id ? { ...m, referee: 3 } : m.id === erstes.id ? { ...m, matchStatus: 'running' as const } : m)),
    refereeConfig: { ...fertig.refereeConfig!, manualAssignments: { ...manual, [zweites.id]: 3 } },
  };
}

describe('@W3-036 festgelegte und laufende Turniere', () => {
  it('erneutes Speichern lässt Schiedsrichter und Hand-Zuteilung stehen', async () => {
    const vorher = await festgelegt({});
    const nachher = await service.publish(vorher);
    expect(nachher.matches.map((m) => [m.id, m.referee])).toEqual(vorher.matches.map((m) => [m.id, m.referee]));
    expect(nachher.refereeConfig).toEqual(vorher.refereeConfig);
  });

  it('ein Eintrag ohne passendes Spiel entfällt, die übrigen bleiben', async () => {
    const vorher = await festgelegt({ 'gibt-es-nicht': 2 });
    const nachher = await service.publish(vorher);
    expect(nachher.refereeConfig?.manualAssignments).toEqual({ [vorher.matches[1].id]: 3 });
    expect(nachher.matches.map((m) => m.referee)).toEqual(vorher.matches.map((m) => m.referee));
  });
});
