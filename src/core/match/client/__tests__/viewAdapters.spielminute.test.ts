/**
 * Cockpit-Adapter (PR-01, Task 1.3): `clockMs` und `section` stehen am Ereignis, damit der Verlauf die Spielminute aus der genauen
 * Zeit rechnet (Zt2) – nie aus den auf Sekunden gerundeten Werten. @AE-021, @AE-023, @SL-184.
 */
import { describe, expect, it } from 'vitest';
import { initialState, reduceMatch } from '../../';
import { regulaereSpielminute } from '../../spielminute';
import { toLiveMatchView, toProtocolEvent, toRetractedEvents, toRuntimeEvents } from '../viewAdapters';
import { T, ctx, ev, goal, meta, start } from './fixtures';

const clock = { serverNow: T, offsetMs: 0 };

describe('Cockpit-Adapter: genaue Zeit am Ereignis (@AE-021, @AE-023)', () => {
  it('@AE-023 Tor bei 12:20 (kumulativ, 2. Halbzeit) trägt clockMs 740000 und Abschnitt 2; die Minute daraus ist 13', () => {
    const log = [start(), ev({ id: 'g1', type: 'GOAL', at: 2000, teamId: 'teamA', clockMs: 740_000, section: 2, payload: {} })];
    const events = toRuntimeEvents(reduceMatch(log, ctx).state, log, ctx);
    expect(events[0]?.clockMs).toBe(740_000);
    expect(events[0]?.section).toBe(2);
    expect(regulaereSpielminute(events[0])).toBe(13);
  });

  it('@AE-021 Zt2: clockMs bleibt in ms am Ereignis (timestampSeconds ist die abgerundete Sekunde), die Minute wechselt bei 60000 ms', () => {
    const log = [start(), goal('g1', 'teamA', 2000, 59_999), goal('g2', 'teamA', 2500, 60_000)];
    const [vorher, nachher] = toRuntimeEvents(reduceMatch(log, ctx).state, log, ctx);
    expect([vorher.clockMs, vorher.timestampSeconds]).toEqual([59_999, 59]);
    expect([regulaereSpielminute(vorher), regulaereSpielminute(nachher)]).toEqual([1, 2]);
  });

  it('@AE-021 ohne gespeicherte Zeit (clockMs null) steht kein clockMs am Ereignis', () => {
    const log = [start(), ev({ id: 'g1', type: 'GOAL', at: 2000, teamId: 'teamA', clockMs: null, payload: {} })];
    const [event] = toRuntimeEvents(reduceMatch(log, ctx).state, log, ctx);
    expect(event.clockMs).toBeUndefined();
  });

  it('@SL-184 zurückgenommene Einträge (@SL-184 „rückgängig gemacht“) tragen clockMs und Abschnitt ebenfalls', () => {
    const log = [
      start(),
      ev({ id: 'g1', type: 'GOAL', at: 2000, teamId: 'teamB', clockMs: 652_000, section: 2, payload: {} }),
      ev({ id: 'r1', type: 'RETRACT', at: 2500, targetId: 'g1' }),
    ];
    const state = reduceMatch(log, ctx).state;
    const [retracted] = toRetractedEvents(state, log, ctx);
    expect([retracted.clockMs, retracted.section]).toEqual([652_000, 2]);
    expect(regulaereSpielminute(retracted)).toBe(11);
  });

  it('@AE-023 verworfener Klärungseintrag (Protokollform) trägt clockMs und Abschnitt', () => {
    const source = ev({ id: 'x', type: 'GOAL', at: 2000, teamId: 'teamA', clockMs: 192_000, section: 1, payload: {} });
    const event = toProtocolEvent(source, ctx, { home: 1, away: 0 });
    expect([event?.clockMs, event?.section]).toEqual([192_000, 1]);
  });
});

describe('Cockpit-Adapter: Regeln für die Spielminute am Abschnittsende (@AE-022)', () => {
  it('@AE-022 nach dem Anpfiff nennt die Ansicht Abschnitte und reguläre Spielzeit (2 mal 600 s → 1200000 ms)', () => {
    const log = [start()];
    const view = toLiveMatchView(reduceMatch(log, ctx).state, meta, clock, log);
    expect(view.minutenRegeln).toEqual({ abschnitte: 2, regulaerEndeMs: 1_200_000 });
  });

  it('@AE-022 Gegenbeispiel: vor dem Anpfiff sind die Regeln unbekannt, kein erfundener Wert', () => {
    const view = toLiveMatchView(initialState(ctx), meta, clock, []);
    expect(view.minutenRegeln).toBeUndefined();
  });
});
