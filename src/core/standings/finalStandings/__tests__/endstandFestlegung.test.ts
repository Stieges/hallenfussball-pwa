/**
 * Endstand, wenn in der Finalrunde beide Teams nicht antreten und die Turnierleitung festlegt (hf-pt8f), Record
 * `2026-10-01_endstand-und-torschuetzen` @ET-004, @ET-006, @ET-042 und Turniermodi @TM-231, @TM-232.
 * Erwartung aus dem Gherkin, nie am Code abgelesen.
 */
import { describe, expect, it } from 'vitest';
import type { Match, Tournament } from '../../../../types/tournament';
import { getMergedFinalRanking } from '../../../../utils/calculations';
import { computeFinalStandings } from '..';
import { TeamIdSchema } from '../../../models/schemas/MatchSlotSchema';
import type { FinalStandingRow } from '../types';
import { H, finale, hallencup, platz3, platz5, platz7, semi1, semi2, type HKey, type KoGame, type KoResult } from './hallencupKit';

const HOME: { score: readonly [number, number] } = { score: [2, 0] };

type Choice = HKey | 'shared' | 'offen';

/** Wertet im Turnier das Spiel `id` als „beide nicht angetreten“, mit oder ohne Festlegung. */
function beide(t: Tournament, id: string, choice: Choice): Tournament {
  return {
    ...t,
    matches: t.matches.map((m): Match => (m.id !== id ? m : {
      ...m, scoreA: 0, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'both',
      ...(choice === 'offen' ? {} : choice === 'shared' ? { advanceShared: true as const } : { advanceTeamId: TeamIdSchema.parse(H[choice]) }),
    })),
  };
}

function placesOf(t: Tournament): Partial<Record<HKey, number>> {
  const result: Partial<Record<HKey, number>> = {};
  for (const row of computeFinalStandings(t).ranking) {
    const key = (Object.keys(H) as HKey[]).find((k) => H[k] === row.teamId);
    if (key !== undefined) { result[key] = row.place; }
  }
  return result;
}

const rowOf = (t: Tournament, key: HKey): FinalStandingRow => {
  const row = computeFinalStandings(t).ranking.find((r) => r.teamId === H[key]);
  if (row === undefined) { throw new Error(`Testlage: ${key} fehlt im Endstand`); }
  return row;
};

const ALL = (): KoGame[] => [semi1(HOME), semi2(HOME), finale(HOME), platz3(HOME)];
const stateOf = (t: Tournament): string => computeFinalStandings(t).state;

describe('@TM-231 Festlegung in Halb- und Viertelfinale', () => {
  it('beide Halbfinals festgelegt, Finale und Platz 3 gespielt → Endstand fest, Plätze aus den Spielen', () => {
    let t = hallencup({ ko: [semi1(HOME), semi2(HOME), finale(HOME, 'berg', 'sued'), platz3(HOME, 'nord', 'mitte')] });
    t = beide(beide(t, 'hf1', 'berg'), 'hf2', 'sued');
    expect(placesOf(t)).toMatchObject({ berg: 1, sued: 2, nord: 3, mitte: 4 });
    expect(stateOf(t)).toBe('complete');
  });

  it('Gegenbeispiel: Halbfinals ohne Festlegung → nicht fest', () => {
    let t = hallencup({ ko: [semi1(HOME), semi2(HOME), finale(HOME, 'berg', 'sued'), platz3(HOME, 'nord', 'mitte')] });
    t = beide(beide(t, 'hf1', 'offen'), 'hf2', 'offen');
    expect(stateOf(t)).toBe('provisional');
  });

  it('Halbfinale ohne Platzierungsspiel: der nicht festgelegte Gegner gilt als im Halbfinale ausgeschieden', () => {
    const t = beide(hallencup({ ko: [semi1(HOME), semi2(HOME), finale(HOME)] }), 'hf1', 'nord');
    expect(rowOf(t, 'berg').origin).toEqual({ kind: 'koRound', round: 'semi' });
    expect(stateOf(t)).toBe('complete');
  });

  it('Viertelfinale ohne Platzierungsspiel: der nicht festgelegte Gegner gilt als im Viertelfinale ausgeschieden', () => {
    const viertel: KoGame = { id: 'vf1', home: 'west', away: 'ufer', result: HOME, phase: 'quarterfinal', label: '1. Viertelfinale' };
    const t = beide(hallencup({ ko: [viertel, ...ALL()] }), 'vf1', 'west');
    expect(rowOf(t, 'ufer').origin).toEqual({ kind: 'koRound', round: 'quarter' });
    expect(stateOf(t)).toBe('complete');
  });

  it('@TM-232 DJK Berg festgelegt, tritt im Finale nicht an (0:2) → 1. SG Mitte, 2. DJK Berg', () => {
    const forfeit: KoResult = { score: [0, 2], forfeit: 'A' };
    const t = beide(hallencup({ ko: [semi1(HOME), semi2(HOME), finale(forfeit, 'berg', 'mitte'), platz3(HOME, 'nord', 'sued')] }), 'hf1', 'berg');
    expect(placesOf(t)).toMatchObject({ mitte: 1, berg: 2 });
  });
});

describe('@ET-004 @ET-006 Festlegung im Finale und in Platzierungsspielen', () => {
  it('@ET-006 Finale: die festgelegte Reihenfolge gilt, der Endstand ist fest', () => {
    const t = beide(hallencup({ ko: ALL() }), 'finale', 'mitte');
    expect(placesOf(t)).toMatchObject({ mitte: 1, nord: 2 });
    expect(stateOf(t)).toBe('complete');
  });

  it('@ET-004 Spiel um Platz 3, Reihenfolge: SV Süd 3., DJK Berg 4.', () => {
    const t = beide(hallencup({ ko: ALL() }), 'platz3', 'sued');
    expect(placesOf(t)).toMatchObject({ sued: 3, berg: 4, west: 5 });
    expect(stateOf(t)).toBe('complete');
  });

  it('@ET-004 Spiel um Platz 3 geteilt: beide Dritte, der nächste Fünfter, kein offener Platz', () => {
    const t = beide(hallencup({ ko: [...ALL(), platz5(HOME)] }), 'platz3', 'shared');
    expect(placesOf(t)).toMatchObject({ berg: 3, sued: 3, west: 5, ufer: 6 });
    expect(computeFinalStandings(t).ranking.filter((r) => r.origin.kind === 'open')).toEqual([]);
    expect(stateOf(t)).toBe('complete');
  });

  it('@ET-004 geteilter dritter Platz ohne Spiel um Platz 5: die Gruppenausgeschiedenen beginnen bei 5', () => {
    const t = beide(hallencup({ ko: ALL() }), 'platz3', 'shared');
    const numbers = computeFinalStandings(t).ranking.map((r) => r.place);
    expect(numbers.slice(0, 5)).toEqual([1, 2, 3, 3, 5]);
  });

  it('@ET-004 Platz 5 und 7 geteilt', () => {
    let t = hallencup({ ko: [...ALL(), platz5(HOME), platz7(HOME)] });
    t = beide(beide(t, 'platz5', 'shared'), 'platz7', 'shared');
    expect(placesOf(t)).toMatchObject({ west: 5, ufer: 5, ost: 7, tal: 7 });
    expect(stateOf(t)).toBe('complete');
  });

  it('@ET-042 Rangliste vor dem Abschluss: geteilter dritter Platz als 1, 2, 3, 3, 5', () => {
    const t = beide(hallencup({ ko: ALL() }), 'platz3', 'shared');
    const overall = t.teams.map((team) => ({ team, played: 3, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0 }));
    const { ranking } = getMergedFinalRanking(t.teams, t.matches, overall, t);
    expect(ranking.map((p) => p.rank).slice(0, 5)).toEqual([1, 2, 3, 3, 5]);
  });
});

describe('Gegenbeispiele', () => {
  it('@ET-042 Spiel um Platz 3 ohne Festlegung: beide vorläufig auf 3 bis 4', () => {
    const t = beide(hallencup({ ko: ALL() }), 'platz3', 'offen');
    expect(rowOf(t, 'berg').origin.kind).toBe('open');
    expect(rowOf(t, 'sued').origin.kind).toBe('open');
    expect(placesOf(t)).toMatchObject({ berg: 3, sued: 3, west: 5 });
    expect(stateOf(t)).toBe('provisional');
  });

  it('@ET-006 „geteilt“ am Finale wirkt nicht: Finale bleibt offen', () => {
    const t = beide(hallencup({ ko: ALL() }), 'finale', 'shared');
    expect(rowOf(t, 'nord').origin.kind).toBe('open');
    expect(stateOf(t)).toBe('provisional');
  });

  it('@ET-006 „geteilt“ am Halbfinale wirkt nicht: nicht fest', () => {
    const t = beide(hallencup({ ko: ALL() }), 'hf1', 'shared');
    expect(stateOf(t)).toBe('provisional');
  });

  it('@TM-234 Festlegung ohne „beide nicht angetreten“ wirkt nicht: das Ergebnis zählt', () => {
    const base = hallencup({ ko: ALL() });
    const t = { ...base, matches: base.matches.map((m) => (m.id === 'platz3' ? { ...m, advanceTeamId: TeamIdSchema.parse(H.sued) } : m)) };
    expect(placesOf(t)).toMatchObject({ berg: 3, sued: 4 });
  });
});
