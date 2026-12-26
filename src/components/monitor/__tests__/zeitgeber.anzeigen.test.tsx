/**
 * C-WIZARD-TIMER-NACH-UNMOUNT: Tor- und Karten-Einblendung und die Cockpit-Kurzmeldung lassen beim Schließen keinen
 * Zeitgeber offen – auch nicht den zweiten, der erst beim Ausblenden entsteht.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { GoalAnimation } from '../GoalAnimation';
import { CardAnimation } from '../CardAnimation';
import { Toast } from '../../live-cockpit/components/Toast/Toast';

beforeEach(() => {
  vi.useFakeTimers();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const tor = { matchId: 'm', teamId: 't', teamName: 'FC Nord', side: 'home', newScore: { home: 1, away: 0 }, timestamp: 1 } as const;
const karte = { matchId: 'm', teamId: 't', teamName: 'FC Nord', side: 'home', cardType: 'YELLOW', timestamp: 1 } as const;

const FAELLE = [
  { name: 'Tor-Einblendung', erzeuge: () => <GoalAnimation goalEvent={tor} onAnimationComplete={vi.fn()} />, dauer: 2500 },
  { name: 'Karten-Einblendung', erzeuge: () => <CardAnimation cardEvent={karte} onAnimationComplete={vi.fn()} />, dauer: 3000 },
  { name: 'Cockpit-Kurzmeldung', erzeuge: () => <Toast toast={{ id: '1', message: 'Tor', type: 'success' }} onDismiss={vi.fn()} />, dauer: 3000 },
];

describe('Schließen: kein Zeitgeber mehr offen', () => {
  it.each(FAELLE)('$name, während sie steht', ({ erzeuge }) => {
    const view = render(erzeuge());
    act(() => { vi.advanceTimersByTime(1); }); // von React und jsdom sofort Eingereihtes abarbeiten
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(FAELLE)('$name, während des Ausblendens', ({ erzeuge, dauer }) => {
    const view = render(erzeuge());
    act(() => { vi.advanceTimersByTime(dauer); });
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
