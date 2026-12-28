/**
 * Offene Punkte der Turnierleitung (@TM-110): führt die zwei getrennten Listen – Klärungsliste (`useMatchReviews`, Recht `leadMatches`) und
 * Folgen-Hinweise (`useFolgenHinweise`, Recht `manageLifecycle`) – nur für den gemeinsamen Zähler und die eine Ansicht zusammen; fachlich
 * bleiben beide getrennt (eigene Abfragen, eigene Rechte, eigene Entscheidungen).
 * - `festlegen` = offene Festlegungen der Finalrunde (@TM-062), am Gerät gerechnet, mit und ohne Konto. Das Recht prüft der Aufrufer und reicht die Liste herein.
 * - `sperrend` = offene Einträge der Klärungsliste + offene Folgen-Hinweise: genau das, was „Turnier abschließen“ sperrt.
 * - `gesamt` = `sperrend` + ungesehene Hinweise der Klärungsliste (@FU-131: je Gerät lokal gesehen, sobald die Ansicht offen war).
 *   Der Cockpit-Kopf zählt nur `sperrend` (@FU-132: dort keine Hinweise).
 */
import { useEffect, useMemo, useState } from 'react';
import type { AdvancementGame } from '../../core/services/openAdvancements';
import { countableNotices, openReviewCount } from '../../core/match/review/reviewCases';
import { useMatchReviews, type MatchReviewsState } from '../klaerungsliste/useMatchReviews';
import { markNoticesSeen, readSeenNotices } from '../klaerungsliste/seenNotices';
import { useFolgenHinweise, type FolgenHinweiseState } from '../folgenhinweise/useFolgenHinweise';

export interface OffenePunkteZahlen {
  /** Offene Einträge der Klärungsliste. */
  klaeren: number;
  /** Offene Folgen-Hinweise. */
  folgen: number;
  /** Ungesehene Hinweise der Klärungsliste („nachträglich eingefügt“, @FU-037). */
  hinweise: number;
  /** Offene Festlegungen der Finalrunde. */
  festlegen: number;
  sperrend: number;
  gesamt: number;
}

export interface OffenePunkteState {
  /** Sieht diese Sitzung mindestens eine der beiden Listen? Sonst zeigt nichts etwas an. */
  enabled: boolean;
  klaeren: MatchReviewsState;
  folgen: FolgenHinweiseState;
  festlegen?: readonly AdvancementGame[];
  zahlen: OffenePunkteZahlen;
  /** Hinweise der Klärungsliste, die beim Öffnen der Ansicht noch ungesehen waren (stehen in der Ansicht, solange sie offen ist). */
  neueHinweise: number;
}

export function berechneZahlen(klaeren: MatchReviewsState, folgen: FolgenHinweiseState, hinweise: number, festlegen = 0): OffenePunkteZahlen {
  // @TM-183: was diese Fassung nicht anzeigen kann, zählt trotzdem – es sperrt auch den Abschluss
  const nKlaeren = klaeren.enabled ? openReviewCount(klaeren.reviews) + (klaeren.unbekanntOffen ?? 0) : 0;
  const nFolgen = folgen.enabled ? folgen.offen.length + (folgen.unbekanntOffen ?? 0) : 0;
  const nHinweise = klaeren.enabled ? hinweise : 0;
  const sperrend = nKlaeren + nFolgen + festlegen;
  return { klaeren: nKlaeren, folgen: nFolgen, hinweise: nHinweise, festlegen, sperrend, gesamt: sperrend + nHinweise };
}

const NICHTS_FESTZULEGEN: readonly AdvancementGame[] = [];

export function useOffenePunkte(tournamentId: string, istOffen: boolean, festlegen: readonly AdvancementGame[] = NICHTS_FESTZULEGEN): OffenePunkteState {
  const klaeren = useMatchReviews(tournamentId);
  const folgen = useFolgenHinweise(tournamentId);
  const noticeIds = useMemo(() => countableNotices(klaeren.reviews).map((r) => r.eventId), [klaeren.reviews]);
  const [neueHinweise, setNeueHinweise] = useState(0);
  const [seen, setSeen] = useState(() => readSeenNotices(tournamentId));
  const ungesehen = noticeIds.filter((id) => !seen.has(id)).length;
  const sichtbar = istOffen && klaeren.enabled;

  useEffect(() => {
    if (sichtbar && noticeIds.some((id) => !seen.has(id))) {
      markNoticesSeen(tournamentId, noticeIds);
      setNeueHinweise((n) => n + noticeIds.filter((id) => !seen.has(id)).length);
      setSeen((prev) => new Set([...prev, ...noticeIds])); // auch ohne Speicher: in dieser Sitzung gesehen
    }
  }, [sichtbar, noticeIds, seen, tournamentId]);

  useEffect(() => {
    if (!istOffen) {
      setNeueHinweise(0);
    }
  }, [istOffen]);

  return {
    enabled: klaeren.enabled || folgen.enabled || festlegen.length > 0,
    klaeren, folgen, festlegen,
    zahlen: berechneZahlen(klaeren, folgen, ungesehen, festlegen.length),
    neueHinweise: klaeren.enabled ? neueHinweise : 0,
  };
}
