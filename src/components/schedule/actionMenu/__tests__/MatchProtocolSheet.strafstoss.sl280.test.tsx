/**
 * @SL-280 (Befund C-STRAFSTOSS-NICHT-IN-EREIGNISSEN), Ebene [App]: der Weg „nach dem Spiel“ über den Spielplan – „Protokoll ansehen“
 * (`MatchProtocolSheet`). Die Daten gehen den echten Weg: match_events-Zeilen → `mapLiveMatchFromSupabase` → `useLiveMatches` →
 * `MatchProtocolSheet`. Halbfinale 1: FC Nord – SC Ost 1:1, im Strafstoßschießen „Treffer“ FC Nord #7, „Fehlschuss“ SC Ost.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import { initRealDeI18n } from '../../../../test/realDeI18n';
import { mapLiveMatchFromSupabase } from '../../../../core/repositories/liveMatchMappers';
import { createEventRow, createMatchRow, createTeamRow, type MatchEventRow } from '../../../../../tests/factories/supabase';
import { MatchProtocolSheet } from '../MatchProtocolSheet';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const liveRepo = { getAll: vi.fn(), getProtocolRows: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), unsubscribeAll: vi.fn() };
vi.mock('../../../../core/contexts/RepositoryContext', () => ({
  useRepositories: () => ({
    tournamentRepository: {}, liveMatchRepository: { getAll: vi.fn() }, isRealtimeEnabled: true, supabaseLiveMatchRepo: liveRepo, publicLiveMatchRepo: null,
  }),
}));
vi.mock('../../../../features/match-engine/useResultEntryEvents', () => ({ useResultEntryEvents: () => ({ tournamentId: 't1', ids: [] }) }));

import { useLiveMatches } from '../../../../hooks/useLiveMatches';

const NORD = createTeamRow({ id: 'fc-nord', name: 'FC Nord' });
const OST = createTeamRow({ id: 'sc-ost', name: 'SC Ost' });
const RULES = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300, shootersPerTeam: 3, suddenDeathAfter: 5, penaltySeconds: 120 };

let seq = 0;
function zeile(id: string, type: string, extra: Partial<MatchEventRow> = {}): MatchEventRow {
  seq += 1;
  return createEventRow({
    id, match_id: 'm1', type, seq, event_format: 1, section: 1, clock_ms: null, timestamp_seconds: 0, score_home: 1, score_away: 1, payload: {},
    client_time: new Date(Date.UTC(2026, 10, 21, 14, 0, seq)).toISOString(), ...extra,
  });
}
const tor = (id: string, team: string, sek: number, nr: number): MatchEventRow => zeile(id, 'GOAL', { team_id: team, clock_ms: sek * 1000, timestamp_seconds: sek, payload: { playerNumber: nr } });

function zeilenHalbfinale(extra: MatchEventRow[] = []): MatchEventRow[] {
  seq = 0;
  return [
    zeile('s', 'MATCH_START', { payload: { rules: RULES } }),
    tor('g1', 'fc-nord', 180, 3),
    tor('g2', 'sc-ost', 480, 9),
    zeile('e', 'MATCH_END', { clock_ms: 600_000, timestamp_seconds: 600 }),
    zeile('k1', 'SHOOTOUT_KICK', { team_id: 'fc-nord', payload: { scored: true, shooterNumber: 7 } }),
    zeile('k2', 'SHOOTOUT_KICK', { team_id: 'sc-ost', payload: { scored: false } }),
    ...extra,
  ];
}

async function zeigeProtokoll(rows: MatchEventRow[]) {
  const match = mapLiveMatchFromSupabase(createMatchRow({ id: 'm1', team_a_id: 'fc-nord', team_b_id: 'sc-ost', match_status: 'finished', score_a: 1, score_b: 1 }), rows, new Map([['fc-nord', NORD], ['sc-ost', OST]]));
  liveRepo.getAll.mockResolvedValue(new Map([['m1', match]]));
  liveRepo.getProtocolRows.mockResolvedValue(rows); // @SL-288: „Protokoll ansehen“ holt die Zeilen des Spiels gezielt
  const { result } = renderHook(() => useLiveMatches('t1'));
  await waitFor(() => expect(result.current.liveMatches.get('m1')).toBeDefined());
  render(<MatchProtocolSheet liveMatches={result.current.liveMatches} matchId="m1" home={{ id: 'fc-nord', name: 'FC Nord' }} away={{ id: 'sc-ost', name: 'SC Ost' }} onClose={() => undefined} />);
  await screen.findByTestId('event-shootout');
  return result.current.liveMatches.get('m1');
}

describe('@SL-280 [App] Spielplan → „Protokoll ansehen“ eines beendeten Spiels mit Strafstoßschießen', () => {
  it('@SL-280 Dann-Zeile 1: beide Schüsse stehen in Reihenfolge der Erfassung nach den Einträgen der Spielzeit, unter einer Zeile „Strafstoßschießen“', async () => {
    await zeigeProtokoll(zeilenHalbfinale());
    const heading = screen.getByTestId('event-shootout-heading');
    expect(heading).toHaveTextContent('Strafstoßschießen');
    expect(screen.getAllByTestId('event-shootout-kick').map((k) => k.textContent?.replace(/\u00a0/g, ' '))).toEqual(['Treffer FC Nord, #7', 'Fehlschuss SC Ost']);
    // Der Block steht als LETZTES in der Liste, hinter den Einträgen der Spielzeit (Tore, Anpfiff, Abpfiff)
    const block = screen.getByTestId('event-shootout');
    expect(block.parentElement?.lastElementChild).toBe(block);
    expect(block.parentElement?.children.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it('@SL-280 Dann-Zeile 2: Ergebnis, Team und Nummer in Worten – und kein roher Ereignistyp „SHOOTOUT_KICK“ in der Liste', async () => {
    await zeigeProtokoll(zeilenHalbfinale());
    expect(screen.getByText(/Treffer FC Nord,\s#7/)).toBeInTheDocument();
    expect(screen.getByText(/Fehlschuss SC Ost/)).toBeInTheDocument();
    expect(screen.queryByText(/SHOOTOUT_KICK/)).not.toBeInTheDocument();
  });

  it('@SL-280 Dann-Zeile 3 (Gegenbeispiel kein Tor): die Schüsse ändern den Stand nicht – events enthält nur die zwei Tore, Spielstand bleibt 1:1', async () => {
    const match = await zeigeProtokoll(zeilenHalbfinale());
    expect(match?.events.filter((e) => e.type === 'GOAL')).toHaveLength(2);
    expect(match?.events.some((e) => (e.type as string) === 'SHOOTOUT_KICK')).toBe(false);
    expect([match?.homeScore, match?.awayScore]).toEqual([1, 1]);
    expect(screen.getAllByTestId('event-shootout-kick')).toHaveLength(2); // Schüsse nur im eigenen Block, nicht zusätzlich als Zeilen der Spielzeit
  });

  it('@SL-280 ein zurückgenommener Schuss steht nicht in der Liste', async () => {
    await zeigeProtokoll(zeilenHalbfinale([zeile('r', 'RETRACT', { target_event_id: 'k2' })]));
    expect(screen.getAllByTestId('event-shootout-kick')).toHaveLength(1);
    expect(screen.queryByText(/Fehlschuss SC Ost/)).not.toBeInTheDocument();
  });
});
