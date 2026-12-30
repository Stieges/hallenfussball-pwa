/**
 * useCockpitCommands – Befehls-Adapter und Effekte der Cockpit-Hülle (Aufgabe 1.3).
 *
 * Verbindet die `on…`-Rückrufe des Aufrufers mit den Bereichen: Tor-, Foul-, Karten- und Zeitstrafen-
 * Abläufe samt Meldungen, Zeit anpassen, Rückgängig, Uhr-Steuerung (`useClockControls`)
 * und die Entscheidung nach Gleichstand (`useTiebreakCommands`). Hier – nicht in `LiveCockpit.tsx` –
 * kommt jede weitere Befehls- und Effektlogik der Hülle hin, damit sie unter 300 Zeilen bleibt.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { useMatchSound } from '../../../hooks';
import { useEngineEventEditing } from '../../../hooks/useEngineEventEditing';
import type { ActivePenalty, EditableMatchEvent, MatchCockpitSettings } from '../../../types/tournament';
import type { CockpitDialogState, CockpitOverlayHandlers } from '../areas/CockpitOverlays';
import type { LegacyPlayAreaProps } from '../areas/LegacyPlayArea';
import type { MehrPunkt } from '../model/mehrPunkte';
import type { CockpitControls, Side } from '../model/cockpitTypes';
import type { PhaseView } from '../../../core/match/client/phaseView';
import type { LiveCockpitProps } from '../types';
import type { UseCockpitNoticesReturn } from './useCockpitNotices';
import { useClockControls } from './useClockControls';
import { useCockpitClock } from './useCockpitClock';
import type { UseEntryFlowsReturn } from './useEntryFlows';
import type { UseSideOrderReturn } from './useSideOrder';
import { useTiebreakCommands } from './useTiebreakCommands';
import { useFortsetzen } from './useFortsetzen';
import { useWiederOeffnen } from './useWiederOeffnen';
import { useUndoGuard } from './useUndoGuard';
import { korrekturUhrstaende } from '../model/zeitKorrektur';
import { restzeitSpielMs, restzeitText } from '../model/restzeit';

/** Die vier Tipps einer Team-Spalte, je Seite (Aufgabe 3.3). */
export interface TeamSideHandlers { onTor: () => void; onFoul: () => void; onZeitstrafe: () => void; onKarte: () => void }

export interface CockpitCommandsArgs {
  props: LiveCockpitProps;
  settings: MatchCockpitSettings;
  /** Cockpit-Ton dieses Geräts an (`useCockpitTon`, @HT-009): ersetzt das turnierweite `soundEnabled`. */
  tonAn: boolean;
  /** Vibration beim Abpfiff: Turnier-Vorbelegung UND Gerät (@W2A-038). */
  vibrationAn: boolean;
  sound: Pick<ReturnType<typeof useMatchSound>, 'play' | 'activate' | 'isActivated'>;
  flows: UseEntryFlowsReturn;
  sides: UseSideOrderReturn;
  /** Meldezeile (Stufe 3 = Bestätigung, Stufe 2 = Fehler). */
  melde: UseCockpitNoticesReturn['melde'];
  /** Engine-Ansicht des Spiels (`null` ohne Engine-Kopie): Grundlage für Abschnittsende von selbst und Wiederanpfiff. */
  engineView: PhaseView | null;
  /** Ansicht der Tafel (Engine oder Ersatz aus dem `LiveMatch`): daraus die Restzeit der Rückfrage beim Abpfiff. */
  view?: PhaseView | null;
}

export interface CockpitCommands {
  editing: ReturnType<typeof useEngineEventEditing>;
  editingEvent: EditableMatchEvent | null;
  activePenalties: ActivePenalty[];
  dialogs: CockpitDialogState;
  overlayHandlers: CockpitOverlayHandlers;
  teamHandlers: Record<Side, TeamSideHandlers>;
  controls: CockpitControls;
  /** Was jeder Punkt des Blatts „Mehr“ tut (ein Punkt ohne Aktion erscheint nicht, A-08c). */
  mehrAktionen: Partial<Record<MehrPunkt, () => void>>;
  onSidebarEventEdit?: LegacyPlayAreaProps['sidebar']['onEventEdit'];
}

export function useCockpitCommands({ props, settings, tonAn, vibrationAn, sound, flows, sides, melde, engineView, view }: CockpitCommandsArgs): CockpitCommands {
  const { t } = useTranslation('cockpit');
  const { currentMatch: match, onStart, onPause, onResume, onFinish, onGoal, onAdjustTime, onUpdateSettings } = props;
  const readOnly = !props.kannSteuern;
  // Bestätigungen sind Stufe 3, Fehler Stufe 2 (Spec § 7); `melde` ist stabil.
  const showSuccess = useCallback((message: string) => { melde(3, message); }, [melde]);
  const showInfo = showSuccess;
  const showError = useCallback((message: string) => { melde(2, message); }, [melde]);

  // @SL-068: ein Zurücksetzen durch die Turnierleitung meldet sich, WÄHREND das Cockpit offen ist. Beim Öffnen merkt sich der
  // Ref die vorhandene Kennung und meldet nichts (Gegenbeispiel: schon bekannte Zurücksetzung, auch nicht nach Neuzeichnen).
  const zuruecksetzung = props.letzteZuruecksetzung ?? null;
  const bekannteZuruecksetzung = useRef<string | null>(zuruecksetzung?.id ?? null);
  useEffect(() => {
    if (zuruecksetzung === null || zuruecksetzung.id === bekannteZuruecksetzung.current) { return; }
    bekannteZuruecksetzung.current = zuruecksetzung.id;
    melde(3, t('meldung.zurueckgesetzt', { nummer: zuruecksetzung.spielNummer }));
  }, [zuruecksetzung, melde, t]);

  const [showTimeAdjust, setShowTimeAdjust] = useState(false);
  const [showEventLog, setShowEventLog] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showMore, setShowMore] = useState(false);
  // Rückfrage nach „Abpfiff halten“: die Restzeit wird beim Öffnen festgehalten (die Frage gilt für diesen Moment, @SL-010)
  const [finishFrage, setFinishFrage] = useState<{ restText: string } | null>(null);
  // Blätter schließen, wenn das Spiel wechselt (die Eintrags-Auswahl schließt `useEntryFlows` selbst; nur an der
  // Spiel-ID, nicht an `events`, C1/RC13: `LiveCockpit.dialogReset.test.tsx`).
  const matchId = match?.id;
  useEffect(() => {
    setShowTimeAdjust(false);
    setShowEventLog(false);
    setShowSettings(false);
    setShowMore(false);
    setFinishFrage(null);
  }, [matchId]);

  // C3b-1: Minus/Rückgängig/Löschen/Bearbeiten (Engine-Spiele: RETRACT/AMEND).
  const editing = useEngineEventEditing({
    tournamentId: props.tournamentId,
    match,
    readOnly,
    legacy: { onGoal, onUndoLastEvent: props.onUndoLastEvent, onUpdateEvent: props.onUpdateEvent, onDeleteEvent: props.onDeleteEvent },
    notify: { success: showSuccess, error: showError },
  });
  const tiebreak = useTiebreakCommands(match, props);
  // Eine 1-Sekunden-Sperre für Knopf und Tastenkürzel (@SL-108): Knopf „Rückgängig“ und danach Strg+Z binnen 1 s nehmen nur einen Eintrag zurück
  const undo = editing.undo;
  const rueckgaengig = useUndoGuard(useCallback(async () => { await undo(); }, [undo]));

  // Zeitstrafen kommen aus der Engine-Ansicht (B-08a): Sie enden mit dem Abpfiff von selbst (@SL-097), kein lokaler Countdown mehr.
  const activePenalties = useMemo((): ActivePenalty[] => (engineView?.penalties ?? []).map((p) => ({
    eventId: p.id, teamId: p.teamId, ...(p.playerNumber !== undefined ? { playerNumber: p.playerNumber } : {}),
    remainingSeconds: Math.ceil(p.remainingMs / 1000), startedAt: new Date(0), endsAt: new Date(0),
  })), [engineView]);

  // Uhr: Abschnittsende und Abpfiff von selbst, Wiederanpfiff sowie Ton und Vibration (einzige Quelle) in `useCockpitClock`.
  const cockpitClock = useCockpitClock({
    tournamentId: props.tournamentId, match, readOnly, settings: { soundEnabled: tonAn, hapticEnabled: vibrationAn }, engineView, melde,
    playSound: useCallback(() => { void sound.play(); }, [sound]),
  });
  // LT-6 „Spiel fortsetzen“ (@SL-074, @SL-075): nur während der Endstand steht (nicht nach „Weiter“), mit Steuer, wenn die Engine es zulässt
  const fortsetzen = useFortsetzen({ matchId: match?.id ?? '', engineView, kannSteuern: !readOnly, endstandSteht: props.endstandSteht ?? false, folgespielAmFeld: props.folgespielAmFeld ?? false, reopen: cockpitClock.fortsetzen, melde, meldung: t('meldung.fortgesetztNachAbpfiff') });
  // @SL-075 Schlusssatz, @FU-133: das späte „Wieder öffnen“ der Turnierleitung, ohne Frist, mit Grund (Regel D)
  const wiederOeffnen = useWiederOeffnen({
    matchId: match?.id ?? '', engineView, kannSteuern: !readOnly, istLeitung: props.istLeitung ?? false, endstandSteht: props.endstandSteht ?? false,
    folgespielAmFeld: props.folgespielAmFeld ?? false, reopen: cockpitClock.fortsetzen, melde, meldung: t('meldung.wiederGeoeffnet'),
  });
  const clock = useClockControls({
    match, abschnittspause: cockpitClock.abschnittspause,
    // Der Tipp auf Anpfiff/Pause/Weiter gibt den Ton frei (Browser-Geste); ein schwebender Hinweis entfällt.
    sound: { aktiviere: () => { if (tonAn && !sound.isActivated) { void sound.activate(); } } },
    // @SL-290: die eine Stelle, durch die jeder Anpfiff geht; die Meldung kommt erst, wenn wirklich angepfiffen wird
    onStart: (id) => {
      const anpfeifen = (): void => { onStart(id); showSuccess(t('meldung.angepfiffen')); };
      if (props.vorAnpfiff) { props.vorAnpfiff(id, anpfeifen, cockpitClock.abgepfiffenVonHand); } else { anpfeifen(); }
    },
    onPause: (id) => { onPause(id); showInfo(t('meldung.pausiert')); },
    onResume: (id) => { onResume(id); showSuccess(t('meldung.fortgesetzt')); },
    onStartSection: cockpitClock.wiederanpfiff,
    onFinish: (id) => { const gesendet = onFinish(id); melde(3, t('meldung.abgepfiffen'), 'abgepfiffen'); return gesendet; },
    onFinished: cockpitClock.abgepfiffenVonHand,
  });

  // M-1 FIX: Das bearbeitete Ereignis wird aus den aktuellen Ereignissen abgeleitet (kein veralteter Stand).
  const editingEventId = flows.offen?.art === 'nummer' ? flows.offen.eventId ?? null : null;
  const editingEvent = useMemo((): EditableMatchEvent | null => {
    const event = editingEventId ? match?.events.find((e) => e.id === editingEventId) : undefined;
    return event ? { id: event.id, type: event.type, timestampSeconds: event.timestampSeconds, payload: event.payload } : null;
  }, [editingEventId, match?.events]);
  const handleEventEdit = useCallback((event: { id: string }) => {
    if (match?.events.some((e) => e.id === event.id)) { flows.oeffne({ art: 'nummer', seite: null, eventId: event.id }); }
  }, [match, flows]);

  // B-08d: die neue Spielzeit im Abschnitt geht als CLOCK_ADJUST über die Engine. Der Abschnittsbeginn auf der
  // Spieluhr (`limitClockMs - sectionLimitMs`) macht aus der Abschnittszeit den absoluten Uhrstand. Keine Meldung
  // bei Erfolg: die Liste der Einträge zeigt die Korrektur (Aufgabe 4.1); eine Ablehnung meldet die Engine.
  const korrigiereUhr = cockpitClock.korrigiereUhr;
  const handleTimeAdjust = useCallback((neuSekunden: number) => {
    if (!match || readOnly) { return; } // ohne Steuer keine Korrektur, auch nicht im Rennen zwischen Klick und Effekt (S3, @SL-018)
    // Ohne Engine-Ansicht (Ersatz-Ansicht aus dem LiveMatch) bleibt der bisherige Weg über `onAdjustTime`, mit Meldung.
    if (!engineView) {
      // Der Dialog meldet immer die gespielte Zeit, auch im Countdown (er rechnet die Restzeit selbst um, @SL-198)
      onAdjustTime?.(match.id, neuSekunden);
      const angezeigt = settings.timerDirection === 'countdown' ? match.durationSeconds - neuSekunden : neuSekunden; // Meldung in der Zählweise der Uhr
      showInfo(t('meldung.zeitGesetzt', { zeit: `${Math.floor(angezeigt / 60)}:${(angezeigt % 60).toString().padStart(2, '0')}` }));
      return;
    }
    const { clockMs, previousClockMs } = korrekturUhrstaende(engineView, neuSekunden);
    void korrigiereUhr(clockMs, previousClockMs);
  }, [match, readOnly, engineView, korrigiereUhr, onAdjustTime, settings.timerDirection, showInfo, t]);

  const sideHandlers = (side: Side): TeamSideHandlers => ({
    onTor: () => flows.tippeTor(side),
    onFoul: () => flows.tippeFoul(side),
    onZeitstrafe: () => flows.tippeZeitstrafe(side),
    onKarte: () => flows.tippeKarte(side),
  });

  // @SL-079: in der Halbzeitpause und nach dem Abpfiff gibt es keine Korrektur (nur laufend oder angehalten).
  // Ohne Engine-Ansicht (Ersatz-Ansicht aus dem LiveMatch) gilt der Status des Spiels.
  const zeitKorrekturMoeglich = engineView
    ? engineView.status === 'running' || engineView.status === 'paused'
    : match?.status === 'RUNNING' || match?.status === 'PAUSED';
  // K10: mit Engine-Ansicht geht die Korrektur als CLOCK_ADJUST über die Engine (B-08d), ohne dass der Aufrufer `onAdjustTime` liefert;
  // ohne Engine-Ansicht bleibt der Weg über `onAdjustTime` (A-08c: ohne Handler kein Punkt).
  const openTimeAdjust = zeitKorrekturMoeglich && (engineView || onAdjustTime) ? () => setShowTimeAdjust(true) : undefined;
  // Der Abpfiff von Hand gilt nur laufend oder angehalten; endet das Spiel von selbst, schließt die Rückfrage ohne Befehl (RL2).
  useEffect(() => { if (finishFrage && !zeitKorrekturMoeglich) { setFinishFrage(null); } }, [finishFrage, zeitKorrekturMoeglich]);
  // S3 (@SL-018): Verliert das Gerät die Steuer, schließen Rückfrage, Uhr-Dialog und „Mehr“ ohne Befehl; die Einstellungen bleiben (lesend).
  useEffect(() => {
    if (!readOnly) { return; }
    setFinishFrage(null);
    setShowTimeAdjust(false);
    setShowMore(false);
  }, [readOnly]);
  // Höchstens die Abschnittszeit: läuft die Zeit darüber hinaus, zeigt der Dialog dieselbe Zahl wie die Uhr (@SL-198)
  const zeitGrenzen = engineView
    ? {
      current: Math.floor(Math.min(engineView.sectionElapsedMs, engineView.sectionLimitMs) / 1000),
      min: Math.ceil(engineView.earliestAdjustMs / 1000),
      max: Math.floor(engineView.sectionLimitMs / 1000),
      minIsGoal: engineView.earliestAdjustIsGoal,
    }
    : match
      ? { current: match.timerElapsedSeconds ?? 0, min: 0, max: match.durationSeconds, minIsGoal: false }
      : null;
  const abpfiffAnsicht = view ?? engineView;
  const frageNachAbpfiff = () => { setFinishFrage({ restText: abpfiffAnsicht ? restzeitText(restzeitSpielMs(abpfiffAnsicht)) : '' }); };
  const switchSides = () => { sides.tausche(); showInfo(t('meldung.seitenGetauscht')); };
  const overlayHandlers: CockpitOverlayHandlers = {
    closeTimeAdjust: () => setShowTimeAdjust(false),
    confirmTimeAdjust: handleTimeAdjust,
    closeEntry: flows.schliesse,
    updateEvent: editing.update,
    deleteEvent: editing.remove,
    closeEventLog: () => setShowEventLog(false),
    // M-1 FIX: nur die Ereignis-ID merken, das Ereignis wird frisch nachgeschlagen
    editEventFromLog: (event) => { setShowEventLog(false); flows.oeffne({ art: 'nummer', seite: null, eventId: event.id }); },
    closeMore: () => setShowMore(false),
    finishConfirmed: () => { setFinishFrage(null); if (!readOnly) { clock.pfeifeAb(); } },
    finishDeclined: () => setFinishFrage(null),
    closeFortsetzen: fortsetzen.schliesse,
    confirmFortsetzen: fortsetzen.bestaetige,
    closeWiederOeffnen: wiederOeffnen.schliesse,
    confirmWiederOeffnen: wiederOeffnen.bestaetige,
    closeSettings: () => setShowSettings(false),
    changeSettings: (newSettings) => { if (onUpdateSettings) { onUpdateSettings(newSettings); } },
    testSound: () => { void sound.play(); },
    startOvertime: props.onStartOvertime ? tiebreak.startOvertime : undefined,
    startGoldenGoal: props.onStartGoldenGoal ? tiebreak.startGoldenGoal : undefined,
    startPenaltyShootout: props.onStartPenaltyShootout ? tiebreak.startPenaltyShootout : undefined,
    endAsDraw: props.onForceFinish ? tiebreak.endAsDraw : undefined,
    finishPenaltyShootout: tiebreak.finishPenaltyShootout,
    cancelPenaltyShootout: tiebreak.cancelPenaltyShootout,
  };

  return {
    editing,
    editingEvent,
    activePenalties,
    dialogs: {
      offen: flows.offen,
      showTimeAdjust, showEventLog, showSettings, showMore, zeit: zeitGrenzen, finishFrage,
      fortsetzen: fortsetzen.offen ? fortsetzen.grenzen : null,
      wiederOeffnen: wiederOeffnen.offen ? wiederOeffnen.grenzen : null,
      // Task R2 Fixrunde 2 (H1): unter readOnly gar nicht, und nur mit beiden Strafstoß-Handlern.
      showTiebreakerBanner: !props.onChooseTiebreak,
      showPenaltyShootout: tiebreak.showPenaltyDialog && !readOnly && !!props.onRecordPenaltyResult && !!props.onAbortPenaltyShootout,
    },
    overlayHandlers,
    teamHandlers: { home: sideHandlers('home'), away: sideHandlers('away') },
    controls: {
      onUndo: editing.undoVisible ? rueckgaengig : undefined,
      onStart: clock.starte,
      onPauseResume: clock.pauseOderWeiter,
      onEditTime: openTimeAdjust,
      onSwitchSides: switchSides,
      onFinish: frageNachAbpfiff,
      onFortsetzen: fortsetzen.moeglich ? fortsetzen.oeffne : undefined,
      onWiederOeffnen: wiederOeffnen.moeglich ? wiederOeffnen.oeffne : undefined,
      onSettings: () => setShowSettings(true),
      onEventLog: () => setShowEventLog(true),
      onMore: () => setShowMore(true),
      canUndo: editing.canUndo,
      undoPending: editing.undoPending,
      undoLabel: editing.undoLabel,
      undoHint: editing.undoHint,
    },
    mehrAktionen: { uhrKorrigieren: openTimeAdjust, seitenTauschen: switchSides, einstellungen: () => setShowSettings(true) },
    // Task R2 Fixrunde 2 (M2/Rule 1): Bearbeiten nur bei echter readOnly-Sperre ausgeblendet.
    onSidebarEventEdit: readOnly ? undefined : handleEventEdit,
  };
}
