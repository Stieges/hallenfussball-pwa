/**
 * @W2A-007: Was der Kasten „Bei Unentschieden“ zeigt, danach wird gespielt – auch nach Speichern oder Festlegen.
 * Turniere mit Finalrunden-Einstellung, aber ohne gespeicherte Regel (sehr alte oder importierte) bekommen nichts
 * eingetragen; sonst wechselte die Regel still.
 */
import { act, render, renderHook, screen, cleanup } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FinalsConfig, Tournament } from '../../../types/tournament';

const save = vi.fn<(t: Tournament) => Promise<void>>();
vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({ save: (t: Tournament) => save(t), get: () => Promise.resolve(null) }),
}));

import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';
import { resolveTiebreakMode } from '../../../core/match/tiebreakDecision';
import { FinalsTiebreaker } from '../components/FinalsTiebreaker';

const ohneRegel: FinalsConfig = { preset: 'top-4' };
const altesTurnier = (): Tournament => ({
  ...TournamentCreationService.draftFrom(),
  title: 'Hallencup Nord',
  groupSystem: 'groupsAndFinals',
  finalsConfig: { ...ohneRegel },
});

/** Die Regel, die der Kasten für dieses Turnier anzeigt. */
const angezeigt = (formData: Partial<Tournament>): string => {
  render(<FinalsTiebreaker formData={formData} onUpdate={() => undefined} />);
  const wert = screen.getByRole<HTMLSelectElement>('combobox', { name: (n) => n.endsWith('finalsConfig.tiebreaker.allKnockout') }).value;
  cleanup();
  return wert;
};
const assistent = (turnier?: Tournament) => renderHook(() => useTournamentWizard(turnier, () => Promise.resolve(false)));

describe('@W2A-007 Speichern ändert die angezeigte und gespielte Regel nicht', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    save.mockResolvedValue(undefined);
  });

  it('ohne gespeicherte Regel: anzeigen → speichern → wieder öffnen → dieselbe Regel, und so wird gespielt', async () => {
    const erstes = assistent(altesTurnier());
    const vorher = angezeigt(erstes.result.current.formData);
    await act(async () => { await erstes.result.current.saveDraft(); });

    const gespeichert = save.mock.calls[0][0];
    const wieder = assistent(gespeichert);
    expect(angezeigt(wieder.result.current.formData)).toBe(vorher);
    expect(resolveTiebreakMode(gespeichert.finalsConfig, 'final')).toBe(vorher);
    expect(gespeichert.finalsConfig).toEqual(ohneRegel);
  });

  it('Festlegen ergänzt ebenfalls nichts', async () => {
    const service = new TournamentCreationService({ save, get: () => Promise.resolve(null) } as never);
    const festgelegt = await service.publish({ ...altesTurnier(), matches: [], publishedAt: '2030-01-01T10:00:00.000Z', teams:
      ['A', 'B', 'C', 'D'].map((n, i) => ({ id: `00000000-0000-4000-8000-00000000000${String(i)}`, name: `Team ${n}`, group: i < 2 ? 'A' : 'B' })), numberOfTeams: 4 });

    expect(festgelegt.finalsConfig).toEqual(ohneRegel);
  });

  it('das Grundsystem erneut wählen trägt keine Regel nach', () => {
    const { result } = assistent(altesTurnier());
    act(() => { result.current.updateForm('groupSystem', 'groupsAndFinals'); });

    expect(result.current.formData.finalsConfig?.tiebreaker).toBeUndefined();
    expect(result.current.formData.finalsConfig?.tiebreakerDuration).toBeUndefined();
  });

  it('Gegenbeispiel: ein neues Turnier behält die Vorgabe seiner Sportart', async () => {
    const { result } = assistent();
    act(() => { result.current.updateForm('groupSystem', 'groupsAndFinals'); });
    await act(async () => { await result.current.saveDraft(); });

    expect(save.mock.calls[0][0].finalsConfig).toMatchObject({ tiebreaker: 'shootout', tiebreakerDuration: 5 });
  });

  it('Gegenbeispiel: ein Turnier ganz ohne Finalrunden-Einstellung bekommt die Vorgabe', () => {
    const entwurf = TournamentCreationService.draftFrom({ finalsConfig: undefined });
    expect(entwurf.finalsConfig).toMatchObject({ preset: 'none', tiebreaker: 'shootout', tiebreakerDuration: 5 });
  });
});
