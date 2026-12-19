/**
 * @AE-023 „Aber Monitor-Einblendungen und PDF nennen keine Minute am Ereignis“ (PR-01, Task 1.5, N20): Die Einblendung für Tor und Karte
 * trägt weder Spielminute noch Uhrzeit des Ereignisses. Wird eine Minute (oder die genaue Zeit, aus der sie folgt) in die Einblendung
 * aufgenommen, wird dieser Test rot – dann muss die Anforderung zuerst geändert werden.
 * Das PDF-Gegenstück steht in `src/lib/pdf/__tests__/schedulePdf.keineMinute.test.ts`.
 */
import { describe, it, expect } from 'vitest';
import type { RuntimeMatchEvent } from '../../../types/tournament';
import { boundFieldNumbers, cardIdsOf, detectOverlays } from '../monitorOverlays';
import { buildTournament, slide, withMatch } from './monitorFixture';
import { looseVs } from '../../../test/matchSlotFixtures';

/** Schlüssel, die eine Minute oder die Zeit des Ereignisses tragen würden. */
const MINUTEN_SCHLUESSEL = /minute|clock|section|abschnitt|timestampSeconds|elapsed/i;

const laeuft = (patch: Record<string, unknown> = {}) =>
  buildTournament({ matches: withMatch('match-8', { matchStatus: 'running', scoreA: 0, scoreB: 0, ...looseVs('team-berg', 'team-mitte'), ...patch }) });

/** Gelbe Karte bei 12:20 der durchlaufenden Spielzeit (13. Minute), mit genauer Zeit und Abschnitt am Ereignis. */
const gelbBei1220: RuntimeMatchEvent = {
  id: 'k1', matchId: 'match-8', timestampSeconds: 740, clockMs: 740_000, section: 2, type: 'YELLOW_CARD',
  payload: { teamId: 'team-berg', playerNumber: 7 }, scoreAfter: { home: 0, away: 0 },
};

describe('@AE-023 Monitor-Einblendungen nennen keine Minute (Task 1.5, N20)', () => {
  it('@AE-023 Tor bei 12:20: die Tor-Einblendung trägt Team, Seite, Stand und Meldezeit, aber keine Minute und keinen Abschnitt', () => {
    const vorher = laeuft();
    const nachher = laeuft({ scoreA: 1, events: [{ ...gelbBei1220, id: 'g1', type: 'GOAL', payload: { teamId: 'team-berg' }, scoreAfter: { home: 1, away: 0 } }] });
    const { goals } = detectOverlays(vorher, nachher, boundFieldNumbers([slide('sponsor', { sponsorId: 'sp-1' })]), cardIdsOf(vorher), () => 1);

    expect(goals).toHaveLength(1);
    expect(Object.keys(goals[0]).sort()).toEqual(['matchId', 'newScore', 'side', 'teamId', 'teamName', 'timestamp']);
    expect(Object.keys(goals[0]).filter((k) => MINUTEN_SCHLUESSEL.test(k))).toEqual([]);
  });

  it('@AE-023 Karte bei 12:20: die Karten-Einblendung trägt Team, Kartenart und Rückennummer, aber keine Minute und keinen Abschnitt', () => {
    const vorher = laeuft();
    const nachher = laeuft({ events: [gelbBei1220] });
    const { cards } = detectOverlays(vorher, nachher, boundFieldNumbers([slide('sponsor', { sponsorId: 'sp-1' })]), cardIdsOf(vorher), () => 1);

    expect(cards).toHaveLength(1);
    expect(Object.keys(cards[0]).sort()).toEqual(['cardType', 'matchId', 'playerNumber', 'side', 'teamId', 'teamName', 'timestamp']);
    expect(Object.keys(cards[0]).filter((k) => MINUTEN_SCHLUESSEL.test(k))).toEqual([]);
    expect(JSON.stringify(cards[0])).not.toMatch(/740|13'/);
  });
});
