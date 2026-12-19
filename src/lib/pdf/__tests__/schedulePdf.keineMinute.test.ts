/**
 * @AE-023 „Aber Monitor-Einblendungen und PDF nennen keine Minute am Ereignis“ (PR-01, Task 1.5, N20): Das Endstand-PDF mit Siegerehrung
 * und Torschützenliste nennt keine Spielminute („13'“, „20(+2)“, „13. Minute“); die Torschützenzeile hat keine Zeitangabe. Wird eine
 * Minute ins PDF aufgenommen, wird dieser Test rot – dann muss die Anforderung zuerst geändert werden.
 * Das Gegenstück für die Monitor-Einblendungen steht in `src/features/monitor-display/__tests__/monitorOverlays.keineMinute.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { endstandHallencup, endstandPages, HALLENCUP_SCHUETZEN } from './endstandSupport';

const MINUTEN_SCHLUESSEL = /minute|clock|section|abschnitt|timestamp/i;

describe('@AE-023 PDF nennt keine Minute am Ereignis (Task 1.5, N20)', () => {
  it('@AE-023 Torschützenzeilen des Endstands tragen keine Minute und keine Zeit (nur Rang, Verein, Nummer, Tore)', () => {
    const spieler = HALLENCUP_SCHUETZEN.filter((row) => row.kind === 'player');

    expect(spieler.length).toBeGreaterThan(0);
    for (const row of spieler) {
      expect(Object.keys(row).filter((k) => MINUTEN_SCHLUESSEL.test(k))).toEqual([]);
    }
  });

  it('@AE-023 kein Text im Endstand-PDF (Siegerehrung, Torschützen) ist eine Spielminute: weder „13\'“ noch „20(+2)“ noch „13. Minute“ (Regeltexte wie „10 Minuten“ sind keine Ereignisminute)', async () => {
    const pages = await endstandPages(endstandHallencup());
    const texte = pages.flatMap((page) => page.texts.map((t) => t.str.trim())).filter((t) => t !== '');

    expect(texte.length).toBeGreaterThan(20);
    expect(texte.filter((t) => /^\d+'$|\(\+\d+\)|\d+\. Minute|[Ss]pielminute/.test(t))).toEqual([]);
  });
});
