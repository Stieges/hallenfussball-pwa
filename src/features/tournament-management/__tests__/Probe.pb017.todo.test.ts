/**
 * Bündel B11 (Beads hf-xos.11): @PB-017 „In der Probe besetzte Plätze der Finalrunde sind nach dem Ende wieder offen“
 * (Record `2026-10-05_probe-vor-dem-turnier`).
 *
 * Gegeben in der Probe sind alle Spiele von Gruppe A und Gruppe B beendet, und die App hat Halbfinale 1 mit FC Nord gegen
 * SG Mitte besetzt · Wenn Olli die Probe beendet · Dann zeigt Halbfinale 1 wieder „Erster Gruppe A gegen Zweiter Gruppe B“.
 *
 * Nicht prüfbar: Der Probe-Modus („Probe starten“, „Probe beenden“) steht auf `origin/main` nicht im Code – es gibt nur
 * „Kopie fürs Proben“ (`CopyTournamentDialog`). Es gibt keine Stelle, an der ein Test „Probe beenden“ aufrufen könnte.
 * Sobald der Probe-Modus gebaut ist, wird aus dem Platzhalter ein regulärer Test.
 */
import { describe, it } from 'vitest';

describe('@PB-017 Probe beenden gibt besetzte Plätze der Finalrunde wieder frei', () => {
  it.todo('@PB-017 Halbfinale 1 zeigt nach „Probe beenden“ wieder „Erster Gruppe A gegen Zweiter Gruppe B“ (Probe-Modus noch nicht gebaut)');
});
