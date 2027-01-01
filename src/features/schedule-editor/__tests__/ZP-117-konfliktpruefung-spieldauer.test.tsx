/**
 * @ZP-117 Die Konfliktprüfung im Spielplan rechnet mit der echten Dauer jedes Spiels:
 * Spielzeit der Phase (Gruppen- oder Finalrunde) samt Halbzeitpause. Dazu @ZP-105 (Rückfrage nur bei neuem Konflikt).
 */
import { beforeAll, describe, it, expect, vi } from 'vitest';
import { act, render, renderHook } from '@testing-library/react';
// Echte Texte: die Anzeige der Fehler und Warnungen ist übersetzt (@ZP-121)
vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Match, Tournament } from '../../../types/tournament';
import type { ConflictType } from '../types';
import { createMockMatch, createMockTeams, createMockTournament } from '../../../test/factories';
import { teamSlot } from '../../../core/models/matchSlot';
import { initRealGlobalI18n } from '../../../test/realI18n';
import { generateFullSchedule } from '../../../core/generators';
import { ScheduleEditor } from '../ScheduleEditor';
import { autoReassignReferees } from '../utils/autoReassign';
import { useScheduleDraft, conflictsOf } from '../../tournament-management/hooks/useScheduleDraft';
import { useScheduleEditActions } from '../../tournament-management/hooks/useScheduleEditActions';

beforeAll(() => initRealGlobalI18n('de'));

const teams = createMockTeams(8, 1);
const at = (hhmm: string): Date => new Date(`2030-01-01T${hhmm}:00`);

interface Regeln {
  gruppe: number;
  finale?: number;
  halbzeit?: number;
  pause?: number;
}

const turnier = (r: Regeln, matches: Match[], extra: Partial<Tournament> = {}): Tournament =>
  createMockTournament({
    teams, numberOfFields: 2, matches,
    groupPhaseGameDuration: r.gruppe, finalRoundGameDuration: r.finale,
    groupPhaseBreakDuration: r.pause ?? 0,
    gamePeriods: r.halbzeit === undefined ? 1 : 2, halftimeBreak: r.halbzeit,
    ...extra,
  });

type Phase = 'groupStage' | 'thirdPlace' | 'final';
const spiel = (id: string, phase: Phase, time: string, over: { field?: number; teams?: [number, number]; referee?: number } = {}): Match => {
  const [a, b] = over.teams ?? (id === 'erstes' ? [0, 1] : [2, 3]);
  return createMockMatch({
    id, phase, isFinal: phase !== 'groupStage', field: over.field ?? 1, referee: over.referee,
    scheduledTime: at(time), matchStatus: 'scheduled', slotA: teamSlot(teams[a].id), slotB: teamSlot(teams[b].id),
  });
};

/** Spiel um Platz 3 ab 14:00, Finale ab `zweites`, beide Feld 1. */
const finalpaar = (r: Regeln, zweites: string): Tournament =>
  turnier(r, [spiel('erstes', 'thirdPlace', '14:00'), spiel('zweites', 'final', zweites)]);
/** Zwei Gruppenspiele auf Feld 1. */
const gruppenpaar = (r: Regeln, zweites: string): Tournament =>
  turnier(r, [spiel('erstes', 'groupStage', '14:00'), spiel('zweites', 'groupStage', zweites)]);

const anzahl = (t: Tournament, type: ConflictType): number => conflictsOf(t, t.matches).filter((c) => c.type === type).length;

describe('@ZP-117 Feld doppelt belegt', () => {
  it.each([
    ['Finale 15 Min.: 14:12 überschneidet 14:00–14:15', finalpaar({ gruppe: 10, finale: 15 }, '14:12'), 1],
    ['Finale 15 Min.: 14:15 schließt an', finalpaar({ gruppe: 10, finale: 15 }, '14:15'), 0],
    ['Finale 8 Min. bei Gruppe 12: 14:10 ist frei', finalpaar({ gruppe: 12, finale: 8 }, '14:10'), 0],
    ['Finale 8 Min. bei Gruppe 12: 14:07 überschneidet', finalpaar({ gruppe: 12, finale: 8 }, '14:07'), 1],
    ['Halbzeitpause in der Gruppenphase: 14:12 überschneidet 14:00–14:13', gruppenpaar({ gruppe: 10, halbzeit: 3 }, '14:12'), 1],
    ['Halbzeitpause in der Gruppenphase: 14:13 schließt an', gruppenpaar({ gruppe: 10, halbzeit: 3 }, '14:13'), 0],
    ['Halbzeitpause in der Finalrunde: 14:17 überschneidet 14:00–14:18', finalpaar({ gruppe: 10, finale: 15, halbzeit: 3 }, '14:17'), 1],
    ['Halbzeitpause in der Finalrunde: 14:18 schließt an', finalpaar({ gruppe: 10, finale: 15, halbzeit: 3 }, '14:18'), 0],
    ['ohne eigene Finalzeit gilt die Gruppenzeit: 14:08 überschneidet', finalpaar({ gruppe: 10 }, '14:08'), 1],
    ['ohne eigene Finalzeit gilt die Gruppenzeit: 14:10 ist frei', finalpaar({ gruppe: 10 }, '14:10'), 0],
  ])('%s', (_name, t, erwartet) => {
    expect(anzahl(t, 'field_overlap')).toBe(erwartet);
  });

  it('Gruppenspiel vor Finale: jedes Spiel zählt mit der Dauer seiner Phase', () => {
    const mitFinale = (zweites: string): Tournament =>
      turnier({ gruppe: 10, finale: 15 }, [spiel('erstes', 'groupStage', '14:00'), spiel('zweites', 'final', zweites)]);
    expect(anzahl(mitFinale('14:10'), 'field_overlap')).toBe(0);
    expect(anzahl(mitFinale('14:09'), 'field_overlap')).toBe(1);
  });
});

/** Zwei Finalspiele auf verschiedenen Feldern. */
const zweiFelder = (r: Regeln, zweites: string, over: { referee?: number; gleichesTeam?: boolean }): Tournament =>
  turnier(r, [
    spiel('erstes', 'thirdPlace', '14:00', { referee: over.referee }),
    spiel('zweites', 'final', zweites, { field: 2, referee: over.referee, teams: over.gleichesTeam ? [0, 2] : [2, 3] }),
  ], { refereeConfig: { mode: 'organizer', numberOfReferees: 1 } });

describe.each([
  ['Schiedsrichter doppelt', 'referee_double_booking', { referee: 1 }],
  ['Team doppelt', 'team_double_booking', { gleichesTeam: true }],
] as const)('@ZP-117 %s', (_name, type, over) => {
  it('Finale 15 Min.: 14:12 überschneidet, 14:15 nicht', () => {
    expect(anzahl(zweiFelder({ gruppe: 10, finale: 15 }, '14:12', over), type)).toBe(1);
    expect(anzahl(zweiFelder({ gruppe: 10, finale: 15 }, '14:15', over), type)).toBe(0);
  });
  it('Finale 8 Min. bei Gruppe 12: 14:10 ist frei (kein falscher Alarm)', () => {
    expect(anzahl(zweiFelder({ gruppe: 12, finale: 8 }, '14:10', over), type)).toBe(0);
  });
  it('mit Halbzeitpause: 14:17 überschneidet 14:00–14:18', () => {
    expect(anzahl(zweiFelder({ gruppe: 10, finale: 15, halbzeit: 3 }, '14:17', over), type)).toBe(1);
  });
});

describe('@ZP-117 Pause eines Teams zwischen zwei Spielen', () => {
  const pause = (r: Regeln, zweites: string): number =>
    anzahl(zweiFelder({ ...r, pause: 5 }, zweites, { gleichesTeam: true }), 'break_violation');

  it('gerechnet ab dem echten Ende: Finale 15 Min., nächster Anpfiff 14:17 → 2 Minuten sind zu kurz', () => {
    expect(pause({ gruppe: 10, finale: 15 }, '14:17')).toBe(1);
    expect(pause({ gruppe: 10, finale: 15 }, '14:20')).toBe(0);
  });
  it('kürzere Finalspiele: Finale 8 Min., nächster Anpfiff 14:14 → 6 Minuten reichen', () => {
    expect(pause({ gruppe: 12, finale: 8 }, '14:14')).toBe(0);
  });
});

const raster = (t: Tournament): string => {
  const view = render(<ScheduleEditor tournament={t} onTournamentUpdate={vi.fn()} externalEditMode onBeforeChange={vi.fn()} hideToolbar />);
  return view.container.textContent ?? '';
};

describe('@ZP-117 Rasteransicht', () => {
  it('meldet die Überschneidung mit dem längeren Spiel um Platz 3', () => {
    expect(raster(finalpaar({ gruppe: 10, finale: 15 }, '14:12'))).toMatch(/1 Fehler/);
  });
  it('meldet nichts, wenn das Finale anschließt', () => {
    expect(raster(finalpaar({ gruppe: 10, finale: 15 }, '14:15'))).not.toMatch(/Fehler/);
  });
  it('meldet bei kürzeren Finalspielen keinen falschen Alarm', () => {
    expect(raster(finalpaar({ gruppe: 12, finale: 8 }, '14:10'))).not.toMatch(/Fehler/);
  });
});

describe('@ZP-117 Restkonflikte der Schiedsrichter-Automatik', () => {
  const rest = (t: Tournament): number =>
    autoReassignReferees(t.matches, t.refereeConfig, { target: 'referee', optimizeForFairness: true, timing: t }).unresolvedConflicts.length;

  it('nennt die Überschneidung mit dem längeren Finalspiel', () => {
    expect(rest(zweiFelder({ gruppe: 10, finale: 15 }, '14:12', { referee: 1 }))).toBe(1);
  });
  it('nennt keine, wo die kürzeren Finalspiele frei liegen', () => {
    expect(rest(zweiFelder({ gruppe: 12, finale: 8 }, '14:10', { referee: 1 }))).toBe(0);
  });
});

describe('@ZP-117 + @ZP-105 Rückfrage beim Speichern', () => {
  const speichern = async (anstoss: string) => {
    const t = turnier({ gruppe: 10, finale: 15 }, [
      spiel('erstes', 'thirdPlace', '14:00'),
      spiel('zweites', 'final', anstoss, { field: 2 }),
    ]);
    const save = vi.fn(async () => { await Promise.resolve(); });
    const fn = vi.fn();
    const hook = renderHook(() => {
      const draft = useScheduleDraft({ tournament: t, schedule: generateFullSchedule(t), saveTournament: save, showSuccess: fn, showWarning: fn, showError: fn });
      const edit = useScheduleEditActions({ tournament: t, draft, onTournamentUpdate: fn, showSuccess: fn, showWarning: fn });
      return { draft, edit };
    });
    act(() => { hook.result.current.draft.startEditing(); });
    act(() => { hook.result.current.edit.handleFieldChange('zweites', 1); });
    await act(async () => { hook.result.current.draft.save(); await Promise.resolve(); });
    return { save, offen: hook.result.current.draft.conflictOpen };
  };

  it('Finale mit Anstoß 14:12 auf Feld 1: die App fragt und speichert noch nicht', async () => {
    const { save, offen } = await speichern('14:12');
    expect(offen).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });
  it('Finale mit Anstoß 14:15 auf Feld 1: ohne Rückfrage gespeichert', async () => {
    const { save, offen } = await speichern('14:15');
    expect(offen).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('@ZP-117 frisch erzeugter, unveränderter Spielplan', () => {
  const erzeugt = (r: Regeln): Tournament => {
    const t = turnier({ ...r, pause: 1 }, [], {
      teams: createMockTeams(8, 2), numberOfTeams: 8, numberOfGroups: 2, groupSystem: 'groupsAndFinals',
      finalRoundBreakDuration: 1, breakBetweenPhases: 5,
      refereeConfig: { mode: 'organizer', numberOfReferees: 4 },
      finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false },
    });
    const matches: Match[] = generateFullSchedule(t).allMatches.map((m, i) => ({
      id: m.id, round: i + 1, field: m.field, slotA: m.slotA, slotB: m.slotB, referee: m.referee,
      phase: m.phase, isFinal: m.phase !== 'groupStage', scheduledTime: m.startTime,
    }));
    return { ...t, matches };
  };

  it.each([
    ['kürzere Finalspiele', { gruppe: 12, finale: 8 }],
    ['längere Finalspiele', { gruppe: 8, finale: 12 }],
    ['mit Halbzeitpausen', { gruppe: 12, finale: 8, halbzeit: 3 }],
  ])('%s: keine Meldung', (_name, r) => {
    const t = erzeugt(r);
    expect(t.matches.some((m) => m.phase === 'final')).toBe(true);
    expect(conflictsOf(t, t.matches)).toEqual([]);
  });
});
