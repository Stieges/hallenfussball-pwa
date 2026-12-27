/**
 * B1.5 PR 2a – kann die eingestellte Finalrunde nicht erzeugt werden, zeigt die öffentliche Ansicht die Gruppenspiele
 * statt abzustürzen (Record Turniermodi, @TM-180).
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: null }));
import { usePublicTournament } from '../usePublicTournament';
import { createLegacyPublicSource } from '../legacyPublicSource';
import { createMockTeams, createMockTournament } from '../../../test/factories';

const teams = createMockTeams(12, 3);
const tournament = createMockTournament({
  teams, numberOfTeams: 12, numberOfGroups: 3, groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' }, matches: [],
});

describe('@TM-180:teil öffentliche Ansicht bei nicht erzeugbarer Finalrunde', () => {
  it('@TM-180:teil zeigt die Gruppenspiele', async () => {
    const source = createLegacyPublicSource({ getByShareCode: vi.fn().mockResolvedValue(tournament) });

    const { result } = renderHook(() => usePublicTournament('NORD27', source, { storage: null }));

    await waitFor(() => expect(result.current.loadingState).toBe('success'));
    expect(result.current.schedule?.allMatches.length).toBeGreaterThan(0);
    expect(result.current.schedule?.allMatches.every((m) => m.phase === 'groupStage')).toBe(true);
  });
});
