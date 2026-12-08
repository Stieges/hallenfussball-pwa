/**
 * Zugangsregel der Seite `/tournament/<id>/turniertag` (rein, ohne React): @AB-067 (Ü-4); @AB-051 Zeilen 1 und 2 (Test in PR-A).
 * Reihenfolge der Prüfung (D-5): lädt, unbekannt, Rolle, Turnierzustand. Grund: bei unbekannter Rolle lässt `useCan` (L7)
 * `writeMatchData` offen; ohne diese Reihenfolge würde die Leitung offline wie ein Helfer umgeleitet statt "lesen".
 */

import type { Tournament } from '../../../types/tournament';

/** Rolle nach Rechten: `leitung` = `leadMatches` (Eigentümer, Co-Admin), `helfer` = Spielbetrieb ohne Leitung, `keine` = nicht angemeldet oder kein Mitglied. */
export type ZugangRolle = 'leitung' | 'helfer' | 'betrachter' | 'keine';

export type TurnierZustand = 'laeuft' | 'abgeschlossen' | 'abgebrochen';

export type ZugangErgebnis =
  /** Die Ansicht ist offen. */
  | 'offen'
  /** Die Ansicht zeigt den Stand, nichts ist schreibbar (abgeschlossen, abgebrochen, Rolle unbekannt). */
  | 'lesen'
  /** Umleitung auf die heutige Ansicht desselben Felds (Helfer, Turnier läuft). */
  | 'heutige'
  /** Dieselbe Seite wie bei fehlendem Recht, ohne Turniernamen. */
  | 'keinRecht'
  /** Die Rolle lädt noch: Ladezustand, nie "kein Recht". */
  | 'laedt';

export interface ZugangEingabe {
  rolle: ZugangRolle;
  laedt: boolean;
  /** Die Rolle konnte nicht bestimmt werden und es gibt kein Gedächtnis (`useCanState().isUnknown`). */
  unbekannt: boolean;
  turnierZustand: TurnierZustand;
}

/** `draft` und `fixed` zählen als `laeuft` (der Record kennt nur drei Lagen). */
export function turnierZustandVon(lifecycleStatus: Tournament['lifecycleStatus']): TurnierZustand {
  if (lifecycleStatus === 'finished') {
    return 'abgeschlossen';
  }
  return lifecycleStatus === 'cancelled' ? 'abgebrochen' : 'laeuft';
}

export function zugang({ rolle, laedt, unbekannt, turnierZustand }: ZugangEingabe): ZugangErgebnis {
  if (laedt) {
    return 'laedt';
  }
  if (unbekannt) {
    return 'lesen';
  }
  switch (rolle) {
    case 'leitung':
      return turnierZustand === 'laeuft' ? 'offen' : 'lesen';
    case 'helfer':
      return turnierZustand === 'laeuft' ? 'heutige' : 'keinRecht';
    // Betrachter: befristet bis zur Betrachter-Scheibe wie ohne Rolle (@AB-067 Zeile 8, @AB-051 Zeile 3 ausgesetzt).
    case 'betrachter':
    case 'keine':
      return 'keinRecht';
  }
}
