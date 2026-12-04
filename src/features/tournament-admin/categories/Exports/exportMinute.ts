/**
 * Spielminute im Ereignis-Export (PR-01, @AE-023): JSON trägt die Zahl („13“), die CSV „13'“ – dieselbe Minute wie im
 * Cockpit-Verlauf und auf der Zuschauer-Seite, gerechnet aus der genauen Zeit des Ereignisses (Zt2).
 * Die Verlängerung zeigt bis PR-25 weiter die durchlaufende Zahl („22“); „20(+n)“ kommt dort mit allen Ansichten zugleich.
 */
import { minutenRegeln, regulaereSpielminute, type MinutenEreignis, type MinutenRegeln } from '../../../../core/match/spielminute';
import { clockRulesOf } from '../../../../core/view/tournamentView';
import type { Match, Tournament } from '../../../../types/tournament';

/** Abschnitte und reguläre Spielzeit des Spiels aus den Turnier-Einstellungen (wie beim Anpfiff). */
export function exportMinutenRegeln(match: Match, tournament: Tournament): MinutenRegeln | null {
  const rules = clockRulesOf(match, tournament);
  return minutenRegeln(rules.sections, rules.sectionSeconds);
}

export function exportMinute(event: MinutenEreignis, regeln: MinutenRegeln | null): { json: number; csv: string } {
  const minute = regulaereSpielminute(event, regeln);
  return { json: minute, csv: `${minute}'` };
}
