/**
 * Warten auf den Server, ohne eine Eingabe daran zu hängen (@EK-033, @FU-146): ein verbundenes WLAN ohne Antwort lässt eine
 * Anfrage sonst beliebig lange offen.
 */

/** So lange wartet eine Eingabe höchstens auf eine Antwort des Servers, bevor der lokal bekannte Stand gilt. */
export const NACHLESE_GRENZE_MS = 1500;

/**
 * Antwort von `anfrage`, höchstens `grenzeMs` lang erwartet (Vorgabe: die kurze Grenze fürs Eintragen); `null` = bis dahin keine. Ein Fehler vor der Grenze wird
 * weitergereicht; eine spätere Antwort oder ein später Fehler bleibt für den Wartenden ohne Folgen.
 */
export async function binnenGrenze<T>(anfrage: Promise<T>, grenzeMs: number = NACHLESE_GRENZE_MS): Promise<{ antwort: T } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const grenze = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), grenzeMs); });
  try {
    return await Promise.race([anfrage.then((antwort) => ({ antwort })), grenze]);
  } finally {
    clearTimeout(timer);
  }
}
