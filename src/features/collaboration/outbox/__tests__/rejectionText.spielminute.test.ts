/**
 * Ablehnungstext und Klärungsliste (PR-01, Task 1.4, @AE-023): dieselbe Spielminute wie Cockpit, Zuschauer-Seite und Export.
 * Tor bei 12:20 → „13“; mit den Regeln des Spiels (`minutenRegelnOf`) ist auch 10:00 im Abschnitt 1 die „10“, genau wie im Cockpit.
 */
import { describe, expect, it } from 'vitest';
import type { EngineEvent, MatchContext } from '../../../../core/match/types';
import type { RejectedEntry } from '../../../../core/match/client/matchCopy';
import type { MatchReview } from '../../../../core/match/review/matchReviewTypes';
import { entryLine, type TFunction } from '../../../klaerungsliste/reviewTexts';
import { describeEvent, minuteFromClock } from '../rejectionText';

const REGELN = { abschnitte: 2, regulaerEndeMs: 20 * 60_000 };
const TEAMS: MatchContext = { matchId: 'm1', teamAId: 'team-a', teamBId: 'team-b' };

function entry(clockMs: number | null, section: number | null): RejectedEntry {
  const event: EngineEvent = { id: 'e1', type: 'GOAL', actor: 'helper', at: 1, section, clockMs, teamId: 'team-a', payload: {} };
  return { event, code: 'STALE_BASE', rejectedAt: 2 };
}

describe('@AE-023 Ablehnungstext nennt dieselbe Minute', () => {
  it('@AE-023 Tor bei 12:20 der durchlaufenden Spielzeit → Minute 13', () => {
    expect(describeEvent(entry(740_000, 2), TEAMS).values.minute).toBe('13');
    expect(minuteFromClock(740_000, 2)).toBe('13');
  });

  it('@AE-023 @AE-022 10:00 im Abschnitt 1 (Halbzeitpause) mit den Regeln des Spiels → „10“, nicht „11“', () => {
    const match = { number: 7, home: 'FC Nord', away: 'SV Süd', teamAId: 'team-a', teamBId: 'team-b', minutenRegeln: REGELN };
    expect(describeEvent(entry(600_000, 1), TEAMS, match).values.minute).toBe('10');
    expect(minuteFromClock(600_000, 1, REGELN)).toBe('10');
  });

  it('@AE-023 @AE-022 Tor bei 10:30 nach verspätetem Pfiff → „10(+1)“', () => {
    expect(minuteFromClock(630_000, 1, REGELN)).toBe('10(+1)');
  });

  it('@AE-023 @AE-022 Gegenbeispiel: ohne Regeln bleibt nur die angefangene Minute – deshalb geben die Aufrufer die Regeln mit (Klärungsliste, Ablehnungsliste)', () => {
    expect(minuteFromClock(600_000, 1)).toBe('11');
  });

  it('@AE-021 Gegenbeispiel: 2:30 ist die 3. Minute, 0:30 die 1., ohne Zeit keine Minute', () => {
    expect(minuteFromClock(150_000, 1)).toBe('3');
    expect(minuteFromClock(30_000, 1)).toBe('1');
    expect(minuteFromClock(null, 1)).toBeNull();
  });
});

function review(clockMs: number | null, section: number | null): MatchReview {
  return {
    eventId: 'e1', matchId: 'm1', matchNumber: 7, field: 1, kind: 'review', reason: 'CONTROL_LOST', detail: {}, receivedAt: 1, author: 'Tom',
    deviceLabel: null, decision: null,
    entry: { type: 'GOAL', teamId: 'team-a', section, clockMs, payload: {}, targetId: null, deviceAt: null },
  };
}
const t: TFunction = (key, options) => `${key}|${JSON.stringify(options ?? {})}`;

describe('@AE-023 Klärungsliste nennt dieselbe Minute', () => {
  it('@AE-023 Eintrag bei 12:20 im Abschnitt 2 → „Abschnitt 2, 13. Minute“ (Minute 13)', () => {
    const line = entryLine(t, review(740_000, 2), () => 'FC Nord');
    expect(line).toContain('tournament:klaerung.zeile.minute');
    expect(line).toContain('"section":2');
    expect(line).toContain('"minute":"13"');
  });

  it('@AE-023 @AE-022 Helfer-Eintrag aus der Halbzeitpause (Abschnitt 1, Uhr 10:00) mit den Regeln des Spiels → „Abschnitt 1, 10. Minute“, nicht 11', () => {
    const line = entryLine(t, review(600_000, 1), () => 'FC Nord', () => REGELN);
    expect(line).toContain('"section":1');
    expect(line).toContain('"minute":"10"');
  });

  it('@AE-023 Gegenbeispiel: die Regeln kommen je Spiel (matchId) – ein Spiel ohne Regeln zählt nur die angefangene Minute', () => {
    expect(entryLine(t, review(600_000, 1), () => 'FC Nord', () => null)).toContain('"minute":"11"');
  });

  it('@AE-023 Gegenbeispiel: ohne Zeit oder ohne Abschnitt steht keine Minute in der Zeile', () => {
    expect(entryLine(t, review(null, 2), () => 'FC Nord')).not.toContain('klaerung.zeile.minute');
    expect(entryLine(t, review(740_000, null), () => 'FC Nord')).not.toContain('klaerung.zeile.minute');
  });
});
