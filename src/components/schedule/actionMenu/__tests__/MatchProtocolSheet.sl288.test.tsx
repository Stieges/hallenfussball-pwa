/**
 * @SL-288 (Befund C-PROTOKOLL-SPIELPLAN-ROH), Ebene [App]: Spielplan → „Protokoll ansehen“ eines beendeten Spiels NACH dem Neuladen.
 * Halbfinale 1: FC Nord – SC Ost, Tor FC Nord #3 (3. Min.), Tor SC Ost #9 (8. Min.), danach Strafstoßschießen. Nach dem Neuladen steht das
 * beendete Spiel NICHT im Live-Speicher (`getAll` lädt nur laufende; der Server setzt `live_state` beim Spielende auf NULL) – das Protokoll
 * holt die Zeilen gezielt (`getProtocolRows`). Das Protokoll hält dieselbe Abbildung wie das Cockpit.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { initRealDeI18n } from '../../../../test/realDeI18n';
import { createEventRow, type MatchEventRow } from '../../../../../tests/factories/supabase';
import { MatchProtocolSheet } from '../MatchProtocolSheet';
import type { LiveMatch } from '../../../live-cockpit/types';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const repo = { getProtocolRows: vi.fn() };
const ctx = { supabaseLiveMatchRepo: repo as unknown };
vi.mock('../../../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ctx }));
vi.mock('../../../../features/match-engine/useResultEntryEvents', () => ({ useResultEntryEvents: () => ({ tournamentId: 't1', ids: [] }) }));

const RULES = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300, shootersPerTeam: 3, suddenDeathAfter: 5, penaltySeconds: 120 };
const HOME = { id: 'fc-nord', name: 'FC Nord' };
const AWAY = { id: 'sc-ost', name: 'SC Ost' };

let seq = 0;
function zeile(id: string, type: string, extra: Partial<MatchEventRow> = {}): MatchEventRow {
  seq += 1;
  return createEventRow({
    id, match_id: 'm1', type, seq, event_format: 1, section: 1, clock_ms: null, timestamp_seconds: 0, score_home: 1, score_away: 1, payload: {},
    client_time: new Date(Date.UTC(2026, 10, 21, 14, 0, seq)).toISOString(), ...extra,
  });
}
const tor = (id: string, team: string, sek: number, nr: number): MatchEventRow => zeile(id, 'GOAL', { team_id: team, clock_ms: sek * 1000, timestamp_seconds: sek, payload: { playerNumber: nr } });

function halbfinale(zurueck = false): MatchEventRow[] {
  seq = 0;
  return [
    zeile('s', 'MATCH_START', { payload: { rules: RULES } }),
    tor('g1', 'fc-nord', 180, 3),
    tor('g2', 'sc-ost', 480, 9),
    ...(zurueck ? [zeile('r', 'RETRACT', { target_event_id: 'g2', clock_ms: 500_000 })] : []),
    zeile('e', 'MATCH_END', { clock_ms: 600_000, timestamp_seconds: 600 }),
    zeile('k1', 'SHOOTOUT_KICK', { team_id: 'fc-nord', payload: { scored: true, shooterNumber: 7 } }),
    zeile('k2', 'SHOOTOUT_KICK', { team_id: 'sc-ost', payload: { scored: false } }),
  ];
}

/** „Nach dem Neuladen“: der Live-Speicher des Spielplans ist leer, das beendete Spiel steht nicht darin. */
function zeigeProtokollNachNeuladen(liveMatches: ReadonlyMap<string, LiveMatch> = new Map()) {
  return render(<MatchProtocolSheet liveMatches={liveMatches} matchId="m1" home={HOME} away={AWAY} onClose={() => undefined} />);
}
const zeilenText = () => screen.getAllByTestId('event-log-sheet').map((el) => el.textContent ?? '').join(' ').replace(/\u00a0/g, ' ');

beforeEach(() => { repo.getProtocolRows.mockReset(); });

describe('@SL-288 [App] Spielplan → „Protokoll ansehen“ eines beendeten Spiels nach dem Neuladen', () => {
  it('@SL-288 Dann-Zeile 1: „Tor FC Nord, #3“ und „Tor SC Ost, #9“ mit ihrer Spielminute, jeweils beim richtigen Team', async () => {
    repo.getProtocolRows.mockResolvedValue(halbfinale());
    zeigeProtokollNachNeuladen();
    const goals = await waitFor(() => {
      const rows = Array.from(document.querySelectorAll('[data-event-type="GOAL"]'));
      expect(rows).toHaveLength(2);
      return rows;
    });
    const texts = goals.map((row) => (row.textContent ?? '').replace(/\u00a0/g, ' '));
    // jüngster Eintrag zuerst wie im Cockpit: SC Ost (8.) vor FC Nord (3.)
    expect(texts[0]).toMatch(/Tor SC Ost,\s*#9/);
    expect(texts[0]).toContain("9'"); // Spielminute als angefangene Minute (@AE-021): 8:00 steht in der 9. Minute
    expect(texts[1]).toMatch(/Tor FC Nord,\s*#3/);
    expect(texts[1]).toContain("4'");
    expect(zeilenText()).not.toMatch(/Tor SC Ost,\s*#3/);
    expect(zeilenText()).not.toMatch(/Tor FC Nord,\s*#9/);
  });

  it('@SL-288 Dann-Zeile 2: Einträge in Worten wie das Cockpit, nie als technische Kennung wie „MATCH_START“', async () => {
    repo.getProtocolRows.mockResolvedValue(halbfinale());
    zeigeProtokollNachNeuladen();
    await screen.findByTestId('event-shootout');
    const text = zeilenText();
    for (const roh of ['MATCH_START', 'MATCH_END', 'SHOOTOUT_KICK', 'GOAL']) { expect(text).not.toContain(roh); }
    expect(within(screen.getByTestId('event-log-sheet')).queryByText(/Noch keine Ereignisse/)).not.toBeInTheDocument();
  });

  it('@SL-288 Dann-Zeile 3: die Schüsse stehen wie in @SL-280 unter „Strafstoßschießen“', async () => {
    repo.getProtocolRows.mockResolvedValue(halbfinale());
    zeigeProtokollNachNeuladen();
    expect(await screen.findByTestId('event-shootout-heading')).toHaveTextContent('Strafstoßschießen');
    expect(screen.getAllByTestId('event-shootout-kick').map((k) => k.textContent?.replace(/\u00a0/g, ' '))).toEqual(['Treffer FC Nord, #7', 'Fehlschuss SC Ost']);
  });

  it('@SL-288 Gegenbeispiel Rückgang: ein zurückgenommenes Tor steht nicht als Tor-Zeile (nur durchgestrichen), der Stand bleibt richtig', async () => {
    repo.getProtocolRows.mockResolvedValue(halbfinale(true));
    zeigeProtokollNachNeuladen();
    await screen.findByTestId('event-row-retracted');
    expect(document.querySelectorAll('[data-event-type="GOAL"]:not([data-testid="event-row-retracted"])')).toHaveLength(1);
    expect(screen.getByTestId('event-row-retracted').textContent).toMatch(/Tor SC Ost/);
  });

  it("@SL-288 Dann-Zeile 1 (zwei Halbzeiten): ein Tor nach dem Ende der 1. Halbzeit steht als „5(+1)'“ – die Spielminute rechnet mit den Regeln des Spiels", async () => {
    seq = 0;
    const rules = { ...RULES, sections: 2, sectionSeconds: 300 };
    repo.getProtocolRows.mockResolvedValue([zeile('s', 'MATCH_START', { payload: { rules } }), tor('g1', 'fc-nord', 320, 3)]);
    zeigeProtokollNachNeuladen();
    await waitFor(() => { expect(document.querySelector('[data-event-type="GOAL"]')).not.toBeNull(); });
    expect((document.querySelector('[data-event-type="GOAL"]')?.textContent ?? '').replace(/\u00a0/g, ' ')).toContain('5(+1)');
  });

  it('@SL-288 Gegenbeispiel Klärungsliste: ein Eintrag mit review_state „pending“ ist kein Eintrag des Spiels und fehlt im Protokoll', async () => {
    const rows = halbfinale();
    // in der Spielzeit (vor dem Abpfiff) erfasst, aber noch in der Klärungsliste
    repo.getProtocolRows.mockResolvedValue([...rows, { ...tor('gp', 'sc-ost', 500, 5), seq: 3.5, review_state: 'pending' }]);
    zeigeProtokollNachNeuladen();
    await screen.findByTestId('event-shootout');
    expect(document.querySelectorAll('[data-event-type="GOAL"]')).toHaveLength(2);
    expect(zeilenText()).not.toMatch(/#5\b/);
  });

  it('@SL-288 ohne Netz: ein verständlicher Hinweis statt einer leeren Liste, „Erneut versuchen“ lädt neu', async () => {
    repo.getProtocolRows.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue(halbfinale());
    zeigeProtokollNachNeuladen();
    const notice = await screen.findByTestId('protocol-load-failed');
    expect(notice).toHaveTextContent('Das Protokoll konnte nicht geladen werden');
    expect(screen.queryByText(/Noch keine Ereignisse/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('protocol-retry'));
    expect(await screen.findByTestId('event-shootout')).toBeInTheDocument();
    expect(repo.getProtocolRows).toHaveBeenCalledTimes(2);
  });

  it('@SL-288 Gegenbeispiel ohne Cloud-Anmeldung (lokales Turnier): der Stand aus useLiveMatches gilt wie bisher, kein Abruf', async () => {
    const saved = ctx.supabaseLiveMatchRepo;
    ctx.supabaseLiveMatchRepo = null;
    try {
      const local = { events: [{ id: 'x', matchId: 'm1', type: 'GOAL', timestampSeconds: 60, payload: { teamId: 'fc-nord', teamName: 'FC Nord', playerNumber: 5 }, scoreAfter: { home: 1, away: 0 } }], homeTeam: HOME, awayTeam: AWAY } as unknown as LiveMatch;
      zeigeProtokollNachNeuladen(new Map([['m1', local]]));
      expect(await screen.findByText(/Tor FC Nord/)).toBeInTheDocument();
      expect(repo.getProtocolRows).not.toHaveBeenCalled();
    } finally { ctx.supabaseLiveMatchRepo = saved; }
  });
});
