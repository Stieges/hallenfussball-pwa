/**
 * Zeitvorgaben des Arbeitsplatzes (Plan „Laufendes Spiel und Ereignisse“, PR-09 Task 9.0).
 *
 * Alles Echtzeit in Millisekunden und nur hier: Fenster-Regeln (`fenster.ts`) und Zeitgeber der
 * Oberfläche lesen ausschließlich diese Werte. Zwei getrennte Fenster, nie eine gemeinsame
 * Variable: 30 s nach dem Abpfiff (@AP-015) und 45 s bei Ereignissen (@AE-024, @AE-027, @AE-062).
 *
 * Rest (Auflage Review 4): `halten` verdoppelt `HOLD_MS` (`ui/atoms/HoldButton.tsx`); der Halteknopf
 * bleibt in diesem Schritt unverändert.
 */
export const ZEIT = {
  /** Halten bzw. Doppeltipp: 1 s. */
  halten: 1000,
  /** Bedenkzeit nach „Spiel beenden“: 5 s. */
  bedenk: 5000,
  /** Schnellauswahl und Streifen nach dem Tor: 8 s ab der letzten Eingabe. */
  auswahl: 8000,
  /** Streifen und Schnellauswahl insgesamt höchstens 20 s ab dem Tor. */
  auswahlMax: 20000,
  /** Rückgängig nach dem Abpfiff: 30 s (@AP-015). */
  rueckgaengigAbpfiff: 30000,
  /** Rückgängig und Wiederherstellen bei Ereignissen: 45 s (@AE-024, @AE-027, @AE-062). */
  rueckgaengigEreignis: 45000,
  /** Hinweis „Spiel wieder offen“: 10 s. */
  hinweisWiederOffen: 10000,
  /** Verfall der Rückfrage „Foul: 1 oder 2?“: 3 s. */
  rueckfrage: 3000,
} as const;

export type ZeitSchluessel = keyof typeof ZEIT;
