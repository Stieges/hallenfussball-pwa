/**
 * Merker „Spiel wieder offen“ (@AP-045): nach einem ANGENOMMENEN „Spiel fortsetzen“ steht 10 Sekunden lang der Hinweis „Halle informieren“.
 * Der Merker hängt am Spiel, nicht am Cockpit-Hook: die Zeile über dem nächsten Spiel setzt Spiel 11 fort und das Cockpit wechselt danach zu Spiel 11,
 * der Hinweis steht dann dort. Zeit in ms (Wanduhr); `ZEIT.hinweisWiederOffen` ist die einzige Quelle der Dauer. Rein bis auf den modulweiten Speicher.
 */
import { ZEIT } from '../../../core/match/zeitfenster';

const bis = new Map<string, number>();
const abonnenten = new Set<() => void>();

/** Das Spiel wurde soeben fortgesetzt (angenommen): ab `jetzt` 10 Sekunden. */
export function merkeWiederOffen(matchId: string, jetzt: number): void {
  bis.set(matchId, jetzt + ZEIT.hinweisWiederOffen);
  abonnenten.forEach((fn) => { fn(); });
}

/** Wann der Hinweis für das Spiel endet (ms), oder `null`, wenn er nicht (mehr) steht. */
export function wiederOffenBis(matchId: string, jetzt: number): number | null {
  const ende = bis.get(matchId);
  return ende !== undefined && jetzt < ende ? ende : null;
}

export function abonniereWiederOffen(fn: () => void): () => void {
  abonnenten.add(fn);
  return () => { abonnenten.delete(fn); };
}

/** Nur Tests: alle Merker vergessen. */
export function vergesseWiederOffen(): void {
  bis.clear();
}
