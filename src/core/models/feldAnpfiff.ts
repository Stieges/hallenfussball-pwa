/**
 * „Angepfiffen“ aus Sicht eines Geräts: eine Regel für die drei Stellen, die sie brauchen (Regel D „Spiel fortsetzen“,
 * `useFolgespielAmFeld`; „Nächstes Spiel“, `useFieldMatchSelection`; Anpfiff-Sicht für die Hängend-Zeile, @SL-264). Rein, ohne React.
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
