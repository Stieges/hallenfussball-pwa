/**
 * ZEIT (PR-09 Task 9.0): jede Zahl gleich dem Wert der Anforderung; zwei getrennte Schlüssel für
 * 30 s (nach dem Abpfiff, @AP-015) und 45 s (Ereignisse, @AE-024, @AE-027, @AE-062).
 * Werte aus dem Gherkin: 8 s Streifen und höchstens 20 s ab dem Tor (@AE-035).
 */
import { describe, expect, it } from 'vitest';
import { ZEIT } from '../zeitfenster';

describe('ZEIT (Zeitvorgaben des Arbeitsplatzes)', () => {
  it('@AP-015 Rückgängig nach dem Abpfiff: 30 Sekunden', () => {
    expect(ZEIT.rueckgaengigAbpfiff).toBe(30 * 1000);
  });

  it('@AE-024 @AE-027 @AE-062 Rückgängig und Wiederherstellen bei Ereignissen: 45 Sekunden', () => {
    expect(ZEIT.rueckgaengigEreignis).toBe(45 * 1000);
  });

  it('@AE-035 Streifen und Schnellauswahl: 8 Sekunden, insgesamt höchstens 20 Sekunden ab dem Tor', () => {
    expect(ZEIT.auswahl).toBe(8 * 1000);
    expect(ZEIT.auswahlMax).toBe(20 * 1000);
  });

  it('Halten 1 s, Bedenkzeit 5 s, Hinweis „Spiel wieder offen“ 10 s, Rückfrage-Verfall 3 s (Plan, Global Constraints)', () => {
    expect(ZEIT.halten).toBe(1000);
    expect(ZEIT.bedenk).toBe(5000);
    expect(ZEIT.hinweisWiederOffen).toBe(10000);
    expect(ZEIT.rueckfrage).toBe(3000);
  });

  it('zwei getrennte Fenster, nie eine gemeinsame Variable: 30 s und 45 s sind verschiedene Schlüssel mit verschiedenem Wert', () => {
    expect(Object.keys(ZEIT)).toEqual(expect.arrayContaining(['rueckgaengigAbpfiff', 'rueckgaengigEreignis']));
    expect(ZEIT.rueckgaengigAbpfiff).not.toBe(ZEIT.rueckgaengigEreignis);
  });

  it('alle Werte sind positive ganze Millisekunden', () => {
    for (const wert of Object.values(ZEIT)) {
      expect(Number.isInteger(wert) && wert > 0).toBe(true);
    }
  });
});
