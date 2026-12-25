/**
 * Folgen-Hinweise eines Turniers für die Turnierleitung (B2b hf-xos.14; @TM-156, @TM-075). Lesen darf nur, wer `manageLifecycle`
 * hat (RLS auf `bracket_notices`): Olli und Maria, nicht Tom. Aktualisierung wie die Klärungsliste (`useMatchReviews`, Review H5):
 * kein Bildschirm reicht `onBracketChange` weiter und `resolve_bracket_notice` ändert weder `matches` noch `tournaments` –
 * deshalb Lesen beim Öffnen, alle 15 s bei sichtbarem Fenster, beim Sichtbarwerden und nach jeder eigenen Aktion (`refresh`).
 * Abgefragt wird nur mit Netz und bei Cloud-Turnieren (Konto, nicht Gast). Ein Lesefehler oder fehlendes Recht (`undefined`)
 * behält den letzten Stand; ohne Netz zeigt `standVom`, wann er galt. Der Zustand lebt nur in der Sitzung.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { readBracketNotices, type FolgenHinweis } from '../../core/repositories/bracketNoticesCloud';
import { useCan } from '../auth/hooks/useCan';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useMatchEngineContextOptional } from '../match-engine/useMatchEngineContext';

export const FOLGEN_POLL_MS = 15_000;

export interface FolgenHinweiseState {
  /** Darf diese Sitzung Folgen-Hinweise sehen (Recht, Cloud-Turnier)? Sonst zeigt nichts etwas an. */
  enabled: boolean;
  online: boolean;
  alle: FolgenHinweis[];
  offen: FolgenHinweis[];
  erledigt: FolgenHinweis[];
  /** Offene Zeilen unbekannter Art, die nicht angezeigt werden können, aber mitzählen (@TM-183). */
  unbekanntOffen?: number;
  /** Zeitpunkt des letzten erfolgreichen Lesens (für „Stand vom Gerät hh:mm“ ohne Netz). */
  standVom: Date | null;
  refresh: () => Promise<void>;
  /** Nimmt einen Hinweis aus dem Stand (Antwort „nicht mehr zugänglich“), ohne auf die nächste Abfrage zu warten. */
  verwerfe: (id: number) => void;
}

export interface FolgenHinweiseOptionen {
  /** `false` = keine Abfrage (Standard `true`): der Abschluss braucht die Hinweise nur bei geöffnetem Dialog, der Kopf fragt ohnehin schon. */
  aktiv?: boolean;
}

export function useFolgenHinweise(tournamentId: string, { aktiv = true }: FolgenHinweiseOptionen = {}): FolgenHinweiseState {
  const recht = useCan('manageLifecycle', tournamentId);
  const context = useMatchEngineContextOptional();
  const cloud = context !== null && context.accountId !== 'guest';
  const enabled = recht && cloud && aktiv;
  const { isOnline } = useOnlineStatus();
  const [alle, setAlle] = useState<FolgenHinweis[]>([]);
  const [standVom, setStandVom] = useState<Date | null>(null);
  const [unbekanntOffen, setUnbekanntOffen] = useState(0);
  const alive = useRef(true);
  const lauf = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled || !isOnline) {
      return;
    }
    lauf.current += 1;
    const nummer = lauf.current;
    try {
      const gelesen = await readBracketNotices(supabase, tournamentId);
      // eine ältere Antwort (anderes Turnier, überholte Abfrage) überschreibt nie den neueren Stand
      if (alive.current && nummer === lauf.current && gelesen !== undefined) {
        setAlle(gelesen);
        setUnbekanntOffen(gelesen.unbekanntOffen ?? 0);
        setStandVom(new Date());
      }
    } catch {
      // Lesefehler: der letzte Stand bleibt stehen
    }
  }, [enabled, isOnline, tournamentId]);

  useEffect(() => {
    // anderes Turnier: der Stand des vorigen gilt nicht weiter (nur hier, nicht bei Netzwechsel – offline bleibt der letzte Stand)
    setAlle([]);
    setUnbekanntOffen(0);
    setStandVom(null);
  }, [tournamentId]);

  useEffect(() => {
    alive.current = true;
    lauf.current += 1; // Abfragen des vorigen Turniers/Rechts gelten nicht mehr – auch wenn das Recht gerade entfällt (N11)
    if (!enabled) {
      setAlle([]);
      setUnbekanntOffen(0);
      setStandVom(null);
      return () => { alive.current = false; };
    }
    void refresh();
    // bei verdecktem Fenster ruht die Abfrage (wie die Klärungsliste); beim Sichtbarwerden kommt sofort eine
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') { void refresh(); } }, FOLGEN_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, refresh]);

  const offen = useMemo(() => alle.filter((h) => h.resolvedAt === undefined), [alle]);
  const erledigt = useMemo(() => alle.filter((h) => h.resolvedAt !== undefined), [alle]);
  const verwerfe = useCallback((id: number) => { setAlle((bisher) => bisher.filter((h) => h.id !== id)); }, []);
  return { enabled, online: isOnline, alle, offen, erledigt, unbekanntOffen, standVom, refresh, verwerfe };
}
