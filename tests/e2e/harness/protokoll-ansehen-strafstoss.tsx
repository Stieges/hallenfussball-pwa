/**
 * Prüfstand für @SL-280 (Weg Spielplan → „Protokoll ansehen“): das echte `MatchProtocolSheet` mit Daten auf dem echten Weg – match_events-Zeilen
 * (Engine-Format) → `mapLiveMatchFromSupabase` → Anzeige-Form wie in `useLiveMatches`. Halbfinale 1, FC Nord – SC Ost 1:1, im Strafstoßschießen
 * „Treffer“ FC Nord #7, „Fehlschuss“ SC Ost. Nur Testumgebung, nicht Teil des Builds.
 */
import ReactDOM from 'react-dom/client';
import '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { HashRouter } from 'react-router-dom';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { cssVars } from '../../../src/design-tokens';
import { mapLiveMatchFromSupabase } from '../../../src/core/repositories/liveMatchMappers';
import { toRuntimeMatchEvents } from '../../../src/utils/matchEvents';
import { MatchProtocolSheet } from '../../../src/components/schedule/actionMenu/MatchProtocolSheet';
import type { LiveMatch } from '../../../src/components/live-cockpit/types';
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
const team = (id: string, name: string) => ({ id, name, logo_path: null, logo_background_color: null, color_primary: null, color_secondary: null }) as unknown as Tables<'teams'>;
const core = mapLiveMatchFromSupabase(
  { id: 'm1', team_a_id: 'fc-nord', team_b_id: 'sc-ost', match_status: 'finished', score_a: 1, score_b: 1, field: 1, match_number: 21, duration_minutes: 10 } as unknown as Tables<'matches'>,
  zeilen,
  new Map([['fc-nord', team('fc-nord', 'FC Nord')], ['sc-ost', team('sc-ost', 'SC Ost')]]),
);
const live = { ...core, events: toRuntimeMatchEvents(core.events, core.homeTeam, core.awayTeam) } as unknown as LiveMatch;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <HashRouter><ThemeProvider>
    <div style={{ minHeight: '100vh', background: cssVars.colors.background }} />
    <MatchProtocolSheet liveMatches={new Map([['m1', live]])} matchId="m1" home={{ id: 'fc-nord', name: 'FC Nord' }} away={{ id: 'sc-ost', name: 'SC Ost' }} onClose={() => undefined} />
  </ThemeProvider></HashRouter>,
);
