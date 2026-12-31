/**
 * @W4-054, @W4-055: Was die Ergebnis-Karte der Zeit-Empfehlung zeigt – mit dem echten Assistenten-Zustand, der echten
 * Schätzung darüber und deutschen Texten.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import { SmartConfig } from '../components/SmartConfig';
import { DurationEstimate } from '../components/DurationEstimate';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';

await initRealDeI18n();
// Rechnet mit dem echten Planer; unter Abdeckungsmessung dauert das länger als die Vorgabe von 5 s.
vi.setConfig({ testTimeout: 30_000 });

vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() }),
  useOptionalToast: () => null,
}));
vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)), getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()), delete: vi.fn(() => Promise.resolve()),
  }),
}));

const turnier = (extra: Partial<Tournament>): Tournament => ({
  ...TournamentCreationService.draftFrom({
    groupSystem: 'groupsAndFinals', numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2, finalsConfig: { preset: 'top-4' },
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5, minRestSlots: 1,
  }),
  ...extra,
});

function Assistent({ start }: { start: Tournament }) {
  const wizard = useTournamentWizard(start, () => Promise.resolve(false));
  return (
    <>
      <DurationEstimate formData={wizard.formData} />
      <SmartConfig
        formData={wizard.formData}
        onApply={(config) => {
          wizard.updateForm('numberOfTeams', config.numberOfTeams);
          wizard.updateForm('numberOfFields', config.numberOfFields);
          wizard.updateForm('groupPhaseGameDuration', config.groupPhaseGameDuration);
          wizard.updateForm('groupPhaseBreakDuration', config.groupPhaseBreakDuration);
        }}
      />
    </>
  );
}

const warte = (ms = 300): void => { act(() => { vi.advanceTimersByTime(ms); }); };
const zeit = (stunden: string, minuten: string): void => {
  fireEvent.change(screen.getByLabelText('Stunden'), { target: { value: stunden } });
  fireEvent.change(screen.getByLabelText('Minuten'), { target: { value: minuten } });
};
const oeffne = (extra: Partial<Tournament> = {}): void => {
  render(<Assistent start={turnier(extra)} />);
  fireEvent.click(screen.getByText('Smart-Konfiguration'));
  warte();
};
const sperre = (index: number): void => { fireEvent.click(screen.getAllByRole('checkbox')[index]); };
const berechne = (): void => { fireEvent.click(screen.getByLabelText('Optimale Konfiguration berechnen')); warte(); };
const karte = (): HTMLElement => screen.getByRole('region', { name: 'Empfohlene Konfiguration' });
const dauer = (): string => screen.getByTestId('smart-config-duration').textContent ?? '';

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('@W4-054 die Karte nennt die Dauer des Spielplans', () => {
  it('2 h, Teams, Felder und Zeiten fest → „reicht nicht“, 2 Std. 10 Min.; danach zeigt die Schätzung dasselbe', () => {
    oeffne();
    zeit('2', '0');
    sperre(1); sperre(2); sperre(3);
    berechne();

    expect(dauer()).toBe('Turnierdauer: 2 Std. 10 Minuten');
    expect(karte().textContent).toContain('16 Spiele');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toBe('Die Zeit reicht mit 8 Teams nicht. Die Teamzahl bleibt fix: mehr Zeit oder Felder einplanen.');

    fireEvent.click(screen.getByLabelText('Empfohlene Konfiguration übernehmen'));
    warte();
    expect(screen.getByTestId('duration-estimate').textContent).toContain('2 Std. 10 Minuten');
  });

  it('solange gerechnet wird, steht „Wird berechnet …“ und keine alte Zahl', () => {
    oeffne();
    fireEvent.click(screen.getByLabelText('Optimale Konfiguration berechnen'));
    expect(screen.getByTestId('smart-config-calculating').textContent).toBe('Wird berechnet …');
    expect(screen.queryByRole('region', { name: 'Empfohlene Konfiguration' })).toBeNull();
    warte();
    expect(screen.queryByTestId('smart-config-calculating')).toBeNull();
    expect(karte()).toBeTruthy();
  });

  it('Zuklappen während der Rechnung räumt sie ab', () => {
    render(<Assistent start={turnier({})} />);
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    warte();
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    expect(screen.queryByRole('region', { name: 'Empfohlene Konfiguration' })).toBeNull();
  });
});

describe('@W4-055 auch weniger Teams reichen nicht', () => {
  it('sagt genau einmal, dass die Zeit nicht reicht, und nennt die wahre Dauer', () => {
    oeffne({ numberOfTeams: 20, numberOfFields: 1 });
    sperre(0);
    zeit('1', '0');
    berechne();

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toBe('Die Zeit reicht auch mit 14 Teams nicht: mehr Zeit oder Felder einplanen.');
    expect(dauer()).toMatch(/^Turnierdauer: \d+ Std\. \d+ Minuten?$/);
  });
});

describe('@W4-020 nicht erzeugbare Eingaben', () => {
  it('meldet, dass sich kein Spielplan erzeugen lässt, ohne Karte', () => {
    oeffne({ numberOfTeams: 4, numberOfGroups: 4, finalsConfig: { preset: 'none' } });
    expect(screen.getByTestId('smart-config-no-plan').textContent).toBe('Für diese Eingaben lässt sich kein Spielplan erzeugen.');
    expect(screen.queryByRole('region', { name: 'Empfohlene Konfiguration' })).toBeNull();
  });
});
