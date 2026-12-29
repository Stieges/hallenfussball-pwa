/**
 * „Angepfiffen“ aus Sicht eines Geräts: eine Regel für die drei Stellen, die sie brauchen (Regel D „Spiel fortsetzen“,
 * `folgespielAmFeldOf`; „Nächstes Spiel“, `useFieldMatchSelection`; Anpfiff-Sicht für die Hängend-Zeile, @SL-264). Rein, ohne React.
 *
 * Zwei Quellen, eine genügt: die Engine-Sicht des Geräts (`liveStatus`: `RUNNING`, `PAUSED`, `FINISHED`) und der gespeicherte Spielstatus
 * der Turnierkopie (`kopieStatus`: `running`, `paused`). Fehlt dem Gerät ein Live-Ereignis, verrät der Spielstatus das Spiel trotzdem.
 * Anforderung: @SL-263 (Regel D), @SL-259, @SL-162 („Nächstes Spiel“ zeigt nie ein angepfiffenes Spiel).
 */
export interface AnpfiffQuellen {
  liveStatus?: string;
  kopieStatus?: string;
}

/** Läuft das Spiel oder ruht es nach dem Anpfiff (Pause, Halbzeit, Entscheidung offen, Strafstoßschießen)? */
export function laeuftOderRuht({ liveStatus, kopieStatus }: AnpfiffQuellen): boolean {
  return liveStatus === 'RUNNING' || liveStatus === 'PAUSED' || kopieStatus === 'running' || kopieStatus === 'paused';
}

/** Ist das Spiel angepfiffen (läuft, ruht oder ist laut Engine-Sicht beendet)? */
export function istAngepfiffen(quellen: AnpfiffQuellen): boolean {
  return laeuftOderRuht(quellen) || quellen.liveStatus === 'FINISHED';
}

/**
 * Anpfiffzeit als Vergleich „wer wurde später angepfiffen“ (ms; `null` = unbekannt). Der Anpfiff laut Server ist die Ankunftszeit am Server, der Abpfiff
 * die Zeit am Gerät: Endete ein Spiel vor seinem gemerkten Anpfiff, kamen beide verspätet an (Netzausfall), und der Anpfiff sagt nichts über die
 * Reihenfolge der Spiele (@HT-003, @SL-295). Nur für Anzeige und Ton – die Sperre „Spiel fortsetzen“ rechnet wie der Server mit der Ankunftszeit.
 */
export function anpfiffBrauchbar(anpfiffMs: number | null | undefined, abpfiffMs: number | null | undefined): number | null {
  if (typeof anpfiffMs !== 'number' || Number.isNaN(anpfiffMs)) { return null; }
  return typeof abpfiffMs === 'number' && abpfiffMs < anpfiffMs ? null : anpfiffMs;
}
