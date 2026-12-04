/**
 * Befehl nachtragen (PR-11a Task 11a.4): @AE-050 (vier Zeilen), @AE-073, @AE-051, @AE-052, @AE-053 (drei Zeilen),
 * @AE-022 (Grenzfall genau 10:00 mit dem Wert des Gherkin), dazu die Matrix 4d und @AE-075 (Verlängerung: Tor und Eigentor der
 * regulären Zeit gesperrt, Pause davor und Strafstoßschießen mit echtem Phasengrund). Spiel 2 mal 10 Minuten, Fake-Uhr = Wanduhr `jetzt`.
 * Der Zähler „Foul“ und die Zwischenstände rechnet die Engine aus der Rechenzeit; die Anzeige „0:1 vor 1:0“ ist PR-13.
 */
import { describe, expect, it } from 'vitest';
import { activePenalties, effectiveScoreFor, penaltyRemainingMs, elapsedAt, type MatchState } from '../../..';
import type { NachtragTyp } from '../../anbieten';
import { nachtragen, type NachtragenEingabe } from '../nachtragen';
import { PHASEN } from './phasen';
import { A, anpfiff, anwenden, B, bauen, ctx, ev, jetztBei, regeln } from './spielAufbau';

/** Spiel läuft seit der Wanduhr 0: bei `jetzt = jetztBei(n)` sind n Sekunden gespielt. */
const laufend = (): MatchState => bauen([anpfiff(regeln())]);

function trage(state: MatchState, jetztSek: number, teil: Partial<NachtragenEingabe>) {
  return nachtragen(state, ctx, { typ: 'GOAL', teamId: A, minute: null, akteur: 'helper', jetzt: jetztBei(jetztSek), ereignisId: 'nachtrag', ...teil });
}

/** Spiel in der zweiten Halbzeit, `gespielt` Sekunden insgesamt (Anpfiff 2. Halbzeit bei Wanduhr 660 = 600 s gespielt). */
const zweiteHalbzeit = (): MatchState => bauen([anpfiff(regeln()), ev('hz', 'SECTION_END', 600, 1, 600_000), ev('hz2', 'SECTION_START', 660, 2, 600_000)]);

describe('nachtragen @AE-050 Die Minute beim Nachtragen ist „jetzt“ oder gültig', () => {
  it('Zeile 1 „leer“: aktuelle gespielte Zeit als Rechenzeit, aktueller Abschnitt', () => {
    const ergebnis = trage(laufend(), 200, { minute: null });
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { clockMs: 200_000, section: 1 } });
  });

  it('Zeile 2 „5“: Rechenzeit 4:00 (Anfang der 5. Minute), als wäre es damals erfasst worden', () => {
    const state = laufend();
    const ergebnis = trage(state, 300, { minute: 5 });
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { type: 'GOAL', clockMs: 240_000, section: 1, teamId: A } });
    if (!ergebnis.ok) {return;}
    expect(anwenden(state, ergebnis.ereignis).goals[0].atMs).toBe(240_000);
  });

  it('Zeile 3 „21“: gesperrt, der Grund nennt das Spielende', () => {
    expect(trage(zweiteHalbzeit(), 900, { minute: 21 })).toEqual({ ok: false, grund: 'minuteNachSpielende' });
  });

  it('Zeile 4 „eine Minute später als jetzt“: gesperrt „liegt in der Zukunft“ (die laufende Minute selbst geht)', () => {
    // gespielt 3:20 = 4. Minute (Anfang 3:00); Minute 5 beginnt bei 4:00 und liegt in der Zukunft
    expect(trage(laufend(), 200, { minute: 5 })).toEqual({ ok: false, grund: 'liegtInDerZukunft' });
    expect(trage(laufend(), 200, { minute: 4 })).toMatchObject({ ok: true, ereignis: { clockMs: 180_000 } });
  });

  it.each([0, -1, 2.5])('Minute %s ist keine Minute', (minute) => {
    expect(trage(laufend(), 200, { minute })).toEqual({ ok: false, grund: 'ungueltigeMinute' });
  });
});

describe('nachtragen @AE-073 Beim Nachtragen ist keine Minute in der Zukunft möglich', () => {
  it('Spiel steht in der 3. Minute: 9 ist gesperrt „liegt in der Zukunft“', () => {
    expect(trage(laufend(), 150, { minute: 9 })).toEqual({ ok: false, grund: 'liegtInDerZukunft' });
  });
  it('Aber die 3 ist erlaubt (@AE-050)', () => {
    expect(trage(laufend(), 150, { minute: 3 })).toMatchObject({ ok: true, ereignis: { clockMs: 120_000 } });
  });
  it('die 4 beginnt erst bei 3:00 und ist in der 3. Minute noch Zukunft', () => {
    expect(trage(laufend(), 150, { minute: 4 })).toEqual({ ok: false, grund: 'liegtInDerZukunft' });
  });
  it('gespielt genau 3:00: die 4. Minute beginnt jetzt und ist erlaubt (Anfang der Minute = jetzt ist keine Zukunft)', () => {
    expect(trage(laufend(), 180, { minute: 4 })).toMatchObject({ ok: true, ereignis: { clockMs: 180_000 } });
  });
  it('Spiel steht bei 13:10: 15 gesperrt, 14 erlaubt (Rechenzeit 13:00, Abschnitt 2)', () => {
    const state = zweiteHalbzeit();
    expect(trage(state, 850, { minute: 15 })).toEqual({ ok: false, grund: 'liegtInDerZukunft' });
    expect(trage(state, 850, { minute: 14 })).toMatchObject({ ok: true, ereignis: { clockMs: 780_000, section: 2 } });
  });
  it('in der 2. Halbzeit liegt Minute 10 im Abschnitt 1 (Rechenzeit 9:00)', () => {
    expect(trage(zweiteHalbzeit(), 850, { minute: 10 })).toMatchObject({ ok: true, ereignis: { clockMs: 540_000, section: 1 } });
  });
});

describe('nachtragen @AE-022 Grenzfall genau 10:00 (Ende der 1. Halbzeit, Halbzeitpause = 10\')', () => {
  const genauZehn = laufend(); // läuft, bei jetzt = Wanduhr 600 sind genau 10:00 gespielt
  const halbzeitpause = (): MatchState => bauen([anpfiff(regeln()), ev('hz', 'SECTION_END', 600, 1, 600_000)]);

  it('gespielt genau 10:00: Minute 10 ist erlaubt (Abschnitt 1)', () => {
    expect(trage(genauZehn, 600, { minute: 10 })).toMatchObject({ ok: true, ereignis: { clockMs: 540_000, section: 1 } });
  });
  it('gespielt genau 10:00: Minute 11 ist gesperrt, weil Abschnitt 2 noch nicht läuft', () => {
    expect(trage(genauZehn, 600, { minute: 11 })).toEqual({ ok: false, grund: 'liegtInDerZukunft' });
  });
  it('Halbzeitpause: Minute 10 ist erlaubt (Karte)', () => {
    expect(trage(halbzeitpause(), 700, { typ: 'YELLOW_CARD', minute: 10 })).toMatchObject({ ok: true, ereignis: { clockMs: 540_000, section: 1 } });
  });
  it('Halbzeitpause: Minute 11 ist gesperrt (Karte)', () => {
    expect(trage(halbzeitpause(), 700, { typ: 'YELLOW_CARD', minute: 11 })).toEqual({ ok: false, grund: 'liegtInDerZukunft' });
  });
  it('Halbzeitpause: leer heißt 10:00 im Abschnitt 1 (Karte)', () => {
    expect(trage(halbzeitpause(), 700, { typ: 'YELLOW_CARD', minute: null })).toMatchObject({ ok: true, ereignis: { clockMs: 600_000, section: 1 } });
  });
});

describe('nachtragen @AE-051 Eigentor', () => {
  it('Art „Eigentor“, Team SV Süd: zählt für FC Nord', () => {
    const state = laufend();
    const ergebnis = trage(state, 200, { typ: 'OWN_GOAL', teamId: B, minute: 3 });
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { type: 'OWN_GOAL', teamId: B } });
    if (!ergebnis.ok) {return;}
    const danach = anwenden(state, ergebnis.ereignis);
    expect([effectiveScoreFor(danach, A), effectiveScoreFor(danach, B)]).toEqual([1, 0]);
  });
});

describe('nachtragen @AE-052 Ein nachgetragenes Tor ändert Stand und Zwischenstände späterer Tore', () => {
  it('Tor SV Süd in der 3. Minute vor dem Tor FC Nord der 6.: Stand 1:1, Rechenzeit 2:00, Reihenfolge 0:1 dann 1:1', () => {
    const state = bauen([anpfiff(regeln()), ev('nord', 'GOAL', 300, 1, 300_000, { teamId: A })]);
    const ergebnis = trage(state, 400, { teamId: B, minute: 3 });
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { clockMs: 120_000 } });
    if (!ergebnis.ok) {return;}
    const danach = anwenden(state, ergebnis.ereignis);
    expect([effectiveScoreFor(danach, A), effectiveScoreFor(danach, B)]).toEqual([1, 1]);
    // Feste Werte: das nachgetragene Tor (SV Süd) steht bei 2:00 vor dem Tor von FC Nord bei 5:00; die Zwischenstände 0:1 und 1:1
    // zeigt die Anzeige (PR-13), hier zählt die Rechenzeit, aus der sie entstehen.
    expect(danach.goals.map((tor) => [tor.scoringTeamId, tor.atMs])).toEqual([[A, 300_000], [B, 120_000]]);
  });

  it('ein Foul der 3. Minute in der 2. Halbzeit nachgetragen: Rechenzeit 2:00 im Abschnitt 1 (nicht im laufenden Abschnitt 2)', () => {
    const state = zweiteHalbzeit();
    const ergebnis = trage(state, 850, { typ: 'FOUL', teamId: B, minute: 3 });
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { clockMs: 120_000, section: 1 } });
    if (!ergebnis.ok) {return;}
    expect(anwenden(state, ergebnis.ereignis).fouls).toEqual([expect.objectContaining({ clockMs: 120_000, section: 1 })]);
  });

  it('der Foul-Zähler rechnet mit der Rechenzeit: ein nachgetragenes Foul steht bei 2:00', () => {
    const state = laufend();
    const ergebnis = trage(state, 400, { typ: 'FOUL', teamId: B, minute: 3 });
    expect(ergebnis.ok).toBe(true);
    if (!ergebnis.ok) {return;}
    expect(anwenden(state, ergebnis.ereignis).fouls).toEqual([expect.objectContaining({ teamId: B, clockMs: 120_000 })]);
  });
});

describe('nachtragen @AE-053 Eine nachgetragene Zeitstrafe läuft rechnerisch ab der angegebenen Minute', () => {
  /** Zeitstrafe von 2 Minuten in der 4. Minute (Rechenzeit 3:00) für FC Nord bei gespielten `gespielt` Sekunden. */
  function strafe(vorher: Parameters<typeof ev>[], gespielt: number, endsOnGoal?: boolean) {
    const log = [anpfiff(regeln()), ...vorher.map((args) => ev(...args)), ev('pause', 'PAUSE', gespielt, 1, gespielt * 1000)];
    const state = bauen(log);
    const ergebnis = nachtragen(state, ctx, { typ: 'TIME_PENALTY', teamId: A, minute: 4, dauerSekunden: 120, endsOnGoal, akteur: 'helper', jetzt: jetztBei(gespielt + 10), ereignisId: 'strafe' });
    if (!ergebnis.ok) {throw new Error(`gesperrt: ${ergebnis.grund}`);}
    const danach = anwenden(state, ergebnis.ereignis);
    const zeit = elapsedAt(danach.clock, jetztBei(gespielt + 10));
    return { danach, laufend: activePenalties(danach, zeit), zeit };
  }

  it('Zeile 1 (gespielt 8:00): steht im Verlauf bei 4\', ist abgelaufen, keine Unterzahl und keine Restzeit', () => {
    const { danach, laufend } = strafe([], 480);
    expect(danach.penalties).toEqual([expect.objectContaining({ id: 'strafe', startMs: 180_000, durationMs: 120_000 })]);
    expect(laufend).toEqual([]);
  });

  it('Zeile 2 (gespielt 4:10): läuft mit der Restzeit 0:50 weiter, mit Unterzahl', () => {
    const { danach, laufend, zeit } = strafe([], 250);
    expect(laufend.map((p) => p.id)).toEqual(['strafe']);
    expect(penaltyRemainingMs(danach.penalties[0], zeit)).toBe(50_000);
  });

  it('@AE-053 Gegenprobe (@W2A-015, @W2A-080): Regel „endet bei Gegentor“ aus, Gegentor bei 3:40 beendet die nachgetragene Strafe NICHT; Rest 0:50 bei 4:10', () => {
    const { danach, laufend, zeit } = strafe([['gegentor', 'GOAL', 220, 1, 220_000, { teamId: B }]], 250, false);
    expect(danach.penalties[0]).toMatchObject({ id: 'strafe', endsOnGoal: false });
    expect(laufend.map((p) => p.id)).toEqual(['strafe']);
    expect(penaltyRemainingMs(danach.penalties[0], zeit)).toBe(50_000);
  });

  it('Zeile 3 (gespielt 4:10, Gegentor bei 3:40, Regel an): ist schon beendet (@SL-030), ohne Unterzahl', () => {
    const { danach, laufend } = strafe([['gegentor', 'GOAL', 220, 1, 220_000, { teamId: B }]], 250);
    expect(danach.penalties).toHaveLength(1);
    expect(laufend).toEqual([]);
  });
});

describe('nachtragen: Matrix 4d', () => {
  const typen: NachtragTyp[] = ['GOAL', 'OWN_GOAL', 'FOUL', 'YELLOW_CARD', 'YELLOW_RED_CARD', 'RED_CARD', 'TIME_PENALTY', 'SUBSTITUTION'];
  const probe = (phase: string, typ: NachtragTyp) => {
    const spiel = PHASEN[phase]();
    return nachtragen(spiel.state, ctx, { typ, teamId: A, minute: null, akteur: 'leitung', jetzt: spiel.jetzt, ereignisId: 'nachtrag' });
  };

  it.each(['laeuft', 'pausiert'])('%s: alle acht Arten gehen', (phase) => {
    for (const typ of typen) {
      expect(probe(phase, typ).ok, typ).toBe(true);
    }
  });

  it('Halbzeitpause: Tor, Eigentor und Foul gesperrt (@AE-054 wartet auf F-11)', () => {
    for (const typ of ['GOAL', 'OWN_GOAL', 'FOUL'] as const) {
      expect(probe('halbzeitpause', typ), typ).toEqual({ ok: false, grund: 'halbzeitpause' });
    }
  });

  it('Halbzeitpause: Karten, Zeitstrafe und Wechsel gehen', () => {
    for (const typ of ['YELLOW_CARD', 'YELLOW_RED_CARD', 'RED_CARD', 'TIME_PENALTY', 'SUBSTITUTION'] as const) {
      expect(probe('halbzeitpause', typ).ok, typ).toBe(true);
    }
  });

  it('K.-o.-Entscheidung offen: gesperrt', () => {
    expect(probe('entscheidungOffen', 'GOAL')).toEqual({ ok: false, grund: 'entscheidungOffen' });
  });

  it('beendet: nichts mehr nachtragen', () => {
    expect(probe('beendet', 'FOUL')).toEqual({ ok: false, grund: 'beendetKeinNeuerEintrag' });
  });

  describe('@AE-075 Während der Verlängerung sind Tore der regulären Zeit gegen Nachtragen gesperrt (Hinweis „über die Korrektur“)', () => {
    const verlaengerung = (typ: NachtragTyp, minute: number | null) => {
      const spiel = PHASEN.verlaengerung();
      return nachtragen(spiel.state, ctx, { typ, teamId: A, minute, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'nachtrag' });
    };

    it('@AE-075 Zeile „ein vergessenes Tor der regulären Zeit nachtragen“: gesperrt (Minute der regulären Zeit)', () => {
      expect(verlaengerung('GOAL', 3)).toEqual({ ok: false, grund: 'regulaeresTorInVerlaengerung' });
    });
    it('@AE-075 Zeile „ein Tor der regulären Zeit nachtragen“, Eigentor: ebenfalls gesperrt', () => {
      expect(verlaengerung('OWN_GOAL', 3)).toEqual({ ok: false, grund: 'regulaeresTorInVerlaengerung' });
    });
    it.each([0, 21])('@AE-075 Minute %i in der Verlängerung bei einem Tor: der Grund „regulaeresTorInVerlaengerung“ kommt vor der Minutenprüfung', (minute) => {
      expect(verlaengerung('GOAL', minute)).toEqual({ ok: false, grund: 'regulaeresTorInVerlaengerung' });
    });
    it('@AE-075 Zeile „ein Foul der regulären Zeit nachtragen“ (Minute 3): geht wie sonst, Abschnitt 1', () => {
      expect(verlaengerung('FOUL', 3)).toMatchObject({ ok: true, ereignis: { type: 'FOUL', clockMs: 120_000, section: 1 } });
    });
    it('@AE-075 Zeile „eine Karte der regulären Zeit nachtragen“ (Minute 3): geht wie sonst', () => {
      expect(verlaengerung('YELLOW_CARD', 3)).toMatchObject({ ok: true, ereignis: { type: 'YELLOW_CARD', clockMs: 120_000, section: 1 } });
    });
    it('@AE-075 Zeile „eine Zeitstrafe der regulären Zeit nachtragen“ (Minute 3): geht wie sonst', () => {
      expect(verlaengerung('TIME_PENALTY', 3)).toMatchObject({ ok: true, ereignis: { type: 'TIME_PENALTY', clockMs: 120_000, section: 1 } });
    });
    it('@AE-075 Zeile „ein Tor der Verlängerung nachtragen“ (Minute leer = jetzt): geht wie sonst', () => {
      expect(verlaengerung('GOAL', null)).toMatchObject({ ok: true, ereignis: { type: 'GOAL' } });
    });
    it('Karte, Zeitstrafe und Wechsel mit leerer Minute in der Verlängerung: erlaubt', () => {
      for (const typ of ['YELLOW_CARD', 'TIME_PENALTY', 'SUBSTITUTION'] as const) {
        expect(verlaengerung(typ, null).ok, typ).toBe(true);
      }
    });
    it('Pause vor der Verlängerung: der echte Phasengrund', () => {
      const spiel = PHASEN.pauseVorVerlaengerung();
      const ergebnis = nachtragen(spiel.state, ctx, { typ: 'GOAL', teamId: A, minute: null, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'nachtrag' });
      expect(ergebnis).toEqual({ ok: false, grund: 'pauseVorVerlaengerung' });
    });
    it('Strafstoßschießen: der echte Phasengrund', () => {
      const spiel = PHASEN.strafstossschiessen();
      const ergebnis = nachtragen(spiel.state, ctx, { typ: 'FOUL', teamId: A, minute: null, akteur: 'helper', jetzt: spiel.jetzt, ereignisId: 'nachtrag' });
      expect(ergebnis).toEqual({ ok: false, grund: 'strafstossschiessen' });
    });
  });
});

describe('nachtragen: Angaben', () => {
  it('Nummer und Dauer gehen ins Ereignis; die Nummer steht danach in state.details', () => {
    const state = laufend();
    const ergebnis = trage(state, 200, { typ: 'TIME_PENALTY', nummer: 12, dauerSekunden: 90, minute: 2 });
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { payload: { playerNumber: 12, durationSeconds: 90 } } });
    if (!ergebnis.ok) {return;}
    expect(anwenden(state, ergebnis.ereignis).details.nachtrag.playerNumber).toBe(12);
  });

  it.each([0, 100])('@SL-172 Nummer %i beim Nachtragen ist keine Nummer', (nummer) => {
    expect(trage(laufend(), 200, { nummer })).toEqual({ ok: false, grund: 'ungueltigeNummer' });
  });

  it('ein Spiel, das nicht läuft (geplant), nimmt nichts an', () => {
    expect(trage(bauen([]), 200, { minute: 3 })).toEqual({ ok: false, grund: 'nichtErlaubt' });
  });
});
