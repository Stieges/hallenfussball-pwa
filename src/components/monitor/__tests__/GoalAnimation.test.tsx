/**
 * GoalAnimation Unit Tests
 *
 * Tests for goal celebration animation, queue system, and accessibility
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { GoalAnimation, GoalFlash } from '../GoalAnimation';
import type { GoalEventInfo } from '../../../hooks/useLiveMatches';

const VOLL = 'Sportgemeinschaft Fußballfreunde Nordheim-Süd 1921';

function goalEvent(teamName: string): GoalEventInfo {
  return {
    matchId: 'm1',
    teamId: 'teamA',
    teamName,
    side: 'home',
    timestamp: Date.now(),
    newScore: { home: 1, away: 0 },
  };
}

// =============================================================================
// @ZM-087 Tor-Einblendung zeigt das Vereinskürzel nach Liste (MS1)
// =============================================================================
describe('@ZM-087 Tor-Einblendung am Monitor', () => {
  it('Listenwort wird gekürzt: „SG FF Nordheim-Süd 1921“ und kein voller Name', async () => {
    const { container } = render(<GoalAnimation goalEvent={goalEvent(VOLL)} onAnimationComplete={vi.fn()} />);
    expect(await screen.findByText('SG FF Nordheim-Süd 1921')).toBeInTheDocument();
    expect(container.textContent).not.toContain(VOLL);
    expect(container.textContent).not.toContain('…');
  });

  it('Gegenbeispiel: ohne Listenwort bleibt der volle Name („Eintracht Oberweiler-Niederstetten 1919“)', async () => {
    render(<GoalAnimation goalEvent={goalEvent('Eintracht Oberweiler-Niederstetten 1919')} onAnimationComplete={vi.fn()} />);
    expect(await screen.findByText('Eintracht Oberweiler-Niederstetten 1919')).toBeInTheDocument();
  });
});

// =============================================================================
// @ZM-083 Tor-Einblendung am Feld-Monitor steht „2–3 Sekunden“ (Vorgabe PO 05.12.: 2,5 s)
// =============================================================================
describe('@ZM-083 Dauer der Tor-Einblendung', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('@ZM-083 steht nach 2,0 s noch und ist nach spätestens 3,0 s weg', () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    render(<GoalAnimation goalEvent={goalEvent('Heimteam')} onAnimationComplete={onComplete} />);
    expect(screen.getByText('Heimteam')).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(2_000); });
    expect(screen.queryByText('Heimteam')).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(1_000); });
    expect(screen.queryByText('Heimteam')).not.toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  // N2 (Review PR 615): Zeitgeber und CSS-Dauer haben EINE Quelle, den Prop `animationDuration`.
  it('[App] @ZM-083 Zusatz eine Quelle: CSS-Dauer des Kastens folgt dem Prop (Standard 2500 ms, eigener Wert 4000 ms)', () => {
    vi.useFakeTimers();
    const standard = render(<GoalAnimation goalEvent={goalEvent('Heimteam')} onAnimationComplete={vi.fn()} />);
    expect(screen.getByTestId('goal-celebration-box').style.getPropertyValue('--goal-dauer')).toBe('2500ms');
    standard.unmount();

    render(<GoalAnimation goalEvent={goalEvent('Heimteam')} onAnimationComplete={vi.fn()} animationDuration={4000} />);
    expect(screen.getByTestId('goal-celebration-box').style.getPropertyValue('--goal-dauer')).toBe('4000ms');
  });

  it('[App] @ZM-083 Zusatz eine Quelle: das CSS liest die Dauer aus var(--goal-dauer) und enthält keine feste Sekundenzahl für den Kasten', () => {
    vi.useFakeTimers();
    const { baseElement } = render(<GoalAnimation goalEvent={goalEvent('Heimteam')} onAnimationComplete={vi.fn()} />);
    const css = baseElement.querySelector('style')?.textContent ?? '';
    expect(css).toMatch(/animation: goalPop var\(--goal-dauer\)/);
    expect(css).toMatch(/animation: goalFadeSimple var\(--goal-dauer\)/);
    expect(css).not.toMatch(/goalPop \d/);
    expect(css).not.toMatch(/goalFadeSimple \d/);
  });
});

describe('GoalAnimation', () => {
  // ==========================================================================
  // Basic Rendering
  // ==========================================================================
  describe('Basic Rendering', () => {
    it('rendert nichts wenn goalEvent null', () => {
      const onComplete = vi.fn();
      const { container } = render(
        <GoalAnimation goalEvent={null} onAnimationComplete={onComplete} />
      );

      expect(container.firstChild).toBeNull();
    });

    // Note: Animation rendering tests are complex due to useEffect + setTimeout interaction
    // The component uses queue-based rendering which doesn't immediately show content
    // These are better tested via E2E tests
  });

  // Note: Animation lifecycle and positioning tests require complex timer/state management
  // These are better suited for E2E tests where the full React lifecycle runs naturally
});

// =============================================================================
// GoalFlash Tests
// =============================================================================
describe('GoalFlash', () => {
  it('rendert nichts wenn show=false', () => {
    const { container } = render(<GoalFlash show={false} side="home" />);
    expect(container.firstChild).toBeNull();
  });

  it('rendert Flash wenn show=true', () => {
    const { container } = render(<GoalFlash show={true} side="home" />);
    expect(container.firstChild).toBeInTheDocument();
  });

  it('positioniert auf linker Seite für home', () => {
    const { container } = render(<GoalFlash show={true} side="home" />);
    const flash = container.firstChild as HTMLElement;
    expect(flash.style.left).toBe('0px');
    expect(flash.style.right).toBe('50%');
  });

  it('positioniert auf rechter Seite für away', () => {
    const { container } = render(<GoalFlash show={true} side="away" />);
    const flash = container.firstChild as HTMLElement;
    expect(flash.style.left).toBe('50%');
    expect(flash.style.right).toBe('0px');
  });
});
