/**
 * useFieldMatchSelection – Feld und Spiel im Live-Bereich (Plan LT-2, K4; aus `ManagementTab` ausgelagert).
 *
 * Das Feld steht in der Adresse (`?f=<n>`, URL-ROUTING.md, @OB-030 „Neu laden behält Auswahl“); ungültige Werte gelten als Feld 1.
 * Eine Spielauswahl gibt es nicht mehr (@SL-057): Das Cockpit zeigt das laufende oder das nächste Spiel des Felds; `waehleSpiel`
 * bleibt nur für „Weiter“, das Ende des Spiels und `?matchId=` aus dem Spielplan. `?matchId=` setzt auch das Feld.
 * Hängt ein älteres Spiel (angepfiffen, nicht beendet, auf dem Feld später ein anderes angepfiffen), zeigt das Cockpit das später angepfiffene Spiel, auch
 * beendet (@SL-276); das hängende steht als Zeile darüber (`haengende`, @SL-264). Läuft oder ruht sonst ein Spiel, bleibt das Cockpit dabei (@SL-275).
 * Nach dem Abpfiff bleibt das Spiel mit dem Endstand 30 Sekunden stehen, bis „Weiter“ kommt (@SL-152, @SL-162, B-10a, `useEndstandHalten`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { GeneratedSchedule, ScheduledMatch } from '../../../core/generators';
import type { LiveMatch } from '../../../components/live-cockpit/types';
import { istAngepfiffen, laeuftOderRuht } from '../../../core/models/feldAnpfiff';
import { matchesOfFieldInPlayOrder } from '../utils/fieldMatchOrder';
import { nextCandidateOf, openMatchesInPlayOrder, type NextCandidate, type NextSource } from '../../../core/models/nextMatch';
import type { Match } from '../../../types/tournament';
import { useEndstandHalten } from './useEndstandHalten';
import { feldSpieleOf } from './useFolgespielAmFeld';
import { anzeigeSpielBeiHaengend, haengendeSpiele, type HaengendesSpiel, type RueckwegZumLaufenden } from '../../../components/live-cockpit/model/haengend';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';

export interface FieldMatchSelectionParams {
  numberOfFields: number;
  schedule: GeneratedSchedule;
  liveMatches: ReadonlyMap<string, LiveMatch>;
  initialMatchId?: string | null;
  /** Die Spiele des Turniers (Status, Runde): Grundlage der einen Regel für das nächste Spiel – ohne sie zählt nur das Ergebnis. */
  tournamentMatches?: readonly Match[];
  onInitialMatchConsumed?: () => void;
  /** Nur der Arbeitsplatz (@AB-036): vorläufiges Feld, solange die Adresse keins nennt (statt Feld 1); ein gültiges `f` in der Adresse geht vor. */
  feldVorlaeufig?: number;
}

export interface FieldMatchSelection {
  feld: number;
  setFeld: (n: number) => void;
  fieldMatches: ScheduledMatch[];
  currentMatchData: ScheduledMatch | undefined;
  /** Die hängenden Spiele des Felds (angepfiffen, nicht beendet, auf dem Feld später ein anderes angepfiffen; @SL-264) in Spielfolge, ohne das gezeigte Spiel selbst. */
  haengende: HaengendesSpiel[];
  /** Nach „Prüfen“: Zeile „Spiel 11 läuft – zurück“ (@SL-277); sonst `undefined`. */
  rueckweg?: RueckwegZumLaufenden;
  /** Die noch offenen, nicht angepfiffenen Spiele des Felds ohne das gezeigte, in Spielfolge (Tafel „Nächstes:“, @SL-259). */
  folgende: ScheduledMatch[];
  /** Ein Spiel bewusst öffnen (Spielplan, „Prüfen“) bzw. die Auswahl zurücksetzen (`null`: automatisch das laufende oder nächste Spiel). */
  waehleSpiel: (id: string | null) => void;
  /** Das Spiel im Cockpit festhalten, ohne es als „bewusst geöffnet“ zu führen (Rückfrage vor dem Anpfiff, @SL-290). */
  halteSpiel: (id: string) => void;
  /** „Weiter“ (@SL-162): das nächste ungespielte Spiel des Felds, sonst das erste ungespielte irgendeines Felds. */
  ladeNaechstes: () => void;
  /** Korrektur in den 30 Sekunden (@SL-163, @SL-164): Frist des Endstands anhalten und danach mit Restzeit (mind. 10 s) fortsetzen. */
  endstandPause: { pausiere: (matchId: string) => void; setzeFort: () => void };
  /** Spiel, dessen Endstand gerade als Quittung steht (nicht nach „Weiter“); `null` sonst. Grundlage für „Spiel fortsetzen“ (LT-6). */
  gehaltenId: string | null;
}

const FELD_PARAM = 'f';
const MATCH_PARAM = 'matchId';

export function useFieldMatchSelection(p: FieldMatchSelectionParams): FieldMatchSelection {
  const { numberOfFields, schedule, liveMatches, initialMatchId, onInitialMatchConsumed, tournamentMatches, feldVorlaeufig } = p;
  const [params, setParams] = useSearchParams();
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  // Das Spiel, das jemand bewusst geöffnet hat („Prüfen“ in der Zeile, Spielplan): es bleibt auch dann stehen, wenn es hängt (@SL-264). Eine Auswahl über „Weiter“ zählt nicht.
  const [geprueftId, setGeprueftId] = useState<string | null>(null);
  const waehleSpiel = useCallback((id: string | null) => { setGeprueftId(id); setSelectedMatchId(id); }, []);

  const gueltig = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= Math.max(1, numberOfFields);
  const roh = Number(params.get(FELD_PARAM));
  // Nennt die Adresse kein gültiges Feld (fehlt, leer, ungültig), gilt das vorläufige Feld des Arbeitsplatzes, sonst Feld 1
  const feld = gueltig(roh) ? roh : (feldVorlaeufig !== undefined && gueltig(feldVorlaeufig) ? feldVorlaeufig : 1);

  const schreibeFeld = useCallback((n: number, ohneMatchId = false) => {
    setParams((alt) => {
      const neu = new URLSearchParams(alt);
      neu.set(FELD_PARAM, String(n));
      if (ohneMatchId) { neu.delete(MATCH_PARAM); }
      return neu;
    }, { replace: true });
  }, [setParams]);

  // Wer das Feld wählt, verwirft ein altes `?matchId=` (sonst springt Neu laden zurück auf dessen Feld, @OB-030)
  const setFeld = useCallback((n: number) => {
    schreibeFeld(n, true);
    setSelectedMatchId(null);
    setGeprueftId(null);
  }, [schreibeFeld]);

  // `?matchId=` aus dem Spielplan („Zum Cockpit“): Feld und Spiel setzen, dann die Kennung verbrauchen. Öffnen beendet nie ein anderes Spiel (@SL-010).
  useEffect(() => {
    if (!initialMatchId) { return; }
    const match = schedule.allMatches.find((m) => m.id === initialMatchId);
    if (match) {
      waehleSpiel(initialMatchId);
    }
    // Die Kennung ist verbraucht: aus der Adresse nehmen (ersetzt den Eintrag), sonst springt Neu laden aufs alte Spiel (C-MATCHID-URL-BLEIBT)
    setParams((alt) => {
      const neu = new URLSearchParams(alt);
      neu.delete(MATCH_PARAM);
      if (match) { neu.set(FELD_PARAM, String(match.field)); }
      return neu;
    }, { replace: true });
    onInitialMatchConsumed?.();
  }, [initialMatchId, schedule.allMatches, onInitialMatchConsumed, setParams, waehleSpiel]);

  const fieldMatches = useMemo(() => matchesOfFieldInPlayOrder(schedule.allMatches, feld), [schedule.allMatches, feld]);

  // Eine Regel für „nächstes Spiel“ (@SL-117, @SL-215): `openMatchesInPlayOrder` – dieselbe wie für die Karte der Leibchen. Ein Ergebnis gilt als beendet,
  // auch wenn der Status des Turniers noch nachzieht; ausgefallene Spiele zählen nie.
  const kandidaten = useMemo(() => {
    const ist = new Map((tournamentMatches ?? []).map((m) => [m.id, m]));
    return schedule.allMatches.map((m): NextCandidate & { geplant: ScheduledMatch } => {
      const tm = ist.get(m.id);
      // Dasselbe Spiel, dieselbe Ableitung wie bei der Karte (`nextCandidateOf`); der Spielplan liefert das Ergebnis; die Uhrzeit kommt vom Spiel des Turniers (fehlt sie dort, fehlt sie auch der Karte – dieselbe Sortierung), nur ohne Turnierspiel die berechnete
      const quelle: NextSource = { ...tm, ...m, scheduledTime: tm === undefined ? m.startTime : tm.scheduledTime };
      return { ...nextCandidateOf(quelle), geplant: m };
    });
  }, [schedule.allMatches, tournamentMatches]);
  // Rohstatus der Turnierkopie (nicht der umgedeutete aus `kandidaten`, der jedes Ergebnis als beendet wertet)
  const rohStatus = useMemo(() => new Map((tournamentMatches ?? []).map((m) => [m.id, m.matchStatus])), [tournamentMatches]);
  const offeneImFeld = (ausser?: string): ScheduledMatch[] => openMatchesInPlayOrder(kandidaten.filter((k) => k.id !== ausser), feld).map((k) => k.geplant);

  const { gehalten, quittiere, pausiere, setzeFort } = useEndstandHalten(fieldMatches, liveMatches);
  const endstandPause = useMemo(() => ({ pausiere, setzeFort }), [pausiere, setzeFort]);

  // Ein gewähltes Spiel (Spielplan, „Weiter“) gilt nur bis zu seinem Ende: Endet es von selbst oder von Hand, übernimmt der Endstand
  // (30 Sekunden), dann das nächste Spiel (@SL-152, @SL-049). Nur ein Ende, das jetzt gerade geschah (der Endstand wird gehalten),
  // gibt frei: Ein schon lange beendet geöffnetes Spiel bleibt stehen, auch wenn seine Kopie erst beim Laden auf „beendet“ springt.
  const warNochNichtBeendet = useRef<string | null>(null);
  // Jeder Wechsel der Auswahl beginnt neu: ein früher gemerktes Spiel gibt später nicht ein bewusst geöffnetes frei
  useEffect(() => { warNochNichtBeendet.current = null; }, [selectedMatchId]);
  const gehaltenId = gehalten.id;
  useEffect(() => {
    const status = selectedMatchId ? liveMatches.get(selectedMatchId)?.status : undefined;
    if (status === undefined) { return; }
    if (status !== 'FINISHED') { warNochNichtBeendet.current = selectedMatchId; return; }
    if (warNochNichtBeendet.current === selectedMatchId) {
      warNochNichtBeendet.current = null;
      if (gehaltenId === selectedMatchId) { setSelectedMatchId(null); setGeprueftId(null); }
    }
  }, [selectedMatchId, liveMatches, gehaltenId]);

  // Hängende Spiele (@SL-264) und das Spiel, das statt ihrer gezeigt wird (@SL-276): das später angepfiffene, auch beendet. Pro Render berechnet:
  // die Anpfiffzeiten kommen aus der Engine, die nicht über React-Zustand meldet; Schlüssel für die Memos sind die Kennungen.
  const engine = useMatchEngineContextOptional()?.engine ?? null;
  const feldSpiele = feldSpieleOf(fieldMatches, liveMatches, engine, tournamentMatches);
  const haengendeIds = haengendeSpiele(feldSpiele).map((s) => s.id).join(',');
  // Das später angepfiffene Spiel bleibt nur gezeigt, solange es läuft oder sein Endstand noch steht („Spiel fortsetzen“, 30 Sekunden); danach ein laufendes,
  // nicht hängendes Spiel des Felds (@SL-275 Zeile 1: nie daneben ein wartendes Spiel zum Anpfiff), dann das nächste nicht angepfiffene Spiel, sonst das hängende selbst (@SL-276 Zeilen 5 und 6)
  const spaeteres = anzeigeSpielBeiHaengend(feldSpiele);
  const spaeteresBleibt = spaeteres !== null && (spaeteres.laeuft || spaeteres.id === gehalten.id);
  const anzeigeId = spaeteres === null ? null : spaeteresBleibt ? spaeteres.id
    : feldSpiele.find((x) => x.laeuft && x.ausgefallen !== true && !haengendeIds.split(',').includes(x.id))?.id
    ?? offeneImFeld().find((m) => !istAngepfiffen({ liveStatus: liveMatches.get(m.id)?.status, kopieStatus: kandidaten.find((k) => k.id === m.id)?.matchStatus }))?.id ?? null;
  // Eine Auswahl, die selbst hängt, weicht dem später angepfiffenen Spiel (@SL-276), außer sie wurde bewusst geöffnet
  const wirksameAuswahl = selectedMatchId !== null && anzeigeId !== null && selectedMatchId !== geprueftId && haengendeIds.split(',').includes(selectedMatchId) ? null : selectedMatchId;

  // @SL-147: solange „Spiel fortsetzen“ auf die Datenbank wartet, bleibt das Spiel im Cockpit (Uhr beim Stand des Abpfiffs), auch nach den 30 Sekunden
  const wartendId = fieldMatches.find((m) => engine?.view(m.id)?.result.fortsetzenPruefung?.art === 'wartet')?.id;

  // Gewählt, sonst hängt ein älteres Spiel (dann das später angepfiffene), sonst läuft ein Spiel, sonst der Endstand des eben abgepfiffenen Spiels, sonst das laufende/geladene, sonst das erste ohne Ergebnis
  const currentMatchData = useMemo((): ScheduledMatch | undefined => {
    if (wirksameAuswahl) { return fieldMatches.find((m) => m.id === wirksameAuswahl); }
    if (anzeigeId !== null) { return fieldMatches.find((m) => m.id === anzeigeId); }
    const liveStatus = (m: ScheduledMatch): LiveMatch['status'] | undefined => liveMatches.get(m.id)?.status;
    const imGang = fieldMatches.find((m) => liveStatus(m) === 'RUNNING' || liveStatus(m) === 'PAUSED');
    if (imGang) { return imGang; }
    const wartend = fieldMatches.find((m) => m.id === wartendId);
    if (wartend) { return wartend; }
    // @AB-046 (keine falschen Zahlen): Führt die Turnierkopie ein Spiel des Felds als laufend, die Engine kennt es aber noch nicht (fehlt oder leer
    // vor dem Nachholen), gilt die Kopie – nie das Folgespiel mit 0:0, solange laut Gerät ein Spiel läuft. Kennt die Engine das Spiel, gilt die Engine.
    const engineKenntNicht = (m: ScheduledMatch): boolean => {
      const live = liveMatches.get(m.id);
      return live === undefined || (live.status === 'NOT_STARTED' && (live.events?.length ?? 0) === 0);
    };
    // Nur für ein laufendes Spiel MIT Stand: `nextCandidateOf` wertet jedes Ergebnis als beendet, das Spiel fiele aus der Liste „nächstes Spiel“ und das Folgespiel
    // erschiene mit 0:0. Ein laufendes Spiel OHNE Stand bleibt in der Reihenfolge und greift hier nicht (@SL-075, @SL-263: Spiel 1 anpfeifbar, während Spiel 2 anderswo läuft).
    const uebergangen = (m: ScheduledMatch): boolean => kandidaten.find((k) => k.id === m.id)?.matchStatus === 'finished';
    const kopieImGang = fieldMatches.find((m) => engineKenntNicht(m) && uebergangen(m) && (rohStatus.get(m.id) === 'running' || rohStatus.get(m.id) === 'paused'));
    if (kopieImGang) { return kopieImGang; }
    const gehaltenesSpiel = gehalten.id ? fieldMatches.find((m) => m.id === gehalten.id) : undefined;
    if (gehaltenesSpiel) { return gehaltenesSpiel; }
    const geladen = fieldMatches.find((m) => {
      const status = liveStatus(m);
      if (status === undefined || status === 'FINISHED') { return false; }
      // @ZM-180, @AB-071 Zeile 2: Eine noch leere Engine-Kopie vor dem Nachholen macht ein am Gerät beendetes Spiel nicht wieder zum geladenen
      const roh = rohStatus.get(m.id);
      return !(status === 'NOT_STARTED' && (roh === 'finished' || roh === 'skipped'));
    });
    return geladen ?? offeneImFeld()[0];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `offeneImFeld` hängt nur an `kandidaten` und `feld`
  }, [wirksameAuswahl, anzeigeId, wartendId, fieldMatches, liveMatches, gehalten.id, kandidaten, rohStatus, feld]);

  const gezeigteId = currentMatchData?.id;
  const haengende = useMemo(
    () => fieldMatches.filter((m) => m.id !== gezeigteId && haengendeIds.split(',').includes(m.id)).map((m) => ({ id: m.id, nummer: m.matchNumber })),
    [fieldMatches, haengendeIds, gezeigteId],
  );

  // Rückweg nach „Prüfen“ (@SL-277): ist das bewusst geöffnete Spiel ein hängendes, führt die Zeile zum Spiel, das auf dem Feld geleitet wird
  const ziel = spaeteres?.laeuft === true ? fieldMatches.find((m) => m.id === spaeteres.id) : undefined; // nur ein laufendes Spiel: der Text sagt „läuft“
  const rueckweg = useMemo(
    () => (ziel !== undefined && geprueftId !== null && selectedMatchId === geprueftId && gezeigteId === geprueftId && haengendeIds.split(',').includes(geprueftId)
      ? { nummer: ziel.matchNumber, onZurueck: () => { waehleSpiel(null); } } : undefined),
    [ziel, geprueftId, selectedMatchId, gezeigteId, haengendeIds, waehleSpiel],
  );

  // „Nächstes“ zeigt nie ein angepfiffenes Spiel (@SL-259, @SL-162): läuft oder ruht es (Engine oder Turnierkopie), ist es nicht mehr „nächstes“; beendete sind schon ausgenommen.
  // Eine Liste für die Karte „Nächstes“ und für „Nächstes Spiel“ (`ladeNaechstes`), sonst zeigt die Karte ein anderes Spiel, als die Taste lädt (C-ZWEI-TASTEN-WEITER).
  const quellenOf = useCallback((id: string) => ({ liveStatus: liveMatches.get(id)?.status, kopieStatus: kandidaten.find((k) => k.id === id)?.matchStatus }), [liveMatches, kandidaten]);
  const folgende = useMemo(() => offeneImFeld(currentMatchData?.id).filter((m) => !istAngepfiffen(quellenOf(m.id))),
    [kandidaten, feld, currentMatchData?.id, quellenOf]); // eslint-disable-line react-hooks/exhaustive-deps

  const ladeNaechstes = useCallback(() => {
    quittiere(); // das abgepfiffene Spiel kommt nicht zurück (@SL-162)
    setGeprueftId(null);
    const naechstes = folgende[0];
    if (naechstes) { setSelectedMatchId(naechstes.id); return; }
    // Läuft oder ruht auf dem eigenen Feld noch ein Spiel (von einem anderen Gerät angepfiffen, oder hängend), bleibt das Gerät auf dem Feld und zeigt es (S2 des Reviews)
    if (fieldMatches.some((m) => m.id !== currentMatchData?.id && laeuftOderRuht(quellenOf(m.id)))) { setSelectedMatchId(null); return; }
    // Feldwechsel zum ersten offenen, nicht angepfiffenen Spiel eines anderen Felds. Dieselbe Regel wie auf dem eigenen Feld (M3 des Reviews): läuft oder ruht
    // auf dem Zielfeld schon ein Spiel, zeigt das Cockpit dieses (keine Auswahl) – nie das wartende Spiel daneben zum Anpfiff (C-ANPFIFF-NEBEN-LAUFENDEM-SPIEL).
    const erstes = openMatchesInPlayOrder(kandidaten.filter((k) => k.id !== currentMatchData?.id && !istAngepfiffen(quellenOf(k.id)))).find((k) => k.field !== feld)?.geplant;
    if (erstes && erstes.field !== feld) {
      schreibeFeld(erstes.field);
      const zielLaeuft = schedule.allMatches.some((m) => m.field === erstes.field && laeuftOderRuht(quellenOf(m.id)));
      setSelectedMatchId(zielLaeuft ? null : erstes.id);
    } else {
      setSelectedMatchId(null);
    }
  }, [folgende, fieldMatches, currentMatchData, kandidaten, feld, schedule.allMatches, schreibeFeld, quittiere, quellenOf]);

  return { feld, setFeld, fieldMatches, currentMatchData, haengende, rueckweg, folgende, waehleSpiel, halteSpiel: setSelectedMatchId, ladeNaechstes, endstandPause, gehaltenId };
}
