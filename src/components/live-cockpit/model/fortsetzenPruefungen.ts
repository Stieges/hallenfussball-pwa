/**
 * Die Spiele eines Felds, bei denen „Spiel fortsetzen“ auf die Datenbank wartet oder abgewiesen wurde (@SL-147, @SL-258). Rein, ohne React;
 * die Regel selbst steht in `core/match/client/fortsetzenPruefung.ts`.
 */
import type { FortsetzenPruefung, MatchEngine } from '../../../core/match/client';

export interface SpielPruefung {
  matchId: string;
  /** Spielnummer, wie sie im Spielplan steht („Spiel 11“). */
  spielNummer: number;
  pruefung: FortsetzenPruefung;
}

export function fortsetzenPruefungenOf(
  spiele: readonly { id: string; matchNumber: number }[],
  engine: Pick<MatchEngine, 'view'> | null,
): SpielPruefung[] {
  return spiele.flatMap((spiel) => {
    const pruefung = engine?.view(spiel.id)?.result.fortsetzenPruefung;
    return pruefung ? [{ matchId: spiel.id, spielNummer: spiel.matchNumber, pruefung }] : [];
  });
}

/** Wartet dieses Spiel auf die Datenbank? Dann gibt es weder „Korrigieren“ noch den Stift (die Speicherung wäre gesperrt). */
export function wartetAufPruefung(pruefungen: readonly SpielPruefung[] | undefined, matchId: string): boolean {
  return pruefungen?.some((p) => p.matchId === matchId && p.pruefung.art === 'wartet') ?? false;
}
