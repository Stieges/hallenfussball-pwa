/**
 * useChecklistenAnsicht – sammelt, was der Rechenkern für „Was fehlt noch“ braucht, und rechnet (@VS-022, @VS-025, @VS-036).
 * Die Hülle liest nur: Turnier (übergeben), Netz, Helfer-Verwaltung (Felder ohne Helfer, wartende Anfragen; Polling wie in der Verwaltung)
 * und die unversendeten Änderungen DIESES Turniers (N2, `useEngineOutboxSummary`). Mit Netz gemessene Werte merkt sie sich: ohne Netz
 * bleibt der letzte Wert samt Zeitpunkt an der Zeile (@VS-024), die Zeile steht „nicht prüfbar“ (nie erledigt) und zählt als offen.
 * Erst wenn die erste Messung da ist, steht eine Zahl; vorher „wird geprüft“ (Review PR #667, N-N4).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/hooks/useAuth';
import { useJoinRequests } from '../../tournament-admin/categories/TeamHelpers/useJoinRequests';
import { useEngineOutboxSummary } from '../../match-engine/useEngineOutboxSummary';
import { useOnlineStatus } from '../../../hooks/useOnlineStatus';
import { TOURNAMENT_TIME_ZONE } from '../../../core/view/time';
import { berechneCheckliste, type Checkliste } from '../../../core/vorbereiten/checkliste/berechne';
import { felderOhneHelfer, turnierSichtVon } from '../../../core/vorbereiten/checkliste/turnierSicht';
import type { Messwerte, Rolle } from '../../../core/vorbereiten/checkliste/zeile';
import type { Tournament } from '../../../types/tournament';

type NetzMesswerte = Pick<Messwerte, 'onlineGeteilt' | 'felderOhneHelfer' | 'wartendeAnfragen'>;

export interface ChecklistenAnsicht {
  checkliste: Checkliste;
  netz: 'da' | 'keins';
  /** Gast-Turnier: ohne Konto, nur auf diesem Gerät. */
  gast: boolean;
  /** Es gibt schon eine Messung, auf die sich die Zahl stützen darf. */
  geprueft: boolean;
  /** Zeitpunkt der letzten Prüfung. */
  gepruefteZeit: Date;
  pruefenLaeuft: boolean;
  pruefen: () => Promise<void>;
}

export function useChecklistenAnsicht(tournament: Tournament, rolle: Rolle, neuLaden?: () => Promise<void>): ChecklistenAnsicht {
  const { isGuest } = useAuth();
  const { isOnline } = useOnlineStatus();
  const netz = isOnline ? 'da' : 'keins';
  const sicht = useMemo(() => turnierSichtVon(tournament, isGuest), [tournament, isGuest]);
  const berechtigt = rolle === 'turnierleitung' || rolle === 'coAdmin';
  const helferAktiv = berechtigt && !isGuest && isOnline && sicht.fertiggestellt && !sicht.beendet;
  const helfer = useJoinRequests(tournament.id, helferAktiv);
  const { pendingCount } = useEngineOutboxSummary(tournament.id);
  const [jetzt, setJetzt] = useState(() => new Date());
  const [letzteNetzWerte, setLetzteNetzWerte] = useState<NetzMesswerte>({});
  const [pruefenLaeuft, setPruefenLaeuft] = useState(false);
  const helferListe = helfer.list;

  // Mit Netz: neu messen und merken; ohne Netz bleibt der letzte Stand stehen
  useEffect(() => {
    if (!isOnline) { return; }
    const gemessenUm = new Date();
    setJetzt(gemessenUm);
    setLetzteNetzWerte({
      ...(isGuest ? {} : { onlineGeteilt: { wert: tournament.isPublic === true, gemessenUm } }),
      ...(helferListe
        ? {
            felderOhneHelfer: { wert: felderOhneHelfer(helferListe, tournament.numberOfFields), gemessenUm },
            wartendeAnfragen: { wert: helferListe.requests.length, gemessenUm },
          }
        : {}),
    });
  }, [isOnline, isGuest, tournament.isPublic, tournament.numberOfFields, helferListe]);

  const checkliste = useMemo(
    () => berechneCheckliste({
      turnier: sicht,
      jetzt,
      zeitzone: TOURNAMENT_TIME_ZONE,
      netz,
      rolle,
      messwerte: { ...letzteNetzWerte, unversendeteAenderungen: { wert: pendingCount, gemessenUm: jetzt } },
    }),
    [sicht, jetzt, netz, rolle, letzteNetzWerte, pendingCount],
  );

  const pruefen = useCallback(async (): Promise<void> => {
    setPruefenLaeuft(true);
    try {
      await Promise.all([helferAktiv ? helfer.refresh() : Promise.resolve(), neuLaden?.() ?? Promise.resolve()]);
      setJetzt(new Date());
    } finally {
      setPruefenLaeuft(false);
    }
  }, [helferAktiv, helfer, neuLaden]);

  const geprueft = !helferAktiv || helfer.loadState !== 'loading';
  return { checkliste, netz, gast: isGuest, geprueft, gepruefteZeit: jetzt, pruefenLaeuft, pruefen };
}
