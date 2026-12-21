/**
 * Sicherung gegen stillen Textverlust (@DR-058, @DR-039): der Zeichner zerlegt eine Zeile in Zellen (nach Spalte, nach Lage).
 * Die Zellen zusammen müssen genau die Textstücke der Zeile sein; fällt eines durch, würde ein Wort im PDF fehlen, ohne dass es
 * jemand merkt. Lieber keine Datei als eine mit fehlendem Wort (@DR-013): die Prüfung wirft.
 */
import type { TextRun } from '../model/types';

/** Wirft, wenn ein Stück des Ganzen in keinem Teil steht, in mehreren steht oder ein Teil ein Stück enthält, das nicht zum Ganzen gehört (Vergleich nach Identität). */
export function assertPartition(parts: ReadonlyArray<readonly TextRun[]>, whole: readonly TextRun[], where: string): void {
  const seen = new Map<TextRun, number>();
  for (const run of parts.flat()) {
    seen.set(run, (seen.get(run) ?? 0) + 1);
  }
  const members = new Set(whole);
  for (const run of seen.keys()) {
    if (!members.has(run)) {
      throw new Error(`${where}: Textstück „${run.text}“ gehört nicht zur Zeile, wird aber gezeichnet`);
    }
  }
  for (const run of whole) {
    const count = seen.get(run) ?? 0;
    if (count === 0) {
      throw new Error(`${where}: Textstück „${run.text}“ fehlt in den Zellen (läge in keiner Spalte)`);
    }
    if (count > 1) {
      throw new Error(`${where}: Textstück „${run.text}“ steht doppelt in den Zellen`);
    }
  }
}
