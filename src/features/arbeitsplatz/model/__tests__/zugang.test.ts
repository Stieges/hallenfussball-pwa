/**
 * Zugangsregel zur Seite `/tournament/<id>/turniertag` (reine Funktion, Ebene "Regel"), aus dem Gherkin von @AB-067 (Ü-4,
 * 10 Beispielzeilen) und @AB-051 Zeile 3 (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md).
 * Reihenfolge der Prüfung: lädt, unbekannt, Rolle, Turnierzustand.
 */
import { describe, expect, it } from 'vitest';
import { turnierZustandVon, zugang, type TurnierZustand } from '../zugang';

const alleZustaende: readonly TurnierZustand[] = ['laeuft', 'abgeschlossen', 'abgebrochen'];

describe('@AB-067 Wer die Seite öffnen darf, hängt von Rolle und Lage ab, und die Leitung wird nie ausgesperrt [Regel]', () => {
  it('@AB-067 Zeile 1 [Regel] Eigentümer oder Co-Admin, Turnier läuft: die Ansicht ist offen', () => {
    expect(zugang({ rolle: 'leitung', laedt: false, unbekannt: false, turnierZustand: 'laeuft' })).toBe('offen');
  });

  it('@AB-067 Zeile 2 [Regel] Eigentümer oder Co-Admin, Turnier abgeschlossen: offen mit Hinweis, nur lesen', () => {
    expect(zugang({ rolle: 'leitung', laedt: false, unbekannt: false, turnierZustand: 'abgeschlossen' })).toBe('lesen');
  });

  it('@AB-067 Zeile 3 [Regel] Eigentümer oder Co-Admin, Turnier abgebrochen: offen mit Hinweis, nur lesen', () => {
    expect(zugang({ rolle: 'leitung', laedt: false, unbekannt: false, turnierZustand: 'abgebrochen' })).toBe('lesen');
  });

  it('@AB-067 Zeile 4 [Regel] Rolle wird noch geladen, Lage beliebig: ein Ladezustand, nie "kein Recht"', () => {
    for (const rolle of ['leitung', 'helfer', 'betrachter', 'keine'] as const) {
      for (const turnierZustand of alleZustaende) {
        expect(zugang({ rolle, laedt: true, unbekannt: false, turnierZustand })).toBe('laedt');
      }
    }
  });

  it('@AB-067 Zeile 5 [Regel] Rolle unbekannt, Gerät ohne Netz, kein Gedächtnis: den Stand nur lesend zeigen', () => {
    expect(zugang({ rolle: 'keine', laedt: false, unbekannt: true, turnierZustand: 'laeuft' })).toBe('lesen');
  });

  it('@AB-067 Zeile 6 [Regel] Helfer, Turnier läuft: die heutige Ansicht desselben Felds öffnet statt dieser Seite', () => {
    expect(zugang({ rolle: 'helfer', laedt: false, unbekannt: false, turnierZustand: 'laeuft' })).toBe('heutige');
  });

  it('@AB-067 Zeile 7 [Regel] Helfer, abgeschlossen oder abgebrochen: dieselbe Seite wie bei fehlendem Recht', () => {
    expect(zugang({ rolle: 'helfer', laedt: false, unbekannt: false, turnierZustand: 'abgeschlossen' })).toBe('keinRecht');
    expect(zugang({ rolle: 'helfer', laedt: false, unbekannt: false, turnierZustand: 'abgebrochen' })).toBe('keinRecht');
  });

  it('@AB-067 Zeile 8 [Regel] befristet bis zur Betrachter-Scheibe: Betrachter, Lage beliebig: dieselbe Seite wie bei fehlendem Recht', () => {
    for (const turnierZustand of alleZustaende) {
      expect(zugang({ rolle: 'betrachter', laedt: false, unbekannt: false, turnierZustand })).toBe('keinRecht');
    }
  });

  it('@AB-067 Zeile 9 [Regel] Rolle unbekannt, Schreibrecht offen gelassen, Gerät ohne Netz: nur lesend, keine Umleitung wie bei einem Helfer', () => {
    // L7 (useCan): bei unbekannter Rolle bleibt `writeMatchData` offen, das Recht allein sähe aus wie ein Helfer.
    const ergebnis = zugang({ rolle: 'helfer', laedt: false, unbekannt: true, turnierZustand: 'laeuft' });
    expect(ergebnis).toBe('lesen');
    expect(ergebnis).not.toBe('heutige');
  });

  it('@AB-067 Zeile 10 [Regel] nicht angemeldet, keine Rolle, Lage beliebig: dieselbe Seite wie bei fehlendem Recht', () => {
    for (const turnierZustand of alleZustaende) {
      expect(zugang({ rolle: 'keine', laedt: false, unbekannt: false, turnierZustand })).toBe('keinRecht');
    }
  });
});

describe('@AB-051 Zeile 3 (befristet ausgesetzt bis zur Betrachter-Scheibe) [Regel]', () => {
  // Zeile 3: "Olli hat nur das Recht, Ergebnisse anzusehen": das Cockpit nur zum Lesen. In Scheibe 1 gilt für einen Betrachter
  // "kein Recht" (@AB-067 Zeile 8); der Test wird mit der Betrachter-Scheibe grün (Record, Abschnitt Geparkt: Verantwortlich Daniel).
  it.fails('@AB-051 Zeile 3 [Regel] Betrachter mit Ansehen-Recht sieht das Cockpit zum Lesen (it.fails bis Betrachter-Scheibe, Record @AB-051 "befristet ausgesetzt", C-ARBEITSPLATZ-BETRACHTER-SCHEIBE)', () => {
    expect(zugang({ rolle: 'betrachter', laedt: false, unbekannt: false, turnierZustand: 'laeuft' })).toBe('lesen');
  });
});

describe('Turnierzustand aus dem Lebenszyklus (Hilfsfunktion zu @AB-067 Zeilen 1 bis 3) [Regel]', () => {
  it('@AB-067 Zeilen 1 bis 3 [Regel] finished ist abgeschlossen, cancelled abgebrochen, alles andere läuft', () => {
    expect(turnierZustandVon('finished')).toBe('abgeschlossen');
    expect(turnierZustandVon('cancelled')).toBe('abgebrochen');
    expect(turnierZustandVon('fixed')).toBe('laeuft');
    expect(turnierZustandVon('draft')).toBe('laeuft');
    expect(turnierZustandVon(undefined)).toBe('laeuft');
  });
});
