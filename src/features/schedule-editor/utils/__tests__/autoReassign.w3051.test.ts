/**
 * @W3-051 / @W3-046: Die Automatik des Spielplan-Editors („Schiedsrichter automatisch zuweisen“) teilt einen Schiedsrichter nie zwei
 * gleichzeitigen Spielen zu, rechnet mit der Dauer des Spiels und lässt ein Spiel offen, wenn niemand frei ist.
 */
import { describe, expect, it } from 'vitest';
import { autoReassignReferees } from '../autoReassign';
import type { Match, RefereeConfig } from '../../../../types/tournament';
import { vs, testUuid } from '../../../../test/matchSlotFixtures';

const um = (zeit: string): Date => new Date(`2026-11-28T${zeit}:00`);
const spiel = (id: string, zeit: string, extra: Partial<Match> = {}): Match =>
  ({ id, round: 1, field: 1, matchStatus: 'scheduled', scheduledTime: um(zeit), ...vs(testUuid(1), testUuid(2)), ...extra });
const einSR: RefereeConfig = { mode: 'organizer', numberOfReferees: 1, maxConsecutiveMatches: 0 };
const vergeben = (matches: Match[], timing?: { groupPhaseGameDuration: number; finalRoundGameDuration?: number; gamePeriods?: number; halftimeBreak?: number }) =>
  autoReassignReferees(matches, einSR, { target: 'referee', optimizeForFairness: true, ...(timing ? { timing } : {}) }).changes.map(c => c.matchId);

describe('@W3-046 Automatik: ein Schiedsrichter nie auf zwei Spielen zur selben Zeit', () => {
  it('zwei gleichzeitige offene Spiele, ein freier Schiedsrichter: nur eines wird besetzt', () => {
    expect(vergeben([spiel('a', '10:00'), spiel('b', '10:00', { field: 2 })], { groupPhaseGameDuration: 10 })).toEqual(['a']);
  });

  it('20-Minuten-Spiele mit Teilüberschneidung (10:00 und 10:15): keine Doppelbesetzung', () => {
    expect(vergeben([spiel('a', '10:00', { referee: 1 }), spiel('b', '10:15', { field: 2 })], { groupPhaseGameDuration: 20 })).toEqual([]);
  });

  it('Finalspiel mit eigener Dauer (25 Min.) und Halbzeiten zählt mit seiner Dauer', () => {
    const final = spiel('a', '10:00', { referee: 1, isFinal: true });
    const spaeter = spiel('b', '10:20', { field: 2 });
    expect(vergeben([final, spaeter], { groupPhaseGameDuration: 10, finalRoundGameDuration: 25 })).toEqual([]);
    expect(vergeben([final, spaeter], { groupPhaseGameDuration: 10, gamePeriods: 2, halftimeBreak: 5 })).toEqual(['b']);
  });

  it('Gegenbeispiel: 10-Minuten-Spiele nacheinander (10:00, 10:12): der Schiedsrichter pfeift beide', () => {
    expect(vergeben([spiel('a', '10:00'), spiel('b', '10:12')], { groupPhaseGameDuration: 10 })).toEqual(['a', 'b']);
  });
});
