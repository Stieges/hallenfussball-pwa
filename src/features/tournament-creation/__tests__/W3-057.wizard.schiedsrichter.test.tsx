/**
 * @W3-057 auch im Assistenten (bestehendes Turnier): Team entfernen lässt bei „Teams pfeifen“ die Wahl von Hand auf
 * demselben Team.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { testUuid } from '../../../test/testIds';

vi.mock('../../../hooks/useRepository', () => ({ useRepository: () => ({}) }));
vi.mock('../../tournament-admin/hooks/useResultsReset', () => ({ useResultsReset: () => ({}) }));

const teams = ['FC Nord', 'SV Süd', 'TSV West'].map((name, i) => ({ id: testUuid(i + 1), name }));
const existing = {
  id: 't-1', title: 'Cup', teams, matches: [], refereeConfig: { mode: 'teams', manualAssignments: { m9: 3 } },
} as unknown as Tournament;

describe('@W3-057 Assistent: Team entfernen', () => {
  it('@W3-057 die Wahl von Hand rückt mit dem Team auf', () => {
    const { result } = renderHook(() => useTournamentWizard(existing, vi.fn()));
    act(() => { result.current.removeTeam(teams[0].id); });
    expect(result.current.formData.refereeConfig?.manualAssignments).toEqual({ m9: 2 });
  });
});
