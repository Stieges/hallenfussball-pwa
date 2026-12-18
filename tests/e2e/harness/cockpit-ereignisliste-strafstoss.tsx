/**
 * Prüfstand für @SL-280 (Befund C-STRAFSTOSS-NICHT-IN-EREIGNISSEN): das echte `LiveCockpit` mit echter Engine und echtem Speicher, ein Halbfinale
 * FC Nord – SC Ost, 1:1 nach der Spielzeit, im Strafstoßschießen: „Treffer“ FC Nord mit der Nummer 7, „Fehlschuss“ SC Ost ohne Nummer.
 * Aufruf: `?fall=schiessen` (Strafstoßschießen läuft, Sieger offen) oder `?fall=nachher` (Strafstoßschießen beendet, Spiel zu Ende).
 * Nur Testumgebung, nicht Teil des Builds.
 */
import ReactDOM from 'react-dom/client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { HashRouter } from 'react-router-dom';
import { AuthContext } from '../../../src/features/auth/context/authContextInstance';
import type { AuthContextValue } from '../../../src/features/auth/context/authContextValue';
import { RepositoryProvider } from '../../../src/core/contexts/RepositoryContext';
import { ToastProvider } from '../../../src/components/ui/Toast';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { cssVars } from '../../../src/design-tokens';
import { LiveCockpit } from '../../../src/components/live-cockpit/LiveCockpit';
import type { Tournament } from '../../../src/types/tournament';
import { ClockSync, LocalMatchStore, MatchCommands, MatchEngine, emptyOutboxStatus } from '../../../src/core/match/client';
import { serverRules, type MatchContext } from '../../../src/core/match';
import { MatchEngineContext, type MatchEngineContextValue } from '../../../src/features/match-engine/matchEngineContextInstance';
import { buildValidMatches, computeLiveMatches } from '../../../src/hooks/engineMatchModel';
import { useEngineCommandWiring } from '../../../src/hooks/useEngineCommandWiring';
import { looseVs } from '../../../src/test/matchSlotFixtures';

const lokal = { user: null, isAuthenticated: false, isGuest: true, isLoading: false, connectionState: 'online', reconnect: () => Promise.resolve(true) } as unknown as AuthContextValue;
const TID = 'hallencup-sued';
const SPIEL = 'match-21';
const CTX: MatchContext = { matchId: SPIEL, teamAId: 'fc-nord', teamBId: 'sc-ost' };
const MIN = 60_000;
const ANPFIFF = new Date(2026, 10, 21, 14, 2).getTime();

const turnier = {
  id: TID, title: 'Hallencup Süd', name: 'Hallencup Süd', numberOfFields: 1, groupPhaseGameDuration: 12, gamePeriods: 1, halftimeBreak: 1,
  matches: [{ id: SPIEL, ...looseVs('fc-nord', 'sc-ost'), round: 1, field: 1, matchNumber: 21, scheduledTime: new Date(ANPFIFF).toISOString() }],
  teams: [{ id: 'fc-nord', name: 'FC Nord' }, { id: 'sc-ost', name: 'SC Ost' }],
} as unknown as Tournament;

async function baueKontext(jetzt: { wert: number }, beendet: boolean): Promise<MatchEngineContextValue> {
  const store = new LocalMatchStore();
  const clock = new ClockSync(() => Promise.resolve(jetzt.wert), () => jetzt.wert, { get: () => JSON.stringify({ offsetMs: 0, measuredAt: 1 }), set: () => undefined });
  const ausgang = emptyOutboxStatus();
  const sender = { kick: () => Promise.resolve(), getStatus: () => ausgang, subscribe: () => () => undefined, dismissRejected: () => Promise.resolve(), start: () => Promise.resolve(), stop: () => undefined };
  const engine = new MatchEngine({ store, clock, sender, fetchConfirmed: () => Promise.resolve({ events: [], newWatermark: 0 }), now: () => jetzt.wert });
  const konto = `pruefstand-${Date.now()}`;
  await engine.start(konto);
  await engine.ensureMatch(SPIEL, CTX, TID);
  const befehle = new MatchCommands({ engine, store, sender, accountId: konto });
  const regeln = { ...serverRules({ durationMinutes: null, phase: null, groupPhaseDuration: 12, finalRoundDuration: null, config: { gamePeriods: 1, halftimeBreak: 1 }, finalsConfig: null }), knockout: true, tiebreak: 'shootout' as const, shootersPerTeam: 3 }; // ausdrücklich 3: seit Vorgabe 5 Schützen (#711) wäre „nachher“ nach je 2 Schüssen nicht entschieden (NO_WINNER)
  jetzt.wert = ANPFIFF;
  await befehle.start(SPIEL, CTX, 'leitung', regeln);
  for (const [minute, team, nummer] of [[3, 'fc-nord', 3], [8, 'sc-ost', 9]] as const) {
    jetzt.wert = ANPFIFF + minute * MIN;
    await befehle.goal(SPIEL, CTX, 'leitung', team, false, { playerNumber: nummer });
  }
  jetzt.wert = ANPFIFF + 12 * MIN;
  await befehle.finish(SPIEL, CTX, 'leitung');
  jetzt.wert += 5_000;
  await befehle.recordShot(SPIEL, CTX, 'leitung', 'fc-nord', true, 7);
  jetzt.wert += 5_000;
  await befehle.recordShot(SPIEL, CTX, 'leitung', 'sc-ost', false);
  if (beendet) {
    jetzt.wert += 5_000;
    await befehle.recordShot(SPIEL, CTX, 'leitung', 'fc-nord', true, 5);
    jetzt.wert += 5_000;
    await befehle.recordShot(SPIEL, CTX, 'leitung', 'sc-ost', false, 11);
    jetzt.wert += 5_000;
    await befehle.endShootout(SPIEL, CTX, 'leitung');
  }
  return { engine, store, clock, sender, accountId: konto } as unknown as MatchEngineContextValue;
}

const nichts = (): undefined => undefined;

function Cockpit({ kontext }: { kontext: MatchEngineContextValue }) {
  const gueltig = useMemo(() => buildValidMatches(turnier), []);
  const berechne = useCallback(() => computeLiveMatches(kontext, gueltig, new Set([SPIEL]), turnier, new Map()), [kontext, gueltig]);
  const [spiele, setSpiele] = useState(berechne);
  useEffect(() => kontext.engine.subscribe(() => { setSpiele(berechne()); }), [kontext, berechne]);
  const verdrahtung = useEngineCommandWiring(turnier, kontext, spiele);
  const spiel = spiele.get(SPIEL);
  if (!spiel) { return null; }
  return (
    <LiveCockpit
      fieldName="Feld 1" tournamentName="Hallencup Süd" tournamentId={TID} upcomingMatches={[]} kannSteuern currentMatch={spiel}
      onStart={(id) => { void verdrahtung.handleStart(id); }} onFinish={verdrahtung.handleFinish}
      onPause={(id) => { void verdrahtung.handlePause(id); }} onResume={(id) => { void verdrahtung.handleResume(id); }}
      onGoal={verdrahtung.handleGoal} onCard={verdrahtung.handleCard} onFoul={verdrahtung.handleFoul} onTimePenalty={verdrahtung.handleTimePenalty}
      onLoadNextMatch={nichts} onUpdateSettings={nichts}
    />
  );
}

export function Seite() {
  const beendet = new URLSearchParams(window.location.search).get('fall') === 'nachher';
  const [kontext, setKontext] = useState<MatchEngineContextValue | null>(null);
  useEffect(() => {
    let abgebrochen = false;
    void baueKontext({ wert: ANPFIFF }, beendet).then((k) => { if (!abgebrochen) { setKontext(k); } });
    return () => { abgebrochen = true; };
  }, [beendet]);
  if (!kontext) { return null; }
  return (
    <MatchEngineContext.Provider value={kontext}>
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: cssVars.colors.background }}>
        <Cockpit kontext={kontext} />
      </div>
    </MatchEngineContext.Provider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<HashRouter><AuthContext.Provider value={lokal}><ThemeProvider><RepositoryProvider user={null}><ToastProvider><Seite /></ToastProvider></RepositoryProvider></ThemeProvider></AuthContext.Provider></HashRouter>);
