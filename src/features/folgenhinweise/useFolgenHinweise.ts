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
  /** Zeitpunkt des letzten erfolgreichen Lesens (für „Stand vom Gerät hh:mm“ ohne Netz). */
  standVom: Date | null;
  refresh: () => Promise<void>;
}

export function useFolgenHinweise(tournamentId: string): FolgenHinweiseState {
  const recht = useCan('manageLifecycle', tournamentId);
  const context = useMatchEngineContextOptional();
  const cloud = context !== null && context.accountId !== 'guest';
  const enabled = recht && cloud;
  const { isOnline } = useOnlineStatus();
  const [alle, setAlle] = useState<FolgenHinweis[]>([]);
  const [standVom, setStandVom] = useState<Date | null>(null);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (!enabled || !isOnline) {
      return;
    }
    try {
      const gelesen = await readBracketNotices(supabase, tournamentId);
      if (alive.current && gelesen !== undefined) {
        setAlle(gelesen);
        setStandVom(new Date());
      }
    } catch {
      // Lesefehler: der letzte Stand bleibt stehen
    }
  }, [enabled, isOnline, tournamentId]);

  useEffect(() => {
    alive.current = true;
    if (!enabled) {
      setAlle([]);
      setStandVom(null);
      return () => { alive.current = false; };
    }
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, FOLGEN_POLL_MS);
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
  return { enabled, online: isOnline, alle, offen, erledigt, standVom, refresh };
}
