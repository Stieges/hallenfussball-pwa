/**
 * useArbeitsplatzSpiel – das Spiel, das die Mitte des Arbeitsplatzes zeigt, nur LESEND (Plan „erste sichtbare Scheibe“ 4.2, E-7, E-8).
 *
 * Aus `useCockpitExecution` werden nur `liveMatches` und `getLiveMatchData` entnommen, die Handler (Tor, Pause, Abpfiff …) nicht
 * (@AB-066: keine Eintragstaste). Das Feld steht in der Adresse (`f`, @AB-030, @AB-035); fehlt es, gilt `useFeldBeimOeffnen` (@AB-036; sofort aus der lokalen Kopie, berichtigt vom Engine-Stand) und
 * wird einmal in die Adresse geschrieben (`replace`, kein Verlaufseintrag). Das Spiel des Felds bestimmt `useFieldMatchSelection`
 * (dieselbe Regel wie die heutige Ansicht); nach Abschluss oder Abbruch zeigt die Mitte das zuletzt beendete Spiel.
 * Nicht eingebunden: `useFieldControl`, `useLiveMatches`, die Befehls-Verdrahtung (Lint-Wächter, 4.2).
 */
import { useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Tournament } from '../../../types/tournament';
import { DEFAULT_MATCH_COCKPIT_SETTINGS } from '../../../types/tournament';
import type { GeneratedSchedule } from '../../../core/generators';
import { effectiveFieldCount } from '../../../core/view';
import { nextCandidateOf } from '../../../core/models/nextMatch';
import { useCockpitExecution } from '../../../hooks/useCockpitExecution';
import { useBreakpoint } from '../../../hooks/useBreakpoint';
import { useOnlineStatus } from '../../../hooks/useOnlineStatus';
import { useCockpitPhase, useSideOrder } from '../../../components/live-cockpit/hooks';
import { useCockpitStufe } from '../../../components/live-cockpit/hooks/useCockpitStufe';
import { useCockpitNotices } from '../../../components/live-cockpit/hooks/useCockpitNotices';
import { useEnginePhase } from '../../../components/live-cockpit/hooks/useEnginePhase';
import { kastenOderStandard } from '../../../components/live-cockpit/model/kastenOderStandard';
import type { ScoreboardAreaProps } from '../../../components/live-cockpit/areas/ScoreboardArea';
import { buildSideContext } from '../../../components/schedule/matchSides';
import { useFeldStaende } from './useFeldStaende';
import type { FeldStand } from '../model/feldStaende';
import { useFieldMatchSelection } from '../../tournament-management/hooks/useFieldMatchSelection';
import { useEngineMatchInit } from '../../tournament-management/hooks/useEngineMatchInit';
import { useCockpitLeerGrund } from '../../tournament-management/hooks/useCockpitLeerGrund';
import { toCockpitBoxes, toCockpitSpielzeit } from '../../tournament-management/model/toCockpitBoxes';
import { useEngineOutboxSummary } from '../../match-engine/useEngineOutboxSummary';
import { useRedCardSuspensions } from '../../../hooks/useRedCardSuspensions';
import { feldDesSpiels } from '../model/feldBeimOeffnen';
import { felderLage, felderMitLaufendemSpiel } from '../model/felderLage';
import { leerHinweis, type LeerHinweis } from '../model/leerHinweis';
import { letztesBeendetesSpiel } from '../model/letztesSpiel';
import { useZuletztGesehenesFeld } from './useZuletztGesehenesFeld';
import { useFeldBeimOeffnen } from './useFeldBeimOeffnen';

export type SpielAnsicht =
  /** Das Spiel wird geladen: keine Zahlen, nur Platzhalter (@AB-046). */
  | { art: 'laedt' }
  /** Die Tafel eines Spiels (läuft, steht an, beendet) oder „wartet auf Teams“. */
  | { art: 'tafel'; tafel: ScoreboardAreaProps }
  /** Auf dem Feld steht kein Spiel (mehr): der Hinweis nennt den Grund und den Weg (@AB-045, @AB-070 bis @AB-073). */
  | { art: 'leer'; hinweis: LeerHinweis }
  /** Abgeschlossen oder abgebrochen und kein Spiel gespielt. */
  | { art: 'nichtGespielt' }
  /** Das Spiel lässt sich auf diesem Gerät nicht zeigen (Ergebnis auf anderem Weg eingetragen, ausgefallen). */
  | { art: 'nichtLeitbar'; grund: 'resultEntered' | 'skipped' | 'other' }
  /** Das Vorbereiten des Spiels ist gescheitert; `erneut` versucht es noch einmal (nur Lesen). */
  | { art: 'vorbereitungFehlt'; erneut: () => void };

export interface ArbeitsplatzSpielEingabe {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  /** Abgeschlossen oder abgebrochen: die Mitte zeigt das zuletzt beendete Spiel. */
  geschlossen: boolean;
  /** Nur einem Feld zugeteilt (@AB-073); in PR-A kommt dieser Weg nicht vor (Helfer werden umgeleitet). */
  nurEigenesFeld?: boolean;
}

export interface ArbeitsplatzSpiel {
  feld: number;
  anzahlFelder: number;
  /** Stand und Restzeit je Feld für den Feld-Umschalter (@AB-034). */
  feldStaende: FeldStand[];
  ansicht: SpielAnsicht;
  /** Wechsel zu einem anderen Feld (nur die Adresse, `replace`: kein Verlaufseintrag, @AB-057). */
  wechsleFeld: (feld: number) => void;
}

const FELD = 'f';

export function useArbeitsplatzSpiel({ tournament, schedule, geschlossen, nurEigenesFeld = false }: ArbeitsplatzSpielEingabe): ArbeitsplatzSpiel {
  const { t } = useTranslation('tournament');
  const { isOnline } = useOnlineStatus();
  // Nur die Lese-Felder; die Handler bleiben ungenutzt (@AB-066)
  const { liveMatches, getLiveMatchData, engineBereit } = useCockpitExecution(tournament);
  const [, setParams] = useSearchParams();
  const anzahlFelder = Math.max(1, tournament.numberOfFields);
  const liveStatus = useCallback((id: string) => liveMatches.get(id)?.status, [liveMatches]);
  const lage = useMemo(() => felderLage(tournament.matches, anzahlFelder, liveStatus), [tournament.matches, anzahlFelder, liveStatus]);
  const cockpitEinstellungen = { ...DEFAULT_MATCH_COCKPIT_SETTINGS, ...tournament.matchCockpitSettings };
  const feldStaende = useFeldStaende(lage, liveMatches, { uhrArt: cockpitEinstellungen.clockMode, schlussphaseMinuten: cockpitEinstellungen.finalPhaseMinutes });
  const gedaechtnis = useZuletztGesehenesFeld(tournament.id);

  // Feld beim Öffnen (@AB-036): Adresse, sonst laufendes Spiel (bei mehreren das zuletzt gesehene Feld), sonst Feld 1; festgeschrieben (in die Adresse), wenn der Engine-Stand da ist
  const { gewaehlt, festgelegt: feldFestgelegt } = useFeldBeimOeffnen({
    anzahlFelder, felderMitLaufendemSpiel: felderMitLaufendemSpiel(lage), zuletztGesehen: gedaechtnis.lies(), engineBereit,
  });
  // vorläufiges Feld aus der lokalen Kopie in die Spielauswahl (Feldname und Spiel passen zusammen), bis `f` in der Adresse steht
  const auswahl = useFieldMatchSelection({ numberOfFields: anzahlFelder, schedule, liveMatches, tournamentMatches: tournament.matches, feldVorlaeufig: gewaehlt });
  const feld = auswahl.feld;
  const { merke } = gedaechtnis;
  useEffect(() => { if (feldFestgelegt) { merke(auswahl.feld); } }, [feldFestgelegt, auswahl.feld, merke]);

  // Nach Abschluss oder Abbruch: das zuletzt beendete Spiel; sonst das Spiel des Felds
  const letztes = useMemo(() => (geschlossen ? letztesBeendetesSpiel(schedule.allMatches, tournament.matches) : undefined), [geschlossen, schedule.allMatches, tournament.matches]);
  const anzeigeSpiel = geschlossen ? letztes : auswahl.currentMatchData;
  const init = useEngineMatchInit({ currentMatchData: anzeigeSpiel, liveMatches, getLiveMatchData });
  const currentMatch = useMemo(() => (anzeigeSpiel ? liveMatches.get(anzeigeSpiel.id) ?? null : null), [anzeigeSpiel, liveMatches]);

  const sides = useMemo(() => buildSideContext({ teams: tournament.teams, groups: tournament.groups, matches: schedule.allMatches }), [tournament.teams, tournament.groups, schedule.allMatches]);
  const { leer } = useCockpitLeerGrund({
    tournament, allMatches: schedule.allMatches, currentMatchData: anzeigeSpiel, awaitingTeams: init.awaitingTeams, isOnline, sides,
    selectedFieldNumber: feld, upcomingMatches: [], onLoadNextMatch: () => undefined,
  });
  const sperrHinweise = useRedCardSuspensions(tournament, anzeigeSpiel?.id ?? '');

  const view = useEnginePhase(currentMatch?.id ?? '');
  const wartet = leer?.art === 'wartetAufHerkunft' ? leer : null;
  const phase = useCockpitPhase(currentMatch, view, currentMatch ? null : wartet);
  const order = useSideOrder(currentMatch);
  const notices = useCockpitNotices(currentMatch?.id);
  const outbox = useEngineOutboxSummary(tournament.id);
  const { isMobile, isTablet, isDesktop } = useBreakpoint();
  const stufe = useCockpitStufe();
  const kasten = useMemo(() => kastenOderStandard(toCockpitBoxes(tournament, anzeigeSpiel?.id)), [tournament, anzeigeSpiel?.id]);
  const spielzeit = useMemo(() => toCockpitSpielzeit(tournament, anzeigeSpiel?.id), [tournament, anzeigeSpiel?.id]);

  const wechsleFeld = useCallback((neu: number) => {
    setParams((alt) => { const n = new URLSearchParams(alt); n.set(FELD, String(neu)); n.delete('matchId'); return n; }, { replace: true });
  }, [setParams]);

  const tafel: ScoreboardAreaProps = {
    match: currentMatch, phase, view, settings: cockpitEinstellungen,
    order: { links: order.links, rechts: order.rechts }, size: isMobile ? 'compact' : isTablet ? 'regular' : 'wide', stufe: isDesktop ? stufe : undefined,
    kasten, notices, eintraegeWarten: outbox.pendingCount,
    // @SL-243: bei einem Feld nennt die Tafel kein Feld
    fieldName: effectiveFieldCount(tournament) > 1 ? t('management.field', { number: feldDesSpiels(anzeigeSpiel, feld) }) : undefined,
    tournamentName: tournament.title, leer: currentMatch ? null : wartet, sperrHinweise, spielzeit,
  };

  // @AB-071 Zeile 2, @ZM-180: Die Engine-Kopie eines laut Gerät beendeten Spiels ist vor dem Nachholen leer (NOT_STARTED): keine Tafel vor Anpfiff, nur „lädt“
  const leereKopieEinesBeendeten = currentMatch?.status === 'NOT_STARTED' && anzeigeSpiel !== undefined
    && tournament.matches.some((m) => m.id === anzeigeSpiel.id && nextCandidateOf(m).matchStatus === 'finished');

  let ansicht: SpielAnsicht;
  if (init.notOnEngineReason !== null) {
    ansicht = { art: 'nichtLeitbar', grund: init.notOnEngineReason };
  } else if (init.engineReadyError) {
    ansicht = { art: 'vorbereitungFehlt', erneut: init.handleRetryEngineReady };
  } else if (wartet !== null && init.awaitingTeams) {
    ansicht = { art: 'tafel', tafel };
  } else if (anzeigeSpiel === undefined) {
    ansicht = geschlossen ? { art: 'nichtGespielt' } : { art: 'leer', hinweis: leerHinweis({ feld, felder: lage, nurEigenesFeld }) };
  } else if (init.isInitializingMatch || currentMatch === null || view === null || leereKopieEinesBeendeten) {
    ansicht = { art: 'laedt' };
  } else {
    ansicht = { art: 'tafel', tafel };
  }

  return { feld, anzahlFelder, feldStaende, wechsleFeld, ansicht };
}
