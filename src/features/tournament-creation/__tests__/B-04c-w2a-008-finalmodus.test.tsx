/**
 * B-04 Paket c — @W2A-008: Finalmodus wechseln behält die Entscheidungsregel.
 *
 * Gegeben die Entscheidung bei Unentschieden ist auf „Golden Goal“ eingestellt
 * Wenn die Turnierleitung den Finalmodus von „Top 4“ auf
 * „4 Teams“ mit Spiel um Platz 5 wechselt
 * Dann bleibt „Golden Goal“ eingestellt
 *
 * Echter Bedienweg: Oberfläche (Finalmodus + Entscheidungsregel) → gespeichertes
 * Turnier. Gegenbeispiel: Wechsel auf einen Modus ohne K.-o. → Regel wird nicht
 * angewendet, aber beim Zurückwechseln wieder angezeigt.
 *
 * UI-Ort: src/features/tournament-creation/components/FinalsConfiguration.tsx
 * (Finalmodus-Radios `finals-preset-*`, Entscheidungs-Radios `tiebreaker-*`).
 *
 * Mutation: Reset beim Moduswechsel wieder einbauen → rot.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { FinalsConfiguration } from '../components/FinalsConfiguration';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';

vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)),
    getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()),
    delete: vi.fn(() => Promise.resolve()),
  }),
}));

// Acht Teams in zwei Gruppen: erst damit gibt es „4 Teams“ zu wählen (@TM-175, @TM-176)
const ACHT_TEAMS = TournamentCreationService.draftFrom({ numberOfTeams: 8, numberOfGroups: 2 });

type WizardApi = ReturnType<typeof useTournamentWizard>;
const draftSpy = vi.fn<(t: Tournament) => void>();

function Harness() {
  const api: WizardApi = useTournamentWizard(ACHT_TEAMS, () => Promise.resolve(false));
  return (
    <>
      <FinalsConfiguration formData={api.formData} onUpdate={api.updateForm} />
      <button
        type="button"
        data-testid="probe-create-draft"
        onClick={() => {
          draftSpy(api.createDraftTournament());
        }}
      >
        Entwurf erzeugen
      </button>
    </>
  );
}

function entwurf(): Tournament {
  fireEvent.click(screen.getByTestId('probe-create-draft'));
  const gespeichert = draftSpy.mock.calls[draftSpy.mock.calls.length - 1]?.[0];
  if (!gespeichert) {
    throw new Error('Entwurf wurde nicht erzeugt');
  }
  return gespeichert;
}

describe('B-04c @W2A-008 – Finalmodus wechseln behält die Entscheidungsregel', () => {
  it('„Golden Goal“ bleibt beim Wechsel von „Top 4“ auf „4 Teams“ mit Spiel um Platz 5 sichtbar und gespeichert', () => {
    draftSpy.mockClear();
    render(<Harness />);

    fireEvent.click(screen.getByTestId('finals-preset-top-4'));
    fireEvent.change(screen.getByTestId('tiebreaker-all'), { target: { value: 'goldenGoal' } });
    expect(screen.getByTestId('tiebreaker-all')).toHaveValue('goldenGoal');

    fireEvent.click(screen.getByTestId('finals-place-5'));

    expect(screen.getByTestId('tiebreaker-all')).toHaveValue('goldenGoal');
    expect(entwurf().finalsConfig?.tiebreaker).toBe('goldenGoal');
  });

  it('Gegenbeispiel: Modus ohne K.-o. zeigt die Regel nicht an, beim Zurückwechseln wieder — und sie bleibt gespeichert', () => {
    draftSpy.mockClear();
    render(<Harness />);

    fireEvent.click(screen.getByTestId('finals-preset-top-4'));
    fireEvent.change(screen.getByTestId('tiebreaker-all'), { target: { value: 'goldenGoal' } });

    fireEvent.click(screen.getByTestId('finals-preset-none'));
    expect(screen.queryByTestId('tiebreaker-all')).toBeNull();
    expect(entwurf().finalsConfig?.tiebreaker).toBe('goldenGoal');

    fireEvent.click(screen.getByTestId('finals-preset-top-4'));
    expect(screen.getByTestId('tiebreaker-all')).toHaveValue('goldenGoal');
    expect(entwurf().finalsConfig?.tiebreaker).toBe('goldenGoal');
  });
});
