/**
 * Cockpit-Testgerüst mit echter Engine (Aufgabe 2.4; 3.4 erweitert es): `MatchEngine` + `LocalMatchStore`
 * (fake-indexeddb) + `MatchCommands` + `useEngineCommandWiring` + `LiveCockpit`. Gemockt wird nur, was die Naht zu Netz,
 * Ton, Sync-Anzeige und Rolle ist (`useMatchSound`, `useSyncStatus`, `useActorRole`, `ToastContext`) – das legt die
 * Testdatei fest, nicht dieses Gerüst. Konstanten, Sender und `anpfiff` stehen in `engineHarnessSupport.ts`.
 */
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { vi } from 'vitest';
import { MatchEngineContext, type MatchEngineContextValue } from '../../../features/match-engine/matchEngineContextInstance';
import { buildValidMatches, computeLiveMatches } from '../../../hooks/engineMatchModel';
import { useEngineCommandWiring } from '../../../hooks/useEngineCommandWiring';
import { DEFAULT_MATCH_COCKPIT_SETTINGS, type MatchCockpitSettings, type Tournament } from '../../../types/tournament';
import { LiveCockpit } from '../LiveCockpit';
import { fortsetzenPruefungenOf } from '../model/fortsetzenPruefungen';
import type { ScheduledMatch } from '../../../core/generators';
import { fortsetzbaresSpielOf } from '../../../features/tournament-management/hooks/useEndstandFortsetzen';
import { koFolgespielOf, type TurnierSpielKopie } from '../../../features/tournament-management/hooks/useFolgespielAmFeld';
import { looseVs } from '../../../test/matchSlotFixtures';
import { HARNESS_MATCH_ID, baueKontext, harnessTournament, storeSender, type SenderFabrik } from './engineHarnessSupport';

const STABLE_PROPS = {
  fieldName: 'Feld 1', tournamentName: 'Hallencup Süd', tournamentId: harnessTournament.id, upcomingMatches: [],
  onPause: vi.fn(), onResume: vi.fn(), onFinish: vi.fn(), onGoal: vi.fn(), onLoadNextMatch: vi.fn(),
};

export interface HarnessProps {
  senderFabrik?: SenderFabrik;
  /** Konto `guest`: schreibt sofort `confirmed`, nichts wartet. */
  gastKonto?: boolean;
  /** Abweichende Turnier-Regeln (z. B. `groupPhaseGameDuration`, `gamePeriods`, `halftimeBreak`); stabil halten (außerhalb der Komponente anlegen). */
  turnier?: Partial<Tournament>;
  /** Cockpit-Einstellungen (Ton, Vibration, …); stabil halten. */
  einstellungen?: Partial<MatchCockpitSettings>;
  /** B-08d: schaltet den Zeit-Knopf frei (in der Produktion erst mit „Mehr“, Aufgabe 3.7). */
  zeitKorrektur?: boolean;
  /** Steuerrecht dieses Geräts (Vorgabe `true`); ein `rerender` mit `false` spielt den Verlust des Rechts nach (S3). */
  kannSteuern?: boolean;
  /** B-10a2: Turnierleitung dieses Geräts und ihr Weg „Korrigieren“ (Vorgabe: keine Leitung, kein Weg). */
  istLeitung?: boolean;
  onNichtAngetreten?: (matchId: string) => void;
  onKorrigieren?: (matchId: string) => void;
  /** Übersicht der Tastenkürzel (Taste `?`, Plan Cockpit v2 K1). */
  onTastenuebersicht?: () => void;
  /** LT-6: steht der Endstand noch als Quittung (Vorgabe `true`, wie ManagementTab im Endstand); `false` = nach „Weiter“. */
  endstandSteht?: boolean;
  /** Testet die Vorgabe des Cockpits: `endstandSteht` wird gar nicht übergeben. */
  endstandOhneAngabe?: boolean;
  /** @SL-075 Z. 1: auf dem Feld ist ein anderes Spiel angepfiffen (Vorgabe `false`). */
  folgespielAmFeld?: boolean;
  /**
   * Fortsetzen PR-4 (@SL-269): Tom hat „Nächstes Spiel“ getippt, das Cockpit zeigt schon Spiel 12 (ein Spiel ohne Engine-Kopie, noch nicht angepfiffen); Spiel 11
   * (das Spiel des Gerüsts) bleibt über `fortsetzbar` erreichbar – berechnet mit der echten Regel (`fortsetzbaresSpielOf`). Nach dem Fortsetzen aus der Zeile
   * zeigt das Gerüst wieder Spiel 11, wie `ManagementTab` (`waehleSpiel`).
   */
  zeigeFolgespiel?: boolean;
  /**
   * @SL-266: die anderen Spiele der Turnierkopie (Herkunft, Feld, Anpfiff, Spielnummer); ist darunter ein angepfiffenes K.-o.-Folgespiel von Spiel 11, bekommt das Cockpit
   * dessen Nummer (`koFolgespielNummer`) und `folgespielAmFeld` – berechnet mit der echten Regel (`koFolgespielOf`), wie `useEndstandFortsetzen`. Stabil halten.
   */
  folgespiele?: readonly TurnierSpielKopie[];
  /** Wird gerufen, wenn Spiel 11 über die Zeile fortgesetzt wurde (Argument: die Spiel-Kennung des Gerüsts). */
  onFortgesetzt?: (matchId: string) => void;
  /** @SL-278 (nur mit `zeigeFolgespiel`): Spiel 12 hat gleiche Trikotfarben; `offen` = seine Leibchen-Karte steht da, `zu` = Tom hat „Keine Leibchen“ gewählt (nur die Zeile steht). Vorgabe: kein Leibchen-Teil. */
  leibchenKarte?: 'offen' | 'zu';
}

function Cockpit({ context, turnier, einstellungen, zeitKorrektur, kannSteuern, istLeitung, onKorrigieren, onNichtAngetreten, onTastenuebersicht, endstandSteht, folgespielAmFeld, zeigeFolgespiel, onFortgesetzt, leibchenKarte, folgespiele }: { context: MatchEngineContextValue; turnier?: Partial<Tournament>; einstellungen?: Partial<MatchCockpitSettings>; zeitKorrektur?: boolean; kannSteuern: boolean; istLeitung?: boolean; onKorrigieren?: (matchId: string) => void; onNichtAngetreten?: (matchId: string) => void; onTastenuebersicht?: () => void; endstandSteht?: boolean; folgespielAmFeld?: boolean; zeigeFolgespiel?: boolean; onFortgesetzt?: (matchId: string) => void; leibchenKarte?: 'offen' | 'zu'; folgespiele?: readonly TurnierSpielKopie[] }): ReactElement | null {
  const tournament = useMemo((): Tournament => ({ ...harnessTournament, ...turnier }), [turnier]);
  const validMatches = useMemo(() => buildValidMatches(tournament), [tournament]);
  const compute = useCallback(
    () => computeLiveMatches(context, validMatches, new Set([HARNESS_MATCH_ID]), tournament, new Map()),
    [context, validMatches, tournament],
  );
  const [liveMatches, setLiveMatches] = useState(compute);
  // Jede Engine-Änderung berechnet die Ansicht neu (wie useEngineMatches).
  useEffect(() => context.engine.subscribe(() => { setLiveMatches(compute()); }), [context, compute]);
  const wiring = useEngineCommandWiring(tournament, context, liveMatches);
  // @SL-278: das Turnier der Leibchen-Karte: beide Teams in Blau, Spiel 12 noch nicht angepfiffen (die Karte hängt am Turnier, nicht an der Engine)
  const leibchenTurnier = useMemo(() => leibchenKarte === undefined ? undefined : {
    epoche: 1,
    tournament: {
      ...tournament,
      teams: [{ id: 'teama', name: 'FC Alpha', colors: { primary: '#1565C0' } }, { id: 'teamb', name: 'SV Beta', colors: { primary: '#1565C0' } }],
      matches: [...tournament.matches, { id: 'match-harness-2', ...looseVs('teama', 'teamb'), round: 1, field: 1, matchNumber: 12, matchStatus: 'scheduled', ...(leibchenKarte === 'zu' ? { kitDecision: 'none' } : {}) }],
    } as unknown as Tournament,
  }, [leibchenKarte, tournament]);
  const [zurueckBeiSpiel11, setZurueckBeiSpiel11] = useState(false);
  const match = liveMatches.get(HARNESS_MATCH_ID);
  if (!match) { return null; }
  const folgespielGezeigt = zeigeFolgespiel === true && !zurueckBeiSpiel11;
  // Spiel 12: ein anderes, noch nicht angepfiffenes Spiel desselben Felds ohne Engine-Kopie
  const spiel12 = { ...match, id: 'match-harness-2', number: 12, status: 'NOT_STARTED' as const, homeScore: 0, awayScore: 0, events: [], elapsedSeconds: 0 };
  const koFolgespiel = koFolgespielOf(HARNESS_MATCH_ID, liveMatches, context.engine, folgespiele ?? []);
  const rolle = kannSteuern ? 'steuerndesGeraet' as const : istLeitung === true ? null : 'helferOhneSteuerrecht' as const;
  const fortsetzbar = folgespielGezeigt ? fortsetzbaresSpielOf([{ id: HARNESS_MATCH_ID } as ScheduledMatch], liveMatches, context.engine, folgespiele ?? [], rolle) : null;
  return (
    <LiveCockpit
      {...STABLE_PROPS}
      kannSteuern={kannSteuern}
      istLeitung={istLeitung}
      onNichtAngetreten={onNichtAngetreten}
      onKorrigieren={onKorrigieren}
      onTastenuebersicht={onTastenuebersicht}
      endstandSteht={endstandSteht}
      folgespielAmFeld={folgespielAmFeld === true || koFolgespiel !== null}
      koFolgespielNummer={koFolgespiel?.nummer ?? undefined}
      currentMatch={folgespielGezeigt ? spiel12 : match}
      fortsetzbar={fortsetzbar}
      pruefungen={fortsetzenPruefungenOf([{ id: HARNESS_MATCH_ID, matchNumber: match.number }], context.engine)}
      leibchenTurnier={leibchenTurnier}
      onFortgesetzt={(id) => { setZurueckBeiSpiel11(true); onFortgesetzt?.(id); }}
      cockpitSettings={einstellungen ? { ...DEFAULT_MATCH_COCKPIT_SETTINGS, ...einstellungen } : undefined}
      onStart={(matchId) => { void wiring.handleStart(matchId); }}
      onFinish={wiring.handleFinish}
      onPause={(matchId) => { void wiring.handlePause(matchId); }}
      onResume={(matchId) => { void wiring.handleResume(matchId); }}
      onGoal={wiring.handleGoal}
      onCard={wiring.handleCard}
      onFoul={wiring.handleFoul}
      onTimePenalty={wiring.handleTimePenalty}
      onAdjustTime={zeitKorrektur ? () => undefined : undefined}
    />
  );
}

/** Baut die Engine im Hintergrund auf und zeigt dann das Cockpit mit einem noch nicht angepfiffenen Spiel. */
export function Harness({ senderFabrik = storeSender, gastKonto = false, turnier, einstellungen, zeitKorrektur = false, kannSteuern = true, istLeitung, onKorrigieren, onNichtAngetreten, onTastenuebersicht, endstandSteht = true, endstandOhneAngabe = false, folgespielAmFeld = false, zeigeFolgespiel = false, onFortgesetzt, leibchenKarte, folgespiele }: HarnessProps): ReactElement | null {
  const [context, setContext] = useState<MatchEngineContextValue | null>(null);
  useEffect(() => {
    let abgebrochen = false;
    void baueKontext(senderFabrik, gastKonto).then((c) => { if (!abgebrochen) { setContext(c); } });
    return () => { abgebrochen = true; };
  }, [senderFabrik, gastKonto]);
  if (!context) { return null; }
  return <MatchEngineContext.Provider value={context}><Cockpit context={context} turnier={turnier} einstellungen={einstellungen} zeitKorrektur={zeitKorrektur} kannSteuern={kannSteuern} istLeitung={istLeitung} onKorrigieren={onKorrigieren} onNichtAngetreten={onNichtAngetreten} onTastenuebersicht={onTastenuebersicht} endstandSteht={endstandOhneAngabe ? undefined : endstandSteht} folgespielAmFeld={folgespielAmFeld} zeigeFolgespiel={zeigeFolgespiel} onFortgesetzt={onFortgesetzt} leibchenKarte={leibchenKarte} folgespiele={folgespiele} /></MatchEngineContext.Provider>;
}

