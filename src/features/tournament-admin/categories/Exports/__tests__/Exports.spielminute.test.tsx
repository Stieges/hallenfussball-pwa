/**
 * ExportsCategory -- @AE-023 / @AE-022: die CSV der Ereignisliste nennt dieselbe Spielminute wie das Cockpit (Verdrahtung in
 * `Exports/index.tsx`: Regeln des Spiels aus den Turnier-Einstellungen, Zeit aus `clockMs` und Abschnitt des Ereignisses).
 * Spiel von 2 mal 10 Minuten: Tor bei 12:20 → „13'“, genau 10:00 am Ende der 1. Halbzeit → „10'“ (nicht „11'“),
 * Tor bei 10:30 nach verspätetem Pfiff → „10(+1)“.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('../../../../auth/hooks/useCan', () => ({ useCan: () => true, useCanState: () => ({ allowed: true, isLoading: false }) }));
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import type { Tournament } from '../../../../../types/tournament';
import { ExportsCategory } from '../index';
import { looseVs } from '../../../../../test/matchSlotFixtures';

const mockLoadEngineEventsForExport = vi.hoisted(() => vi.fn());
vi.mock('../../../../../features/match-engine/loadEngineEventsForExport', () => ({ loadEngineEventsForExport: mockLoadEngineEventsForExport }));
vi.mock('../../../../../lib/pdf/statisticsPdf', () => ({ exportStatisticsToPDF: vi.fn() }));
const mockContext: { current: unknown } = vi.hoisted(() => ({ current: {} }));
vi.mock('../../../../../features/match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => mockContext.current }));
vi.mock('../../../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));

/** Spiel von 2 mal 10 Minuten (Spieldauer 20, 2 Abschnitte). */
const tournament = {
  id: 't1', title: 'Test-Turnier', status: 'published', date: '2026-01-01', timeSlot: '10:00', numberOfFields: 1, numberOfTeams: 2,
  pointSystem: { win: 3, draw: 1, loss: 0 }, placementLogic: [], groupPhaseGameDuration: 20, gamePeriods: 2, halftimeBreak: 1,
  teams: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
  matches: [{ id: 'm1', round: 1, field: 1, ...looseVs('a', 'b'), matchStatus: 'not_started' }],
} as unknown as Tournament;

const tor = (id: string, clockMs: number, section: number, home: number) => ({
  id, matchId: 'm1', timestampSeconds: Math.floor(clockMs / 1000), clockMs, section, type: 'GOAL',
  payload: { teamId: 'a', playerNumber: 7 }, scoreAfter: { home, away: 0 },
});

async function exportCsvRows(events: unknown[]): Promise<string[]> {
  mockLoadEngineEventsForExport.mockResolvedValue(new Map([['m1', events]]));
  let capturedBlob: Blob | undefined;
  URL.createObjectURL = vi.fn((blob: Blob) => { capturedBlob = blob; return 'blob:mock'; });
  const user = userEvent.setup();
  render(<ExportsCategory tournamentId="t1" tournament={tournament} onTournamentUpdate={vi.fn()} onMatchesUpdate={vi.fn()} />, { wrapper: MemoryRouter });
  await user.click(screen.getByText('admin:exports.eventsTitle'));
  await user.click(screen.getByText('admin:exports.downloadAs'));
  await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
  return (await capturedBlob!.text()).split('\n');
}

describe('ExportsCategory -- @AE-023 Spielminute in der CSV der Ereignisliste', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockContext.current = { engine: {} };
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('@AE-023 Tor bei 12:20 der durchlaufenden Spielzeit → CSV „13\'“ (nicht „3\'“ der Halbzeit, nicht „12\'“)', async () => {
    const rows = await exportCsvRows([tor('g1', 740_000, 2, 1)]);

    expect(rows).toHaveLength(2);
    expect(rows[1]).toBe('"m1";"1";"A";"B";"13\'";"Tor";"A";"#7";"Stand: 1:0"');
  });

  it('@AE-023 @AE-022 Grenzfall genau 10:00 am Ende der 1. Halbzeit → „10\'“, die erste Sekunde der 2. Halbzeit → „11\'“', async () => {
    const rows = await exportCsvRows([tor('g1', 600_000, 1, 1), tor('g2', 600_500, 2, 2)]);

    expect(rows[1]).toContain('"10\'"');
    expect(rows[2]).toContain('"11\'"');
  });

  it('@AE-023 @AE-022 Tor bei 10:30 nach verspätetem Pfiff → CSV „10(+1)“ ohne Apostroph', async () => {
    const rows = await exportCsvRows([tor('g1', 630_000, 1, 1)]);

    expect(rows[1]).toContain('"10(+1)"');
  });
});
