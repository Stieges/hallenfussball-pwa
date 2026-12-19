/**
 * ZA-3 – Übergänge für „Spiel leiten“ (TS-Seite; der SQL-Zwilling läuft über dieselben Fixtures in
 * scripts/match-engine-parity.sh und scripts/append-match-events-check.sh).
 *
 * Testwerte aus dem Gherkin (docs/anforderungen/2026-10-02_spiel-leiten.md, @SL-066/-067/-074/-075/
 * -085/-087/-109; 2026-09-24_helfer-am-turniertag.md, @HE-042). Grenzwerte 30 s / 120 s aus dem Brief
 * (ZA-3 Schritt 2) als zusätzliche Fixtures. Jede Beispielzeile prüft den Ausgang ihres Ereignisses.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyBatch, continueLog, type EventResult } from '../reduceMatch';
import { initialState } from '../applyEvent';
import type { EngineEvent, MatchContext, MatchState } from '../types';
import { CONTINUE_ARRIVAL_WINDOW_MS, SERVER_CLOCK_TOLERANCE_MS } from '../handlers/reopen';
import { MATCH_START_UNDO_MS } from '../handlers/retract';

interface FixtureDoc {
  ctx: MatchContext;
  mode: 'log' | 'batch';
  prior?: EngineEvent[];
  events: EngineEvent[];
}

interface Lauf {
  state: MatchState;
  results: EventResult[];
  events: EngineEvent[];
}

const fixturesDir = path.join(__dirname, '..', '__fixtures__');

function lauf(datei: string): Lauf {
  const doc = JSON.parse(fs.readFileSync(path.join(fixturesDir, datei), 'utf-8')) as FixtureDoc;
  const vorher = continueLog(initialState(doc.ctx), doc.prior ?? [], doc.ctx).state;
  const ergebnis = doc.mode === 'log' ? continueLog(vorher, doc.events, doc.ctx) : applyBatch(vorher, doc.events, doc.ctx);
  return { state: ergebnis.state, results: ergebnis.results, events: doc.events };
}

/** Ergebnis des n-ten Ereignisses eines Typs (0-basiert) im Ereignis-Teil der Fixture. */
function ergebnisVon(l: Lauf, typ: EngineEvent['type'], n = 0): EventResult & { event: EngineEvent } {
  const event = l.events.filter((e) => e.type === typ)[n];
  const result = l.results.find((r) => r.id === event.id);
  if (!result) {
    throw new Error(`kein Ergebnis für ${typ} #${n}`);
  }
  return { ...result, event };
}

describe('@SL-085 Bei angehaltener Uhr lässt sich jeder Eintrag erfassen (Uhr bei 4:12 angehalten)', () => {
  const l = lauf('59a-pause-jeder-eintrag.json');
  it.each([
    { eintrag: 'ein Tor für FC Nord, Nr. 7', typ: 'GOAL' as const },
    { eintrag: 'ein Eigentor der Nummer 4 von SV Süd', typ: 'OWN_GOAL' as const },
    { eintrag: 'ein Foul für SV Süd', typ: 'FOUL' as const },
    { eintrag: 'eine Gelbe Karte für SV Süd, Nr. 5', typ: 'YELLOW_CARD' as const },
    { eintrag: 'eine Zeitstrafe für SV Süd, Nr. 5', typ: 'TIME_PENALTY' as const },
  ])('@SL-085 $eintrag: der Eintrag wird angenommen und steht bei 4:12', ({ typ }) => {
    const r = ergebnisVon(l, typ);
    expect(r.status).toBe('accepted');
    expect(l.state.accepted[r.event.id].clockMs).toBe(4 * 60_000 + 12_000);
    expect(l.state.status).toBe('paused');
  });

  it('@SL-085 Tor und Eigentor zählen bei angehaltener Uhr (2:0 für FC Nord), die Uhr bleibt bei 4:12', () => {
    expect(l.state.scores.teamA.regular).toBe(2);
    expect(l.state.clock).toEqual({ running: false, elapsedMs: 252_000, anchorAt: null });
  });
});

describe('@SL-087 In der Halbzeitpause lassen sich nur Karten und Zeitstrafen erfassen', () => {
  const l = lauf('59b-halbzeitpause-karte-und-zeitstrafe.json');
  it.each([
    { eintrag: 'eine Gelbe Karte für SV Süd, Nr. 5', typ: 'YELLOW_CARD' as const, status: 'accepted', code: undefined },
    { eintrag: 'eine Zeitstrafe für SV Süd, Nr. 5', typ: 'TIME_PENALTY' as const, status: 'accepted', code: undefined },
    { eintrag: 'ein Tor für FC Nord', typ: 'GOAL' as const, status: 'rejected', code: 'INVALID_TRANSITION' },
    { eintrag: 'ein Foul für SV Süd', typ: 'FOUL' as const, status: 'rejected', code: 'INVALID_TRANSITION' },
  ])('@SL-087 $eintrag → $status', ({ typ, status, code }) => {
    const r = ergebnisVon(l, typ);
    expect(r.status).toBe(status);
    expect(r.code).toBe(code);
    expect(l.state.status).toBe('section_break');
  });
});

describe('@SL-066 / @SL-067 Rückgängig und der versehentliche Anpfiff', () => {
  it('@SL-066 vor 10 Sekunden angepfiffen, nichts eingetragen: Spiel ist nicht angepfiffen und wieder bereit', () => {
    const l = lauf('60a-anpfiff-zuruecknehmen-10s.json');
    expect(ergebnisVon(l, 'RETRACT').status).toBe('accepted');
    expect(l.state.status).toBe('scheduled');
    expect(l.state.clock).toEqual({ running: false, elapsedMs: 0, anchorAt: null });
    expect(l.state.rules).toBeNull();
  });

  it('@SL-066 Grenze: genau 30 Sekunden danach geht es noch, danach ist ein neuer Anpfiff möglich', () => {
    const l = lauf('60b-anpfiff-zuruecknehmen-30s-grenze.json');
    expect(ergebnisVon(l, 'RETRACT').status).toBe('accepted');
    expect(ergebnisVon(l, 'MATCH_START', 1).status).toBe('accepted');
    expect(l.state.status).toBe('running');
  });

  it.each([
    { lage: 'vor 40 Sekunden, ohne Eintrag', datei: '60c-anpfiff-40s-nicht-zuruecknehmbar.json' },
    { lage: 'vor 31 Sekunden, ohne Eintrag (Grenze)', datei: '60d-anpfiff-31s-nicht-zuruecknehmbar.json' },
  ])('@SL-067 $lage: Rückgängig nimmt nichts zurück, Spiel 11 läuft weiter', ({ datei }) => {
    const l = lauf(datei);
    const r = ergebnisVon(l, 'RETRACT');
    expect(r.status).toBe('rejected');
    expect(r.code).toBe('INVALID_PAYLOAD');
    expect(l.state.status).toBe('running');
  });

  it('@SL-067 vor 20 Sekunden mit Foul für SV Süd: Rückgängig nimmt das Foul zurück, nicht den Anpfiff', () => {
    const l = lauf('60e-anpfiff-20s-mit-foul.json');
    expect(ergebnisVon(l, 'RETRACT', 0).status).toBe('rejected');
    expect(ergebnisVon(l, 'RETRACT', 1).status).toBe('accepted');
    expect(ergebnisVon(l, 'RETRACT', 2).status).toBe('rejected');
    expect(l.state.status).toBe('running');
    expect(l.state.retracted).toEqual([ergebnisVon(l, 'FOUL').event.id]);
  });
});

describe('@SL-109 Rückgängig nimmt die Korrektur der Uhr zurück, aber nie Pause, Halbzeit oder Abpfiff', () => {
  it('@SL-109 Spielzeit von 3:30 auf 3:10 korrigiert: Spielzeit wieder ohne Korrektur, das Foul zählt weiter', () => {
    const l = lauf('61a-uhrkorrektur-zuruecknehmen.json');
    expect(ergebnisVon(l, 'RETRACT').status).toBe('accepted');
    // 5 s nach dem Rückgängig stünde die Uhr ohne Korrektur bei 3:35 (Anpfiff bei at 1000).
    const { elapsedMs, anchorAt } = l.state.clock;
    expect(elapsedMs + (216_000 - (anchorAt ?? 0))).toBe(3 * 60_000 + 35_000);
    expect(l.state.fouls).toHaveLength(1);
    expect(l.state.retracted).not.toContain(ergebnisVon(l, 'FOUL').event.id);
  });

  it('@SL-109 Uhr angehalten: das Foul ist zurückgenommen, die Uhr bleibt angehalten; die Pause selbst nie', () => {
    const l = lauf('61b-uhr-angehalten-foul-zurueck.json');
    expect(ergebnisVon(l, 'RETRACT', 0).status).toBe('accepted');
    expect(ergebnisVon(l, 'RETRACT', 1).code).toBe('INVALID_PAYLOAD');
    expect(l.state.status).toBe('paused');
    expect(l.state.fouls).toHaveLength(0);
  });

  it('@SL-109 Halbzeitpause begonnen: das Foul ist zurückgenommen, die Halbzeitpause läuft weiter; die Halbzeit selbst nie', () => {
    const l = lauf('61c-halbzeitpause-foul-zurueck.json');
    expect(ergebnisVon(l, 'RETRACT', 0).status).toBe('accepted');
    expect(ergebnisVon(l, 'RETRACT', 1).code).toBe('INVALID_PAYLOAD');
    expect(l.state.status).toBe('section_break');
  });

  it('@SL-109 Gegenbeispiel: von zwei Korrekturen ist zuerst nur die letzte zurücknehmbar', () => {
    const l = lauf('61d-uhrkorrekturen-nur-letzte.json');
    expect(l.results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(l.state.clock.elapsedMs + (153_000 - (l.state.clock.anchorAt ?? 0))).toBe(152_000);
  });

  it('@SL-109 Gegenbeispiel: eine Korrektur aus dem vorigen Abschnitt bleibt nach dem Wiederanpfiff', () => {
    const l = lauf('61e-uhrkorrektur-voriger-abschnitt.json');
    expect(ergebnisVon(l, 'RETRACT').code).toBe('INVALID_PAYLOAD');
  });
});

describe('@SL-074 / @SL-075 / @HE-042 Spiel fortsetzen', () => {
  it('[Engine] @SL-074 20 Sekunden nach dem Abpfiff fortgesetzt, Restzeit 0:40: Spiel läuft im zweiten Abschnitt bei 5:20 weiter, Stand 2:1', () => {
    const l = lauf('62a-fortsetzen-helfer-20s.json');
    expect(ergebnisVon(l, 'REOPEN').status).toBe('accepted');
    expect(l.state.status).toBe('running');
    expect(l.state.section).toBe(2);
    expect(l.state.clock.elapsedMs - l.state.sectionStartMs).toBe(5 * 60_000 + 20_000);
    expect([l.state.scores.teamA.regular, l.state.scores.teamB.regular]).toEqual([2, 1]);
  });

  it('[Engine] @SL-147 Grenze: genau 30 Sekunden nach dem Abpfiff setzt das Gerät noch fort (bis einschließlich 30 Sekunden)', () => {
    expect(ergebnisVon(lauf('62b-fortsetzen-helfer-30s-grenze.json'), 'REOPEN').status).toBe('accepted');
  });

  it('[Engine] @SL-146 31 Sekunden nach dem Abpfiff: Toms Gerät setzt nicht fort, wieder öffnen kann nur die Turnierleitung', () => {
    const l = lauf('62c-fortsetzen-helfer-31s.json');
    const helfer = l.results.filter((r) => r.status === 'rejected');
    expect(helfer).toHaveLength(1);
    expect(helfer[0].code).toBe('FORBIDDEN_ACTOR');
    expect(helfer[0].detail).toEqual({ reason: 'CONTINUE_WINDOW_EXPIRED' });
    const leitung = l.events.filter((e) => e.type === 'REOPEN' && e.actor === 'leitung').at(-1);
    expect(l.results.find((r) => r.id === leitung?.id)?.status).toBe('accepted');
    expect(l.state.status).toBe('running');
  });

  it('[Engine] @AP-015 Zusatz @SL-074 keine Grenze „nur einmal“: nach dem Fortsetzen wieder von selbst beendet, setzt Tom ein zweites Mal fort', () => {
    const l = lauf('62d-fortsetzen-helfer-zweites-mal-angenommen.json');
    expect(l.results.map((r) => r.status)).toEqual(['accepted', 'accepted', 'accepted', 'accepted', 'accepted']);
    expect(l.state.status).toBe('running');
  });

  it('[Engine] @HE-042 Gegenstück: die Turnierleitung öffnet ohne Frist wieder (5 Minuten nach dem Abpfiff)', () => {
    expect(ergebnisVon(lauf('62e-wiedereroeffnen-leitung-300s.json'), 'REOPEN').status).toBe('accepted');
  });

  it('@HE-042 Gegenbeispiel: nach einem Direkteintrag (kein Abpfiff) setzt der Helfer nicht fort', () => {
    const r = ergebnisVon(lauf('62f-fortsetzen-helfer-nach-direkteintrag.json'), 'REOPEN');
    expect(r.code).toBe('FORBIDDEN_ACTOR');
    expect(r.detail).toEqual({ reason: 'NOT_ENDED_BY_CLOCK' });
  });

  it('@HE-042 nicht nach Strafstoßschießen – für den Helfer wie für die Turnierleitung', () => {
    const l = lauf('34-reopen-after-shootout-rejected.json');
    const reopen = l.results.filter((_, i) => l.events[i].type === 'REOPEN');
    expect(reopen.map((r) => [r.status, r.code])).toEqual([
      ['rejected', 'INVALID_TRANSITION'],
      ['rejected', 'INVALID_TRANSITION'],
    ]);
  });
});

describe('@SL-146 / @AP-015 Nach einem Abpfiff von Hand setzt das steuernde Helfer-Gerät fort, bis einschließlich 30 Sekunden (Fortsetzen PR-5)', () => {
  it('[Engine] @SL-074 Zusatz, Abpfiff von Hand, Helfer bei 20 s: bei 3:00 von Hand abgepfiffen, Stand 2:1, 20 Sekunden danach: das Spiel läuft mit der Restzeit von vorher weiter', () => {
    const l = lauf('64e-fortsetzen-nach-abpfiff-von-hand-20s.json');
    expect(ergebnisVon(l, 'REOPEN').status).toBe('accepted');
    expect(l.state.status).toBe('running');
    expect(l.state.clock.elapsedMs).toBe(180_000);
    expect([l.state.scores.teamA.regular, l.state.scores.teamB.regular]).toEqual([2, 1]);
  });

  it('[Engine] @SL-146 Zeile 1: bei 3:00 von Hand abgepfiffen, Stand 2:1, die Meldung kommt 31 Sekunden danach an: abgelehnt, Spiel 11 bleibt beendet 2:1', () => {
    const l = lauf('64a-fortsetzen-nach-abpfiff-von-hand.json');
    const r = ergebnisVon(l, 'REOPEN');
    expect(r.code).toBe('FORBIDDEN_ACTOR');
    expect(r.detail).toEqual({ reason: 'CONTINUE_WINDOW_EXPIRED' });
    expect(l.state.status).toBe('finished');
    expect([l.state.scores.teamA.regular, l.state.scores.teamB.regular]).toEqual([2, 1]);
  });

  it('[Engine] @HE-042 Gegenstück zu @SL-146: bei 3:00 von Hand abgepfiffen: wieder öffnen kann Spiel 11 die Turnierleitung', () => {
    const l = lauf('64d-wiedereroeffnen-leitung-nach-abpfiff-von-hand.json');
    expect(ergebnisVon(l, 'REOPEN').status).toBe('accepted');
    expect(l.state.status).toBe('running');
  });

  it('[Engine] @SL-146 Zeile 4: Halbfinale 11 mit Ablauf bei 0:0 in der Pause vor der Verlängerung: lehnt ab, Spiel 11 bleibt in der Pause', () => {
    const l = lauf('64c-ko-gleichstand-kein-fortsetzen.json');
    expect(ergebnisVon(l, 'REOPEN').status).toBe('rejected');
    expect(l.state.status).toBe('section_break');
    expect(l.state.phase).toBe('overtime');
  });

  it('@SL-146 Zeile 4 (Weg danach): Halbfinale 11 in der Pause vor der Verlängerung: das Spiel geht mit der Verlängerung weiter', () => {
    const l = lauf('64c-ko-gleichstand-kein-fortsetzen.json');
    expect(ergebnisVon(l, 'REOPEN').status).toBe('rejected');
    const anpfiff: EngineEvent = {
      id: '0000064c-0000-4000-8000-0000000000aa', type: 'SECTION_START', actor: 'helper', at: 662_000,
      section: 2, clockMs: 600_000, teamId: null, payload: {},
    };
    const ctx: MatchContext = { matchId: 'match-0000064c', teamAId: 'teamA', teamBId: 'teamB' };
    const weiter = continueLog(l.state, [anpfiff], ctx);
    expect(weiter.results[0].status).toBe('accepted');
    expect(weiter.state.status).toBe('running');
    expect(weiter.state.phase).toBe('overtime');
  });

  it.each([
    { lage: 'zwei Abschnitte, im 2. Abschnitt bei 7:00 von Hand abgepfiffen', datei: '65a-zwei-abschnitte-abpfiff-von-hand.json' },
    { lage: 'Verlängerung bei 1:40 von Hand abgepfiffen, Stand 2:1', datei: '65d-verlaengerung-abpfiff-von-hand.json' },
  ])('[Engine] @AP-015 Zusatz @SL-074 $lage: Tom setzt 20 Sekunden danach fort, die Uhr läuft mit der Restzeit von vorher weiter', ({ datei }) => {
    const l = lauf(datei);
    expect(ergebnisVon(l, 'REOPEN').status).toBe('accepted');
    expect(l.state.status).toBe('running');
  });

  it.each([
    { lage: 'zwei Abschnitte, Ende durch Ablauf des 2. Abschnitts', datei: '65b-zwei-abschnitte-ende-durch-ablauf.json' },
    { lage: 'Verlängerung endet durch Ablauf, Stand 2:1', datei: '65c-verlaengerung-ende-durch-ablauf.json' },
  ])('@SL-074 $lage: Tom setzt 20 Sekunden nach dem Abpfiff fort', ({ datei }) => {
    const l = lauf(datei);
    expect(ergebnisVon(l, 'REOPEN').status).toBe('accepted');
    expect(l.state.status).toBe('running');
  });

  it('@SL-074 Gegenstück: mit Ablauf der Spielzeit von selbst beendet, Tom setzt 20 Sekunden nach dem Abpfiff fort', () => {
    expect(ergebnisVon(lauf('64b-fortsetzen-nach-ablauf.json'), 'REOPEN').status).toBe('accepted');
  });
});

describe('@SL-147 Frist an der Uhr der Datenbank (Fixrunde 1, W1) – Verhalten im Schreibweg-Harness', () => {
  it('@SL-147:teil 2-Minuten-Ankunftsfenster, 30-s-Anpfiff-Frist und 10 Minuten Nachsende-Spielraum stehen gleich in TS und SQL', () => {
    const sql = fs.readFileSync(
      path.join(__dirname, '..', '..', '..', '..', 'supabase', 'migrations', '20261028_001_transitions_za3.sql'),
      'utf-8',
    );
    expect(SERVER_CLOCK_TOLERANCE_MS).toBe(10 * 60_000);
    expect(sql).toContain(`c_server_clock_tolerance_ms constant bigint := ${SERVER_CLOCK_TOLERANCE_MS};`);
    expect(sql).toContain(`c_continue_window_ms constant bigint := ${CONTINUE_ARRIVAL_WINDOW_MS};`);
    expect(sql).toContain(`c_match_start_undo_ms constant bigint := ${MATCH_START_UNDO_MS};`);
  });
});
