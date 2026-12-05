/**
 * Spiele je Phase (Plan Abschnitt 4d, Matrix Phase × Aktion) für die Tests der Ereignis-Befehle. Kein Test.
 * Ereignisse (Team A = FC Nord, B = SV Süd): g1 Tor A #7, g2 Tor B, f1 Foul A, c1 Gelb A, p1 Zeitstrafe A,
 * w1 Wechsel A; g3 Tor A #5, f2 Foul B, c2 Gelb B #11, og Eigentor B, jeweils wieder rückgängig (r_g3, r_f2, r_c2, r_og).
 */
import type { EngineEvent, MatchRules, MatchState } from '../../..';
import { anpfiff, bauen, ev, regeln, sek, T0 } from './spielAufbau';

export interface Spiel {
  state: MatchState;
  /** Wanduhr für die Probe, nach dem letzten Ereignis. */
  jetzt: number;
}

function vorspann(): EngineEvent[] {
  const rueck = (id: string, ziel: string, atSek: number): EngineEvent => ev(id, 'RETRACT', atSek, 1, null, { targetId: ziel });
  return [
    ev('g1', 'GOAL', 60, 1, 60_000, { teamId: 'FC-Nord', payload: { playerNumber: 7 } }),
    ev('g2', 'GOAL', 120, 1, 120_000, { teamId: 'SV-Sued' }),
    ev('f1', 'FOUL', 130, 1, 130_000, { teamId: 'FC-Nord' }),
    ev('c1', 'YELLOW_CARD', 140, 1, 140_000, { teamId: 'FC-Nord' }),
    ev('p1', 'TIME_PENALTY', 150, 1, 150_000, { teamId: 'FC-Nord', payload: { durationSeconds: 120 } }),
    ev('w1', 'SUBSTITUTION', 160, 1, 160_000, { teamId: 'FC-Nord' }),
    ev('g3', 'GOAL', 170, 1, 170_000, { teamId: 'FC-Nord', payload: { playerNumber: 5 } }),
    ev('f2', 'FOUL', 175, 1, 175_000, { teamId: 'SV-Sued' }),
    ev('c2', 'YELLOW_CARD', 180, 1, 180_000, { teamId: 'SV-Sued', payload: { playerNumber: 11 } }),
    ev('og', 'OWN_GOAL', 185, 1, 185_000, { teamId: 'SV-Sued' }),
    rueck('r_g3', 'g3', 200),
    rueck('r_f2', 'f2', 201),
    rueck('r_c2', 'c2', 202),
    rueck('r_og', 'og', 203),
  ];
}

const KO_VERL: MatchRules = regeln({ sections: 1, knockout: true, tiebreak: 'overtime-then-shootout' });

function spiel(r: MatchRules, danach: EngineEvent[], jetztSek: number): Spiel {
  return { state: bauen([anpfiff(r), ...vorspann(), ...danach]), jetzt: T0 + sek(jetztSek) };
}

const ende = (id: string, section = 1, clockMs = 600_000, atSek = 600): EngineEvent => ev(id, 'MATCH_END', atSek, section, clockMs);
const verlaengerungStart = (): EngineEvent => ev('v_start', 'SECTION_START', 660, 2, 600_000);

export const PHASEN: Record<string, () => Spiel> = {
  laeuft: () => spiel(regeln(), [], 300),
  pausiert: () => spiel(regeln(), [ev('pause', 'PAUSE', 250, 1, 250_000)], 300),
  halbzeitpause: () => spiel(regeln(), [ev('hz', 'SECTION_END', 600, 1, 600_000)], 700),
  entscheidungOffen: () => spiel(regeln({ sections: 1, knockout: true, tiebreak: null }), [ende('ende')], 700),
  pauseVorVerlaengerung: () => spiel(KO_VERL, [ende('ende')], 700),
  verlaengerung: () =>
    spiel(KO_VERL, [
      ende('ende'),
      verlaengerungStart(),
      ev('g_ot', 'GOAL', 700, 2, 640_000, { teamId: 'FC-Nord', payload: { playerNumber: 3 } }),
      ev('f_ot', 'FOUL', 701, 2, 641_000, { teamId: 'SV-Sued' }),
      ev('r_ot', 'RETRACT', 702, 2, null, { targetId: 'g_ot' }),
      ev('g_ot2', 'GOAL', 703, 2, 643_000, { teamId: 'FC-Nord', payload: { playerNumber: 4 } }),
    ], 710),
  strafstossschiessen: () =>
    spiel(KO_VERL, [
      ende('ende'),
      verlaengerungStart(),
      ev('ende2', 'MATCH_END', 1000, 2, 900_000),
      ev('k1', 'SHOOTOUT_KICK', 1010, 2, null, { teamId: 'FC-Nord', payload: { scored: true } }),
    ], 1100),
  beendet: () => spiel(regeln({ sections: 1 }), [ende('ende')], 700),
};
