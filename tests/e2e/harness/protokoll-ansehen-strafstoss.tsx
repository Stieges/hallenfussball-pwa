/**
 * Prüfstand für @SL-280 und @SL-288 (Weg Spielplan → „Protokoll ansehen“): das echte `MatchProtocolSheet` samt `useMatchProtocol`, Daten auf dem
 * echten Weg – match_events-Zeilen (Engine-Format) werden beim Öffnen gezielt geholt (`getProtocolRows` einer Fake-Cloud) und wie im Cockpit abgebildet.
 * Der Live-Speicher des Spielplans ist leer (Zustand „nach dem Neuladen“). `?fall=offline` lässt den Abruf scheitern (kein Netz).
 * Halbfinale 1, FC Nord – SC Ost 1:1, im Strafstoßschießen „Treffer“ FC Nord #7, „Fehlschuss“ SC Ost. Nur Testumgebung, nicht Teil des Builds.
 */
import type { ContextType } from 'react';
import ReactDOM from 'react-dom/client';
import '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { HashRouter } from 'react-router-dom';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { cssVars } from '../../../src/design-tokens';
import { RepositoryContext } from '../../../src/core/contexts/RepositoryContext';
import { MatchProtocolSheet } from '../../../src/components/schedule/actionMenu/MatchProtocolSheet';
import type { Tables } from '../../../src/types/supabase';

type Zeile = Tables<'match_events'>;
const RULES = { sections: 1, sectionSeconds: 600, breakSeconds: 60, knockout: true, tiebreak: 'shootout', overtimeSeconds: 300, shootersPerTeam: 3, suddenDeathAfter: 5, penaltySeconds: 120 };
let seq = 0;
function zeile(id: string, type: string, extra: Partial<Zeile> = {}): Zeile {
  seq += 1;
  return {
    id, match_id: 'm1', type, seq, event_format: 1, section: 1, clock_ms: null, timestamp_seconds: 0, score_home: 1, score_away: 1, payload: {}, team_id: null,
    client_time: new Date(Date.UTC(2026, 10, 21, 14, 0, seq)).toISOString(), player_id: null, period: null, incomplete: null, is_deleted: null, is_public: null,
    owner_id: null, version: 1, created_at: null, recorded_at: null, target_event_id: null, base_seq: null, review_state: null, control_epoch: null,
    ...extra,
  };
}
const zeilen: Zeile[] = [
  zeile('s', 'MATCH_START', { payload: { rules: RULES } }),
  zeile('g1', 'GOAL', { team_id: 'fc-nord', clock_ms: 180_000, timestamp_seconds: 180, payload: { playerNumber: 3 } }),
  zeile('g2', 'GOAL', { team_id: 'sc-ost', clock_ms: 480_000, timestamp_seconds: 480, payload: { playerNumber: 9 } }),
  zeile('e', 'MATCH_END', { clock_ms: 600_000, timestamp_seconds: 600 }),
  zeile('k1', 'SHOOTOUT_KICK', { team_id: 'fc-nord', payload: { scored: true, shooterNumber: 7 } }),
  zeile('k2', 'SHOOTOUT_KICK', { team_id: 'sc-ost', payload: { scored: false } }),
];
const offline = new URLSearchParams(window.location.search).get('fall') === 'offline';
const fakeRepo = { getProtocolRows: () => (offline ? Promise.reject(new Error('Failed to fetch')) : Promise.resolve(zeilen)) };
const repositories = { tournamentRepository: {}, liveMatchRepository: {}, isRealtimeEnabled: true, supabaseLiveMatchRepo: fakeRepo, publicLiveMatchRepo: null } as unknown as ContextType<typeof RepositoryContext>;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <HashRouter><ThemeProvider><RepositoryContext.Provider value={repositories}>
    <div style={{ minHeight: '100vh', background: cssVars.colors.background }} />
    <MatchProtocolSheet liveMatches={new Map()} matchId="m1" home={{ id: 'fc-nord', name: 'FC Nord' }} away={{ id: 'sc-ost', name: 'SC Ost' }} onClose={() => undefined} />
  </RepositoryContext.Provider></ThemeProvider></HashRouter>,
);
