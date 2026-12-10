/**
 * Fortsetzen PR-5 – Frist 30 Sekunden (Tippzeit am Gerät) und Fortsetzen nach einem Abpfiff von Hand, Ebene [Engine].
 * Testwerte aus dem Gherkin (docs/anforderungen/2026-10-02_spiel-leiten.md @SL-147, @SL-146, @SL-074; 2026-11-30_arbeitsplatz-laufendes-spiel.md
 * @AP-015): 20 s / 30 s gelten, 31 s nicht mehr; die Rechenfunktion prüft die Tippzeit (`at`) – wie lange die Meldung unterwegs war, kennt
 * nur der Server (@SL-147, `append_match_events`). Der SQL-Zwilling läuft über dieselben Fixtures (scripts/match-engine-parity.sh).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { continueLog } from '../reduceMatch';
import { initialState } from '../applyEvent';
import type { EngineEvent, MatchContext } from '../types';
import { CONTINUE_ARRIVAL_WINDOW_MS, CONTINUE_WINDOW_MS } from '../handlers/reopen';

interface FixtureDoc { ctx: MatchContext; events: EngineEvent[] }

function lauf(datei: string) {
  const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '__fixtures__', datei), 'utf-8')) as FixtureDoc;
  const ergebnis = continueLog(initialState(doc.ctx), doc.events, doc.ctx);
  const reopens = doc.events.map((e, i) => ({ e, r: ergebnis.results[i] })).filter((x) => x.e.type === 'REOPEN');
  return { state: ergebnis.state, reopens: reopens.map((x) => x.r), alle: ergebnis.results };
}

describe('Fortsetzen PR-5 [Engine]: Frist 30 Sekunden an der Tippzeit', () => {
  it('[Engine] @SL-147 Zeile 1: 20 Sekunden nach dem Abpfiff gewählt (auch wenn die Meldung später ankommt): läuft Spiel 11 weiter', () => {
    const l = lauf('62a-fortsetzen-helfer-20s.json');
    expect(l.reopens[0].status).toBe('accepted');
    expect(l.state.status).toBe('running');
  });

  it('[Engine] @SL-147 Zeile 3 (Gegenstück zur Gerätezeit): die Rechenfunktion nimmt nur Tippzeiten bis 30 Sekunden an – die Serverprüfung gegen die eigene Uhr steht in append_match_events', () => {
    expect(CONTINUE_WINDOW_MS).toBe(30_000);
    expect(CONTINUE_ARRIVAL_WINDOW_MS).toBe(120_000);
  });

  it('[Engine] @SL-147 Grenze: 29,9 Sekunden nach dem Abpfiff getippt (Zustellung 400 ms ändert an der Tippzeit nichts): angenommen', () => {
    const l = lauf('62g-fortsetzen-helfer-29s900.json');
    expect(l.reopens[0].status).toBe('accepted');
    expect(l.state.status).toBe('running');
  });

  it('[Engine] @SL-147 Grenze: genau 30 Sekunden nach dem Abpfiff getippt: angenommen (bis einschließlich 30 Sekunden)', () => {
    expect(lauf('62b-fortsetzen-helfer-30s-grenze.json').reopens[0].status).toBe('accepted');
  });

  it('[Engine] @SL-147 Grenze: 30,1 Sekunden nach dem Abpfiff getippt: abgelehnt, Spiel bleibt beendet', () => {
    const l = lauf('62h-fortsetzen-helfer-30s100.json');
    expect(l.reopens[0]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN_ACTOR', detail: { reason: 'CONTINUE_WINDOW_EXPIRED' } });
    expect(l.state.status).toBe('finished');
  });
});

describe('Fortsetzen PR-5 [Engine]: nach einem Abpfiff von Hand, so oft wie nötig', () => {
  it('[Engine] @AP-015 Zeile 1 (Zusatz @SL-074): von Hand bei 3:00 abgepfiffen, 20 Sekunden danach: läuft mit der Restzeit von vorher weiter, Stand 2:1', () => {
    const l = lauf('64e-fortsetzen-nach-abpfiff-von-hand-20s.json');
    expect(l.reopens[0].status).toBe('accepted');
    expect(l.state.clock.elapsedMs).toBe(180_000);
    expect([l.state.scores.teamA.regular, l.state.scores.teamB.regular]).toEqual([2, 1]);
  });

  it('[Engine] @AP-015 Zeile 4 (Zusatz @SL-074): das Helfer-Gerät mit Steuerrecht setzt nach Hand-Abpfiff auch ein zweites Mal fort', () => {
    const l = lauf('64f-fortsetzen-zweimal-nach-abpfiff-von-hand.json');
    expect(l.reopens.map((r) => r.status)).toEqual(['accepted', 'accepted']);
    expect(l.state.status).toBe('running');
    expect(l.state.clock.elapsedMs).toBe(240_000);
  });

  it('[Engine] @HE-042 Gegenbeispiel bleibt: nach einem Direkteintrag (kein Abpfiff) setzt der Helfer nicht fort (NOT_ENDED_BY_CLOCK)', () => {
    const l = lauf('62f-fortsetzen-helfer-nach-direkteintrag.json');
    expect(l.reopens.find((r) => r.status === 'rejected')?.detail).toEqual({ reason: 'NOT_ENDED_BY_CLOCK' });
  });
});
