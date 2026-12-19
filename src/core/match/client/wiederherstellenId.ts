/**
 * Feste Ereignis-ID für „Wiederherstellen“ (Plan PR-09 Task 9.3, @AE-027).
 *
 * Wiederherstellen legt ein neues Ereignis gleichen Typs an. Zwei Geräte, die dasselbe Rückgängig
 * (dieselbe ID des RETRACT-Ereignisses) wiederherstellen, bauen dieselbe ID; der Server erkennt das
 * zweite als Wiederholung (`duplicate`) statt ein zweites Tor oder Foul anzulegen. Rein, Muster
 * `autoEndId.ts`.
 */
import { uuidAusText } from './autoEndId';

export function wiederherstellenId(rueckgaengigEventId: string): string {
  return uuidAusText(`wiederherstellen|${rueckgaengigEventId}`);
}
