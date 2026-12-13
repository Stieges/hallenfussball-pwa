/**
 * [App] @SL-266 (Review PR #666 H1; Daniel 13.12.: „Ja aber dann muss es einen Weg zurück geben.“): Ist ein Folgespiel eines K.-o.-Spiels (Sieger ODER Verlierer)
 * auf einem anderen Feld schon angepfiffen, bietet Toms Gerät „Spiel fortsetzen“ nicht an – weder die Taste im Cockpit (`endstandSteht`, `folgespielAmFeld`) noch die
 * Zeile über dem nächsten Spiel (`fortsetzbar`). „Korrigieren“ bleibt: es hängt nicht an diesem Hook (Zusatz unten, Cockpit mit echtem Gerüst).
 * Spiel 11 auf Feld 1 ist vor 10 Sekunden von Hand abgepfiffen; Spiel 15 (Finale, Sieger) und Spiel 14 (um Platz 3, Verlierer) stehen auf Feld 2.
 * Die Turnierkopie des Geräts trägt Herkunft, Feld, Anpfiff laut Server und Spielstatus (`tournament.matches`).
 */
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import type { ScheduledMatch } from '../../../../core/generators';
import type { LiveMatch } from '../../../../components/live-cockpit/types';
import { MatchEngineContext, type MatchEngineContextValue } from '../../../match-engine/matchEngineContextInstance';
import { useEndstandFortsetzen } from '../useEndstandFortsetzen';
import type { TurnierSpielKopie } from '../useFolgespielAmFeld';

const JETZT = 1_000_000;
const ABPFIFF = JETZT - 10_000;
const SPIEL_11 = '11111111-1111-4111-8111-111111111111';
const SPIEL_14 = '14141414-1414-4141-8141-141414141414';
const SPIEL_15 = '15151515-1515-4151-8151-151515151515';
const SIEGER = { kind: 'matchResult', matchId: SPIEL_11, role: 'winner' } as const;
const VERLIERER = { kind: 'matchResult', matchId: SPIEL_11, role: 'loser' } as const;
const ANDERER = { kind: 'matchResult', matchId: '12121212-1212-4121-8121-121212121212', role: 'winner' } as const;
const GRUPPE = { kind: 'groupRank', group: 'A', rank: 1 } as const;

/** Spiel 11, von Hand abgepfiffen, Toms Engine-Sicht (Ende von Hand: `baseDecidedBy` gesetzt, 30 Sekunden Frist). */
const zustand = { status: 'finished', phase: 'regular', finishedAt: ABPFIFF, baseDecidedBy: 'manual', rules: { sectionSeconds: 360 }, overrides: [], accepted: { s1: { id: 's1', type: 'MATCH_START', at: ABPFIFF - 60_000 } }, retracted: [] };
const engine = { serverNow: () => JETZT, view: (id: string) => (id === SPIEL_11 ? { result: { state: zustand } } : null) } as unknown as MatchEngineContextValue['engine'];
const kontext = { engine } as unknown as MatchEngineContextValue;

const feld1 = [{ id: SPIEL_11, field: 1 } as unknown as ScheduledMatch];
const live = new Map<string, LiveMatch>([[SPIEL_11, {
  id: SPIEL_11, number: 11, status: 'FINISHED', homeScore: 2, awayScore: 1,
  homeTeam: { id: 'nord', name: 'FC Nord' }, awayTeam: { id: 'sued', name: 'SV Süd' },
} as unknown as LiveMatch]]);

const halbfinale11: TurnierSpielKopie = { id: SPIEL_11, field: 1, matchStatus: 'finished', actualStart: new Date(ABPFIFF - 60_000).toISOString(), originA: GRUPPE, originB: GRUPPE };
const finale = (extra: Partial<TurnierSpielKopie>): TurnierSpielKopie => ({ id: SPIEL_15, field: 2, originA: SIEGER, originB: ANDERER, ...extra });
const platzDrei = (extra: Partial<TurnierSpielKopie>): TurnierSpielKopie => ({ id: SPIEL_14, field: 2, originA: VERLIERER, originB: ANDERER, ...extra });
const minuteHer = new Date(JETZT - 60_000).toISOString();

function lauf(feld2: TurnierSpielKopie) {
  const wrapper = ({ children }: { children: ReactNode }) => <MatchEngineContext.Provider value={kontext}>{children}</MatchEngineContext.Provider>;
  return renderHook(() => useEndstandFortsetzen({
    fieldMatches: feld1, liveMatches: live, turnierSpiele: [halbfinale11, feld2], gezeigteId: SPIEL_11, kannSteuern: true, istLeitung: false, waehleSpiel: () => undefined,
  }), { wrapper }).result.current;
}
const nichtAngeboten = (r: ReturnType<typeof lauf>): void => {
  expect(r.endstandSteht).toBe(false);
  expect(r.fortsetzbar).toBeNull();
  expect(r.folgespielAmFeld).toBe(true);
};
const angeboten = (r: ReturnType<typeof lauf>): void => {
  expect(r.endstandSteht).toBe(true);
  expect(r.fortsetzbar?.matchId).toBe(SPIEL_11);
  expect(r.folgespielAmFeld).toBe(false);
};

describe('[App] @SL-266 Folgespiel eines K.-o.-Spiels angepfiffen: kein „Spiel fortsetzen“ an Toms Gerät', () => {
  it('[App] @SL-266 Z. 1 Halbfinale, Sieger im Finale 15, Spiel 15 läuft seit 1 Minute → Taste und Zeile fehlen', () => {
    nichtAngeboten(lauf(finale({ matchStatus: 'running', actualStart: minuteHer })));
  });

  it('[App] @SL-266 Z. 2 Halbfinale, Sieger im Finale 15, Spiel 15 angepfiffen und schon beendet → Taste und Zeile fehlen', () => {
    nichtAngeboten(lauf(finale({ matchStatus: 'finished', actualStart: minuteHer })));
  });

  it('[App] @SL-266 Z. 3 Halbfinale, Sieger im Finale 15, Spiel 15 noch nicht angepfiffen → „Spiel fortsetzen“ steht', () => {
    angeboten(lauf(finale({ matchStatus: 'scheduled' })));
  });

  it('[App] @SL-266 Z. 4 Halbfinale, Verlierer im Spiel um Platz 3 (Spiel 14), Spiel 14 läuft seit 1 Minute → Taste und Zeile fehlen', () => {
    nichtAngeboten(lauf(platzDrei({ matchStatus: 'running', actualStart: minuteHer })));
  });

  it('[App] @SL-266 Z. 5 Halbfinale, Verlierer im Spiel um Platz 3 (Spiel 14), Spiel 14 noch nicht angepfiffen → „Spiel fortsetzen“ steht', () => {
    angeboten(lauf(platzDrei({ matchStatus: 'scheduled' })));
  });

  it('[App] @SL-266 Z. 6 Gruppenspiel, auf Feld 2 läuft Spiel 14 mit anderen Teams → „Spiel fortsetzen“ steht (nur ein Folgespiel dieses Spiels sperrt)', () => {
    angeboten(lauf({ id: SPIEL_14, field: 2, originA: GRUPPE, originB: ANDERER, matchStatus: 'running', actualStart: minuteHer }));
  });

  it('Zusatz: dem Gerät fehlt der Anpfiff laut Server, aber der Spielstatus der Kopie sagt „running“ (Rückfall wie in der Datenbank) → Sperre', () => {
    nichtAngeboten(lauf(finale({ matchStatus: 'running' })));
  });

  it('Zusatz @AP-015: das Folgespiel wurde nie angepfiffen (gewertet, ohne Anpfiff, Spielstatus „finished“) → „Spiel fortsetzen“ steht', () => {
    angeboten(lauf(finale({ matchStatus: 'finished' })));
  });
});
