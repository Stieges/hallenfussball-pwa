/**
 * @W3-055: Bei „Teams pfeifen“ nennt die Anzeige das Team, nie eine Nummer. Die Nummer am Spiel ist der Platz in der ganzen
 * Teamliste (ab 1); sie folgt Umbenennen von selbst, Löschen und Gerätewechsel sichern @W3-057 und @W3-058. Eine Quelle für
 * alle Flächen. Rein, ohne React.
 */
import type { RefereeConfig } from '../../types/tournament';

/**
 * Name des pfeifenden Teams. `undefined`: kein „Teams pfeifen“, die Fläche zeigt wie bisher (Veranstalter). Leer: niemand
 * eingeteilt oder die Nummer passt zu keinem Team (gelöscht) – dann steht nichts da, nie die nackte Nummer.
 */
export function teamRefereeName(
  config: Pick<RefereeConfig, 'mode'> | undefined,
  teams: ReadonlyArray<{ name: string }> | undefined,
  number: number | undefined,
): string | undefined {
  if (config?.mode !== 'teams') { return undefined; }
  return (number === undefined ? undefined : teams?.[number - 1]?.name) ?? '';
}

/** Eingaben der Spielkarten: Teamname („Teams pfeifen“) oder die Nummer („Veranstalter“, wie bisher). */
export function refereeProps(
  config: Pick<RefereeConfig, 'mode'> | undefined,
  teams: ReadonlyArray<{ name: string }> | undefined,
  number: number | undefined,
): { referee?: string; refereeTeam?: string } {
  const refereeTeam = teamRefereeName(config, teams, number);
  if (refereeTeam !== undefined) { return { refereeTeam }; }
  return number ? { referee: String(number) } : {};
}
