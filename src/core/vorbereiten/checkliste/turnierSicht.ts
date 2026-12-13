/**
 * Brücke vom echten Turnier zur schmalen Sicht des Rechenkerns (rein, ohne React): bildet `TurnierSicht` aus `Tournament`
 * und die Messwerte aus den Antworten der Helfer-Verwaltung. Keine Datenzugriffe; Zeit und Netz kommen von außen.
 */
import { kitHinweis, trikotFarben } from '../../models/kitChoice';
import { slotTeamId } from '../../models/matchSlot';
import { lifecycleOf } from '../../services/lifecycle';
import type { Tournament } from '../../../types/tournament';
import type { TurnierSicht } from './zeile';

const ISO_TAG = /^\d{4}-\d{2}-\d{2}/;
const UHRZEIT = /^\d{2}:\d{2}/;

/** Spiele mit zwei bekannten Mannschaften, deren Trikotfarben gleich, zu ähnlich oder unbekannt sind (@VS-022, @W3-014). */
export function trikotfarbenStand(t: Pick<Tournament, 'matches' | 'teams'>): TurnierSicht['trikotfarben'] {
  const spiele = (t.matches ?? []).filter((m) => slotTeamId(m.slotA) !== undefined && slotTeamId(m.slotB) !== undefined);
  const mitProblem = spiele.filter((m) => {
    const farben = trikotFarben(m, t.teams);
    return farben.a === undefined || farben.b === undefined || kitHinweis(farben) !== 'none';
  });
  return { spieleGesamt: spiele.length, spieleMitProblem: mitProblem.length };
}

export function turnierSichtVon(t: Tournament, gast: boolean): TurnierSicht {
  const stand = lifecycleOf(t);
  const datum = (t.startDate ?? t.date).match(ISO_TAG)?.[0] ?? null;
  const startzeit = (t.startTime ?? t.timeSlot).match(UHRZEIT)?.[0] ?? null;
  return {
    name: t.title,
    datum,
    startzeit,
    anzahlTeams: t.numberOfTeams > 0 ? t.numberOfTeams : null,
    teams: t.teams.filter((team) => team.isRemoved !== true).map((team) => ({ id: team.id, name: team.name })),
    spielplanErzeugt: (t.matches ?? []).length > 0,
    trikotfarben: trikotfarbenStand(t),
    fertiggestellt: stand !== 'draft',
    beendet: stand === 'finished' || stand === 'cancelled',
    gast,
  };
}

/** Schmale Sicht auf die Antwort der Helfer-Verwaltung (`list_helper_access`): nur, was die Rechnung braucht. */
export interface HelferAntwort {
  requests: readonly unknown[];
  members: ReadonlyArray<{ field: number | null; controls: readonly number[]; revokedAt: string | null; mode: string }>;
}

/** Felder 1 bis n, an denen kein zugelassener Helfer hängt (nicht entzogen, nicht nur zuschauend; Feld zugeteilt oder gesteuert). */
export function felderOhneHelfer(antwort: HelferAntwort, anzahlFelder: number): number[] {
  const besetzt = new Set<number>();
  for (const m of antwort.members) {
    if (m.revokedAt !== null || m.mode === 'viewer') {
      continue;
    }
    if (m.field !== null) {
      besetzt.add(m.field);
    }
    m.controls.forEach((feld) => besetzt.add(feld));
  }
  return Array.from({ length: Math.max(anzahlFelder, 0) }, (_, i) => i + 1).filter((feld) => !besetzt.has(feld));
}
