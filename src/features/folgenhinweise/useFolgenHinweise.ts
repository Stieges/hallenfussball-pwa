/**
 * Folgen-Hinweise eines Turniers für die Turnierleitung (B2b hf-xos.14; @TM-156, @TM-075). Lesen darf nur, wer `manageLifecycle`
 * hat (RLS auf `bracket_notices`): Olli und Maria, nicht Tom. Kein Bildschirm reicht `onBracketChange` weiter und
 * `resolve_bracket_notice` ändert weder `matches` noch `tournaments` – deshalb liest `useLeitungsListe` selbst nach.
 */
import { useMemo } from 'react';
import { readBracketNotices, type FolgenHinweis } from '../../core/repositories/bracketNoticesCloud';
import { LEITUNG_POLL_MS, useLeitungsListe } from './useLeitungsListe';

export const FOLGEN_POLL_MS = LEITUNG_POLL_MS;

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
  const liste = useLeitungsListe<FolgenHinweis>(tournamentId, readBracketNotices, aktiv);
  const offen = useMemo(() => liste.alle.filter((h) => h.resolvedAt === undefined), [liste.alle]);
  const erledigt = useMemo(() => liste.alle.filter((h) => h.resolvedAt !== undefined), [liste.alle]);
  return { ...liste, offen, erledigt };
}
