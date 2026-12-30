/**
 * Server-Liste der Turnierleitung (Folgen-Hinweise, offene Klärungen): lesen darf nur, wer `manageLifecycle` hat (RLS).
 * Aktualisierung wie die Klärungsliste (`useMatchReviews`, Review H5): beim Öffnen, alle 15 s bei sichtbarem Fenster, beim
 * Sichtbarwerden und nach jeder eigenen Aktion (`refresh`). Abgefragt wird nur mit Netz und bei Cloud-Turnieren (Konto, nicht Gast).
 * Ein Lesefehler oder fehlendes Recht (`undefined`) behält den letzten Stand; ohne Netz zeigt `standVom`, wann er galt.
 * Der Zustand lebt nur in der Sitzung.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import type { Database } from '../../types/supabase';
import { useCan } from '../auth/hooks/useCan';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useMatchEngineContextOptional } from '../match-engine/useMatchEngineContext';

export const LEITUNG_POLL_MS = 15_000;

export type LeitungsLeser<T> = (client: SupabaseClient<Database> | null, tournamentId: string) => Promise<(T[] & { unbekanntOffen?: number }) | undefined>;

/** `lesen` muss stabil sein (Modulfunktion). `aktiv: false` = keine Abfrage. */
export function useLeitungsListe<T extends { id: number }>(tournamentId: string, lesen: LeitungsLeser<T>, aktiv: boolean) {
  const recht = useCan('manageLifecycle', tournamentId);
  const context = useMatchEngineContextOptional();
  const cloud = context !== null && context.accountId !== 'guest';
  const enabled = recht && cloud && aktiv;
  const { isOnline } = useOnlineStatus();
  const [alle, setAlle] = useState<T[]>([]);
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
      const gelesen = await lesen(supabase, tournamentId);
      // eine ältere Antwort (anderes Turnier, überholte Abfrage) überschreibt nie den neueren Stand
      if (alive.current && nummer === lauf.current && gelesen !== undefined) {
        setAlle(gelesen);
        setUnbekanntOffen(gelesen.unbekanntOffen ?? 0);
        setStandVom(new Date());
      }
    } catch {
      // Lesefehler: der letzte Stand bleibt stehen
    }
  }, [enabled, isOnline, tournamentId, lesen]);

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
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') { void refresh(); } }, LEITUNG_POLL_MS);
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

  const verwerfe = useCallback((id: number) => { setAlle((bisher) => bisher.filter((z) => z.id !== id)); }, []);
  return { enabled, online: isOnline, alle, unbekanntOffen, standVom, refresh, verwerfe };
}
