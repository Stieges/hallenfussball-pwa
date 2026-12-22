/**
 * Sicherung gegen stillen Textverlust (@DR-058, @DR-039): der Zeichner zerlegt eine Zeile in Zellen (nach Spalte, nach Lage).
 * Die Zellen zusammen müssen genau die Textstücke der Zeile sein. Im Test wirft die Prüfung (wie `strictTags`): ein Fehler im
 * Modell fällt sofort auf. In Produktion bricht sie den Export nicht ab, das Papier bleibt vollständig: fehlende Stücke werden in
 * die letzte Zelle gezeichnet (Lesereihenfolge und Struktur leiden nur dort), doppelte nur einmal, fremde gar nicht.
 */
import type { TextRun } from '../model/types';

const isTestRun = (): boolean => import.meta.env.MODE === 'test';

/**
 * Prüft die Zerlegung und liefert die Teile, die gezeichnet werden. Im Test (`strict`) wirft sie bei fehlendem, doppeltem oder
 * fremdem Stück (Vergleich nach Identität); sonst gleicht sie aus (siehe oben).
 */
export function reconcileParts(parts: ReadonlyArray<readonly TextRun[]>, whole: readonly TextRun[], where: string, strict: boolean = isTestRun()): TextRun[][] {
  const members = new Set(whole);
  const counts = new Map<TextRun, number>();
  const result = parts.map(part => part.filter(run => {
    if (!members.has(run)) {
      if (strict) {
        throw new Error(`${where}: Textstück „${run.text}“ gehört nicht zur Zeile, wird aber gezeichnet`);
      }
      return false;
    }
    const seen = counts.get(run) ?? 0;
    counts.set(run, seen + 1);
    if (seen > 0 && strict) {
      throw new Error(`${where}: Textstück „${run.text}“ steht doppelt in den Zellen`);
    }
    return seen === 0;
  }));
  const missing = whole.filter(run => !counts.has(run));
  if (missing.length > 0) {
    if (strict) {
      throw new Error(`${where}: Textstück „${missing[0]?.text ?? ''}“ fehlt in den Zellen (läge in keiner Spalte)`);
    }
    const last = result.length - 1;
    if (last >= 0) {
      result[last] = [...(result[last] ?? []), ...missing];
    }
  }
  return result;
}
