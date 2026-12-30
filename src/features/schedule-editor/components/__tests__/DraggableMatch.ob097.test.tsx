/**
 * @OB-097 „Der Endstand nach der Verlängerung steht überall gleich“ – Ort „die Rasteransicht im Spielplan“. Derselbe Zusatz
 * wie in der Liste („n. V.“, Strafstoßschießen in Klammern), mit ausgeschriebenem Begriff für Vorlesen (@OB-075).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { initRealGlobalI18n } from '../../../../test/realI18n';
import type { Match, Team } from '../../../../types/tournament';
import { vs, testUuid } from '../../../../test/matchSlotFixtures';
import { DraggableMatch } from '../DraggableMatch';

vi.unmock('i18next');
vi.unmock('react-i18next');
beforeAll(async () => { await initRealGlobalI18n('de'); });

const NORD = testUuid(1);
const UFER = testUuid(2);
const teams: Team[] = [{ id: NORD, name: 'FC Nord' }, { id: UFER, name: 'VfB Ufer' }];

function karte(extra: Partial<Match>): string {
  const match = { id: testUuid(5), round: 1, field: 1, matchStatus: 'finished', ...vs(NORD, UFER), ...extra } as unknown as Match;
  const { unmount } = render(<DraggableMatch match={match} teams={teams} tournament={{ teams }} isEditing={false} />);
  const text = screen.queryByTestId(`raster-result-${match.id}`)?.textContent ?? '';
  unmount();
  return text;
}

describe('@OB-097 Rasteransicht: Endstand nach Verlängerung', () => {
  it.each<[string, Partial<Match>, string]>([
    ['1:1, nach Verlängerung 2:1', { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' }, '2:1n. V.'],
    ['Golden Goal', { scoreA: 1, scoreB: 1, overtimeScoreA: 0, overtimeScoreB: 1, decidedBy: 'goldenGoal' }, '1:2n. V.'],
    ['Strafstoßschießen nach 1:1', { scoreA: 1, scoreB: 1, penaltyScoreA: 4, penaltyScoreB: 3, decidedBy: 'penalty' }, '1:1(4:3 i. E.)'],
    ['Strafstoßschießen nach 2:2 in der Verlängerung', { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 1, penaltyScoreA: 5, penaltyScoreB: 4, decidedBy: 'penalty' }, '2:2(5:4 i. E.)'],
    ['0:0 ohne Tore', { scoreA: 0, scoreB: 0 }, '0:0'],
    ['Verlängerung ohne Tore, dann Strafstoßschießen', { scoreA: 0, scoreB: 0, overtimeScoreA: 0, overtimeScoreB: 0, penaltyScoreA: 3, penaltyScoreB: 2, decidedBy: 'penalty' }, '0:0(3:2 i. E.)'],
    ['Nichtantritt', { scoreA: 2, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'B' }, '2:0'],
    ['laufend: Zwischenstand ohne Zusatz', { matchStatus: 'running', scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0 }, '2:1'],
    ['ausgefallen: kein Ergebnis', { matchStatus: 'skipped', scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0 }, ''],
    ['ohne Stand', { matchStatus: 'scheduled' }, ''],
  ])('@OB-097 %s', (_name, extra, erwartet) => {
    expect(karte(extra)).toBe(erwartet);
  });

  it('@OB-075 die Kurzform trägt den ausgeschriebenen Begriff', () => {
    const match = { id: testUuid(6), round: 1, field: 1, matchStatus: 'finished', scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime', ...vs(NORD, UFER) } as unknown as Match;
    render(<DraggableMatch match={match} teams={teams} tournament={{ teams }} isEditing={false} />);
    expect(screen.getByRole('note', { name: 'nach Verlängerung' }).textContent).toBe('n. V.');
  });
});
