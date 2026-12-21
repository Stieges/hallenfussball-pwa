/**
 * Handy-Ansicht der Finalrunde in der Testumgebung.
 *
 * Hintergrund: `FinalStageSchedule` blendet die Karte (`.mobile-view`) per Stylesheet aus und zeigt sie nur unter der
 * Medienabfrage `mediaQueries.tabletDown`. jsdom wertet Medienabfragen in Stylesheets nicht aus, seit 31 gilt aber das
 * Grundstil `display: none` wirklich – Tippen und Fokus in der Karte gehen dann ins Leere (in jsdom 30 stand die Karte
 * trotzdem im Fokus). Dieser Helfer macht die Karte
 * sichtbar, wie es die Medienabfrage am Handy tut. Die Tabelle bleibt stehen: einige Tests bedienen Tabelle und Karte
 * nacheinander. Die Anforderungen („Finalrunden-Karte (Handy)“) bleiben unverändert.
 */
const KENNUNG = 'test-handy-ansicht';

export function zeigeHandyAnsicht(): void {
  if (document.getElementById(KENNUNG)) {
    return;
  }
  const stil = document.createElement('style');
  stil.id = KENNUNG;
  stil.textContent = '.final-stage-schedule .mobile-view { display: block !important; }';
  document.head.appendChild(stil);
}

export function entferneHandyAnsicht(): void {
  document.getElementById(KENNUNG)?.remove();
}
