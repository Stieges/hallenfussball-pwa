/**
 * „Verstanden“ an der Zeile eines abgewiesenen „Spiel fortsetzen“ (@SL-147): die Zeile bleibt je Gerät weg, auch nach dem Neuladen.
 * Schlüssel ist die Kennung des Eintrags; ohne Speicher (privates Fenster) gilt es bis zum Neuladen.
 */
const SCHLUESSEL = 'fortsetzen-pruefung-quittiert';
const imSpeicher = new Set<string>();

function gemerkt(): string[] {
  try {
    const roh: unknown = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '[]');
    return Array.isArray(roh) ? roh.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function istQuittiert(eventId: string): boolean {
  return imSpeicher.has(eventId) || gemerkt().includes(eventId);
}

export function quittiere(eventId: string): void {
  imSpeicher.add(eventId);
  try {
    // nur die jüngsten: die Liste wächst sonst über die Saison
    localStorage.setItem(SCHLUESSEL, JSON.stringify([...gemerkt(), eventId].slice(-50)));
  } catch {
    // Speicher gesperrt oder voll: der Merker oben reicht bis zum Neuladen
  }
}

/** Nur Tests: alle Merker vergessen. */
export function vergesseQuittierte(): void {
  imSpeicher.clear();
}
