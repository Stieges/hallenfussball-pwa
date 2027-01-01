/**
 * LiveCockpit - Live Match Control Interface
 *
 * A touch-optimized interface for tournament directors to manage live matches.
 * Features: Timer, Score Control, Event Tracking, Fouls, Cards, Substitutions.
 *
 * Hülle (Scheibe 1): bindet Bereichs-Hooks an Bereiche. Befehle und Effekte stehen in
 * `hooks/useCockpitCommands.ts`, Darstellung in `areas/`, Stile in `LiveCockpitShell.module.css`.
 *
 * Layout (`data-layout`, die eine Quelle für Leiste und Anordnung): `breit` ab 1024 px (Spalten + Ereignis-Sidebar),
 * darunter `daumen` (gestapelt, Ereignisse über den Leisten-Knopf). Die Daumenleiste steht unten (Aufgabe 3.6).
 */

import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useBreakpoint, useMatchTimerExtended, useMatchSound } from '../../hooks';
import { breakpointValues } from '../../design-tokens';
import { useFoulZaehler } from './hooks/useFoulZaehler';
import { SyncStatusIndicator } from '../../features/collaboration';
import { useRejectedOutboxDialog } from '../../features/collaboration/outbox/useRejectedOutboxDialog';
import { getEffectiveScore } from '../../utils/matchScore';
import type { SperrHinweis } from '../../core/match';
import type { LiveCockpitProps } from './types';
import { DEFAULT_MATCH_COCKPIT_SETTINGS } from '../../types/tournament';
import { ScoreboardArea } from './areas/ScoreboardArea';
import { LegacyPlayArea } from './areas/LegacyPlayArea';
import { Rollbar } from './areas/Rollbar';
import { uhrInQuittung as uhrInQuittungWenn } from './model/uhrInQuittung';
import { spielzeitKlein as spielzeitKleinWenn } from './model/spielzeitKlein';
import { CockpitOverlays } from './areas/CockpitOverlays';
import { ThumbBarArea } from './areas/ThumbBarArea';
import { LeerLeiste } from './areas/LeerLeiste';
import { NextMatchArea } from './areas/NextMatchArea';
import { restzeitSpielMs } from './model/restzeit';
import { mehrPunkteGrundgeruest } from './model/mehrPunkte';
import shell from './LiveCockpitShell.module.css';
import { useCockpitPhase, useSideOrder } from './hooks';
import { useCockpitStufe } from './hooks/useCockpitStufe';
import { useEntryFlows } from './hooks/useEntryFlows';
import { useEntryCommands } from './hooks/useEntryCommands';
import { useFreshEntryCommands } from './hooks/useFreshEntryCommands';
import { useSpielzeitJetzt } from './hooks/useSpielzeitJetzt';
import { useEnginePhase } from './hooks/useEnginePhase';
import { legacyPhaseViewOf } from './model/legacyPhaseView';
import { useTafelAbzeichen } from './hooks/useTafelAbzeichen';
import { useCockpitNotices } from './hooks/useCockpitNotices';
import { useCockpitCommands } from './hooks/useCockpitCommands';
import { useCockpitTasten } from './hooks/useCockpitTasten';
import { useTastenkuerzelAn } from './hooks/useTastenkuerzelAn';
import { useTeamColumns } from './hooks/useTeamColumns';
import { useZusammenfassung } from './hooks/useZusammenfassung';
import { toStrafenModel, KEINE_STRAFEN } from './model/toStrafenModel';
import { usePenaltyExpiryNotice } from './hooks/usePenaltyExpiryNotice';
import { alsUebersetzer } from './model/alsUebersetzer';
import { kastenOderStandard } from './model/kastenOderStandard';
import { hatSchonGelb as hatSchonGelbIn } from './model/secondYellow';
import { useLeibchenBereich } from './hooks/useLeibchenBereich';
import { useCockpitTon } from './hooks/useCockpitTon';
import { useCockpitUebergabe } from './hooks/useCockpitUebergabe';
import { CockpitKopfStreifen } from './areas/CockpitKopfStreifen';
import { HaengendesSpielZeile } from './areas/HaengendesSpielZeile';
import { strafstossFlaecheFuer } from './areas/strafstossFlaecheFuer';
import { FortsetzenZeileArea } from './areas/FortsetzenZeileArea';
import { FortsetzenPruefungArea } from './areas/FortsetzenPruefungArea';
import { wartetAufPruefung } from './model/fortsetzenPruefungen';
const NO_SPERREN: readonly SperrHinweis[] = [];
const NO_TEAMS = { home: { id: '', name: '' }, away: { id: '', name: '' } };
export const LiveCockpit: React.FC<LiveCockpitProps> = (props) => {
  const { fieldName, showField = true, tournamentName, tournamentId, cockpitSettings: cockpitSettingsProp, kannSteuern, istLeitung = false, currentMatch, upcomingMatches, leer = null } = props;
  const { t } = useTranslation('cockpit');

  // Ausgang, Übergabe bei entzogenem Recht, verworfene Klärungseinträge (W1, B-50)
  const { outboxStatus, handleOutboxReload, uebergabe, zugriffEntzogen, matchMitVerlauf } = useCockpitUebergabe(props);
  // Einstellungen mit Vorgaben, Ton für das Ende, Gerätetyp
  const cockpitSettings = useMemo(() => ({ ...DEFAULT_MATCH_COCKPIT_SETTINGS, ...cockpitSettingsProp }), [cockpitSettingsProp]);
  // Ton an/aus und Lautstärke gelten je Gerät (@HT-009); die Tonwahl bleibt Sache des Turniers, ohne Tonwahl kein Ton
  const geraetTon = useCockpitTon();
  const tonAn = geraetTon.an && cockpitSettings.soundId !== null;
  const vibrationAn = cockpitSettings.hapticEnabled && geraetTon.vibration; // Vorbelegung des Turniers UND Gerät (@W2A-038)
  const sound = useMatchSound(cockpitSettings.soundId, geraetTon.lautstaerke, tonAn, tournamentId);
  const { isMobile, isTablet, width } = useBreakpoint();
  const layout = width >= breakpointValues.desktop ? 'breit' : 'daumen';
  const stufe = useCockpitStufe();
  // Seiten tauschen: nur die Anzeige dieses Geräts (@SL-065)
  const sides = useSideOrder(currentMatch);
  const notices = useCockpitNotices(currentMatch?.id); // Meldezeile statt Toast (Spec § 7); endet mit dem Spielwechsel (@SL-192)
  // I4 (W1, Nachtrag Fixrunde 1): Ablehnungen (D-C1) auch für Helfer im Cockpit sichtbar.
  const rejectedOutbox = useRejectedOutboxDialog(tournamentId, notices.fehler);

  // BUG-004 FIX: Echtzeit-Uhr; hier nur noch für das Zeit-Blatt (die Tafel liest `PhaseView`, das Ende von selbst `useAutoSectionEnd`)
  const { elapsedSeconds } = useMatchTimerExtended(
    currentMatch?.timerStartTime ?? null,
    currentMatch?.timerElapsedSeconds ?? 0,
    currentMatch?.status ?? 'NOT_STARTED',
    currentMatch?.durationSeconds ?? 900, // Default 15 min if missing
    cockpitSettings.timerDirection,
    cockpitSettings.nettoWarningSeconds,
  );

  // Zustand der Tafel: Engine-Ansicht, ohne Engine-Kopie die Zeit aus dem `LiveMatch`
  const engineView = useEnginePhase(currentMatch?.id ?? '');
  const view = useMemo(
    () => engineView ?? (currentMatch ? legacyPhaseViewOf(currentMatch, elapsedSeconds) : null),
    [engineView, currentMatch, elapsedSeconds],
  );
  const phase = useCockpitPhase(currentMatch, view, currentMatch ? null : leer);
  // @SL-099 (C-COCKPIT-FOULS-NICHT-JE-HALBZEIT): Zähler gegen die Grenze je Halbzeit, Gesamtzahl nur in der Zusammenfassung; Meldung ab `foulLimit`
  const fouls = useFoulZaehler(currentMatch, view, cockpitSettings.foulLimit, (teamName, count) => { notices.melde(2, t('meldung.foulGrenze', { teamName, count })); });
  // @FU-112/@FU-115: im Spielplan beendet -- „von <Name>“ liefert der Aufrufer (nur, wenn es jemand anderes war)
  const eingetragenVon = view?.eingetragenImSpielplan ? props.eintragAutor?.(view.eingetragenImSpielplan) ?? null : null;
  // Eintrags-Abläufe (Aufgabe 3.4): Tor zählt mit dem ersten Tipp, Nummer als Nachtrag an dieselbe Ereignis-ID
  const tx = useMemo(() => alsUebersetzer(t), [t]);
  // Abzeichen Ton (nur im angepfiffenen Spiel) und Bildschirm wach ab dem Anpfiff (@SL-059, @SL-122)
  const { tonHinweis, wachhaltenHinweis } = useTafelAbzeichen({
    zustand: phase.zustand, matchId: currentMatch?.id, wachhalten: cockpitSettings.wakeLockEnabled, t: tx, melde: notices.melde, quittungMitFolgespiel: (view?.quittungRestMs ?? 0) > 0 && view?.status !== 'skipped' && upcomingMatches.length > 0,
    ton: { an: tonAn, freigegeben: sound.isActivated, aktiviere: () => { void sound.activate(); } },
  });
  const teams = useMemo(() => (currentMatch ? { home: currentMatch.homeTeam, away: currentMatch.awayTeam } : null), [currentMatch]);
  const frisch = useFreshEntryCommands({
    tournamentId, matchId: currentMatch?.id, teamAId: currentMatch?.homeTeam.id ?? '', teamBId: currentMatch?.awayTeam.id ?? '', melde: notices.melde, t: tx,
  });
  const matchEvents = currentMatch?.events;
  const hatSchonGelb = useCallback((teamId: string, nummer: number): boolean => hatSchonGelbIn(matchEvents ?? [], teamId, nummer), [matchEvents]);
  const flows = useEntryFlows({
    matchId: currentMatch?.id, teams: teams ?? NO_TEAMS, commands: useEntryCommands(props, frisch), spielzeitJetzt: useSpielzeitJetzt(currentMatch?.id),
    zustand: phase.zustand, melde: notices.melde, t: tx, hatSchonGelb,
  });

  // Kästen wie am Hallenmonitor (@SL-176): vor dem Anpfiff die echten Trikotfarben bzw. die bestätigte Weste (@ZM-195, @ZM-200)
  const kasten = useMemo(() => kastenOderStandard(props.kasten), [props.kasten]);
  // Leibchen: Karte über der Daumenleiste (@SL-206, Lage B), Nachtragen unter „Mehr“ (@SL-150), Hinweis in der Tafel
  const leibchen = useLeibchenBereich({
    turnier: props.leibchenTurnier, matchId: currentMatch?.id, zustand: phase.zustand, melde: notices.melde, kannSteuern, onUebernehmen: props.steuerung?.onUebernehmen,
  });
  const cmd = useCockpitCommands({
    props, settings: cockpitSettings, tonAn, vibrationAn, sound, flows, sides, melde: notices.melde, engineView, view,
  });
  // Tastenkürzel (@SL-153): nur am Laptop mit Steuerrecht und eingeschaltetem Schalter; `?` auch ohne Steuerrecht
  const [tastenAn] = useTastenkuerzelAn();
  const tastenAktiv = tastenAn && layout === 'breit' && kannSteuern;
  useCockpitTasten({
    aktiv: tastenAktiv, uebersichtAktiv: tastenAn && layout === 'breit', phase, kannSteuern, sides: { links: sides.links, rechts: sides.rechts },
    flows, controls: cmd.controls, onUebersicht: props.onTastenuebersicht,
  });
  const anzeigeOrdnung = useMemo(() => ({ links: sides.links, rechts: sides.rechts }), [sides.links, sides.rechts]);
  const spalten = useTeamColumns({
    match: currentMatch, view, phase, settings: cockpitSettings, kannSteuern, fouls: fouls.halbzeit,
    sperrHinweise: props.sperrHinweise ?? NO_SPERREN, order: anzeigeOrdnung, handlers: cmd.teamHandlers, kasten, tasten: tastenAktiv,
  });
  // Nach dem Abpfiff statt der Tastenblöcke die Zusammenfassung (@SL-048); sie liest nur die Einträge des Spiels, nach dem Neuladen steht sie wieder da (@SL-115)
  const zusammenfassung = useZusammenfassung(currentMatch, phase.zustand, fouls.gesamt, anzeigeOrdnung, kasten);
  usePenaltyExpiryNotice(currentMatch?.id, view, teams, notices.melde, tx);
  // Laufende Zeitstrafen als Karten am Laptop (@SL-186): Dauer und Beginn kommen aus der Engine-Ansicht
  const strafen = useMemo(() => (currentMatch ? toStrafenModel(view?.penalties, currentMatch, kasten) : KEINE_STRAFEN), [currentMatch, view, kasten]);

  // Zeile „Nächstes“: am Handy in der Tafel (Platz der Meldezeile, kein eigener Streifen), sonst unter der Tafel (@SL-155)
  const naechstesSpiel = upcomingMatches.length > 0 ? upcomingMatches[0] : null;
  const naechstesZeile = <NextMatchArea naechstes={naechstesSpiel} phase={phase} restSpielMs={view ? restzeitSpielMs(view) : null} layout={layout} aufTafel={isMobile} />;
  // Tafel: mit Spiel und ohne (wartet auf Teams, kein Spiel mehr). Die Verbindungsanzeige steht bis zum schmalen Kopf (3.8) darin.
  const tafel = (
    <ScoreboardArea
      match={currentMatch}
      phase={phase}
      view={view}
      settings={cockpitSettings}
      order={{ links: sides.links, rechts: sides.rechts }}
      kasten={kasten}
      size={isMobile ? 'compact' : isTablet ? 'regular' : 'wide'}
      stufe={layout === 'breit' ? stufe : undefined}
      notices={notices}
      eintraegeWarten={rejectedOutbox.pendingCount}
      tonHinweis={tonHinweis}
      wachhaltenHinweis={wachhaltenHinweis}
      fieldName={showField ? fieldName : undefined}
      tournamentName={tournamentName}
      leer={leer}
      mindestpause={props.mindestpause}
      sperrHinweise={props.sperrHinweise}
      uebernahmeVon={props.uebernahmeVon}
      eingetragenVon={eingetragenVon}
      naechstes={isMobile ? naechstesZeile : null} uhrInQuittung={uhrInQuittungWenn({ isMobile, phase })}
      spielzeitKlein={spielzeitKleinWenn({ isMobile, phase })}
      farbKonflikt={leibchen.farbKonflikt} spielzeit={props.spielzeit}
      naechstesNamen={naechstesSpiel ? [naechstesSpiel.homeTeam.name, naechstesSpiel.awayTeam.name] : undefined}
      // A4 (C-SYNC): rendert selbst nichts außerhalb des Cloud-Modus. I4 (W1, Nachtrag
      // Fixrunde 1): rejectedCount/reviewCount aus dem echten Sender (useEngineOutboxSummary).
      sync={<SyncStatusIndicator tournamentId={tournamentId} compact rejectedCount={rejectedOutbox.rejectedCount} reviewCount={rejectedOutbox.reviewCount} onShowRejected={rejectedOutbox.show} enginePendingCount={rejectedOutbox.pendingCount} />}
    />
  );

  if (zugriffEntzogen) {
    return <div className={shell.empty} data-testid="cockpit-zugriff-entzogen"><p className={shell.emptyText}>{t('leiste.keinZugriff', { count: zugriffEntzogen.uebergebeneEintraege })}</p></div>;
  }
  if (!currentMatch) {
    if (leer) {
      return (
        <div className={shell.container} data-layout={layout} data-stufe={layout === 'breit' ? stufe : undefined} data-testid="live-cockpit">
          <Rollbar als="main" className={isMobile ? `${shell.content} ${shell.contentMobile}` : shell.content}>{tafel}</Rollbar>
          {leer.art === 'wartetAufHerkunft' && (
            <LeerLeiste
              phase={phase} layout={layout} kannSteuern={kannSteuern} istLeitung={istLeitung} fieldName={fieldName}
              steuerung={props.steuerung} cmd={cmd} settings={cockpitSettings} tournamentId={tournamentId}
            />
          )}
        </div>
      );
    }
    return (
      <div className={shell.empty}>
        <p className={shell.emptyText}>{t('leer.keinSpielGewaehlt')}</p>
      </div>
    );
  }

  const match = matchMitVerlauf ?? currentMatch;
  if (!spalten) { return null; } // nie: ohne Spiel (spalten === null) kehrt die Hülle oben zurück
  // Task R2: `kannSteuern` kommt aus einer echten Berechtigungsprüfung (ManagementTab, `useCan('writeMatchData')`), das
  // beendete Spiel ist die bestehende "Spiel ist vorbei"-Sperre. Beide führen zu "keine Bedienung", aber nur das
  // fehlende Recht zeigt das Berechtigungs-Banner.
  const readOnly = !kannSteuern;
  const isLocked = readOnly || match.status === 'FINISHED';
  const effectiveScore = getEffectiveScore(match);
  const wartet = wartetAufPruefung(props.pruefungen, match.id); // @SL-147: kein „Korrigieren“, kein Stift
  // Die offene Leibchen-Wahl am Handy blendet den Bereich mit Tafel und Hinweisen aus (`LiveCockpitShell.module.css`, `display: none`)
  const wahlVerdeckt = leibchen.wahlOffen && isMobile;

  return (
    <div className={shell.container} data-layout={layout} data-stufe={layout === 'breit' ? stufe : undefined} data-testid="live-cockpit" data-leibchen-offen={wahlVerdeckt ? 'true' : undefined}>
      <Rollbar als="main" className={isMobile ? `${shell.content} ${shell.contentMobile}` : shell.content}>
        <LegacyPlayArea
          karte={layout === 'breit' ? leibchen.karte : null}
          kopf={(
            <>
              {/* @SL-264: das ältere, noch offene Spiel steht als Zeile über der Karte; sie sperrt nichts. @SL-269: nach „Nächstes Spiel“ bleibt „Spiel fortsetzen“ als Zeile */}
              {!wahlVerdeckt && <HaengendesSpielZeile spiele={props.haengendeSpiele ?? []} onPruefen={(id) => { props.onPruefeHaengendes?.(id); }} rueckweg={props.rueckwegZumLaufenden} />}
              {/* @SL-278: steht die Leibchen-Karte unter der Tafel (unter 1024 px), weicht die Zeile bei offener Karte; neben der Tafel (breit) bleibt sie stehen. Die Frist läuft weiter (Engine, nicht Anzeige) */}
              {!wahlVerdeckt && (layout === 'breit' || !leibchen.karteOffen) && <FortsetzenZeileArea fortsetzbar={props.fortsetzbar} gezeigteId={match.id} tournamentId={tournamentId} melde={notices.melde} onFortgesetzt={props.onFortgesetzt} />}
              <FortsetzenPruefungArea pruefungen={props.pruefungen} verdeckt={wahlVerdeckt} melde={notices.melde} gezeigteId={match.id} onFortgesetzt={props.onFortgesetzt} istLeitung={istLeitung} wiederOeffnen={cmd.controls.onWiederOeffnen !== undefined} />
              {tafel}
              <CockpitKopfStreifen
                tournamentId={tournamentId} matchId={match.id} schiriTeam={match.refereeTeamName} feldId={match.fieldId} zustand={phase.zustand} verdeckt={wahlVerdeckt} readOnly={readOnly} fremdGesteuert={Boolean(props.steuerung)}
                outboxStatus={outboxStatus} onOutboxReload={handleOutboxReload} nurZusehen={uebergabe?.art === 'zusehen' ? uebergabe.count : null}
              />
            </>
          )}
          match={match}
          naechstes={isMobile ? null : naechstesZeile}
          isMobile={isMobile}
          isDesktop={layout === 'breit'}
          zustand={phase.zustand}
          strafstossForm={props.strafstossForm ?? strafstossFlaecheFuer({ props, match, shootout: view?.shootout ?? null, kannSteuern, onUndo: cmd.controls.onUndo, tasten: tastenAktiv })} // @SL-103
          columns={spalten}
          zusammenfassung={zusammenfassung}
          sidebar={{ strafen, onEventEdit: wartet ? undefined : cmd.onSidebarEventEdit }}
        />
      </Rollbar>
      <ThumbBarArea
        phase={phase}
        layout={layout}
        kannSteuern={kannSteuern}
        istLeitung={istLeitung}
        abgeschlossen={props.abgeschlossen}
        fieldName={fieldName}
        steuerung={props.steuerung}
        controls={cmd.controls}
        tastenAn={tastenAktiv}
        karte={layout === 'breit' ? null : leibchen.karte}
        koFolgespielNummer={props.koFolgespielNummer ?? undefined} folgespielAmFeld={props.folgespielAmFeld}
        fortsetzenRestS={Math.ceil((view?.quittungRestMs ?? 0) / 1000)}
        onWeiterNaechstes={() => { props.onLoadNextMatch(match.fieldId); }}
        onKorrigieren={props.onKorrigieren && !wartet ? () => { props.onKorrigieren?.(match.id); } : undefined}
        onChooseTiebreak={props.onChooseTiebreak ? (wahl) => { props.onChooseTiebreak?.(match.id, wahl); } : undefined}
      />

      <CockpitOverlays
        match={match}
        tournamentId={tournamentId}
        readOnly={readOnly}
        bearbeitenGesperrt={wartet}
        isLocked={isLocked}
        settings={cockpitSettings}
        effectiveScore={effectiveScore}
        dialogs={cmd.dialogs}
        editingEvent={cmd.editingEvent}
        editing={cmd.editing}
        handlers={cmd.overlayHandlers}
        rejectedOutbox={rejectedOutbox}
        mehr={{
          punkte: mehrPunkteGrundgeruest(phase, { kannSteuern, istLeitung: istLeitung && props.onNichtAngetreten !== undefined, leibchenNachtragen: istLeitung }),
          aktionen: { ...cmd.mehrAktionen, nichtAngetreten: () => { props.onNichtAngetreten?.(match.id); }, ...leibchen.mehrAktion },
        }}
        entrySheets={{ flows, teams: teams ?? NO_TEAMS, ausloeserSeite: (seite) => (sides.links === seite ? 'links' : 'rechts'), kartenArten: cockpitSettings.enabledCards, t: tx }}
      />
      {leibchen.nachtragBlatt}
    </div>
  );
};

export default LiveCockpit;
