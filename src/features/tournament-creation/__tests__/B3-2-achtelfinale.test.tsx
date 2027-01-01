/**
 * B3.2 – Achtelfinale freigeben (8 Gruppen, 16 Teams in der Finalrunde), mit dem ECHTEN Schalter.
 * @TM-175 (Zeile 8 × 3), @TM-187 (speichern, neu laden, Sieger rücken über drei Runden weiter), @TM-144 (Reihenfolge),
 * @ET-011 (Plätze 9 bis 16 ohne Platzierungsspiele), @W4-051 (Schätzung und Empfehlung wie der Plan).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Match, Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { testUuid } from '../../../test/testIds';
import { generateFullSchedule } from '../../../core/generators';
import { finalsOffers } from '../../../core/generators/finalsOffer';
import { withEffectiveFinals } from '../../../core/generators/finalsChoice';
import { resolveBracketAfterPlayoffMatch } from '../../../core/generators/playoffResolver';
import { mapTournamentFromSupabase, mapTournamentToSupabase } from '../../../core/repositories/supabaseMappers';
import { matchSideTeamId, resolveSlot } from '../../../core/models/matchSlot';
import { computeFinalStandings } from '../../../core/standings/finalStandings';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { estimateGroupPlan } from '../utils/groupPlanEstimate';
import { createRecommendationPlanner } from '../utils/recommendationPlanner';
import { PreviewFinalsBox } from '../components/PreviewFinalsBox';

await initRealDeI18n();

const service = new TournamentCreationService({ get: () => Promise.resolve(null), save: () => Promise.resolve() } as never);
const GROUPS = 'ABCDEFGH'.split('');

/** Entwurf mit 8 Gruppen zu je 3 Teams; Team-Name = Platz in der Gruppe + Buchstabe („1A“ ist der Beste). */
function draft(patch: Partial<Tournament> = {}): Partial<Tournament> {
  const teams = GROUPS.flatMap((group, g) => [1, 2, 3].map((rank) => ({ id: testUuid(g * 3 + rank), name: `${String(rank)}${group}`, group })));
  return {
    title: 'Hallencup Nord', date: '2030-01-07', timeSlot: '09:00', numberOfFields: 2, groupSystem: 'groupsAndFinals',
    numberOfGroups: 8, numberOfTeams: 24, teams, groups: GROUPS.map((id) => ({ id })),
    finalsConfig: { preset: 'top-16', placements: [3], tiebreaker: 'shootout' }, ...patch,
  };
}

/** Speichern und neu laden wie in der Cloud (Zeilen hin und zurück), so wie ein neues Gerät sie zuerst liest. */
function reload(tournament: Tournament): Tournament {
  const rows = mapTournamentToSupabase(tournament, testUuid(999));
  return mapTournamentFromSupabase(rows.tournamentRow as never, rows.teamRows as never, rows.matchRows as never);
}

const published = async (patch: Partial<Tournament> = {}): Promise<Tournament> => reload(await service.publish(draft(patch)));

const byLabel = (t: Tournament, label: string): Match => {
  const match = t.matches.find((m) => m.label === label);
  if (match === undefined) { throw new Error(`Spiel „${label}“ fehlt`); }
  return match;
};
const name = (t: Tournament, match: Match, side: 'A' | 'B'): string =>
  t.teams.find((team) => team.id === matchSideTeamId(match, side))?.name ?? '';
const pairing = (t: Tournament, label: string): string => `${name(t, byLabel(t, label), 'A')} - ${name(t, byLabel(t, label), 'B')}`;

/** Gruppenspiele: die kleinere Zahl gewinnt 2:0; danach stehen die Achtelfinals (wie nach „Gruppe abschließen“). */
function groupsPlayed(t: Tournament): Tournament {
  const rankOf = (id: string | undefined): string => t.teams.find((team) => team.id === id)?.name ?? '';
  const matches = t.matches.map((m): Match => {
    if (m.isFinal !== true) {
      const homeWins = rankOf(matchSideTeamId(m, 'A')) < rankOf(matchSideTeamId(m, 'B'));
      return { ...m, scoreA: homeWins ? 2 : 0, scoreB: homeWins ? 0 : 2, matchStatus: 'finished' };
    }
    const fill = (slot: Match['slotA']): Match['slotA'] => (slot?.kind === 'pending' && slot.source.kind === 'groupRank'
      ? resolveSlot(slot.source, t.teams.find((team) => team.name === `${String((slot.source as { rank: number }).rank)}${(slot.source as { group: string }).group}`)!.id)
      : slot);
    return { ...m, slotA: fill(m.slotA), slotB: fill(m.slotB) };
  });
  return { ...t, matches };
}

/** Abpfiff mit Sieger: `heim` true = Heimseite gewinnt; die Sieger rücken weiter. */
function finish(t: Tournament, label: string, scoreA: number, scoreB: number): Tournament {
  const next: Tournament = {
    ...t, matches: t.matches.map((m) => (m.label === label ? { ...m, scoreA, scoreB, matchStatus: 'finished' } : m)),
  };
  resolveBracketAfterPlayoffMatch(next);
  return next;
}

describe('@TM-175 8 Gruppen zu je 3: 8 und 16 Teams, vorgewählt 8', () => {
  it('angeboten „8 Teams“ und „16 Teams“ mit 8 bzw. 16 K.-o.-Spielen (Platz 3)', () => {
    const { offers, defaultPreset } = finalsOffers(Array<number>(8).fill(3), { thirdPlace: true });
    expect(offers.filter((o) => o.reason === undefined).map((o) => [o.preset, o.teams, o.koMatches])).toEqual([
      ['top-8', 8, 8], ['top-16', 16, 16],
    ]);
    expect(defaultPreset).toBe('top-8');
  });

  it.each<[number[], string[]]>([
    [[4, 4], ['final-only', 'top-4']],
    [[5, 5], ['final-only', 'top-4', 'top-8']],
    [[3, 3, 3], []],
    [[4, 4, 4, 4], ['top-4', 'top-8']],
    [[3, 3, 3, 3, 3], []],
    [[4, 4, 4, 4, 4, 4], []],
    [[4, 4, 4, 4, 4, 4, 4], []],
    [[2, 2, 2, 2, 2, 2, 2, 2], ['top-8']],
  ])('Gegenprobe %j: unverändert %j', (sizes, presets) => {
    expect(finalsOffers(sizes).offers.filter((o) => o.reason === undefined).map((o) => o.preset)).toEqual(presets);
  });
});

describe('@TM-187 Achtelfinale: speichern, neu laden, drei Runden weiter', () => {
  it('AF1/AF2 → VF1 → HF1 → Finale, nach erneutem Laden unverändert', async () => {
    let t = groupsPlayed(await published());
    const round16 = t.matches.filter((m) => m.phase === 'roundOf16');
    expect(round16.map((m) => m.label)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Achtelfinale ${String(n)}`));
    expect(round16.every((m) => m.isFinal === true && m.finalType === undefined)).toBe(true); // wie vom Gerät angelegt: ohne Art
    expect([pairing(t, 'Achtelfinale 1'), pairing(t, 'Achtelfinale 2')]).toEqual(['1A - 2B', '1C - 2D']);

    t = finish(t, 'Achtelfinale 1', 2, 1);
    t = finish(t, 'Achtelfinale 2', 0, 1);
    expect(pairing(t, 'Viertelfinale 1')).toBe('1A - 2D');
    t = finish(t, 'Viertelfinale 1', 0, 3);
    expect(name(t, byLabel(t, '1. Halbfinale'), 'A')).toBe('2D');
    t = finish(t, 'Achtelfinale 3', 1, 0);
    t = finish(t, 'Achtelfinale 4', 1, 0);
    t = finish(t, 'Viertelfinale 2', 1, 0);
    t = finish(t, '1. Halbfinale', 4, 2);
    expect(name(t, byLabel(t, 'Finale'), 'A')).toBe('2D');
    expect(name(t, byLabel(t, 'Spiel um Platz 3'), 'A')).toBe('1E');

    const again = reload(t);
    const sides = (x: Tournament): string[] => x.matches.filter((m) => m.isFinal === true)
      .map((m) => `${m.label ?? ''}: ${name(x, m, 'A')} - ${name(x, m, 'B')}`).sort();
    expect(sides(again)).toEqual(sides(t));
    expect(again.matches.filter((m) => m.phase === 'roundOf16')).toHaveLength(8);
  });
});

describe('@TM-144 Reihenfolge mit Achtelfinale', () => {
  it('AF, VF, HF, Spiel um Platz 3, Finale; das Finale ist das letzte Spiel auf Feld 1', async () => {
    const t = await published();
    const finals = t.matches.filter((m) => m.isFinal === true)
      .sort((a, b) => new Date(a.scheduledTime!).getTime() - new Date(b.scheduledTime!).getTime() || (a.matchNumber ?? 0) - (b.matchNumber ?? 0));
    const round = (m: Match): string => (m.finalType ?? m.phase ?? '');
    expect([...new Set(finals.map(round))]).toEqual(['roundOf16', 'quarterfinal', 'semifinal', 'thirdPlace', 'final']);
    expect(finals).toHaveLength(16);
    const last = finals[finals.length - 1];
    expect([last.finalType, last.field]).toEqual(['final', 1]);
    expect(finals.filter((m) => m.scheduledTime === last.scheduledTime)).toHaveLength(1);
  });
});

describe('@ET-011 16 Teams ohne Platzierungsspiele', () => {
  it('Achtelfinal-Verlierer stehen auf 9 bis 16, nach Werten je Spiel, ohne Vorrang des Gruppenplatzes', async () => {
    let t = groupsPlayed(await published({ finalsConfig: { preset: 'top-16', placements: [], tiebreaker: 'shootout' } }));
    // Heim (Gruppensieger) gewinnt AF1 bis AF7 mit 1:0 … 7:0; in AF8 verliert der Gruppensieger 1H mit 0:9
    for (let n = 1; n <= 7; n++) { t = finish(t, `Achtelfinale ${String(n)}`, n, 0); }
    t = finish(t, 'Achtelfinale 8', 0, 9);
    for (const label of ['Viertelfinale 1', 'Viertelfinale 2', 'Viertelfinale 3', 'Viertelfinale 4', '1. Halbfinale', '2. Halbfinale', 'Finale']) {
      t = finish(t, label, 1, 0);
    }
    const ranking = computeFinalStandings(t).ranking;
    const roundOf = (row: (typeof ranking)[number]): string => (row.origin.kind === 'koRound' ? row.origin.round : row.origin.kind);
    expect(ranking.slice(8, 16).map((row) => [row.place, roundOf(row)])).toEqual(
      Array.from({ length: 8 }, (_, i) => [i + 9, 'r16']),
    );
    // 1H: 6 Punkte aus drei Spielen, die Gruppenzweiten 3 – danach das knappere Achtelfinale
    expect(ranking.slice(8, 16).map((row) => row.teamName)).toEqual(['1H', '2B', '2D', '2F', '2H', '2A', '2C', '2E']);
    expect(ranking.slice(4, 8).map(roundOf)).toEqual(['quarter', 'quarter', 'quarter', 'quarter']);
    expect(ranking.slice(16).every((row) => row.origin.kind === 'groupPlace')).toBe(true);
  });
});

describe('@W4-051 Schätzung und Empfehlung stimmen mit dem Plan überein', () => {
  it.each([1, 2, 4])('%i Felder: Dauer und Spielzahl', (numberOfFields) => {
    const form = draft({
      numberOfFields, groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 12,
      finalRoundBreakDuration: 3, minRestSlots: 1,
    });
    const schedule = generateFullSchedule(withEffectiveFinals({ ...TournamentCreationService.draftFrom(form), teams: form.teams!, matches: [] }));
    expect(schedule.allMatches.filter((m) => m.phase !== 'groupStage')).toHaveLength(16);
    const estimate = estimateGroupPlan(form)!;
    expect([estimate.durationMinutes, estimate.group.matches + estimate.finals.matches])
      .toEqual([schedule.totalDuration, schedule.allMatches.length]);
    const time = createRecommendationPlanner(form)(24, numberOfFields)!.time({ groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2 });
    expect([time.minutes, time.matches]).toEqual([schedule.totalDuration, schedule.allMatches.length]);
  });
});

describe('@TM-187 Vorschau: die Haken „gleichzeitig austragen“ gibt es auch ab dem Achtelfinale', () => {
  it('Achtel-, Viertel- und Halbfinale; Abwählen schreibt nur das Achtelfinale', () => {
    const onChange = vi.fn();
    render(<PreviewFinalsBox config={{ preset: 'top-16' }} numberOfFields={2} hasQuarterfinals onChange={onChange} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Achtelfinale gleichzeitig austragen' }));
    expect(onChange).toHaveBeenCalledWith({ preset: 'top-16', parallelRoundOf16: false });
  });

  it('Gegenbeispiel: ab dem Halbfinale gibt es keinen Haken fürs Achtelfinale', () => {
    render(<PreviewFinalsBox config={{ preset: 'top-4' }} numberOfFields={2} hasQuarterfinals={false} onChange={vi.fn()} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });
});
