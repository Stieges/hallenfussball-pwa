/**
 * Torschützenliste des noch laufenden Turniers (R3-5, @ET-042 „vorläufig“): `computeScorers` über die Ereignisse der
 * Spielsteuerung (wie der Abschluss, `loadEngineEventsForExport`), neu gelesen, sobald sich ein Spielstand ändert. Gelingt das
 * Lesen nicht (kein Netz), zählen die am Spiel gespeicherten Ereignisse, und `incomplete` ist `true` – die Ansicht zeigt dann
 * „Torschützen evtl. unvollständig“ (kein stiller Rückfall, Review #397 m-2). Ohne Spielsteuerung (Gast, lokales Turnier) ist
 * das Spiel selbst die Quelle. „ohne Nummer“ wird nur aus einem frisch geladenen Stand aufgefüllt (hf-9ld9). Nach dem Abschluss wird sie NICHT benutzt: dann gilt nur die gespeicherte Liste (@ET-045).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Tournament } from '../../../types/tournament';
import type { EngineEventsById } from '../../../utils/calculations';
import { computeScorers } from '../../../core/standings/scorers';
import { matchFinalScore } from '../../../core/view/finalScore';
import type { ScorerRow } from '../../../core/standings/finalStandings';
import { loadEngineEventsForExport } from '../../match-engine/loadEngineEventsForExport';
import { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';

const signatureOf = (tournament: Pick<Tournament, 'id' | 'matches'>): string =>
  `${tournament.id}#${tournament.matches.map((m) => {
    const score = matchFinalScore(m); // Endstand inkl. Verlängerung
    return [m.id, m.matchStatus, score?.a, score?.b, m.decidedBy, m.events?.length ?? 0].join(':');
  }).join('|')}`;

export interface ProvisionalScorers {
  scorers: ScorerRow[];
  /** Die Ereignisse der Spielsteuerung ließen sich nicht lesen: Rückfall auf die am Spiel gespeicherten, evtl. unvollständig. */
  incomplete: boolean;
}

export function useProvisionalScorers(tournament: Tournament, enabled: boolean): ProvisionalScorers {
  const context = useMatchEngineContextOptional();
  const [loaded, setLoaded] = useState<{ signature: string; events: EngineEventsById } | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const signature = signatureOf(tournament);
  useEffect(() => {
    if (!enabled || context === null) {
      return undefined;
    }
    let alive = true;
    loadEngineEventsForExport(tournament, context).then(
      (events) => { if (alive) { setLoaded({ signature, events }); setFailed(false); } },
      () => { if (alive) { setLoaded(undefined); setFailed(true); } },
    );
    return () => { alive = false; };
    // Neu lesen nur bei geändertem Spielstand, nicht bei jeder neuen Objektidentität des Turniers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, context, signature]);
  // „ohne Nummer“ nur, wenn Ereignisse und Stand zum gezeigten Turnier gehören (hf-9ld9); ohne Spielsteuerung immer.
  const fill = context === null || (!failed && loaded?.signature === signature);
  const scorers = useMemo(() => (enabled ? computeScorers(tournament, loaded?.events, { fill }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, signature, loaded, fill, tournament.teams]);
  return { scorers, incomplete: enabled && context !== null && failed };
}
