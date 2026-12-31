/**
 * Im Cockpit gebuchte Tore gegen einen eingetragenen Stand (@FU-139, Befund C-ERGEBNISEINTRAG-TORE-WIDERSPRUCH).
 * Gebuchte Tore (GOAL/OWN_GOAL, nicht zurückgenommen) bleiben im Protokoll und in der Torschützenliste; fehlende zählen dort
 * „ohne Nummer“ (`missingGoals.ts`). Trägt die Turnierleitung im Spielplan einen anderen Stand ein, warnt die App vorher. Gleiche Ableitung wie Cockpit und
 * Torschützenliste: `computedScoreFor` (Tore je Seite inkl. Eigentore für die Gegenseite, ohne zurückgenommene Tore).
 * Rein, kein React.
 */
import { computedScoreFor, type MatchContext, type MatchState } from './types';

/** Der aus gebuchten Toren berechnete Stand („1:0“, Heim:Gast) -- nur wenn mindestens ein Tor gebucht ist und der Eintrag davon abweicht, sonst `null`. */
export function bookedScoreMismatch(
  state: MatchState,
  ctx: Pick<MatchContext, 'teamAId' | 'teamBId'>,
  entered: { home: number; away: number },
): string | null {
  const home = computedScoreFor(state, ctx.teamAId);
  const away = computedScoreFor(state, ctx.teamBId);
  if (home + away === 0) {
    return null; // keine Tore gebucht: nichts, was dem Eintrag widerspricht
  }
  return home === entered.home && away === entered.away ? null : `${home}:${away}`;
}

/**
 * Warum der Eintrag nicht zu den gebuchten Toren passt (@FU-139), aus den beiden angezeigten Ständen („1:0“, Heim:Gast):
 * `fewer` = einem Team fehlen gebuchte Tore (sie stehen dann „ohne Nummer“), `more` = für ein Team sind mehr gebucht als
 * eingetragen (sie bleiben in der Liste). Beides kann zutreffen.
 */
export function bookedScoreGap(booked: string, entered: string): { fewer: boolean; more: boolean } {
  const [bookedHome, bookedAway] = booked.split(':').map(Number);
  const [home, away] = entered.split(':').map(Number);
  return { fewer: bookedHome < home || bookedAway < away, more: bookedHome > home || bookedAway > away };
}
