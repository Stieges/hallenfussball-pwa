/**
 * C-WIZARD-TIMER-NACH-UNMOUNT: Der Erfolgshinweis der Exporte lässt beim Schließen keinen Zeitgeber offen (main
 * d7cd6623: „window is not defined“ aus `Exports/index.tsx`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { scheduleTournament } from '../../../../../test/scheduleEngineHarness';

vi.mock('../../../../auth/hooks/useCan', () => ({ useCan: () => true, useCanState: () => ({ allowed: true, isLoading: false }) }));
const meldeErfolg = vi.hoisted(() => ({ ruf: (_text: string): void => undefined }));
vi.mock('../backup/useBackupDownload', () => ({
  useBackupDownload: (_turnier: unknown, { onSuccess }: { onSuccess: (text: string) => void }) => {
    meldeErfolg.ruf = onSuccess;
    return { busy: false, notice: null, download: vi.fn() };
  },
}));

import { ExportsCategory } from '../index';

afterEach(() => { vi.useRealTimers(); });

describe('Exporte: Schließen während des Erfolgshinweises', () => {
  it('kein Zeitgeber mehr offen', () => {
    vi.useFakeTimers();
    const view = render(<ExportsCategory tournamentId="T" tournament={scheduleTournament({})} onTournamentUpdate={vi.fn()} onMatchesUpdate={vi.fn()} />, { wrapper: MemoryRouter });
    act(() => { meldeErfolg.ruf('Sicherung erstellt'); });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
