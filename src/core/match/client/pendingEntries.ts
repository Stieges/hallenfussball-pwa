/**
 * PendingEntries (PR-7, Entscheidung E): merkt je Spiel den zuletzt eingereihten, noch nicht fertigen Eintrag
 * der `MatchCommands`-Kette. `retractLatest` löst sein Ziel daraus auf; die Anzeige fragt `has` ab
 * (`useSyncExternalStore`), damit „Rückgängig“ auch dann bedienbar bleibt, wenn der Eintrag noch nicht in der Ansicht steht.
 */
export class PendingEntries {
  private readonly open = new Map<string, Promise<string | null>>();
  /** Spiele, deren wartender Befehl bei einer Ablehnung „ohne Eintrag“ endet (zweiter Anpfiff, @SL-273). */
  private readonly lenient = new Set<string>();
  /** Spiele, deren offener Befehl nur ein Abpfiff ist: er wird abgewartet (Noop erkennen), ist aber kein „wartender Eintrag“ der Anzeige. */
  private readonly endOnly = new Set<string>();
  private readonly listeners = new Set<() => void>();

  /** `result` ist das Ergebnis des eingereihten Befehls (ID des gespeicherten Eintrags). */
  track(matchId: string, result: Promise<string | null>, rejectionEndsWithoutEntry = false, endOnly = false): void {
    this.open.set(matchId, result);
    if (endOnly) { this.endOnly.add(matchId); } else { this.endOnly.delete(matchId); }
    if (rejectionEndsWithoutEntry) { this.lenient.add(matchId); } else { this.lenient.delete(matchId); }
    this.notify();
    const done = (): void => {
      // Nur der zuletzt eingereihte Eintrag schließt das Fenster (die Kette arbeitet der Reihe nach).
      if (this.open.get(matchId) === result) {
        this.open.delete(matchId);
        this.lenient.delete(matchId);
        this.endOnly.delete(matchId);
        this.notify();
      }
    };
    result.then(done, done);
  }

  waiting(matchId: string): Promise<string | null> | null {
    return this.open.get(matchId) ?? null;
  }

  /** Endet der wartende Befehl bei einer Ablehnung ohne Eintrag (statt „nicht gespeichert“)? */
  rejectionEndsWithoutEntry(matchId: string): boolean {
    return this.lenient.has(matchId);
  }

  /** Wartet ein Eintrag (nicht nur ein Abpfiff)? */
  has(matchId: string): boolean {
    return this.open.has(matchId) && !this.endOnly.has(matchId);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
