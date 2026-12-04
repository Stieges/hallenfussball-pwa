/**
 * Ablehnungstext und Klärungsliste (PR-01, Task 1.4, @AE-023): dieselbe Spielminute wie Cockpit, Zuschauer-Seite und Export.
 * Tor bei 12:20 → „13“. Diese beiden Stellen kennen die Abschnittslänge nicht (Befund im PR-Text): die Grenze 10:00 am Abschnittsende
 * ist dort nicht gelöst.
 */
import { describe, expect, it } from 'vitest';
import type { EngineEvent, MatchContext } from '../../../../core/match/types';
import type { RejectedEntry } from '../../../../core/match/client/matchCopy';
import type { MatchReview } from '../../../../core/match/review/matchReviewTypes';
import { entryLine, type TFunction } from '../../../klaerungsliste/reviewTexts';
import { describeEvent, minuteFromClock } from '../rejectionText';

const TEAMS: MatchContext = { matchId: 'm1', teamAId: 'team-a', teamBId: 'team-b' };

function entry(clockMs: number | null, section: number | null): RejectedEntry {
  const event: EngineEvent = { id: 'e1', type: 'GOAL', actor: 'helper', at: 1, section, clockMs, teamId: 'team-a', payload: {} };
  return { event, code: 'STALE_BASE', rejectedAt: 2 };
}

describe('@AE-023 Ablehnungstext nennt dieselbe Minute', () => {
  it('@AE-023 Tor bei 12:20 der durchlaufenden Spielzeit → Minute 13', () => {
    expect(describeEvent(entry(740_000, 2), TEAMS).values.minute).toBe(13);
    expect(minuteFromClock(740_000, 2)).toBe(13);
  });

  it('@AE-021 Gegenbeispiel: 2:30 ist die 3. Minute, 0:30 die 1., ohne Zeit keine Minute', () => {
    expect(minuteFromClock(150_000, 1)).toBe(3);
    expect(minuteFromClock(30_000, 1)).toBe(1);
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
    expect(line).toContain('"minute":13');
  });

  it('Gegenbeispiel: ohne Zeit oder ohne Abschnitt steht keine Minute in der Zeile', () => {
    expect(entryLine(t, review(null, 2), () => 'FC Nord')).not.toContain('klaerung.zeile.minute');
    expect(entryLine(t, review(740_000, null), () => 'FC Nord')).not.toContain('klaerung.zeile.minute');
  });
});
