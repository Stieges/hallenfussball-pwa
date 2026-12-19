/**
 * Spielminute im Ereignis-Export (PR-01, @AE-023): JSON trägt die Zahl („13“), die CSV „13'“ – dieselbe Minute wie im
 * Cockpit-Verlauf und auf der Zuschauer-Seite, gerechnet aus der genauen Zeit des Ereignisses (Zt2). Nach verspätetem
 * Pfiff steht „10(+1)“ (JSON als Text, CSV gleich).
 * Die Verlängerung zeigt bis PR-25 weiter die durchlaufende Zahl („22“); „20(+n)“ kommt dort mit allen Ansichten zugleich.
 * Die Regeln des Spiels kommen aus `minutenRegelnOf` (`core/view`), dieselbe Quelle wie bei Zuschauer und Klärungsliste.
 */
import { regulaereSpielminuteKurz, type MinutenEreignis, type MinutenRegeln } from '../../../../core/match/spielminute';

export function exportMinute(event: MinutenEreignis, regeln: MinutenRegeln | null): { json: number | string; csv: string } {
  const { kurz, zahl } = regulaereSpielminuteKurz(event, regeln);
  return kurz.includes('(') ? { json: kurz, csv: kurz } : { json: zahl, csv: `${kurz}'` };
}
