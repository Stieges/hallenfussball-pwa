/**
 * toScoreboardModel: Zählrichtung der Uhr (@SL-198). Die Werte kommen aus dem Gherkin (9 Minuten, gespielt 3:40);
 * unverändert bleiben Farbe der Schlussphase, Pausenuhr, Strafstoßschießen und die Anzeige nach dem Abpfiff. Der Zeitbalken folgt
 * der Zählrichtung wie am Hallenmonitor (@ZM-145, Daniel 25.10. „Monitor und Cockpit gleich“).
 */
import { describe, it, expect } from 'vitest';
import { toScoreboardModel, type ScoreboardInput } from '../toScoreboardModel';
import { cockpitPhaseOf } from '../cockpitPhase';
import { makeLiveMatch, makePhaseView } from '../../__tests__/cockpitFixtures';
import type { PhaseView } from '../../../../core/match/client/phaseView';

const t = (key: string, o?: Record<string, unknown>): string => (o ? `${key}:${JSON.stringify(o)}` : key);
const min = (m: number, s = 0): number => (m * 60 + s) * 1000;

function input(view: Partial<PhaseView>, extra: Partial<ScoreboardInput> = {}): ScoreboardInput {
  const v = makePhaseView({ sectionLimitMs: min(9), ...view });
  return {
    match: makeLiveMatch({ homeScore: 1, awayScore: 0 }), phase: cockpitPhaseOf({ view: v, matchStatus: 'RUNNING', leer: null }), view: v,
    links: 'home', rechts: 'away', uhrArt: 'durchlaufend-letzte-minute-angehalten', eintraegeWarten: 0, helferAnfragen: 0, jetztMs: 0, ...extra,
  };
}
const vor = (view: Partial<PhaseView>) => toScoreboardModel(input(view, { zaehlweise: 'elapsed' }), t);
const rueck = (view: Partial<PhaseView>) => toScoreboardModel(input(view, { zaehlweise: 'countdown' }), t);

describe('@SL-198 vorwärts: die Uhr zeigt die gespielte Zeit im Abschnitt', () => {
  it('läuft: groß 3:40, Beschriftung „Gespielt“, darunter die Restzeit 5:20; die Kopfzeile wiederholt die Zahl nicht', () => {
    const m = vor({ sectionElapsedMs: min(3, 40) });
    expect(m.uhr).toMatchObject({ ziffern: '3:40', label: 'tafel.uhr.gespielt', unterzeile: 'tafel.unterzeile.restzeit:{"zeit":"5:20"}', gespielt: null });
    expect(m.kopfText).not.toContain('tafel.kopf.gespielt');
  });

  it('am Laptop steht die Restzeit in der Zeile des Zeitbalkens (keine zusätzliche Zeile, @SL-061); rückwärts gibt es das nicht', () => {
    expect(vor({ sectionElapsedMs: min(3, 40) }).uhr?.unterzeileAmBalken).toBe(true);
    expect(rueck({ sectionElapsedMs: min(3, 40) }).uhr).not.toHaveProperty('unterzeileAmBalken');
  });

  it('Verlängerung: gespielt im Abschnitt der Verlängerung', () => {
    const m = vor({ phase: 'overtime', section: 3, sectionLimitMs: min(2), sectionElapsedMs: min(0, 40) });
    expect(m.uhr).toMatchObject({ ziffern: '0:40', unterzeile: 'tafel.unterzeile.restzeit:{"zeit":"1:20"}' });
  });

  it('Golden Goal: ebenso die gespielte Zeit', () => {
    const view: Partial<PhaseView> = { phase: 'overtime', section: 3, sectionLimitMs: min(2), sectionElapsedMs: min(1), tiebreakMode: 'goldenGoal' };
    expect(vor(view).uhr?.ziffern).toBe('1:00');
  });

  it('abgelaufen, die Zeit läuft darüber hinaus: volle Abschnittszeit, „Zeit abgelaufen“, keine Zeile darunter', () => {
    const uhr = vor({ sectionElapsedMs: min(9, 2) }).uhr;
    expect(uhr).toMatchObject({ ziffern: '9:00', label: 'tafel.uhr.zeitAbgelaufen', unterzeile: '' });
  });

  it('Schlussphase: Ton und Hervorhebung bleiben, der Balken zeigt den gespielten statt den restlichen Anteil (@ZM-145)', () => {
    const view = { sectionElapsedMs: min(8, 30) };
    const a = vor(view).uhr;
    const b = rueck(view).uhr;
    expect(a?.schlussphase).toBe(true);
    expect({ schlussphase: a?.schlussphase, ton: a?.balken?.ton, hervorgehoben: a?.hervorgehoben })
      .toEqual({ schlussphase: b?.schlussphase, ton: b?.balken?.ton, hervorgehoben: b?.hervorgehoben });
    expect((a?.balken?.anteil ?? 0) + (b?.balken?.anteil ?? 0)).toBeCloseTo(1, 10);
    expect(a?.balken?.anteil).toBeCloseTo(510 / 540, 10);
  });

  it('@ZM-145 abgelaufen: vorwärts voll, rückwärts leer', () => {
    const view = { sectionElapsedMs: min(9, 2) };
    expect(vor(view).uhr?.balken?.anteil).toBe(1);
    expect(rueck(view).uhr?.balken?.anteil).toBe(0);
  });

  it('@ZM-145 die Pause läuft in beiden Richtungen herunter', () => {
    const pause = (rest: number): Partial<PhaseView> => ({ status: 'section_break', section: 1, sections: 2, breakRemainingMs: rest, breakTotalMs: min(1) });
    for (const modell of [vor, rueck]) {
      expect(modell(pause(min(0, 30))).uhr?.balken?.anteil).toBeCloseTo(0.5, 10);
      expect(modell(pause(min(0, 15))).uhr?.balken?.anteil).toBeCloseTo(0.25, 10);
    }
  });
});

describe('@SL-198 unverändert bleibt', () => {
  it.each([
    ['die Halbzeitpause (Restzeit der Pause)', { status: 'section_break', section: 1, sections: 2, breakRemainingMs: min(0, 30), breakTotalMs: min(1) }],
    ['das Strafstoßschießen', { status: 'shootout', phase: 'shootout' }],
    ['die offene Entscheidung', { status: 'decision_pending', sectionElapsedMs: min(9) }],
    ['die Anzeige nach dem Abpfiff', { status: 'finished', sectionElapsedMs: min(9), playedMs: min(9), plannedMs: min(9) }],
  ] as const)('%s', (_lage, view) => {
    expect(vor(view)).toStrictEqual(rueck(view));
  });

  it('rückwärts und Turniere ohne den Wert: genau die bisherige Anzeige', () => {
    const view = { sectionElapsedMs: min(3, 40) };
    const ohne = toScoreboardModel(input(view), t);
    expect(rueck(view)).toStrictEqual(ohne);
    expect(ohne.uhr).toMatchObject({ ziffern: '5:20', label: 'tafel.uhr.restzeit', unterzeile: 'tafel.unterzeile.spielzeit:{"zeit":"3:40"}', gespielt: '3:40' });
  });
});
