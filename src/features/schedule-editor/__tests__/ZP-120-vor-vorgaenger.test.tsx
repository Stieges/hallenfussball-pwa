/**
 * @ZP-120 Die App warnt, wenn ein Spiel vor dem Spiel liegt, aus dem sein Teilnehmer kommt.
 * Je Satz des Szenarios ein Block, dazu die Gegenbeispiele.
 */
import { beforeAll, describe, it, expect, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
// Echte Texte: das Szenario verlangt, was die Meldung sagt
vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Match, Tournament } from '../../../types/tournament';
import type { SlotSource } from '../../../core/models/schemas/MatchSlotSchema';
import { createMockMatch, createMockTeams, createMockTournament } from '../../../test/factories';
import { pendingSlot, resolveSlot, teamSlot } from '../../../core/models/matchSlot';
import { assignTeamToSide } from '../../../core/models/matchAssignment';
import { generateFullSchedule } from '../../../core/generators';
import { testUuid } from '../../../test/testIds';
import { initRealGlobalI18n } from '../../../test/realI18n';
import { useScheduleDraft, conflictsOf } from '../../tournament-management/hooks/useScheduleDraft';
import { useScheduleEditActions } from '../../tournament-management/hooks/useScheduleEditActions';
import { ScheduleEditDialogs } from '../../tournament-management/components/ScheduleEditDialogs';

beforeAll(() => initRealGlobalI18n('de'));

const teams = createMockTeams(8, 2);
const at = (hhmm: string): Date => new Date(`2030-01-01T${hhmm}:00`);

const VF1 = testUuid(1);
const HF1 = testUuid(2);

const sieger = (matchId: string): SlotSource => ({ kind: 'matchResult', matchId, role: 'winner' });
const verlierer = (matchId: string): SlotSource => ({ kind: 'matchResult', matchId, role: 'loser' });
const platz = (group: string, rank: number): SlotSource => ({ kind: 'groupRank', group, rank });

/** Finalspiel mit offener Seite A aus `herkunft` (Seite B ein festes Team). */
const finalspiel = (id: string, time: string, label: string, herkunft?: SlotSource, over: Partial<Match> = {}): Match =>
  createMockMatch({
    id, label, matchNumber: 20 + Number(id.slice(-2)), phase: 'final', isFinal: true, field: 1, scheduledTime: at(time), matchStatus: 'scheduled',
    slotA: herkunft ? pendingSlot(herkunft) : teamSlot(teams[0].id), slotB: teamSlot(teams[1].id),
    ...(herkunft ? { originA: herkunft } : {}),
    ...over,
  });

const gruppenspiel = (n: number, group: string, time: string, over: Partial<Match> = {}): Match =>
  createMockMatch({
    id: testUuid(100 + n), matchNumber: n, group, phase: 'groupStage', isFinal: false, field: 1,
    scheduledTime: at(time), matchStatus: 'scheduled', slotA: teamSlot(teams[2].id), slotB: teamSlot(teams[3].id),
    ...over,
  });

const turnier = (matches: Match[], extra: Partial<Tournament> = {}): Tournament =>
  createMockTournament({
    teams, numberOfFields: 2, matches, groupPhaseGameDuration: 10, finalRoundGameDuration: 10,
    groupPhaseBreakDuration: 0, ...extra,
  });

const meldungen = (t: Tournament): string[] =>
  conflictsOf(t, t.matches).filter((c) => c.type === 'dependency_violation').map((c) => c.message);

/** VF1 (10 Min.) und HF1 mit dem Sieger von VF1. */
const paar = (vf: string, hf: string, over: Partial<Match> = {}, hfOver: Partial<Match> = {}): Tournament =>
  turnier([
    finalspiel(VF1, vf, 'Viertelfinale 1', undefined, over),
    finalspiel(HF1, hf, '1. Halbfinale', sieger(VF1), { field: 2, ...hfOver }),
  ]);

const SATZ = 'Halbfinale 1 beginnt vor dem Ende von Viertelfinale 1.';

describe('@ZP-120 Tausch von Viertelfinale 1 mit Halbfinale 1 und „Speichern“', () => {
  const ablauf = async (tauschen: boolean) => {
    const t = paar('14:00', '14:20');
    const save = vi.fn(async () => { await Promise.resolve(); });
    const fn = vi.fn();
    const hook = renderHook(() => {
      const draft = useScheduleDraft({ tournament: t, schedule: generateFullSchedule(t), saveTournament: save, showSuccess: fn, showWarning: fn, showError: fn });
      const edit = useScheduleEditActions({ tournament: t, draft, onTournamentUpdate: fn, showSuccess: fn, showWarning: fn });
      return { draft, edit };
    });
    act(() => { hook.result.current.draft.startEditing(); });
    if (tauschen) { act(() => { hook.result.current.edit.handleMatchSwap(VF1, HF1); }); }
    else { act(() => { hook.result.current.edit.handleFieldChange(HF1, 1); }); }
    await act(async () => { hook.result.current.draft.save(); await Promise.resolve(); });
    return { save, hook };
  };

  it('nennt beide Spiele, sagt, was falsch ist, und fragt vor dem Übernehmen nach', async () => {
    const { save, hook } = await ablauf(true);
    expect(hook.result.current.draft.conflictOpen).toBe(true);
    expect(save).not.toHaveBeenCalled();
    render(<ScheduleEditDialogs draft={hook.result.current.draft} edit={hook.result.current.edit} />);
    expect(screen.getByTestId('schedule-conflict-dialog').textContent).toContain(SATZ);
  });

  it('„Trotzdem speichern“ übernimmt den Tausch', async () => {
    const { save, hook } = await ablauf(true);
    await act(async () => { await hook.result.current.draft.saveAnyway(); });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('eine andere Änderung ohne Verstoß speichert ohne Rückfrage', async () => {
    const { save, hook } = await ablauf(false);
    expect(hook.result.current.draft.conflictOpen).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('@ZP-120 Beginn gegen das Ende des Vorgängers', () => {
  it('von Hand eingetragene Zeit vor dem Ende: eine Meldung', () => {
    expect(meldungen(paar('14:00', '14:09'))).toEqual([SATZ]);
  });
  it('genau am Ende von Viertelfinale 1: keine', () => {
    expect(meldungen(paar('14:00', '14:10'))).toEqual([]);
  });
  it('später: keine', () => {
    expect(meldungen(paar('14:00', '14:30'))).toEqual([]);
  });
  it('das Ende zählt wie bei @ZP-117 (Finaldauer und Halbzeitpause)', () => {
    const regeln: Partial<Tournament> = { finalRoundGameDuration: 15, gamePeriods: 2, halftimeBreak: 3 };
    expect(meldungen({ ...paar('14:00', '14:17'), ...regeln })).toEqual([SATZ]);
    expect(meldungen({ ...paar('14:00', '14:18'), ...regeln })).toEqual([]);
  });
  it('Viertelfinale 1 beendet: keine', () => {
    expect(meldungen(paar('14:00', '13:00', { matchStatus: 'finished', scoreA: 1, scoreB: 0 }))).toEqual([]);
  });
  it('Viertelfinale 1 läuft: die Meldung kommt', () => {
    expect(meldungen(paar('14:00', '13:00', { matchStatus: 'running' }))).toEqual([SATZ]);
  });
  it('Viertelfinale 1 abgesetzt (wird nie gespielt, der Nachfolger wird von Hand besetzt): keine', () => {
    expect(meldungen(paar('14:00', '13:00', { matchStatus: 'skipped' }))).toEqual([]);
  });
  it('Halbfinale 1 selbst beendet oder abgesetzt: keine', () => {
    expect(meldungen(paar('14:00', '13:00', {}, { matchStatus: 'finished' }))).toEqual([]);
    expect(meldungen(paar('14:00', '13:00', {}, { matchStatus: 'skipped' }))).toEqual([]);
  });
});

describe('@ZP-120 Herkunft nach dem Besetzen', () => {
  const besetzt = (slot: Match['slotA']): Tournament => paar('14:00', '13:00', {}, { slotA: slot });

  it('automatisch besetzte Seite (Vorgänger noch nicht beendet) zählt weiter', () => {
    expect(meldungen(besetzt(resolveSlot(sieger(VF1), teams[4].id)))).toEqual([SATZ]);
  });
  it('„Weiterkommen festlegen“ und Ersatzteam: die Herkunft des Platzes zählt', () => {
    for (const assignedBy of ['decided', 'replaced'] as const) {
      expect(meldungen(besetzt({ ...teamSlot(teams[4].id), assignedBy }))).toEqual([SATZ]);
    }
  });
  it('von Hand neu besetzt: das Team kommt nicht mehr aus Viertelfinale 1', () => {
    const t = paar('14:00', '13:00');
    t.matches[1] = assignTeamToSide(t.matches[1], 'A', teams[4].id);
    expect(meldungen(t)).toEqual([]);
  });
});

describe('@ZP-120 jede Runde und Spiel um Platz 3', () => {
  it.each([
    ['Viertelfinale nach Achtelfinale', 'Achtelfinale 3', 'Viertelfinale 2', sieger, 'Viertelfinale 2 beginnt vor dem Ende von Achtelfinale 3.'],
    ['Finale nach Halbfinale', '2. Halbfinale', 'Finale', sieger, 'Finale beginnt vor dem Ende von Halbfinale 2.'],
    ['Platz 3 nach Halbfinale', '1. Halbfinale', 'Spiel um Platz 3', verlierer, 'Spiel um Platz 3 beginnt vor dem Ende von Halbfinale 1.'],
  ])('%s', (_name, vorher, nachher, herkunft, satz) => {
    const t = turnier([finalspiel(VF1, '14:00', vorher), finalspiel(HF1, '13:00', nachher, herkunft(VF1))]);
    expect(meldungen(t)).toEqual([satz]);
  });

  it('beide Seiten aus verschiedenen Spielen: je Paar eine Meldung', () => {
    const zweite = testUuid(3);
    const t = turnier([
      finalspiel(VF1, '14:00', '1. Halbfinale'),
      finalspiel(zweite, '14:00', '2. Halbfinale', undefined, { field: 2 }),
      finalspiel(HF1, '13:00', 'Finale', sieger(VF1), { slotB: pendingSlot(sieger(zweite)), originB: sieger(zweite) }),
    ]);
    expect(meldungen(t)).toEqual([
      'Finale beginnt vor dem Ende von Halbfinale 1.',
      'Finale beginnt vor dem Ende von Halbfinale 2.',
    ]);
  });
});

describe('@ZP-120 Finalspiel vor dem Ende der Gruppenspiele', () => {
  const finale = (time: string, herkunftB: SlotSource = platz('A', 2)): Match =>
    finalspiel(HF1, time, '1. Halbfinale', platz('A', 1), { slotB: pendingSlot(herkunftB), originB: herkunftB, field: 2 });
  const gruppen = (): Match[] => [
    gruppenspiel(1, 'A', '13:00'), gruppenspiel(2, 'A', '13:20'), gruppenspiel(3, 'A', '13:40'),
    gruppenspiel(4, 'B', '14:00'),
  ];

  it('nennt nur das letzte offene Spiel der Gruppe, einmal', () => {
    expect(meldungen(turnier([...gruppen(), finale('13:05')]))).toEqual(['Halbfinale 1 beginnt vor dem Ende von Spiel 3.']);
  });
  it('fremde Gruppen zählen nicht', () => {
    expect(meldungen(turnier([...gruppen(), finale('13:50')]))).toEqual([]);
  });
  it('Teilnehmer aus zwei Gruppen: je Gruppe das letzte offene Spiel', () => {
    expect(meldungen(turnier([...gruppen(), finale('13:45', platz('B', 1))]))).toEqual([
      'Halbfinale 1 beginnt vor dem Ende von Spiel 3.',
      'Halbfinale 1 beginnt vor dem Ende von Spiel 4.',
    ]);
  });
  it('beendete Gruppenspiele zählen nicht', () => {
    const fertig = gruppen().map((m) => ({ ...m, matchStatus: 'finished' as const }));
    expect(meldungen(turnier([...fertig, finale('12:00')]))).toEqual([]);
  });
  it('Jeder gegen jeden (Spiele ohne Gruppe): alle Gruppenspiele zählen', () => {
    const alle = gruppen().map((m) => ({ ...m, group: 'all' }));
    expect(meldungen(turnier([...alle, finale('13:45')]))).toEqual(['Halbfinale 1 beginnt vor dem Ende von Spiel 4.']);
  });
  it('ein schon bestehender Verstoß bleibt derselbe Hinweis, auch wenn ein anderes Gruppenspiel das letzte wird', () => {
    const ids = (matches: Match[]) => conflictsOf(turnier(matches), matches).filter((c) => c.type === 'dependency_violation').map((c) => c.id);
    const vorher = [...gruppen(), finale('13:05')];
    const nachher = vorher.map((m) => (m.id === testUuid(102) ? { ...m, scheduledTime: at('13:55') } : m));
    expect(ids(nachher)).toEqual(ids(vorher));
  });
});

describe('@ZP-120 Texte in beiden Sprachen', () => {
  it('Englisch nennt beide Spiele', async () => {
    await initRealGlobalI18n('en');
    try {
      expect(meldungen(paar('14:00', '14:09'))).toEqual(['Semifinal 1 starts before Quarterfinal 1 ends.']);
    } finally {
      await initRealGlobalI18n('de');
    }
  });
});
