/**
 * B-05 — @W4-020 Verdrahtung: Der Smart-Config-Hook übergibt Gruppenzahl und
 * Finalrunden-Wahl aus dem echten Wizard-Zustand (formData) an den Rechenkern.
 *
 * Gegeben die Turnierleitung wählt „Gruppen + Finalrunde“ mit 2 Gruppen zu je 4
 * Teams und Top 4 (Halbfinale, Platz 3, Finale)
 * Wenn die Empfehlung berechnet wird
 * Dann basiert sie auf 16 Spielen (12 Gruppen- + 4 Finalspiele)
 * Gegenbeispiel: dieselben 8 Teams als „Jeder gegen jeden“ → 28 Spiele.
 * Mutation: Verdrahtung entfernt (kein Strukturargument) → rot.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import { useSmartConfig } from '../hooks/useSmartConfig';
import { testUuid } from '../../../test/testIds';

vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() }),
}));

const gruppenFormData = (): Partial<Tournament> => ({
  numberOfTeams: 8,
  groupSystem: 'groupsAndFinals',
  numberOfGroups: 2,
  finalsConfig: { preset: 'top-4' },
});

describe('@W4-020 Verdrahtung Smart Config', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers(); // die Rechnung läuft erst nach dem Zeichnen von „Wird berechnet …“
  });
  afterEach(() => { vi.useRealTimers(); });

  it('Gruppen + Finalrunde (2 Gruppen, Top 4) → Empfehlung basiert auf 16 Spielen', () => {
    const { result } = renderHook(() =>
      useSmartConfig({ formData: gruppenFormData(), onApply: vi.fn() })
    );
    act(() => {
      result.current.handleCalculate();
      vi.runAllTimers();
    });
    expect(result.current.recommendation?.totalMatches).toBe(16);
  });

  it('(B-38 @W4-021) das Panel hat kein Gruppenfeld mehr: maßgeblich ist die Wizard-Gruppenzahl', () => {
    const { result } = renderHook(() =>
      useSmartConfig({ formData: gruppenFormData(), onApply: vi.fn() })
    );
    expect('setLockGroups' in result.current).toBe(false);
    act(() => {
      result.current.handleCalculate();
      vi.runAllTimers();
    });
    expect(result.current.recommendation?.totalMatches).toBe(16);
  });

  it('Gegenbeispiel: gleiche 8 Teams als Jeder-gegen-jeden → 28 Spiele', () => {
    const { result } = renderHook(() =>
      useSmartConfig({
        formData: { ...gruppenFormData(), groupSystem: 'roundRobin', finalsConfig: undefined },
        onApply: vi.fn(),
      })
    );
    act(() => {
      result.current.handleCalculate();
      vi.runAllTimers();
    });
    expect(result.current.recommendation?.totalMatches).toBe(28);
  });

  it('@TM-229 altes „Top 8“ bei 2×5 (bisher als Halbfinale gespielt) → Empfehlung rechnet mit 4 K.-o.-Spielen', () => {
    const teams = Array.from({ length: 10 }, (_, i) => ({ id: testUuid(i + 1), name: `Team ${String(i)}`, group: i < 5 ? 'A' : 'B' }));
    const matches = [{ id: 'm1', round: 1, field: 1, phase: 'groupStage' as const }] as unknown as Tournament['matches'];
    const { result } = renderHook(() => useSmartConfig({
      formData: { ...gruppenFormData(), numberOfTeams: 10, finalsConfig: { preset: 'top-8' }, teams, matches }, onApply: vi.fn(),
    }));
    act(() => {
      result.current.handleCalculate();
      vi.runAllTimers();
    });
    expect(result.current.recommendation?.totalMatches).toBe(24);
  });
});
