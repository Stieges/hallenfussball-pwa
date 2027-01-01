/**
 * @W1-050 Der Assistent bietet „Sonderregeln“ nur an, wenn es dort etwas einzustellen gibt.
 * Gegeben Olli legt ein Turnier für <Jahrgang> an, wenn er den Schritt „Einstellungen“ öffnet,
 * dann ist der Bereich bei Bambini da (mit Einstellungen), bei U11 nicht.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Step2_ModeAndSystem } from '../Step2_ModeAndSystem';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { Tournament } from '../../../types/tournament';
import { ToastProvider } from '../../../components/ui/Toast/ToastContext';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const step = (formData: Partial<Tournament>) => (
  <ToastProvider>
    <Step2_ModeAndSystem formData={formData} onUpdate={vi.fn()} onMovePlacementLogic={vi.fn()} onTogglePlacementLogic={vi.fn()} />
  </ToastProvider>
);
const bambini: Partial<Tournament> = { mode: 'classic', tournamentType: 'bambini', numberOfTeams: 6 };
const u11: Partial<Tournament> = { mode: 'classic', tournamentType: 'classic', ageClass: 'U11', numberOfTeams: 6 };
const bereich = () => screen.queryByRole('button', { name: /Sonderregeln/ });

describe('@W1-050 Bereich „Sonderregeln“', () => {
  it('@W1-050 Bambini: der Bereich ist da und zeigt beim Aufklappen seine Einstellungen', () => {
    render(step(bambini));
    const kopf = bereich();
    expect(kopf).not.toBeNull();
    fireEvent.click(kopf!);
    expect(screen.getByText('Erweiterte Bambini-Einstellungen')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { hidden: true }).length).toBeGreaterThan(0);
  });

  it('@W1-050 U11: der Bereich ist nicht da', () => {
    render(step(u11));
    expect(bereich()).toBeNull();
  });

  it('@W1-050 Wechsel hin und zurück zeigt und versteckt den Bereich', () => {
    const { rerender } = render(step(u11));
    expect(bereich()).toBeNull();
    rerender(step(bambini));
    expect(bereich()).not.toBeNull();
    rerender(step(u11));
    expect(bereich()).toBeNull();
  });
});
