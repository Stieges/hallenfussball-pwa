/**
 * Endstand nach beidseitigem Nichtantritt (hf-pt8f PR 5, T7–T9; @ET-070, @ET-071): niemand heißt „Sieger“ eines Spiels, das
 * nicht stattfand. Endstand aus der echten Rechnung, vorläufig und gespeichert, mit echten Texten.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { render, screen } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { computeFinalStandings } from '../../../core/standings/finalStandings';
import { teamSlot } from '../../../core/models/matchSlot';
import { ADV } from '../../../test/advancementKit';
import { BOTH_ABSENT, bothAbsentTournament, patchMatch } from '../../../test/advancementUiKit';
import type { Match, Tournament } from '../../../types/tournament';
import { FinalStandingsView } from '../components/FinalStandingsView';

beforeAll(async () => { await initRealDeI18n(); });

const PLAYED: Partial<Match> = { matchStatus: 'finished', scoreA: 2, scoreB: 1, decidedBy: undefined, forfeitAbsent: undefined };

/** FC Nord gegen SG Mitte im Finale, DJK Berg gegen SV Süd um Platz 3, TSV-West-Ersatz SC Ost gegen VfB Ufer um Platz 5. */
function turnier(finale: Partial<Match>, platz3: Partial<Match>): Tournament {
  let t = bothAbsentTournament({ ...PLAYED });
  t = { ...t, matches: t.matches.filter((m) => m.id !== ADV.gruppe && m.id !== ADV.hf1) };
  t = patchMatch(t, ADV.finale, { slotA: teamSlot(ADV.nord), slotB: teamSlot(ADV.mitte), ...finale });
  t = patchMatch(t, ADV.platz3, { slotA: teamSlot(ADV.berg), slotB: teamSlot(ADV.sued), finalType: 'thirdPlace', ...platz3 });
  return patchMatch(t, ADV.platz5, PLAYED);
}

const places = (t: Tournament) => {
  const computed = computeFinalStandings(t);
  return computed.ranking;
};
const rowsText = (t: Tournament, provisional: boolean): string[] => {
  const view = render(<FinalStandingsView tournament={t} ranking={places(t)} provisional={provisional} />);
  const texts = screen.getAllByTestId('final-standing-row').map((row) => row.textContent ?? '');
  view.unmount();
  return texts;
};
const lineOf = (rows: string[], team: string): string => rows.find((row) => row.includes(team)) ?? '';

describe.each([['vorläufig', true], ['gespeichert', false]] as const)('Endstand %s', (_name, provisional) => {
  it('@ET-071: Finale „beide“, FC Nord vor SG Mitte → bei beiden „Finale, Platz festgelegt“', () => {
    const rows = rowsText(turnier({ ...BOTH_ABSENT, advanceTeamId: ADV.nord }, PLAYED), provisional);
    expect(lineOf(rows, 'FC Nord')).toContain('Finale, Platz festgelegt');
    expect(lineOf(rows, 'SG Mitte')).toContain('Finale, Platz festgelegt');
    expect(rows.join(' ')).not.toMatch(/(Sieger|Verlierer) Finale/);
    expect(lineOf(rows, 'DJK Berg')).toContain('Sieger Spiel um Platz 3');
  });

  it('@ET-070: Platz 3 geteilt → bei beiden „Spiel um Platz 3, Platz geteilt“, der nächste steht auf Platz 5', () => {
    const t = turnier(PLAYED, { ...BOTH_ABSENT, advanceShared: true });
    const rows = rowsText(t, provisional);
    expect(lineOf(rows, 'DJK Berg')).toContain('Spiel um Platz 3, Platz geteilt');
    expect(lineOf(rows, 'SV Süd')).toContain('Spiel um Platz 3, Platz geteilt');
    expect(places(t).filter((r) => r.teamName === 'SC Ost').map((r) => r.place)).toEqual([5]);
    expect(lineOf(rows, 'FC Nord')).toContain('Sieger Finale');
  });

  it('Platz 3 festgelegt → „Spiel um Platz 3, Platz festgelegt“', () => {
    const rows = rowsText(turnier(PLAYED, { ...BOTH_ABSENT, advanceTeamId: ADV.sued }), provisional);
    expect(lineOf(rows, 'SV Süd')).toContain('Spiel um Platz 3, Platz festgelegt');
    expect(lineOf(rows, 'DJK Berg')).toContain('Spiel um Platz 3, Platz festgelegt');
  });

  it.each<[string, Partial<Match>]>([
    ['gespielt', PLAYED],
    ['einseitig gewertet', { matchStatus: 'finished', scoreA: 2, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'B' }],
  ])('Finale %s → weiter „Sieger/Verlierer Finale“', (_kind, finale) => {
    const rows = rowsText(turnier(finale, PLAYED), provisional);
    expect(lineOf(rows, 'FC Nord')).toContain('Sieger Finale');
    expect(lineOf(rows, 'SG Mitte')).toContain('Verlierer Finale');
  });
});

describe('gespeicherter Stand und Spiel passen nicht zusammen', () => {
  it('steht das Team der Zeile nicht in dem Spiel (korrigiert), bleibt der bisherige Text', () => {
    const t = turnier({ ...BOTH_ABSENT, advanceTeamId: ADV.nord }, PLAYED);
    const ranking = places(t);
    const other = patchMatch(t, ADV.finale, { slotA: teamSlot(ADV.ost), slotB: teamSlot(ADV.ufer), advanceTeamId: ADV.ost });
    render(<FinalStandingsView tournament={other} ranking={ranking} provisional={false} />);
    expect(screen.getByTestId('final-standings').textContent).toContain('Sieger Finale');
  });
});
