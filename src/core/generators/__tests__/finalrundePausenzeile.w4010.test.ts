/**
 * @W4-010 (Record Wizard-Zeitrahmen) und @TM-174 (Turniermodi): die eingeschobene Pause steht mit Grund im Spielplan.
 * Hier die Rechnung: wo eine Pause steht, von wann bis wann – und wo keine (von Hand entstandene Lücken).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true,
  FINALS_ALLOCATION_ENABLED: true,
  FINALS_ROUND_OF_16_ENABLED: true,
}));

import { generateFullSchedule } from '../scheduleGenerator';
import { formatTime } from '../scheduleHelpers';
import { planShift } from '../../services/scheduleShift';
import { asStored, cupNord, finalsOf } from './finalsMindestpauseKit';
import type { GeneratedSchedule } from '../scheduleTypes';
import type { Match, Tournament } from '../../../types/tournament';

const FOUR_GROUPS = ['A', 'B', 'C', 'D'];

const pauses = (schedule: GeneratedSchedule): string[] =>
  (schedule.restPauses ?? []).map((p) => `${formatTime(p.from)}–${formatTime(p.to)}`);
const pausesOf = (tournament: Tournament): string[] => pauses(generateFullSchedule(tournament));

/** Pausen als Minuten ab dem ersten K.-o.-Anstoß. */
const fromFirstKnockout = (tournament: Tournament): string[] => {
  const schedule = generateFullSchedule(tournament);
  const first = Math.min(...finalsOf(schedule).map((m) => m.startTime.getTime()));
  const minutes = (d: Date): string => `+${String((d.getTime() - first) / 60000)}`;
  return (schedule.restPauses ?? []).map((p) => `${minutes(p.from)}…${minutes(p.to)}`);
};

describe('@W4-010:teil Pause vor dem betroffenen Spiel', () => {
  it.each([
    [2, 0, []],
    // @W4-026 (2026-12-26): vor der Finalrunde 14 statt 5 Minuten (Mindestpause 1), alles danach 9 Minuten später (bei Mindestpause 3: 33)
    [2, 1, ['11:36–11:48']],
    [2, 3, ['12:48–13:24']], // @W4-051: die Gruppenphase hält ihre Pausen
    [1, 1, ['13:00–13:12']],
  ])('%i Felder, Mindestpause %i', (numberOfFields, minRestSlots, expected) => {
    expect(pausesOf(cupNord({ numberOfFields, minRestSlots }))).toEqual(expected);
  });

  it('Viertelfinale: je eine Pause vor Halbfinale und Spiel um Platz 3, keine vor dem Finale', () => {
    expect(fromFirstKnockout(cupNord({ finalsConfig: { preset: 'top-8' } }, FOUR_GROUPS)))
      .toEqual(['+24…+36', '+48…+60']);
  });

  it('alle Plätze: die Platzierungsspiele füllen die Wartezeit, keine Pause', () => {
    for (const numberOfFields of [2, 3]) {
      expect(pausesOf(cupNord({ finalsConfig: { preset: 'all-places' }, numberOfFields }))).toEqual([]);
    }
  });

  it('eigene Dauer der Finalrunde: das Zeitfenster rechnet mit ihr', () => {
    expect(pausesOf(cupNord({ finalRoundGameDuration: 15, finalRoundBreakDuration: 3 }))).toEqual(['11:42–12:00']);
  });

  it('Halbzeitpausen zählen zum Zeitfenster', () => {
    expect(pausesOf(cupNord({ gamePeriods: 2, halftimeBreak: 3 }))).toEqual(['12:00–12:15']);
  });
});

describe('@W4-010:teil keine Mindestpause, wo die Lücke nicht vom Planer kommt', () => {
  it('Finale von Hand um 30 Minuten nach hinten', () => {
    const stored = asStored(cupNord({ minRestSlots: 0 }));
    const matches = stored.matches.map((m) => (m.finalType === 'final'
      ? { ...m, scheduledTime: new Date(new Date(m.scheduledTime!).getTime() + 30 * 60000) }
      : m));

    expect(pausesOf({ ...stored, minRestSlots: 1, matches })).toEqual([]);
  });
});

describe('@W4-010:teil keine Mindestpause ohne gespeicherte Anstöße (Import, alter Plan)', () => {
  // Finalfenster (5 + 1) halb so lang wie das Gruppenfenster (10 + 2): die berechneten Anstöße liegen zwei Finalfenster
  // auseinander, obwohl nie eine Pause geplant war.
  const imported = (drop: (m: Match) => boolean): Tournament => {
    const stored = asStored(cupNord({ minRestSlots: 0, finalRoundGameDuration: 5, finalRoundBreakDuration: 1 }));
    return { ...stored, minRestSlots: 1, matches: stored.matches.map((m) => (drop(m) ? { ...m, scheduledTime: undefined } : m)) };
  };

  it.each<[string, (m: Match) => boolean]>([
    ['kein Spiel trägt einen Anstoß', () => true],
    ['nur die Finalspiele tragen keinen', (m) => m.isFinal === true],
  ])('10 + 2 gegen 5 + 1, %s: keine Zeile', (_name, drop) => {
    expect(pausesOf(imported(drop))).toEqual([]);
  });
});

describe('@W4-010:teil nach „Zeiten verschieben“ (nach dem ersten Anpfiff)', () => {
  /** Verschiebt ab dem Spiel `from`; Gruppenphase beendet, auf Wunsch auch die Halbfinals. */
  const shifted = (tournament: Tournament, from: (m: Match) => boolean, minutes: number, semisPlayed: boolean): string[] => {
    const start = tournament.matches.find(from)!;
    const statusOf = (m: Match): 'finished' | 'scheduled' =>
      (!m.isFinal || (semisPlayed && m.phase === 'semifinal') ? 'finished' : 'scheduled');
    const rules = { groupPhaseGameDuration: tournament.groupPhaseGameDuration, groupPhaseBreakDuration: 2 };
    const plan = planShift(tournament.matches, { from: { kind: 'match', matchId: start.id }, minutes }, rules,
      { now: new Date('2026-11-14T09:00:00'), statusOf });
    expect(plan.error).toBeUndefined();
    return pausesOf({ ...tournament, matches: plan.matches });
  };
  const third = (m: Match): boolean => m.finalType === 'thirdPlace';
  const semi = (m: Match): boolean => m.phase === 'semifinal';

  it('die eingeschobene Pause bleibt und zeigt die neuen Zeiten', () => {
    const stored = asStored(cupNord());

    expect(shifted(stored, third, 5, true)).toEqual(['11:36–11:53']);
    expect(shifted(stored, third, -5, true)).toEqual(['11:36–11:43']);
    expect(shifted(stored, semi, 5, false)).toEqual(['11:41–11:53']);
  });

  it('alter Plan ohne Pause (8 + 2 Minuten), Spiel um Platz 3 um 10 Minuten geschoben: keine Mindestpause', () => {
    const stored = asStored(cupNord({ minRestSlots: 0, groupPhaseGameDuration: 8 }));

    expect(shifted({ ...stored, minRestSlots: 1 }, third, 10, true)).toEqual([]);
  });
});
