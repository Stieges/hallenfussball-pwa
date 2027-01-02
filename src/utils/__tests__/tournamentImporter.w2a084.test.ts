/**
 * @W2A-084 Liest die Turnierleitung eine Datei ein, in der „Punkte“ ausgeschaltet ist oder fehlt, ist „Punkte“ wieder an.
 * Echter Weg: JSON-Text → `validateAndParseTournamentImport`.
 */
import { describe, it, expect } from 'vitest';
import { validateAndParseTournamentImport } from '../tournamentImporter';
import { defaultPlacementLogic } from '../../core/standings/placementDefaults';
import type { PlacementCriterion } from '../../types/tournament';

const file = (placementLogic: unknown): string => JSON.stringify({
  title: 'Nikolaus-Turnier F2',
  date: '2026-11-28',
  startTime: '09:30',
  teams: [{ id: 't1', name: 'Team Eins' }, { id: 't2', name: 'Team Zwei' }],
  placementLogic,
});

const read = (placementLogic: unknown): Pick<PlacementCriterion, 'id' | 'enabled'>[] =>
  (validateAndParseTournamentImport(file(placementLogic), 'json').tournament?.placementLogic ?? []).map(({ id, enabled }) => ({ id, enabled }));

describe('@W2A-084 Import: „Punkte“ bleibt an', () => {
  it('„Punkte“ ausgeschaltet: wieder an, die übrigen Angaben und die Reihenfolge bleiben', () => {
    expect(read([{ id: 'goalsFor', enabled: false }, { id: 'points', enabled: false }])).toEqual([{ id: 'goalsFor', enabled: false }, { id: 'points', enabled: true }]);
  });

  it('„Punkte“ fehlt: an erster Stelle ergänzt', () => {
    expect(read([{ id: 'goalDifference', enabled: false }])).toEqual([{ id: 'points', enabled: true }, { id: 'goalDifference', enabled: false }]);
  });

  it('leere Liste: die Voreinstellung', () => {
    expect(read([])).toEqual(defaultPlacementLogic().map(({ id, enabled }) => ({ id, enabled })));
  });
});
