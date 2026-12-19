/**
 * angehaltenSeit: seit wann steht die Uhr (PR-06). Szenario @AP-020: „angehalten seit …“ wird aus dem Zeitpunkt des Anhaltens gerechnet
 * (dem `at` des letzten PAUSE-Ereignisses des laufenden Abschnitts, Serverzeit), nicht ab dem Neuladen. @AP-018: Olli hat die Uhr vor 23 Sekunden
 * angehalten, es steht „angehalten seit 0:23“. @AP-019: nur bei einer Pause im laufenden Abschnitt (nach Wiederanpfiff und in der Pause kein Zeitpunkt).
 */
import { describe, it, expect } from 'vitest';
import type { EngineEvent, MatchState } from '../../../../core/match';
import { angehaltenAtOf, angehaltenSekunden } from '../angehaltenSeit';
import { formatUhr } from '../toScoreboardModel';

const T0 = 1_790_000_000_000;
const ereignis = (id: string, type: EngineEvent['type'], atMs: number): EngineEvent => (
  { id, type, actor: 'leitung', at: T0 + atMs, section: 1, clockMs: null, payload: {} }
);
const zustand = (events: EngineEvent[], retracted: string[] = []): Pick<MatchState, 'accepted' | 'retracted'> => (
  { accepted: Object.fromEntries(events.map((e) => [e.id, e])), retracted }
);

describe('@AP-020 Zeitpunkt des Anhaltens aus dem PAUSE-Ereignis', () => {
  it('@AP-020 Olli hat vor 23 Sekunden angehalten: seit 0:23, gerechnet aus dem Zeitpunkt des Ereignisses', () => {
    const state = zustand([ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 192_000)]);
    const pauseAt = angehaltenAtOf(state);
    expect(pauseAt).toBe(T0 + 192_000);
    expect(formatUhr(angehaltenSekunden(pauseAt ?? 0, T0 + 192_000 + 23_000))).toBe('0:23');
  });

  it('@AP-020 die Zeit hängt nur vom Ereignis und der Serverzeit ab: ein später geladenes Gerät rechnet dieselbe Zahl (nicht ab dem Neuladen)', () => {
    const state = zustand([ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 192_000)]);
    const jetzt = T0 + 192_000 + 23_000;
    const geraetA = angehaltenSekunden(angehaltenAtOf(state) ?? 0, jetzt);
    const geraetBNachNeuladen = angehaltenSekunden(angehaltenAtOf(zustand(Object.values(state.accepted))) ?? 0, jetzt);
    expect(geraetBNachNeuladen).toBe(geraetA);
    expect(geraetBNachNeuladen).toBe(23);
  });

  it('@AP-020 die Sekunden zählen mit: eine Sekunde später steht 0:24, nie eine negative Zeit bei fremder Geräteuhr', () => {
    const pauseAt = T0 + 192_000;
    expect(formatUhr(angehaltenSekunden(pauseAt, pauseAt + 24_000))).toBe('0:24');
    expect(angehaltenSekunden(pauseAt, pauseAt - 5_000)).toBe(0);
  });

  it('@AP-020 mehrere Pausen: gilt das letzte PAUSE-Ereignis, nicht das erste', () => {
    const state = zustand([
      ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 60_000), ereignis('c', 'RESUME', 90_000), ereignis('d', 'PAUSE', 150_000),
    ]);
    expect(angehaltenAtOf(state)).toBe(T0 + 150_000);
  });
});

describe('@AP-019 Den Rahmen und die Zeit gibt es nur bei einer Pause im laufenden Abschnitt', () => {
  it('@AP-019 nach „Weiter“ (RESUME) gibt es keinen Zeitpunkt des Anhaltens mehr', () => {
    const state = zustand([ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 60_000), ereignis('c', 'RESUME', 90_000)]);
    expect(angehaltenAtOf(state)).toBeNull();
  });

  it('@AP-019 in der Halbzeitpause (Abschnittsende nach früherer Pause) kein Zeitpunkt', () => {
    const state = zustand([ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 60_000), ereignis('c', 'RESUME', 90_000), ereignis('d', 'SECTION_END', 360_000)]);
    expect(angehaltenAtOf(state)).toBeNull();
  });

  it('@AP-019 eine Pause des ersten Abschnitts zählt im zweiten Abschnitt nicht (nach dem Wiederanpfiff läuft die Uhr)', () => {
    const state = zustand([
      ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 60_000), ereignis('c', 'RESUME', 90_000),
      ereignis('d', 'SECTION_END', 360_000), ereignis('e', 'SECTION_START', 420_000),
    ]);
    expect(angehaltenAtOf(state)).toBeNull();
  });

  it('@AP-019 noch nicht angepfiffen: kein Ereignis, kein Zeitpunkt', () => {
    expect(angehaltenAtOf(zustand([]))).toBeNull();
  });

  it('@AP-019 beendet: kein Zeitpunkt, auch wenn vorher eine Pause lag', () => {
    const state = zustand([ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 60_000), ereignis('c', 'MATCH_END', 100_000)]);
    expect(angehaltenAtOf(state)).toBeNull();
  });

  it('@AP-019 ein zurückgenommenes PAUSE-Ereignis zählt nicht', () => {
    const state = zustand([ereignis('a', 'MATCH_START', 0), ereignis('b', 'PAUSE', 60_000)], ['b']);
    expect(angehaltenAtOf(state)).toBeNull();
  });
});
