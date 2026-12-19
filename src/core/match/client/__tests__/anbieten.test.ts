/**
 * anbieten (PR-09 Task 9.4, Plan Abschnitt 4d): Property über die Matrix Phase × Aktion.
 * Kein Szenario-Test (die Matrix steht nicht im Gherkin): „angeboten ⇒ die Engine nimmt das Ereignis an“ und
 * „abgelehnt ⇒ Grund gesetzt“, dazu die Zellen der Plan-Tabelle (Engine heute) einzeln. Echte Engine, nichts nachgebaut.
 */
import { describe, expect, it } from 'vitest';
import { applyEvent, continueLog, initialState, type Actor, type EngineEvent, type MatchContext, type MatchRules, type MatchState } from '../../';
import { wiederherstellenId } from '../wiederherstellenId';
import { anbieten, anbietenEreignis, type AnbietenAktion, type AnbietenGrund, type NachtragTyp } from '../anbieten';

const ctx: MatchContext = { matchId: 'm-anbieten', teamAId: 'teamA', teamBId: 'teamB' };
const A = ctx.teamAId;
const B = ctx.teamBId;
const T0 = 1_790_000_000_000;
const s = (sekunden: number): number => sekunden * 1000;

function regeln(teil: Partial<MatchRules>): MatchRules {
  return {
    sections: 1,
    sectionSeconds: 300,
    breakSeconds: 60,
    knockout: false,
    tiebreak: null,
    overtimeSeconds: 300,
    shootersPerTeam: 5,
    suddenDeathAfter: 5,
    penaltySeconds: 120,
    ...teil,
  };
}

let zaehler = 0;
function ev(type: EngineEvent['type'], sek: number, section: number, clockMs: number | null, extra: Partial<EngineEvent> = {}, actor: Actor = 'helper'): EngineEvent {
  zaehler += 1;
  return { id: `e${String(zaehler).padStart(3, '0')}`, type, actor, at: T0 + s(sek), section, clockMs, payload: {}, ...extra };
}

/** Name -> ID der benannten Ereignisse eines Spiels. */
interface Spiel {
  state: MatchState;
  ids: Record<string, string>;
  /** `jetzt` für die Probe, nach dem letzten Ereignis. */
  jetzt: number;
}

/** Vorspann: zwei aktive Tore, ein zurückgenommenes Tor, aktive und zurückgenommene Einträge je Art. */
function vorspann(r: MatchRules): { log: EngineEvent[]; ids: Record<string, string> } {
  zaehler = 0; // gleiche IDs bei jedem Aufbau, damit eine Zelle ihr Ziel in einem frisch gebauten Spiel wiederfindet
  const start = ev('MATCH_START', 0, 1, null, { payload: { rules: r } });
  const g1 = ev('GOAL', 10, 1, s(10), { teamId: A });
  const g2 = ev('GOAL', 20, 1, s(20), { teamId: B });
  const g3 = ev('GOAL', 30, 1, s(30), { teamId: A });
  const f1 = ev('FOUL', 40, 1, s(40), { teamId: A });
  const f2 = ev('FOUL', 41, 1, s(41), { teamId: B });
  const c1 = ev('YELLOW_CARD', 50, 1, s(50), { teamId: A });
  const c2 = ev('YELLOW_CARD', 51, 1, s(51), { teamId: B });
  const p1 = ev('TIME_PENALTY', 60, 1, s(60), { teamId: A, payload: { durationSeconds: 120 } });
  const p2 = ev('TIME_PENALTY', 61, 1, s(61), { teamId: B, payload: { durationSeconds: 120 } });
  const w1 = ev('SUBSTITUTION', 70, 1, s(70), { teamId: A });
  const w2 = ev('SUBSTITUTION', 71, 1, s(71), { teamId: B });
  const rueck = (name: string, ziel: EngineEvent, sek: number): EngineEvent => ({ ...ev('RETRACT', sek, 1, s(sek), { targetId: ziel.id }), id: name });
  const log = [start, g1, g2, g3, f1, f2, c1, c2, p1, p2, w1, w2, rueck('r_g3', g3, 80), rueck('r_f1', f1, 81), rueck('r_c1', c1, 82), rueck('r_p1', p1, 83), rueck('r_w1', w1, 84)];
  const ids = { g1: g1.id, g2: g2.id, g3: g3.id, f1: f1.id, f2: f2.id, c1: c1.id, c2: c2.id, p1: p1.id, p2: p2.id, w1: w1.id, w2: w2.id };
  return { log, ids };
}

function bauen(r: MatchRules, nachspann: () => EngineEvent[]): Spiel {
  const { log, ids } = vorspann(r);
  const nach = nachspann();
  const alle = [...log, ...nach];
  const ergebnis = continueLog(initialState(ctx), alle, ctx);
  const abgelehnt = ergebnis.results.filter((result) => result.status === 'rejected');
  expect(abgelehnt, 'Aufbau des Spiels muss ohne Ablehnung laufen').toEqual([]);
  return { state: ergebnis.state, ids, jetzt: T0 + s(1000) };
}

const KO_VERL = regeln({ knockout: true, tiebreak: 'overtime-then-shootout' });

const PHASEN: Record<string, () => Spiel> = {
  laeuft: () => bauen(regeln({}), () => []),
  pausiert: () => bauen(regeln({}), () => [ev('PAUSE', 100, 1, s(100))]),
  halbzeitpause: () => bauen(regeln({ sections: 2 }), () => [ev('SECTION_END', 300, 1, s(300))]),
  entscheidungOffen: () => bauen(regeln({ knockout: true, tiebreak: null }), () => [ev('MATCH_END', 300, 1, s(300))]),
  pauseVorVerlaengerung: () => bauen(KO_VERL, () => [ev('MATCH_END', 300, 1, s(300))]),
  verlaengerung: () =>
    bauen(KO_VERL, () => [
      ev('MATCH_END', 300, 1, s(300)),
      ev('SECTION_START', 360, 2, s(300)),
      { ...ev('GOAL', 400, 2, s(340), { teamId: A }), id: 'g_ot' },
      ev('FOUL', 401, 2, s(341), { teamId: B }),
    ]),
  strafstossschiessen: () =>
    bauen(KO_VERL, () => [
      ev('MATCH_END', 300, 1, s(300)),
      ev('SECTION_START', 360, 2, s(300)),
      ev('MATCH_END', 700, 2, s(600)),
      { ...ev('SHOOTOUT_KICK', 710, 2, null, { teamId: A, payload: { scored: true } }), id: 'k1' },
    ]),
  beendet: () => bauen(regeln({}), () => [ev('MATCH_END', 300, 1, s(300))]),
};

const NACHTRAG_TYPEN: NachtragTyp[] = ['GOAL', 'OWN_GOAL', 'FOUL', 'YELLOW_CARD', 'YELLOW_RED_CARD', 'RED_CARD', 'TIME_PENALTY', 'SUBSTITUTION'];

function aktionen(spiel: Spiel): AnbietenAktion[] {
  const eigene = Object.values(spiel.ids);
  const zusatz = ['g_ot', 'k1'].filter((id) => Object.hasOwn(spiel.state.accepted, id));
  return [
    ...[...eigene, ...zusatz].map((zielId): AnbietenAktion => ({ art: 'rueckgaengig', zielId })),
    ...['r_g3', 'r_f1', 'r_c1', 'r_p1', 'r_w1'].map((rueckgaengigId): AnbietenAktion => ({ art: 'wiederherstellen', rueckgaengigId })),
    ...NACHTRAG_TYPEN.map((typ): AnbietenAktion => ({ art: 'nachtragen', typ, teamId: A, section: spiel.state.section, clockMs: s(15) })),
  ];
}

function status(spiel: Spiel, aktion: AnbietenAktion, akteur: Actor): string {
  const probe = anbietenEreignis(spiel.state, aktion, akteur, spiel.jetzt);
  if ('ok' in probe) {
    return 'nicht gebaut';
  }
  return continueLog(spiel.state, [probe.ereignis], ctx).results[0].status;
}

function zelle(phase: string, aktion: AnbietenAktion, akteur: Actor) {
  const spiel = PHASEN[phase]();
  return anbieten(spiel.state, ctx, aktion, akteur, spiel.jetzt);
}

describe('anbieten – Property über die Matrix Phase × Aktion', () => {
  for (const phase of Object.keys(PHASEN)) {
    for (const akteur of ['leitung', 'helper'] as const) {
      it(`${phase}, ${akteur}: angeboten ⇒ die Engine nimmt das Ereignis an; abgelehnt ⇒ Grund gesetzt`, () => {
        const spiel = PHASEN[phase]();
        
        for (const aktion of aktionen(spiel)) {
          const ergebnis = anbieten(spiel.state, ctx, aktion, akteur, spiel.jetzt);
          if (ergebnis.ok) {
            expect(status(spiel, aktion, akteur), JSON.stringify(aktion)).toBe('accepted');
          } else {
            expect(ergebnis.grund, JSON.stringify(aktion)).toBeTruthy();
          }
        }
      });
    }
  }

  it('es wird in der Matrix etwas angeboten und etwas gesperrt (die Property ist nicht leer)', () => {
    const laeuft = PHASEN.laeuft();
    const ergebnisse = aktionen(laeuft).map((aktion) => anbieten(laeuft.state, ctx, aktion, 'leitung', laeuft.jetzt).ok);
    expect(ergebnisse).toContain(true);
    expect(ergebnisse).toContain(false);
  });
});

describe('anbieten – Zellen der Matrix (Engine heute, Plan Abschnitt 4d)', () => {
  const rueckgaengig = (zielId: string): AnbietenAktion => ({ art: 'rueckgaengig', zielId });
  const wiederherstellen = (rueckgaengigId: string): AnbietenAktion => ({ art: 'wiederherstellen', rueckgaengigId });
  const nachtragen = (typ: NachtragTyp): AnbietenAktion => ({ art: 'nachtragen', typ, teamId: A, section: 1, clockMs: s(15) });
  const id = (phase: string, name: string): string => PHASEN[phase]().ids[name];

  it.each<[string, string, () => AnbietenAktion, Actor, AnbietenGrund | null]>([
    ['läuft', 'laeuft', () => rueckgaengig(id('laeuft', 'g1')), 'helper', null],
    ['läuft', 'laeuft', () => wiederherstellen('r_g3'), 'helper', null],
    ['läuft', 'laeuft', () => nachtragen('FOUL'), 'helper', null],
    ['pausiert', 'pausiert', () => wiederherstellen('r_f1'), 'helper', null],
    ['Halbzeitpause: Rückgängig eines Tors der regulären Phase', 'halbzeitpause', () => rueckgaengig(id('halbzeitpause', 'g1')), 'helper', null],
    ['Halbzeitpause: Wiederherstellen eines Tors gesperrt', 'halbzeitpause', () => wiederherstellen('r_g3'), 'helper', 'halbzeitpause'],
    ['Halbzeitpause: Wiederherstellen eines Fouls gesperrt', 'halbzeitpause', () => wiederherstellen('r_f1'), 'helper', 'halbzeitpause'],
    ['Halbzeitpause: Nachtragen eines Fouls gesperrt', 'halbzeitpause', () => nachtragen('FOUL'), 'helper', 'halbzeitpause'],
    ['Halbzeitpause: Karte, Zeitstrafe und Wechsel gehen', 'halbzeitpause', () => wiederherstellen('r_c1'), 'helper', null],
    ['Halbzeitpause: Wechsel nachtragen geht', 'halbzeitpause', () => nachtragen('SUBSTITUTION'), 'helper', null],
    ['K.-o.-Entscheidung offen: Rückgängig gesperrt', 'entscheidungOffen', () => rueckgaengig(id('entscheidungOffen', 'g1')), 'helper', 'entscheidungOffen'],
    ['K.-o.-Entscheidung offen: Wiederherstellen gesperrt', 'entscheidungOffen', () => wiederherstellen('r_g3'), 'helper', 'entscheidungOffen'],
    ['K.-o.-Entscheidung offen: Nachtragen gesperrt', 'entscheidungOffen', () => nachtragen('GOAL'), 'helper', 'entscheidungOffen'],
    ['Verlängerung: Tor der regulären Zeit gesperrt', 'verlaengerung', () => rueckgaengig(id('verlaengerung', 'g1')), 'helper', 'regulaeresTorInVerlaengerung'],
    ['Verlängerung: Verlängerungstor ja', 'verlaengerung', () => rueckgaengig('g_ot'), 'helper', null],
    ['Verlängerung: Nachtragen eines Tors geht (zählt als Verlängerungstor)', 'verlaengerung', () => nachtragen('GOAL'), 'helper', null],
    ['Pause vor der Verlängerung: Tore gesperrt', 'pauseVorVerlaengerung', () => rueckgaengig(id('pauseVorVerlaengerung', 'g1')), 'helper', 'pauseVorVerlaengerung'],
    ['Pause vor der Verlängerung: Nachtragen gesperrt', 'pauseVorVerlaengerung', () => nachtragen('GOAL'), 'helper', 'pauseVorVerlaengerung'],
    ['Strafstoßschießen: Rückgängig eines Tors gesperrt', 'strafstossschiessen', () => rueckgaengig(id('strafstossschiessen', 'g1')), 'helper', 'strafstossschiessen'],
    ['Strafstoßschießen: nur ein Schuss ist zurücknehmbar', 'strafstossschiessen', () => rueckgaengig('k1'), 'helper', null],
    ['Strafstoßschießen: Nachtragen gesperrt', 'strafstossschiessen', () => nachtragen('FOUL'), 'helper', 'strafstossschiessen'],
    ['beendet: Helfer darf nichts zurücknehmen', 'beendet', () => rueckgaengig(id('beendet', 'f2')), 'helper', 'nurTurnierleitung'],
    ['beendet: Turnierleitung nimmt ein Foul zurück', 'beendet', () => rueckgaengig(id('beendet', 'f2')), 'leitung', null],
    ['beendet: Turnierleitung nimmt ein Tor nicht zurück', 'beendet', () => rueckgaengig(id('beendet', 'g1')), 'leitung', 'beendetKeineTore'],
    ['beendet: Karte gesperrt bis F-18', 'beendet', () => rueckgaengig(id('beendet', 'c2')), 'leitung', 'beendetKarteWechselGesperrt'],
    ['beendet: Zeitstrafe gesperrt bis F-18', 'beendet', () => rueckgaengig(id('beendet', 'p2')), 'leitung', 'beendetKarteWechselGesperrt'],
    ['beendet: Wechsel gesperrt bis F-18', 'beendet', () => rueckgaengig(id('beendet', 'w2')), 'leitung', 'beendetKarteWechselGesperrt'],
    ['beendet: Wiederherstellen gesperrt', 'beendet', () => wiederherstellen('r_f1'), 'leitung', 'beendetKeinNeuerEintrag'],
    ['beendet: Nachtragen gesperrt', 'beendet', () => nachtragen('FOUL'), 'leitung', 'beendetKeinNeuerEintrag'],
  ])('%s', (_name, phase, aktion, akteur, grund) => {
    const ergebnis = zelle(phase, aktion(), akteur);
    expect(ergebnis).toEqual(grund === null ? { ok: true } : { ok: false, grund });
  });

  it('ein unbekanntes Ziel und ein schon zurückgenommenes Ereignis sind gesperrt, mit Grund', () => {
    expect(zelle('laeuft', rueckgaengig('gibt-es-nicht'), 'helper')).toEqual({ ok: false, grund: 'unbekanntesZiel' });
    expect(zelle('laeuft', rueckgaengig(id('laeuft', 'g3')), 'helper')).toEqual({ ok: false, grund: 'schonZurueckgenommen' });
    expect(zelle('laeuft', wiederherstellen(id('laeuft', 'g1')), 'helper')).toEqual({ ok: false, grund: 'unbekanntesZiel' });
  });

  it('ein schon wiederhergestelltes Ereignis wird nicht noch einmal angeboten', () => {
    const spiel = PHASEN.laeuft();
    const probe = anbietenEreignis(spiel.state, wiederherstellen('r_g3'), 'helper', spiel.jetzt);
    expect('ereignis' in probe).toBe(true);
    if ('ereignis' in probe) {
      const danach = applyEvent(spiel.state, probe.ereignis, ctx);
      expect(danach.status).toBe('accepted');
      if (danach.status === 'accepted') {
        expect(anbieten(danach.state, ctx, wiederherstellen('r_g3'), 'helper', spiel.jetzt)).toEqual({ ok: false, grund: 'schonWiederhergestellt' });
      }
    }
  });

  it('@AE-027 Zeile 1: Wiederherstellen stellt das Tor mit seiner Zeit und Nummer her (feste ID, Nummer 7 im Zustand)', () => {
    const g = ev('GOAL', 10, 1, s(10), { teamId: A, payload: { playerNumber: 7 } });
    const r = { ...ev('RETRACT', 20, 1, s(20), { targetId: g.id }), id: 'r_nummer' };
    const start = ev('MATCH_START', 0, 1, null, { payload: { rules: regeln({}) } });
    const state = continueLog(initialState(ctx), [start, g, r], ctx).state;
    const probe = anbietenEreignis(state, { art: 'wiederherstellen', rueckgaengigId: 'r_nummer' }, 'helper', T0 + s(30));
    expect('ereignis' in probe).toBe(true);
    if (!('ereignis' in probe)) {
      return;
    }
    expect(probe.ereignis.id).toBe(wiederherstellenId('r_nummer'));
    expect(probe.ereignis.clockMs).toBe(s(10));
    expect(probe.ereignis.payload.playerNumber).toBe(7);
    const danach = applyEvent(state, probe.ereignis, ctx);
    expect(danach.status).toBe('accepted');
    if (danach.status === 'accepted') {
      expect(danach.state.details[probe.ereignis.id]?.playerNumber).toBe(7);
      expect(danach.state.scores[A].regular).toBe(1);
    }
  });

  it('@AE-027 Zeile 1: eine per AMEND geänderte Nummer (9) kommt beim Wiederherstellen mit, nicht die ursprüngliche (7)', () => {
    const g = ev('GOAL', 10, 1, s(10), { teamId: A, payload: { playerNumber: 7 } });
    const a = ev('AMEND', 15, 1, null, { targetId: g.id, payload: { playerNumber: 9 } });
    const r = { ...ev('RETRACT', 20, 1, s(20), { targetId: g.id }), id: 'r_amend' };
    const start = ev('MATCH_START', 0, 1, null, { payload: { rules: regeln({}) } });
    const state = continueLog(initialState(ctx), [start, g, a, r], ctx).state;
    const probe = anbietenEreignis(state, { art: 'wiederherstellen', rueckgaengigId: 'r_amend' }, 'helper', T0 + s(30));
    expect('ereignis' in probe && probe.ereignis.payload.playerNumber).toBe(9);
  });
});
