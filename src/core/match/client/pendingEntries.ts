/**
 * PendingEntries (PR-7, Entscheidung E): merkt je Spiel den zuletzt eingereihten, noch nicht fertigen Eintrag
 * der `MatchCommands`-Kette. `retractLatest` löst sein Ziel daraus auf; die Anzeige fragt `has` ab
 * (`useSyncExternalStore`), damit „Rückgängig“ auch dann bedienbar bleibt, wenn der Eintrag noch nicht in der Ansicht steht.
 */
export class PendingEntries {
  private readonly open = new Map<string, Promise<string | null>>();
  private readonly listeners = new Set<() => void>();

  /** `result` ist das Ergebnis des eingereihten Befehls (ID des gespeicherten Eintrags). */
  track(matchId: string, result: Promise<string | null>): void {
    this.open.set(matchId, result);
    this.notify();
    const done = (): void => {
      // Nur der zuletzt eingereihte Eintrag schließt das Fenster (die Kette arbeitet der Reihe nach).
      if (this.open.get(matchId) === result) {
        this.open.delete(matchId);
        this.notify();
      }
    };
    result.then(done, done);
  }

  waiting(matchId: string): Promise<string | null> | null {
    return this.open.get(matchId) ?? null;
  }

  has(matchId: string): boolean {
    return this.open.has(matchId);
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
