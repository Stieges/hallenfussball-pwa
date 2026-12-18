/**
 * @SL-288 [Kern]: `protocolViewFromRows` bildet gespeicherte match_events-Zeilen wie die Cockpit-Ereignisliste ab (richtiges Team aus
 * `team_id`, Spielminute, Schüsse getrennt) – dieselbe Engine, keine zweite Abbildung.
 */
import { describe, it, expect } from 'vitest';
import { protocolViewFromRows, type ProtocolSourceRow } from '../protocolView';

const RULES = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300, shootersPerTeam: 3, suddenDeathAfter: 5, penaltySeconds: 120 };
const META = { id: 'm1', homeTeam: { id: 'fc-nord', name: 'FC Nord' }, awayTeam: { id: 'sc-ost', name: 'SC Ost' } };
let seq = 0;
function row(id: string, type: string, extra: Partial<ProtocolSourceRow> = {}): ProtocolSourceRow {
  seq += 1;
  return { id, match_id: 'm1', type, seq, event_format: 1, section: 1, clock_ms: null, team_id: null, payload: {}, client_time: new Date(Date.UTC(2026, 10, 21, 14, 0, seq)).toISOString(), review_state: null, is_deleted: false, ...extra };
}
const basis = (): ProtocolSourceRow[] => { seq = 0; return [
  row('s', 'MATCH_START', { payload: { rules: RULES } }),
  row('g1', 'GOAL', { team_id: 'fc-nord', clock_ms: 180_000, payload: { playerNumber: 3 } }),
  row('g2', 'GOAL', { team_id: 'sc-ost', clock_ms: 480_000, payload: { playerNumber: 9 } }),
  row('e', 'MATCH_END', { clock_ms: 600_000 }),
  row('k1', 'SHOOTOUT_KICK', { team_id: 'fc-nord', payload: { scored: true, shooterNumber: 7 } }),
]; };

describe('@SL-288 [Kern] protocolViewFromRows', () => {
  it('@SL-288 Dann-Zeile 1: jedes Tor steht beim Team aus team_id, mit Nummer und Spielzeit', () => {
    const view = protocolViewFromRows(basis(), META);
    expect(view?.events.map((e) => [e.type, (e.payload as { teamId?: string }).teamId, e.payload.playerNumber, e.timestampSeconds])).toEqual([['GOAL', 'fc-nord', 3, 180], ['GOAL', 'sc-ost', 9, 480]]);
  });
  it('@SL-288 Dann-Zeile 2: keine Roh-Ereignisse (MATCH_START/MATCH_END/SHOOTOUT_KICK) unter den Einträgen', () => {
    const view = protocolViewFromRows(basis(), META);
    expect(view?.events.map((e) => e.type as string)).not.toEqual(expect.arrayContaining(['MATCH_START']));
    expect(view?.events.every((e) => e.type === 'GOAL')).toBe(true);
  });
  it('@SL-288 Dann-Zeile 3: Schüsse in shootoutKicks, nicht in events', () => {
    const view = protocolViewFromRows(basis(), META);
    expect(view?.shootoutKicks).toEqual([{ id: 'k1', teamId: 'fc-nord', scored: true, shooterNumber: 7 }]);
  });
  it('@SL-288 Gegenbeispiel: Altbestand ohne Engine-Format und leere Liste ergeben null (Aufrufer fällt auf den Live-Stand zurück)', () => {
    expect(protocolViewFromRows([], META)).toBeNull();
    expect(protocolViewFromRows(basis().map((r) => ({ ...r, event_format: null })), META)).toBeNull();
  });
});
