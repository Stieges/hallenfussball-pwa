/**
 * Statistik-Bericht unter „Exporte“: `…/admin/exports?bericht=statistik` (URL-ROUTING). Öffnen legt einen Verlaufseintrag an,
 * damit Zurück-Taste und Neuladen funktionieren.
 */
import { useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

const PARAM = 'bericht';
const VALUE = 'statistik';
/** Merkt im Verlaufseintrag, dass „Exporte“ direkt davor liegt. */
const FROM_EXPORTS = 'statistikAusExporten';

export function useStatisticsRoute(): { open: boolean; show: () => void; back: () => void } {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const state: unknown = useLocation().state;
  const open = params.get(PARAM) === VALUE;

  const show = useCallback(() => {
    setParams(prev => { const next = new URLSearchParams(prev); next.set(PARAM, VALUE); return next; }, { state: { [FROM_EXPORTS]: true } });
  }, [setParams]);

  const back = useCallback(() => {
    if (typeof state === 'object' && state !== null && FROM_EXPORTS in state) {
      void navigate(-1);
      return;
    }
    // Direkt über die Adresse geöffnet: ersetzen statt aus der App zu gehen
    setParams(prev => { const next = new URLSearchParams(prev); next.delete(PARAM); return next; }, { replace: true });
  }, [navigate, setParams, state]);

  return { open, show, back };
}
