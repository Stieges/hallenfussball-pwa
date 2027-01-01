/**
 * Torschützenliste des noch laufenden Turniers (R3-5, @ET-042 „vorläufig“): `computeScorers` über die Ereignisse der
 * Spielsteuerung (wie der Abschluss, `loadEngineEventsForExport`), neu gelesen, sobald sich ein Spielstand ändert. Gelingt das
 * Lesen nicht (kein Netz, oder keine Antwort binnen CLOUD_READ_TIMEOUT_MS), zählen die am Spiel gespeicherten Ereignisse, und `incomplete` ist `true` – die Ansicht zeigt dann
 * „Torschützen evtl. unvollständig“ (kein stiller Rückfall, Review #397 m-2). Ohne Spielsteuerung (Gast, lokales Turnier) ist
 * das Spiel selbst die Quelle. Gerechnet wird immer aus Stand und Ereignissen desselben Ladens (hf-9ld9): beim ersten Laden
 * `loading`, nach einer Standänderung bleibt die letzte vollständig geladene Liste stehen, bis die neue da ist. Nach dem Abschluss wird sie NICHT benutzt: dann gilt nur die gespeicherte Liste (@ET-045).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Tournament } from '../../../types/tournament';
import type { EngineEventsById } from '../../../utils/calculations';
import { CLOUD_READ_TIMEOUT_MS } from '../../../core/repositories/cloudAdoption';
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
  /** Die Ereignisse werden zum ersten Mal gelesen: noch keine Liste, auch nicht „Noch keine Tore“. */
  loading: boolean;
}

export function useProvisionalScorers(tournament: Tournament, enabled: boolean): ProvisionalScorers {
  const context = useMatchEngineContextOptional();
  const [loaded, setLoaded] = useState<{ signature: string; tournament: Tournament; events: EngineEventsById } | undefined>(undefined);
  const [failedId, setFailedId] = useState<string | undefined>(undefined);
  const signature = signatureOf(tournament);
  useEffect(() => {
    if (!enabled || context === null) {
      return undefined;
    }
    let alive = true;
    // Antwortet das Lesen nie, endet „wird geladen“ trotzdem (hf-k1ns); eine spätere Antwort gilt noch.
    const limit = setTimeout(() => { setFailedId(tournament.id); }, CLOUD_READ_TIMEOUT_MS);
    loadEngineEventsForExport(tournament, context).then(
      (events) => { if (alive) { clearTimeout(limit); setLoaded({ signature, tournament, events }); setFailedId(undefined); } },
      () => { if (alive) { clearTimeout(limit); setLoaded(undefined); setFailedId(tournament.id); } },
    );
    return () => { alive = false; clearTimeout(limit); };
    // Neu lesen nur bei geändertem Spielstand, nicht bei jeder neuen Objektidentität des Turniers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, context, signature]);
  const failed = context !== null && failedId === tournament.id;
  // Die Liste eines anderen Turniers zählt nie.
  const own = loaded?.tournament.id === tournament.id ? loaded : undefined;
  const loading = enabled && context !== null && !failed && own === undefined;
  // Veraltet: der geladene Stand mit seinen Ereignissen – nie alte Tore mit neuem Stand verrechnen. „ohne Nummer“ nur aus
  // geladenem Stand; ohne Spielsteuerung immer.
  const source = own !== undefined && own.signature !== signature ? own.tournament : tournament;
  const fill = context === null || own !== undefined;
  const scorers = useMemo(() => (enabled && !loading ? computeScorers(source, own?.events, { fill }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, loading, signature, own, fill, tournament.teams]);
  return { scorers, incomplete: enabled && failed, loading };
}
