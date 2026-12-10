/**
 * Regeln „letztes beendetes Spiel“ (reine Funktion, Ebene „Regel“): @AB-051 Zeilen 1 und 2, @AB-067 Zeilen 2 und 3 (Stand nach Abschluss und Abbruch).
 */
import { describe, expect, it } from 'vitest';
import { teamSlot } from '../../../../core/models/matchSlot';
import type { Match } from '../../../../types/tournament';
import { letztesBeendetesSpiel } from '../letztesSpiel';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const spiel = (id: string, nummer: number, minute: number, extra: Partial<Match> = {}): Match => ({
  id, field: 1, round: 1, matchNumber: nummer, slotA: teamSlot(A), slotB: teamSlot(B), matchStatus: 'finished',
  scheduledTime: new Date(2026, 11, 12, 9, minute), ...extra,
});

describe('@AB-051 Nach Abschluss und Abbruch zeigt die Tafel das letzte beendete Spiel (Endstand) [Regel]', () => {
  it('@AB-051 Zeile 1 [Regel] abgeschlossen: der Endstand ist das Spiel mit dem spätesten Anstoß', () => {
    const alle = [spiel('a', 1, 0), spiel('c', 3, 30), spiel('b', 2, 15)];
    expect(letztesBeendetesSpiel(alle, alle)?.id).toBe('c');
  });

  it('Zusatz (ohne Kennung) zu @AB-051 [Regel] bei gleichem Anstoß gewinnt die höhere Spielnummer', () => {
    const alle = [spiel('a', 1, 0), spiel('b', 2, 0)];
    expect(letztesBeendetesSpiel(alle, alle)?.id).toBe('b');
  });

  it('Zusatz (ohne Kennung) zu @AB-051 [Regel] ein Spiel mit Ergebnis gilt als beendet, ein angesetztes ohne Ergebnis nicht', () => {
    const alle = [spiel('a', 1, 0, { matchStatus: 'scheduled', scoreA: 1, scoreB: 0 }), spiel('b', 2, 10, { matchStatus: 'scheduled' })];
    expect(letztesBeendetesSpiel(alle, alle)?.id).toBe('a');
  });

  it('@AB-051 Zeile 2 [Regel] abgebrochen, ein Teil der Spiele beendet: der Stand ist das letzte beendete Spiel, angesetzte Spiele zählen nicht', () => {
    const alle = [spiel('a', 1, 0), spiel('b', 2, 15), spiel('c', 3, 30, { matchStatus: 'scheduled' })];
    expect(letztesBeendetesSpiel(alle, alle)?.id).toBe('b');
  });

  it('Zusatz (ohne Kennung) zu @AB-051 [Regel] ohne beendetes Spiel gibt es keins', () => {
    const alle = [spiel('a', 1, 0, { matchStatus: 'scheduled' })];
    expect(letztesBeendetesSpiel(alle, alle)).toBeUndefined();
  });
});
