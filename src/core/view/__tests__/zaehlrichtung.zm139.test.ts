/**
 * Zählrichtung der Uhr in den Anzeige-Regeln (@ZM-139, @ZM-145). Werte aus dem Gherkin: Abschnitte zu je 6 Minuten, zweiter
 * Abschnitt, gespielt 4:10 (Restzeit 1:50); Balken bei noch 1:30: Countdown ein Viertel, vorwärts drei Viertel.
 */
import { describe, expect, it } from 'vitest';
import { monitorUhrMitSperre, monitorUhrOf } from '../monitorUhr';
import { spectatorClockForMatch } from '../spectatorClock';
import { clockRulesOf } from '../tournamentView';
import type { SpectatorClockRules } from '../types';
import type { MatchBadgeEngineDetail } from '../badge';
import type { Match } from '../../../types/tournament';

const T0 = Date.UTC(2026, 10, 28, 14, 0, 0);
const MIN = 60_000;

const countdown: SpectatorClockRules = { sections: 2, sectionSeconds: 360, overtimeSeconds: 120, clockMode: 'immer-durchlaufend' };
const vorwaerts: SpectatorClockRules = { ...countdown, timerDirection: 'elapsed' };

/** Feinstatus (Serverzeit) in Abschnitt `section` bei gespielten `gespielt` Sekunden; Abschnitt 3 ist die Verlängerung (2 Minuten). */
function live(section: number, gespielt: number, opts: { status?: string; phase?: string } = {}) {
  const phase = opts.phase ?? (section === 3 ? 'overtime' : 'regular');
  const start = phase === 'overtime' ? 12 * MIN : (section - 1) * 6 * MIN;
  const status = opts.status ?? 'running';
  return {
    status, phase, section, sections: 2, sectionSeconds: 360, overtimeSeconds: 120,
    sectionStartMs: start, elapsedMs: start + gespielt * 1000, anchorAt: status === 'running' ? T0 : null,
    breakStartedAt: null, breakSeconds: 60,
  };
}

const uhr = (rules: SpectatorClockRules, liveState: unknown, nowMs = T0) =>
  monitorUhrOf({ match: { isLive: true, clockRules: rules }, liveState, nowMs });

/** Was der Monitor groß zeigt, in Sekunden. */
const gezeigt = (u: ReturnType<typeof uhr>) => u?.gespieltSekunden ?? u?.restSekunden;

const zuschauer = (rules: SpectatorClockRules, engine: MatchBadgeEngineDetail | undefined, total?: number, status: 'running' | 'paused' = 'running') => {
  const clock = spectatorClockForMatch({ isLive: true, status, clockRules: rules, engine } as Parameters<typeof spectatorClockForMatch>[0], total, T0);
  return { gezeigt: clock?.played ?? clock?.remaining ?? null, clock };
};

const detail = (section: number, gespielt: number, extra: Partial<MatchBadgeEngineDetail> = {}): MatchBadgeEngineDetail =>
  ({ status: 'running', phase: section === 3 ? 'overtime' : 'regular', section, sections: 2, sectionSeconds: 360, overtimeSeconds: 120, sectionElapsedSec: gespielt, running: false, ...extra });

describe('@ZM-139 Monitor und Zuschauer zeigen die Zählrichtung des Turniers', () => {
  it('@ZM-139 Monitor: zweiter Abschnitt, gespielt 4:10 → Countdown 1:50, vorwärts 4:10 (nie 10:10)', () => {
    expect(gezeigt(uhr(countdown, live(2, 250)))).toBe(110);
    expect(gezeigt(uhr(vorwaerts, live(2, 250)))).toBe(250);
  });

  it('@ZM-139 Zuschauer (mit und ohne Feinstatus): Countdown „1:50“, vorwärts „4:10“', () => {
    for (const [engine, total] of [[detail(2, 250), 610], [undefined, 610]] as const) {
      expect(zuschauer(countdown, engine, total).gezeigt).toBe('1:50');
      expect(zuschauer(vorwaerts, engine, total).gezeigt).toBe('4:10');
    }
  });

  it('@ZM-139 die Uhr zählt vorwärts weiter: eine Sekunde später 4:11', () => {
    expect(gezeigt(uhr(vorwaerts, live(2, 250), T0 + 1000))).toBe(251);
    expect(uhr(vorwaerts, live(2, 250))?.msBisWechsel).toBe(1000);
  });

  it.each([
    ['Verlängerung bei 0:40', live(3, 40), 40, 80],
    ['Golden Goal bei 1:00', { ...live(3, 60), tiebreakMode: 'goldenGoal' }, 60, 60],
    ['angehalten im zweiten Abschnitt', live(2, 250, { status: 'paused' }), 250, 110],
    ['abgelaufen und nicht abgepfiffen', live(2, 362), 360, 0],
  ])('@ZM-139 %s: vorwärts gespielt im Abschnitt, Countdown Restzeit', (_lage, state, vor, rueck) => {
    expect(gezeigt(uhr(vorwaerts, state))).toBe(vor);
    expect(gezeigt(uhr(countdown, state))).toBe(rueck);
  });

  it('@ZM-139 Zuschauer: Verlängerung, angehalten, abgelaufen vorwärts', () => {
    expect(zuschauer(vorwaerts, detail(3, 40), 760).gezeigt).toBe('0:40');
    expect(zuschauer(vorwaerts, detail(2, 250, { status: 'paused' }), 610, 'paused').gezeigt).toBe('4:10');
    const ende = zuschauer(vorwaerts, detail(2, 362), 722);
    expect([ende.gezeigt, ende.clock?.expired]).toEqual(['6:00', true]);
  });

  it('@ZM-139 unverändert: Halbzeitpause zeigt die Restzeit der Pause in beiden Richtungen, Strafstoßschießen keine Uhr', () => {
    const pause = { ...live(1, 360, { status: 'section_break' }), breakStartedAt: T0 - 30_000 };
    expect(uhr(vorwaerts, pause)).toStrictEqual(uhr(countdown, pause));
    expect(gezeigt(uhr(vorwaerts, pause))).toBe(30);
    const breakDetail = detail(1, 360, { status: 'section_break', breakRemainingSec: 30 });
    expect(zuschauer(vorwaerts, breakDetail).clock).toStrictEqual(zuschauer(countdown, breakDetail).clock);
    expect(uhr(vorwaerts, live(2, 0, { phase: 'shootout' }))).toBeNull();
    expect(zuschauer(vorwaerts, detail(2, 0, { phase: 'shootout' })).gezeigt).toBeNull();
  });

  it('@ZM-176 vorwärts: innerhalb eines Ankers läuft die Anzeige nie zurück', () => {
    const vorher = uhr(vorwaerts, live(2, 250), T0 + 2000);
    const jetzt = uhr(vorwaerts, live(2, 250), T0 + 1000);
    expect(gezeigt(monitorUhrMitSperre(jetzt, vorher))).toBe(252);
  });
});

describe('@ZM-139 Wert fehlt oder ist unbekannt → Countdown', () => {
  const regeln = (timerDirection: unknown) => clockRulesOf({ id: 'm' } as Match, {
    gamePeriods: 2, groupPhaseGameDuration: 12, matchCockpitSettings: timerDirection === undefined ? {} : { timerDirection },
  } as unknown as Parameters<typeof clockRulesOf>[1]);

  it.each([undefined, 'countdown', 'up', 'ELAPSED', 1, null])('%s → Restzeit', (wert) => {
    expect(gezeigt(uhr(regeln(wert), live(2, 250)))).toBe(110);
    expect(zuschauer(regeln(wert), detail(2, 250)).gezeigt).toBe('1:50');
  });

  it('„elapsed“ → gespielte Zeit', () => {
    expect(gezeigt(uhr(regeln('elapsed'), live(2, 250)))).toBe(250);
  });
});

describe('@ZM-145 der Zeitbalken folgt der Zählrichtung', () => {
  it('@ZM-145 noch 1:30 von 6:00: Countdown ein Viertel und kürzer werdend, vorwärts drei Viertel und länger werdend', () => {
    const a = uhr(countdown, live(2, 270));
    const b = uhr(vorwaerts, live(2, 270));
    expect(a?.balken?.anteil).toBeCloseTo(0.25, 5);
    expect(b?.balken?.anteil).toBeCloseTo(0.75, 5);
    expect(uhr(countdown, live(2, 270), T0 + 1000)?.balken?.anteil).toBeLessThan(a?.balken?.anteil ?? 0);
    expect(uhr(vorwaerts, live(2, 270), T0 + 1000)?.balken?.anteil).toBeGreaterThan(b?.balken?.anteil ?? 1);
  });

  it('@ZM-145 bei 0:00 ist er leer bzw. voll', () => {
    expect(uhr(countdown, live(2, 360))?.balken?.anteil).toBe(0);
    expect(uhr(vorwaerts, live(2, 360))?.balken?.anteil).toBe(1);
  });

  it('@ZM-145 Verlängerung bei 0:30 von 2:00 vorwärts: ein Viertel gefüllt', () => {
    expect(uhr(vorwaerts, live(3, 30))?.balken?.anteil).toBeCloseTo(0.25, 5);
  });

  it('@ZM-137 @ZM-215 Farben unverändert: Schlussphase violett, angehalten grau, Pausenbalken gleich', () => {
    const schluss = { clockMode: 'durchlaufend-letzte-minute-angehalten' as const };
    expect(uhr({ ...vorwaerts, ...schluss }, live(2, 330))?.balken?.ton).toBe('violett');
    expect(uhr({ ...vorwaerts, ...schluss }, live(2, 330))?.schlussphase).toBe(true);
    expect(uhr(vorwaerts, live(2, 250, { status: 'paused' }))?.balken?.ton).toBe('grau');
  });
});
