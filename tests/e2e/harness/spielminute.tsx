/**
 * Prüfstand für PR-01 „Spielminute“ (@AE-021 bis @AE-023, @SL-184): der echte Spielverlauf des Cockpits (`Sidebar`) und die echte
 * Ereigniszeile der Zuschauer-Seite (`LiveInfoExpand`) mit denselben Ereignissen eines Spiels von 2 mal 10 Minuten.
 * Aufruf: `?ansicht=verlauf|zuschauer`, `&fall=ko` (Finale mit Verlängerung, Tor bei 10:30 nach verspätetem Pfiff), `&regeln=0` (Regeln unbekannt), `&lang=en`. Neutrale Teamnamen. Nur Testumgebung, nicht Teil des Builds.
 */
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import i18n from '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { Sidebar } from '../../../src/components/live-cockpit/components/Sidebar';
import { LiveInfoExpand } from '../../../src/components/schedule/MatchExpand/LiveInfoExpand';

/** Spiel von 2 mal 10 Minuten. */
const REGELN = { abschnitte: 2, regulaerEndeMs: 20 * 60_000 };
const ms = (minuten: number, sekunden: number): number => (minuten * 60 + sekunden) * 1000;
const NAMEN: Record<string, string> = { nord: 'FC Nord', sued: 'SV Süd' };

/** Tor bei 3:12 (4'), genau 10:00 (10'), 10:30 nach verspätetem Pfiff (10(+1)), 12:20 in der 2. Halbzeit (13'), 21:30 in der Verlängerung. */
const DATEN = [
  { clockMs: ms(3, 12), section: 1, team: 'nord', nr: 9 },
  { clockMs: ms(10, 0), section: 1, team: 'sued', nr: 4 },
  { clockMs: ms(10, 30), section: 1, team: 'nord', nr: 7 },
  { clockMs: ms(12, 20), section: 2, team: 'sued', nr: 11 },
  { clockMs: ms(21, 30), section: 3, team: 'nord', nr: 5 },
];

/** K.-o.-Spiel (Finale): nach 2 mal 10 Minuten 2:2, Verlängerung mit Siegtor; ein Tor nach verspätetem Pfiff der 1. Halbzeit. */
const DATEN_KO = [
  { clockMs: ms(6, 45), section: 1, team: 'nord', nr: 10 },
  { clockMs: ms(10, 30), section: 1, team: 'sued', nr: 8 },
  { clockMs: ms(15, 5), section: 2, team: 'sued', nr: 3 },
  { clockMs: ms(19, 40), section: 2, team: 'nord', nr: 6 },
  { clockMs: ms(22, 10), section: 3, team: 'nord', nr: 10 },
];

const KO = new URLSearchParams(window.location.search).get('fall') === 'ko';
const events = (KO ? DATEN_KO : DATEN).map((d, i) => ({
  id: `e${i}`, timestampSeconds: Math.floor(d.clockMs / 1000), clockMs: d.clockMs, section: d.section, type: 'GOAL' as const,
  payload: { teamId: d.team, teamName: NAMEN[d.team], playerNumber: d.nr }, scoreAfter: { home: i + 1, away: 0 },
}));

export function Seite() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('lang') === 'en' && i18n.language !== 'en') { void i18n.changeLanguage('en'); }
  const regeln = params.get('regeln') === '0' ? undefined : REGELN;
  if (params.get('ansicht') === 'zuschauer') {
    const flach = events.map((e) => ({
      id: e.id, type: e.type, teamId: e.payload.teamId, teamName: e.payload.teamName, playerNumber: e.payload.playerNumber,
      timestampSeconds: e.timestampSeconds, clockMs: e.clockMs, section: e.section,
    }));
    return (
      <div style={{ maxWidth: 480, margin: '0 auto' }}>
        <LiveInfoExpand homeTeam={{ id: 'nord', name: 'FC Nord' }} awayTeam={{ id: 'sued', name: 'SV Süd' }} homeScore={3} awayScore={2}
          events={flach} maxEvents={6} minutenRegeln={regeln ?? null} />
      </div>
    );
  }
  return (
    <div style={{ maxWidth: 420, margin: '0 auto' }}>
      {KO && <p data-testid="harness-kopf">Finale (K.-o.-Spiel) mit Verlängerung</p>}
      <Sidebar events={events} homeTeamName="FC Nord" awayTeamName="SV Süd" homeTeamId="nord" awayTeamId="sued"
        onEventEdit={() => undefined} minutenRegeln={regeln} />
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<ThemeProvider><HashRouter><Seite /></HashRouter></ThemeProvider>);
