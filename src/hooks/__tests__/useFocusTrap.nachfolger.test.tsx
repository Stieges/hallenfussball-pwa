/**
 * @OB-093 (mit @OB-012, @OB-013): Ein Dialog, der direkt nach dem Schließen eines anderen aufgeht,
 * bleibt offen – auch wenn das popstate des schließenden Dialogs verspätet kommt (langsames Gerät).
 * Befund C-DIALOG-SCHLIESST-NACHFOLGER. Die Zurück-Taste schließt danach genau den neuen Dialog.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useFocusTrap } from '../useFocusTrap';

const BASE = { marker: 'base' };
const VERZOEGERUNG_MS = 60;

function topDialogId(): string | undefined {
  const state: unknown = window.history.state;
  if (typeof state !== 'object' || state === null || !('dialogId' in state)) {
    return undefined;
  }
  const value = (state as { dialogId?: unknown }).dialogId;
  return typeof value === 'string' ? value : undefined;
}

function Trap({ testId, onClose }: { testId: string; onClose: () => void }) {
  const { containerRef } = useFocusTrap({ isActive: true, onEscape: onClose });
  return (
    <div ref={containerRef} data-testid={testId}>
      <button type="button" data-testid={`${testId}-close`} onClick={onClose}>
        Schliessen
      </button>
    </div>
  );
}

type Phase = 'a' | 'keiner' | 'b';

function Host() {
  const [phase, setPhase] = useState<Phase>('a');
  return (
    <div>
      <button type="button" data-testid="b-oeffnen" onClick={() => setPhase('b')}>
        B
      </button>
      {phase === 'a' ? <Trap key="a" testId="trap-a" onClose={() => setPhase('keiner')} /> : null}
      {phase === 'b' ? <Trap key="b" testId="trap-b" onClose={() => setPhase('keiner')} /> : null}
    </div>
  );
}

function wartenMs(ms: number): Promise<void> {
  return act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

describe('useFocusTrap: Nachfolger-Dialog bei verspätetem popstate (@OB-093)', () => {
  beforeEach(() => {
    window.history.replaceState(BASE, '');
    const original = window.history.back.bind(window.history);
    vi.spyOn(window.history, 'back').mockImplementation(() => {
      setTimeout(() => original(), VERZOEGERUNG_MS);
    });
  });

  afterEach(async () => {
    cleanup();
    await wartenMs(VERZOEGERUNG_MS * 2);
    vi.restoreAllMocks();
  });

  it('@OB-093: B öffnet nach dem back() von A, vor dem popstate – B bleibt offen', async () => {
    render(<Host />);
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(10); // Timer von A läuft: back() ist unterwegs
    fireEvent.click(screen.getByTestId('b-oeffnen'));
    expect(screen.getByTestId('trap-b')).toBeTruthy();

    await wartenMs(VERZOEGERUNG_MS * 3); // verspätetes popstate trifft ein

    expect(screen.getByTestId('trap-b')).toBeTruthy();
    expect(topDialogId()).toBeTypeOf('string');
  });

  it('@OB-093 @OB-013: danach schließt ein echtes Zurück genau B und führt auf den Ausgangsstand ohne Geister-Eintrag', async () => {
    render(<Host />);
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(10);
    fireEvent.click(screen.getByTestId('b-oeffnen'));
    await wartenMs(VERZOEGERUNG_MS * 3);
    expect(screen.getByTestId('trap-b')).toBeTruthy();

    await act(async () => {
      window.history.back();
    });
    await wartenMs(VERZOEGERUNG_MS * 3);

    await waitFor(() => {
      expect(screen.queryByTestId('trap-b')).toBeNull();
    });
    expect(topDialogId()).toBeUndefined();
    expect(window.history.state).toEqual(BASE);
  });

  it('@OB-012: ohne Nachfolger schließt Zurück weiterhin den Dialog (Regression)', async () => {
    render(<Host />);
    expect(screen.getByTestId('trap-a')).toBeTruthy();
    await act(async () => {
      window.history.back();
    });
    await wartenMs(VERZOEGERUNG_MS * 3);
    await waitFor(() => {
      expect(screen.queryByTestId('trap-a')).toBeNull();
    });
    expect(window.history.state).toEqual(BASE);
  });

  it('@OB-093: B öffnet und schließt per Knopf vor dem popstate von A – kein Ersetzen des Seiten-Eintrags, kein verwaister Dialog', async () => {
    vi.mocked(window.history.back).mockImplementation(() => undefined); // Verlauf von Hand steuern
    render(<Host />);
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(10);
    fireEvent.click(screen.getByTestId('b-oeffnen'));
    fireEvent.click(screen.getByTestId('trap-b-close'));
    await wartenMs(10);

    // Die Zurück-Schritte landen auf dem Seiten-Eintrag
    window.history.replaceState(BASE, '');
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: BASE }));
    });

    expect(window.history.state).toEqual(BASE);
  });

  it('@OB-093: kommt das popstate nie, räumt sich der Wartezustand nach Ablauf selbst auf', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(window.history.back).mockImplementation(() => undefined);
      render(<Host />);
      fireEvent.click(screen.getByTestId('trap-a-close'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1500);
      });
      // B öffnet erst jetzt; die Zurück-Taste schließt sofort B (kein verlorener Druck)
      fireEvent.click(screen.getByTestId('b-oeffnen'));
      await act(async () => {
        window.dispatchEvent(new PopStateEvent('popstate', { state: BASE }));
      });
      expect(screen.queryByTestId('trap-b')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
